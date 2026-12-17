import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { buildDefaultTexts } from './src/shared/defaultTexts.ts';
import {
  areFriends,
  canAccessConversation,
  canSendMessage,
  filterPublicSearch,
  isBlockedBetween,
  validateFriendRequestAction,
} from './src/shared/logic.ts';
import { createSeedDatabase } from './src/shared/seedData.ts';
import {
  requireVerifiedRoles,
  verifyFirebaseToken,
  type FirebaseAuthenticatedRequest,
  type VerifiedRequestAuth,
} from './src/server/auth/verifyFirebaseToken.ts';
import { isFirebaseAdminConfigured } from './src/server/auth/firebaseAdmin.ts';
import {
  closeNeonPool,
  createNeonAppDatabaseStore,
  databaseErrorCode,
  getNeonPool,
  isDatabaseConfigured,
  type StoredAppDatabase,
} from './src/server/neonDatabase.ts';
import {
  buildFinalExamResult,
  computeExamRubricFingerprint,
  isPlainRecord,
  normalizeAnswerText,
} from './src/server/examinerResults.ts';
import {
  getExamMarkingProviderStatus,
  markQuestionWithRouter,
  ManualReviewRequiredError,
} from './src/server/examMarkingProvider.ts';
import type { ExamResult } from './src/shared/types.ts';
import type {
  AppDatabase,
  AuditLogEntry,
  Comment,
  Conversation,
  EventItem,
  ExamQuestion,
  ExamRecord,
  ExamMarkingJob,
  ExamMarkingReport,
  ExamDocumentRecord,
  ExamMarkingStage,
  Group,
  Institution,
  Message,
  NotificationItem,
  Post,
  ReactionKind,
  ReportItem,
  StudySource,
  UserProfile,
} from './src/shared/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '.data');
const DB_FILE = process.env.FIRE_COUNSEL_DB_FILE || path.join(DATA_DIR, 'fire-counsel-db.json');
const EXAM_DOCUMENT_DIR = process.env.FIRE_COUNSEL_EXAM_DOCUMENT_DIR || path.join(DATA_DIR, 'exam-documents');
const execFileAsync = promisify(execFile);
const TERMINAL_MARKING_STAGES = new Set<ExamMarkingStage>(['COMPLETED', 'NEEDS_MANUAL_REVIEW', 'FAILED']);
const MARKING_CONCURRENCY = Math.max(1, Math.min(2, Math.floor(Number(process.env.EXAM_MARKING_CONCURRENCY) || 1)));
const MAX_QUEUED_MARKING_JOBS = 20;
const markingQueue: string[] = [];
const queuedMarkingJobIds = new Set<string>();
const activeMarkingJobIds = new Set<string>();
let documentExtractionRunning = false;
const documentExtractionWaiters: Array<() => void> = [];
const MAX_WAITING_DOCUMENT_EXTRACTIONS = 2;

function normalizeAppDatabase(raw: unknown): AppDatabase {
  if (!isPlainRecord(raw)) throw new Error('The stored Fire Counsel database is invalid.');
  const defaults = createSeedDatabase();
  const parsed = raw as Partial<AppDatabase>;
  const siteConfig: Record<string, unknown> = isPlainRecord(parsed.siteConfig) ? parsed.siteConfig : {};
  const parsedTheme = isPlainRecord(siteConfig.theme) ? siteConfig.theme : {};
  const parsedFeatures = isPlainRecord(siteConfig.features) ? siteConfig.features : {};
  const parsedTexts = isPlainRecord(siteConfig.texts) ? siteConfig.texts : {};
  const normalized = {
    ...defaults,
    ...parsed,
    siteConfig: {
      ...defaults.siteConfig,
      ...siteConfig,
      theme: { ...defaults.siteConfig.theme, ...parsedTheme },
      features: { ...defaults.siteConfig.features, ...parsedFeatures },
      texts: { ...buildDefaultTexts(), ...parsedTexts },
    },
  } as AppDatabase;
  for (const key of [
    'users', 'institutions', 'courses', 'sources', 'exams', 'examMarkingJobs',
    'examMarkingReports', 'examDocuments', 'posts', 'comments', 'follows',
    'friendRequests', 'friendships', 'blocks', 'bookmarks', 'groups', 'events',
    'conversations', 'messages', 'notifications', 'reports', 'auditLogs',
  ] as const) {
    if (!Array.isArray(normalized[key])) normalized[key] = defaults[key] as never;
  }
  for (const job of normalized.examMarkingJobs) {
    job.submissionId ??= `exam-submission-${job.id}`;
    job.aiProcessingConsented ??= false;
    job.completedStages ??= [];
  }
  return normalized;
}

function readLegacyDatabase(): AppDatabase | undefined {
  if (!fs.existsSync(DB_FILE)) return undefined;
  try {
    return normalizeAppDatabase(JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) as unknown);
  } catch {
    // A broken legacy file is never allowed to block a clean Neon bootstrap.
    return undefined;
  }
}

function ensureLocalDb(): AppDatabase {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const existing = readLegacyDatabase();
  if (existing) return existing;
  const seed = createSeedDatabase();
  fs.writeFileSync(DB_FILE, JSON.stringify(seed, null, 2), 'utf8');
  return seed;
}

let db: AppDatabase = createSeedDatabase();
let neonStore: StoredAppDatabase<AppDatabase> | undefined;

async function initializeAppDatabase(): Promise<void> {
  if (isDatabaseConfigured()) {
    neonStore = createNeonAppDatabaseStore<AppDatabase>(getNeonPool());
    const loaded = await neonStore.initialize(createSeedDatabase(), readLegacyDatabase);
    db = normalizeAppDatabase(loaded);
    console.info('Fire Counsel persistence ready: existing Neon PostgreSQL database.');
    return;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('DATABASE_URL is required in production.');
  }
  neonStore = undefined;
  db = ensureLocalDb();
}

async function saveDb(): Promise<void> {
  const snapshot = structuredClone(db);
  if (neonStore) {
    await neonStore.save(snapshot);
    return;
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DB_FILE, JSON.stringify(snapshot, null, 2), 'utf8');
}

function asyncRoute(handler: express.RequestHandler): express.RequestHandler {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    try {
      Promise.resolve(handler(req, res, next)).catch(next);
    } catch (error) {
      next(error);
    }
  };
}

type ExpressRouteMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';

type ExpressRouteRegistrar = (...args: unknown[]) => unknown;

function enableAsyncRouteErrorHandling(app: express.Application): void {
  const routeMethods = app as unknown as Record<ExpressRouteMethod, ExpressRouteRegistrar>;
  for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const) {
    const register = routeMethods[method].bind(app);
    routeMethods[method] = (...args: unknown[]) => {
      // Express also overloads app.get('setting') as a configuration getter.
      if (method === 'get' && args.length === 1 && typeof args[0] === 'string') return register(...args);
      for (let index = 1; index < args.length; index += 1) {
        if (typeof args[index] === 'function') {
          args[index] = asyncRoute(args[index] as express.RequestHandler);
        }
      }
      return register(...args);
    };
  }
}

// SSE live sync clients across index.html and admin.html tabs
const sseClients = new Set<express.Response>();

function broadcastSync(event: string, payload: Record<string, unknown> = {}) {
  const data = JSON.stringify({ event, ...payload, ts: Date.now() });
  for (const res of sseClients) {
    try {
      res.write(`data: ${data}\n\n`);
    } catch {
      sseClients.delete(res);
    }
  }
}

function addAudit(actorId: string, action: string, target: string, detail: string) {
  const actor = db.users.find((u) => u.id === actorId);
  const entry: AuditLogEntry = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    actorId,
    actorName: actor?.displayName ?? 'System Admin',
    action,
    target,
    detail,
    createdAt: new Date().toISOString(),
  };
  db.auditLogs.unshift(entry);
  if (db.auditLogs.length > 200) db.auditLogs = db.auditLogs.slice(0, 200);
}

function pushNotification(
  userId: string,
  type: NotificationItem['type'],
  summary: string,
  actorId?: string,
  targetId?: string
) {
  if (!userId || userId === actorId) return;
  const item: NotificationItem = {
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    userId,
    type,
    actorId,
    targetId,
    summary,
    read: false,
    createdAt: new Date().toISOString(),
  };
  db.notifications.unshift(item);
}

function getVerifiedAuth(req: express.Request): VerifiedRequestAuth | undefined {
  return (req as FirebaseAuthenticatedRequest).auth;
}

function roleFromVerifiedAuth(auth: VerifiedRequestAuth): UserProfile['role'] {
  if (auth.roles.includes('admin')) return 'admin';
  if (auth.roles.includes('moderator')) return 'moderator';
  if (auth.roles.includes('examiner')) return 'examiner';
  return 'member';
}

function verifiedGoogleAvatarUrl(picture: string | undefined): string {
  if (!picture || picture.length > 2048) return '';
  try {
    const url = new URL(picture);
    return url.protocol === 'https:' && /(^|\.)googleusercontent\.com$/i.test(url.hostname)
      ? url.toString()
      : '';
  } catch {
    return '';
  }
}

function createAuthenticatedUserProfile(auth: VerifiedRequestAuth): UserProfile {
  const usernameBase = (auth.email?.split('@')[0] || 'scholar')
    .toLowerCase()
    .replace(/[^a-z0-9_.-]/g, '')
    .slice(0, 24) || `scholar${auth.userId.slice(-6).toLowerCase()}`;
  const usernameSuffix = auth.userId.slice(-6).toLowerCase().replace(/[^a-z0-9]/g, '') || 'member';
  let username = `${usernameBase}_${usernameSuffix}`.slice(0, 32);
  let suffix = 2;
  while (db.users.some((user) => user.username.toLowerCase() === username.toLowerCase())) {
    username = `${usernameBase.slice(0, 27)}_${suffix++}`.slice(0, 32);
  }
  const displayName = auth.name?.trim().slice(0, 100)
    || auth.email?.split('@')[0]?.slice(0, 100)
    || 'Fire Counsel member';
  return {
    id: auth.userId,
    username,
    displayName,
    avatarUrl: verifiedGoogleAvatarUrl(auth.picture),
    coverUrl: '',
    bio: '',
    country: '',
    institutionId: '',
    institutionName: '',
    institutionType: 'Independent',
    faculty: '',
    academicLevel: '',
    professionalRole: 'Member',
    skills: [],
    careerInterests: [],
    researchInterests: [],
    achievements: [],
    website: '',
    verified: false,
    role: roleFromVerifiedAuth(auth),
    status: 'active',
    isOnline: false,
    privacy: {
      profileVisibility: 'private',
      showInstitution: false,
      showOnlineStatus: false,
      allowMessagesFrom: 'friends',
    },
    studyHoursThisWeek: 0,
    studyStreakDays: 0,
    createdAt: new Date().toISOString(),
  };
}

async function ensureAuthenticatedUserProfile(auth: VerifiedRequestAuth): Promise<UserProfile> {
  let user = db.users.find((candidate) => candidate.id === auth.userId);
  if (!user) {
    user = createAuthenticatedUserProfile(auth);
    db.users.push(user);
    await saveDb();
    return user;
  }
  // In production, identity and privileged roles come only from verified
  // Firebase claims. Preserve any profile edits, but fill missing name/avatar
  // from the same signed-in Google account used for the exam.
  if (process.env.NODE_ENV === 'production') {
    let changed = false;
    const verifiedRole = roleFromVerifiedAuth(auth);
    if (user.role !== verifiedRole) {
      user.role = verifiedRole;
      changed = true;
    }
    const googleName = auth.name?.trim().slice(0, 100);
    if (googleName && (!user.displayName || user.displayName === 'Fire Counsel member')) {
      user.displayName = googleName;
      changed = true;
    }
    const avatarUrl = verifiedGoogleAvatarUrl(auth.picture);
    if (!user.avatarUrl && avatarUrl) {
      user.avatarUrl = avatarUrl;
      changed = true;
    }
    if (changed) await saveDb();
  }
  return user;
}

function getRequestUser(req: express.Request): UserProfile | undefined {
  if (process.env.NODE_ENV === 'production') {
    const auth = getVerifiedAuth(req);
    if (!auth) return undefined;
    const user = db.users.find((candidate) => candidate.id === auth.userId);
    return user?.status === 'active' ? user : undefined;
  }
  const uid =
    (req.headers['x-user-id'] as string | undefined) ||
    (req.query.userId as string | undefined) ||
    'u-chioma';
  return db.users.find((u) => u.id === uid) ?? db.users[0];
}

function getServerAuthenticatedExamUser(req: express.Request): UserProfile | undefined {
  const auth = getVerifiedAuth(req);
  if (!auth?.userId) return undefined;
  const user = db.users.find((candidate) => candidate.id === auth.userId);
  return user?.status === 'active' ? user : undefined;
}

function getExplicitExamUser(req: express.Request): UserProfile | undefined {
  const serverAuthenticatedUser = getServerAuthenticatedExamUser(req);
  if (serverAuthenticatedUser) return serverAuthenticatedUser;
  // The x-user-id mock is restricted to local development; it can never
  // authorize exam access on a production process.
  if (process.env.NODE_ENV === 'production') return undefined;
  const uid = req.get('x-user-id')?.trim();
  if (!uid) return undefined;
  const user = db.users.find((candidate) => candidate.id === uid);
  return user?.status === 'active' ? user : undefined;
}

function requireAdminOrMod(req: express.Request, res: express.Response): UserProfile | null {
  if (process.env.NODE_ENV === 'production') {
    const auth = getVerifiedAuth(req);
    const actor = getServerAuthenticatedExamUser(req);
    if (!auth || !actor) {
      res.status(401).json({ error: 'Authentication required.' });
      return null;
    }
    if (!auth.roles.some((role) => role === 'admin' || role === 'moderator')) {
      res.status(403).json({ error: 'Moderator or administrator permission is required.' });
      return null;
    }
    return actor;
  }
  const actor = getRequestUser(req);
  // Keep the existing local Admin Studio mock; production ignores this header.
  if (req.headers['x-admin-studio'] === 'true') {
    return db.users.find((user) => user.role === 'admin') ?? actor ?? null;
  }
  if (!actor || (actor.role !== 'admin' && actor.role !== 'moderator')) {
    res.status(403).json({ error: 'Forbidden: moderator or admin role required.' });
    return null;
  }
  return actor;
}

function requireExaminer(req: express.Request, res: express.Response): UserProfile | null {
  const actor = process.env.NODE_ENV === 'production' ? getServerAuthenticatedExamUser(req) : getExplicitExamUser(req);
  if (!actor) {
    res.status(401).json({ error: 'Authentication required.' });
    return null;
  }
  const verifiedRoles = getVerifiedAuth(req)?.roles ?? [];
  const authorized = process.env.NODE_ENV === 'production'
    ? verifiedRoles.some((role) => role === 'examiner' || role === 'admin')
    : ['examiner', 'admin'].includes(actor.role);
  if (!authorized) {
    res.status(403).json({ error: 'Examiner or administrator permission is required.' });
    return null;
  }
  return actor;
}

// Simple rate limiter per user/action to satisfy abuse/spam controls
const rateBuckets = new Map<string, number[]>();
function checkRateLimit(key: string, maxPerMinute = 45): boolean {
  const now = Date.now();
  const list = (rateBuckets.get(key) ?? []).filter((t) => now - t < 60_000);
  if (list.length >= maxPerMinute) return false;
  list.push(now);
  rateBuckets.set(key, list);
  return true;
}

async function withDocumentExtractionPermit<T>(task: () => Promise<T>): Promise<T> {
  if (documentExtractionRunning) {
    if (documentExtractionWaiters.length >= MAX_WAITING_DOCUMENT_EXTRACTIONS) {
      throw new Error('DOCUMENT_EXTRACTION_CAPACITY');
    }
    await new Promise<void>((resolve) => documentExtractionWaiters.push(resolve));
  } else {
    documentExtractionRunning = true;
  }
  try {
    return await task();
  } finally {
    const next = documentExtractionWaiters.shift();
    if (next) next();
    else documentExtractionRunning = false;
  }
}

async function persistMarkingState(): Promise<void> {
  await saveDb();
  broadcastSync('state_updated', { scope: 'exams' });
}

async function updateMarkingStage(job: ExamMarkingJob, stage: ExamMarkingStage, details?: { error?: string; reviewReason?: string }): Promise<void> {
  if (job.stage !== stage && !job.completedStages.includes(job.stage)) job.completedStages.push(job.stage);
  job.stage = stage;
  job.updatedAt = new Date().toISOString();
  if (details?.error) job.error = details.error;
  if (details?.reviewReason) job.reviewReason = details.reviewReason;
  await persistMarkingState();
}

function createMarkingReport(
  job: ExamMarkingJob,
  exam: ExamRecord,
  options: {
    status: ExamMarkingReport['status'];
    reviewReason?: string;
    result?: ExamResult;
    provider?: ExamMarkingReport['provider'];
    visualVerification?: ExamMarkingReport['visualVerification'];
  },
): ExamMarkingReport {
  const report: ExamMarkingReport = {
    id: `exam-report-${crypto.randomUUID()}`,
    jobId: job.id,
    submissionId: job.submissionId,
    examId: exam.id,
    studentId: job.studentId,
    status: options.status,
    generatedAt: new Date().toISOString(),
    sourceIds: exam.sourceIds.filter((id) => db.sources.some((source) => source.id === id)),
    rubricFingerprint: job.rubricFingerprint,
    reviewReason: options.reviewReason,
    provider: options.provider,
    visualVerification: options.visualVerification,
    answerWordCounts: Object.fromEntries(exam.questions.map((question) => [
      question.id,
      (exam.answers[question.id] ?? '').trim().split(/\s+/).filter(Boolean).length,
    ])),
    studyPlan: [],
    result: options.result,
  };
  db.examMarkingReports = db.examMarkingReports.filter((item) => item.jobId !== job.id);
  db.examMarkingReports.unshift(report);
  if (options.status !== 'COMPLETED') {
    for (const reviewer of db.users.filter((user) => user.status === 'active' && ['admin', 'moderator', 'examiner'].includes(user.role))) {
      pushNotification(reviewer.id, 'moderation', 'An examination submission requires examiner review.', job.studentId, exam.id);
    }
  }
  return report;
}

function studentFacingMarkingReport(report: ExamMarkingReport | undefined | null) {
  if (!report) return null;
  return {
    id: report.id,
    jobId: report.jobId,
    submissionId: report.submissionId,
    examId: report.examId,
    studentId: report.studentId,
    status: report.status,
    generatedAt: report.generatedAt,
    sourceIds: report.sourceIds,
    rubricFingerprint: report.rubricFingerprint,
    reviewReason: report.reviewReason,
    provider: report.provider,
    visualVerification: report.visualVerification,
    answerWordCounts: report.answerWordCounts,
    studyPlan: report.studyPlan,
    result: report.result,
  };
}

function rubricIssuesForExam(exam: ExamRecord, sourceById: Map<string, StudySource>): string[] {
  const issues: string[] = [];
  const selectedSourceIds = new Set(exam.sourceIds);
  const questionIds = new Set<string>();
  for (const question of exam.questions) {
    if (!question.id || questionIds.has(question.id)) issues.push('Question IDs are missing or duplicated.');
    questionIds.add(question.id);
    if (!Number.isFinite(question.marks) || question.marks <= 0) issues.push(`Question ${question.id || '(unknown)'} has invalid maximum marks.`);
    if (!exam.answers[question.id]?.trim()) issues.push(`Question ${question.id} is unanswered; the institution's rule for unanswered questions has not been verified.`);
    if (!question.sourceIds.length || question.sourceIds.some((id) => !selectedSourceIds.has(id) || !sourceById.has(id))) {
      issues.push(`Question ${question.id} does not have retrievable, exam-linked source materials.`);
    }
    const criteria = question.rubricCriteria ?? [];
    if (!criteria.length) {
      issues.push(`Question ${question.id} has no question-specific approved rubric criteria.`);
      continue;
    }
    if (criteria.length > 40) issues.push(`Question ${question.id} exceeds the supported rubric criterion count.`);
    const criterionIds = new Set<string>();
    let total = 0;
    for (const criterion of criteria) {
      if (!criterion.id || criterionIds.has(criterion.id) || !criterion.description?.trim() ||
        !Number.isFinite(criterion.marks) || criterion.marks <= 0) {
        issues.push(`Question ${question.id} has an invalid or duplicate rubric criterion.`);
        continue;
      }
      criterionIds.add(criterion.id);
      total += criterion.marks;
      if (!criterion.sourceIds?.length || criterion.sourceIds.some((id) =>
        !question.sourceIds.includes(id) || !sourceById.has(id))) {
        issues.push(`Criterion ${criterion.id} is not linked to retrievable question source material.`);
      }
    }
    if (Math.abs(total - question.marks) > 0.001) {
      issues.push(`Rubric marks for question ${question.id} do not sum to the question maximum.`);
    }
  }
  return [...new Set(issues)];
}

function isScriptVerificationCurrent(document: ExamDocumentRecord, exam: ExamRecord) {
  const verification = document.verification;
  const pages = document.extraction?.pages;
  if (verification?.status !== 'VERIFIED' || !verification.verifiedBy || !verification.verifiedAt ||
    !Array.isArray(pages) || pages.length !== document.extraction?.pageCount ||
    !Array.isArray(verification.pageMappings) || verification.pageMappings.length !== pages.length) return false;
  const questionIds = new Set(exam.questions.map((question) => question.id));
  const mappingByPage = new Map<number, (typeof verification.pageMappings)[number]>();
  for (const mapping of verification.pageMappings) {
    if (mappingByPage.has(mapping.page) || !questionIds.has(mapping.questionId)) return false;
    mappingByPage.set(mapping.page, mapping);
  }
  const mappedTextByQuestion = new Map<string, string[]>();
  for (const [index, page] of [...pages].entries()) {
    const mapping = mappingByPage.get(page.page);
    if (page.page !== index + 1 || !mapping || typeof mapping.transcription !== 'string' || !mapping.transcription.trim() ||
      mapping.sourceTextSha256 !== crypto.createHash('sha256').update(page.text).digest('hex')) return false;
    const chunks = mappedTextByQuestion.get(mapping.questionId) ?? [];
    chunks.push(mapping.transcription.trim());
    mappedTextByQuestion.set(mapping.questionId, chunks);
  }
  return exam.questions.every((question) => {
    const savedAnswer = normalizeAnswerText(exam.answers[question.id] ?? '');
    const mappedAnswer = normalizeAnswerText(mappedTextByQuestion.get(question.id)?.join('\n\n') ?? '');
    return Boolean(savedAnswer) && (!mappedAnswer || mappedAnswer === savedAnswer);
  });
}

function examFinalizationBlockReason(exam: ExamRecord, job: ExamMarkingJob, report: ExamMarkingReport) {
  const currentFingerprint = computeExamRubricFingerprint(exam);
  if (!job.rubricFingerprint || !report.rubricFingerprint ||
    job.rubricFingerprint !== currentFingerprint || report.rubricFingerprint !== currentFingerprint) {
    return 'The stored approved rubric or source mapping changed or is incomplete. An examiner must re-verify it before publishing a result.';
  }
  const sourceById = new Map(db.sources.map((source) => [source.id, source]));
  const rubricIssues = rubricIssuesForExam(exam, sourceById);
  if (rubricIssues.length) return `The examination is not ready for a final result: ${rubricIssues.join(' ')}`;
  const submissionDocuments = db.examDocuments.filter((document) => document.examId === exam.id && document.ownerId === exam.userId && document.kind === 'submission');
  if (submissionDocuments.some((document) => !isScriptVerificationCurrent(document, exam))) {
    return 'Every uploaded answer-script page must be visually checked, transcribed exactly, and mapped to a stored question ID by an authorized examiner before final marking.';
  }
  return undefined;
}

async function finalizeExaminerResult(
  reviewerId: string,
  exam: ExamRecord,
  job: ExamMarkingJob,
  report: ExamMarkingReport,
  rawResult: unknown,
  reviewNotes?: string,
): Promise<{ ok: true; result: ExamResult } | { ok: false; status: number; error: string }> {
  if (report.status === 'COMPLETED') return { ok: false, status: 409, error: 'This examination already has a final examiner result.' };
  const blockedReason = examFinalizationBlockReason(exam, job, report);
  if (blockedReason) return { ok: false, status: 409, error: blockedReason };
  const validation = buildFinalExamResult(exam, rawResult);
  if (!validation.ok) return { ok: false, status: 400, error: validation.reason };

  const reviewedAt = new Date().toISOString();
  report.status = 'COMPLETED';
  report.result = validation.result;
  report.reviewedBy = reviewerId;
  report.reviewedAt = reviewedAt;
  report.reviewNotes = reviewNotes;
  report.reviewReason = 'An authorized examiner reviewed and finalized this result.';
  exam.result = validation.result;
  exam.status = 'completed';
  job.error = undefined;
  addAudit(reviewerId, 'exam_result_finalized', exam.id, `Final question-level result published for submission ${job.submissionId}.`);
  await updateMarkingStage(job, 'COMPLETED');
  return { ok: true, result: validation.result };
}

async function processExamMarkingJob(job: ExamMarkingJob) {
  const exam = db.exams.find((item) => item.id === job.examId);
  if (TERMINAL_MARKING_STAGES.has(job.stage)) return;
  if (!exam || exam.userId !== job.studentId) {
    await updateMarkingStage(job, 'FAILED', { error: 'The saved examination could not be verified for this submission.' });
    return;
  }
  const firebaseAdminReady = process.env.NODE_ENV !== 'production' || isFirebaseAdminConfigured();
  if (process.env.NODE_ENV === 'production' && (!firebaseAdminReady || !job.authVerifiedAt)) {
    const reviewReason = !firebaseAdminReady
      ? 'Firebase Admin authentication is not configured, so automated processing is paused. The submission is retained for examiner review; no answer content or page images were sent to the AI provider.'
      : 'This saved job has no server-recorded verified Firebase submission context. Automated processing is paused and the saved work is retained for examiner review.';
    createMarkingReport(job, exam, { status: 'NEEDS_MANUAL_REVIEW', reviewReason });
    exam.status = 'completed';
    await updateMarkingStage(job, 'NEEDS_MANUAL_REVIEW', { reviewReason });
    return;
  }

  let visualVerification: ExamMarkingReport['visualVerification'] = { status: 'NOT_REQUIRED', pages: [] };
  try {
    await updateMarkingStage(job, 'EXTRACTING');
    const documents = db.examDocuments.filter((document) =>
      document.examId === exam.id && document.ownerId === job.studentId &&
      (!job.documentIds || job.documentIds.includes(document.id))
    );
    const submissionDocuments = documents.filter((document) => document.kind === 'submission');
    if (submissionDocuments.length > 1) {
      const reviewReason = 'More than one answer-script file is attached; an examiner must confirm which script belongs to this submission.';
      createMarkingReport(job, exam, { status: 'NEEDS_MANUAL_REVIEW', reviewReason });
      exam.status = 'completed';
      await updateMarkingStage(job, 'NEEDS_MANUAL_REVIEW', { reviewReason });
      return;
    }

    const providerStatus = getExamMarkingProviderStatus();
    if (providerStatus.ready && !job.aiProcessingConsented) {
      const reviewReason = 'AI processing was not authorized for this submission. It has been retained for manual examiner review without sending answer content or page images to the AI provider.';
      createMarkingReport(job, exam, { status: 'NEEDS_MANUAL_REVIEW', reviewReason });
      exam.status = 'completed';
      await updateMarkingStage(job, 'NEEDS_MANUAL_REVIEW', { reviewReason });
      return;
    }
    if (submissionDocuments.length === 1) {
      const submission = submissionDocuments[0];
      await updateMarkingStage(job, 'VISUAL_CHECK');
      const pages = submission.extraction?.pages ?? [];
      const hasUnreadablePage = pages.some((page) => !page.text.trim() || page.method === 'empty');
      const reviewReason = hasUnreadablePage
        ? 'The answer script and CPU/OCR extraction were retained, but the Fire Counsel AI router accepts text-only messages and cannot compare page images. Blank or unreadable pages also require examiner review. No page image was sent to an AI provider.'
        : 'The answer script and CPU/OCR extraction were retained, but the Fire Counsel AI router accepts text-only messages and cannot compare page images. The script therefore requires examiner verification and question mapping. No page image was sent to an AI provider.';
      const visualVerification: NonNullable<ExamMarkingReport['visualVerification']> = {
        status: 'NEEDS_MANUAL_REVIEW',
        pages: pages.map((page) => ({
          page: page.page,
          status: 'NEEDS_MANUAL_REVIEW',
          reason: !page.text.trim() || page.method === 'empty'
            ? 'No readable printed text was extracted; handwriting is not recognized.'
            : 'Image-plus-text verification is unsupported by the current router contract.',
        })),
      };
      createMarkingReport(job, exam, { status: 'NEEDS_MANUAL_REVIEW', reviewReason, visualVerification });
      exam.status = 'completed';
      await updateMarkingStage(job, 'NEEDS_MANUAL_REVIEW', { reviewReason });
      return;
    }

    await updateMarkingStage(job, 'RETRIEVING_MATERIALS');
    const sourceById = new Map(db.sources.map((source) => [source.id, source]));
    const missingSources = exam.questions.flatMap((question) => question.sourceIds.filter((id) =>
      !exam.sourceIds.includes(id) || !sourceById.has(id) || sourceById.get(id)?.courseId !== exam.courseId
    ));
    const rubricIssues = rubricIssuesForExam(exam, sourceById);
    const rubricDocuments = documents.some((document) => document.kind === 'rubric' && Boolean(document.extraction?.text.trim()));
    const reasons: string[] = [];
    if (missingSources.length) reasons.push('One or more exact question source IDs could not be retrieved from this examination and course.');
    if (rubricIssues.length) {
      if (rubricDocuments) reasons.push('The uploaded marking scheme has not been examiner-mapped and verified against every question criterion.');
      reasons.push(...rubricIssues);
    }
    if (!providerStatus.ready) reasons.push('The Fire Counsel AI router is not ready. Configure its server-side client key and explicitly enable exam marking before requesting an AI draft.');
    if (reasons.length) {
      const reviewReason = [...new Set(reasons)].join(' ');
      createMarkingReport(job, exam, { status: 'NEEDS_MANUAL_REVIEW', reviewReason, visualVerification });
      exam.status = 'completed';
      await updateMarkingStage(job, 'NEEDS_MANUAL_REVIEW', { reviewReason });
      return;
    }
    const fingerprint = computeExamRubricFingerprint(exam);
    job.rubricFingerprint = fingerprint;
    await updateMarkingStage(job, 'MARKING');
    const questionResults = [];
    let totalScore = 0;
    let maxScore = 0;
    for (const question of exam.questions) {
      const criteria = question.rubricCriteria ?? [];
      const criterionSourceIds = [...new Set(criteria.flatMap((criterion) => criterion.sourceIds))];
      const sources = criterionSourceIds.map((id) => sourceById.get(id)).filter((source): source is StudySource => Boolean(source));
      const marked = await markQuestionWithRouter({
        questionId: question.id,
        prompt: question.prompt,
        answer: exam.answers[question.id] ?? '',
        maxMarks: question.marks,
        criteria,
        sources,
      });
      if (marked.draft.requiresReview) {
        const reviewReason = marked.draft.reviewReason || `Question ${question.id} was flagged by the examiner model for review.`;
        createMarkingReport(job, exam, { status: 'NEEDS_MANUAL_REVIEW', reviewReason, visualVerification });
        exam.status = 'completed';
        await updateMarkingStage(job, 'NEEDS_MANUAL_REVIEW', { reviewReason });
        return;
      }
      const criterionById = new Map(criteria.map((criterion) => [criterion.id, criterion]));
      questionResults.push({
        questionId: question.id,
        awardedMarks: marked.awardedMarks,
        maxMarks: question.marks,
        feedback: marked.draft.feedback,
        matchedConcepts: marked.draft.strengths,
        missingConcepts: marked.draft.missingConcepts,
        criterionBreakdown: marked.draft.criteria.map((criterion) => ({
          criterionId: criterion.criterionId,
          awardedMarks: criterion.awardedMarks,
          maxMarks: criterionById.get(criterion.criterionId)?.marks ?? 0,
          evidence: criterion.evidence,
          rationale: criterion.rationale,
        })),
      });
      totalScore += marked.awardedMarks;
      maxScore += question.marks;
    }

    await updateMarkingStage(job, 'VALIDATING');
    if (!questionResults.length || maxScore <= 0 || questionResults.some((question, index) =>
      question.questionId !== exam.questions[index]?.id || question.awardedMarks < 0 ||
      question.awardedMarks > question.maxMarks || question.criterionBreakdown?.reduce((sum, item) => sum + item.awardedMarks, 0) !== question.awardedMarks
    ) || totalScore !== questionResults.reduce((sum, question) => sum + question.awardedMarks, 0)) {
      throw new Error('The generated question marks failed server-side reconciliation.');
    }
    const now = new Date().toISOString();
    const provisionalResult: ExamResult = {
      totalScore,
      maxScore,
      percentage: Math.round((totalScore / maxScore) * 1000) / 10,
      band: 'Needs Review',
      summaryFeedback: 'AI-generated draft only. A qualified examiner must confirm this assessment before it can be treated as a mark.',
      breakdown: questionResults,
      completedAt: now,
      provisional: true,
    };

    await updateMarkingStage(job, 'SAVING');
    const model = getExamMarkingProviderStatus().model;
    const reviewReason = 'A criterion-based AI draft is saved for review. It is provisional and is not an official or final examination result.';
    createMarkingReport(job, exam, {
      status: 'PROVISIONAL', reviewReason, result: provisionalResult,
      provider: { id: 'victorious-ai-router', model }, visualVerification,
    });
    exam.status = 'completed';
    exam.result = undefined;
    addAudit(job.studentId, 'exam_marking_draft_created', exam.id, `AI draft saved for submission ${job.submissionId}; examiner confirmation required.`);
    await updateMarkingStage(job, 'NEEDS_MANUAL_REVIEW', { reviewReason });
  } catch (error) {
    if (error instanceof ManualReviewRequiredError) {
      let reviewReason: string;
      if (error.phase === 'vision') {
        reviewReason = `Visual verification could not safely confirm the uploaded page: ${error.message}`;
        visualVerification = {
          status: 'NEEDS_MANUAL_REVIEW',
          pages: [
            ...(visualVerification?.pages ?? []),
            ...(error.page && !(visualVerification?.pages ?? []).some((item) => item.page === error.page)
              ? [{ page: error.page, status: 'NEEDS_MANUAL_REVIEW' as const, reason: 'The visual verifier reported uncertainty or handwriting.' }]
              : []),
          ],
        };
      } else {
        reviewReason = `The AI marking response failed rubric/evidence validation: ${error.message}`;
      }
      createMarkingReport(job, exam, { status: 'NEEDS_MANUAL_REVIEW', reviewReason, visualVerification });
      exam.status = 'completed';
      await updateMarkingStage(job, 'NEEDS_MANUAL_REVIEW', { reviewReason });
      return;
    }
    await updateMarkingStage(job, 'FAILED', {
      error: 'The examiner service could not complete this attempt. Your submission is retained; retry or request manual review.',
    });
  }
}

function enqueueExamMarkingJob(job: ExamMarkingJob) {
  if (TERMINAL_MARKING_STAGES.has(job.stage) || queuedMarkingJobIds.has(job.id) || activeMarkingJobIds.has(job.id)) return;
  queuedMarkingJobIds.add(job.id);
  markingQueue.push(job.id);
  drainExamMarkingQueue();
}

function drainExamMarkingQueue() {
  while (activeMarkingJobIds.size < MARKING_CONCURRENCY && markingQueue.length > 0) {
    const jobId = markingQueue.shift();
    if (!jobId) continue;
    queuedMarkingJobIds.delete(jobId);
    const job = db.examMarkingJobs.find((item) => item.id === jobId);
    if (!job || TERMINAL_MARKING_STAGES.has(job.stage)) continue;
    activeMarkingJobIds.add(jobId);
    void processExamMarkingJob(job)
      .catch((error) => {
        console.error('Exam marking worker persistence failed:', databaseErrorCode(error));
      })
      .finally(() => {
        activeMarkingJobIds.delete(jobId);
        drainExamMarkingQueue();
      });
  }
}

async function startServer() {
  await initializeAppDatabase();
  const app = express();
  enableAsyncRouteErrorHandling(app);
  app.get('/api/health', asyncRoute(async (_req, res) => {
    const providerStatus = getExamMarkingProviderStatus();
    const serverAuthReady = process.env.NODE_ENV !== 'production' || isFirebaseAdminConfigured();
    let persistenceReady = true;
    let persistenceErrorCode: string | undefined;
    if (neonStore) {
      try {
        await neonStore.ping();
      } catch (error) {
        persistenceReady = false;
        persistenceErrorCode = databaseErrorCode(error);
      }
    }
    res.status(persistenceReady ? 200 : 503).json({
      ok: persistenceReady,
      service: 'fire-counsel',
      persistence: {
        provider: neonStore ? 'neon_postgresql' : 'local_file',
        ready: persistenceReady,
        ...(persistenceErrorCode ? { errorCode: persistenceErrorCode } : {}),
      },
      documentExtraction: 'cpu-first',
      examMarking: {
        ...providerStatus,
        ready: providerStatus.ready && serverAuthReady && persistenceReady,
        authentication: process.env.NODE_ENV !== 'production'
          ? 'development_mock_only'
          : serverAuthReady ? 'firebase_admin_configured' : 'firebase_admin_required',
      },
    });
  }));

  const requireFirebaseIdentity: express.RequestHandler = asyncRoute(async (req, res, next) => {
    await verifyFirebaseToken(req, res, () => undefined);
    if (res.headersSent) return;
    const auth = getVerifiedAuth(req);
    if (!auth) return res.status(401).json({ error: 'Authentication required.', code: 'AUTH_REQUIRED' });
    const user = await ensureAuthenticatedUserProfile(auth);
    if (user.status !== 'active') return res.status(403).json({ error: 'Account is not active.' });
    next();
  });

  // The existing workspace bootstrap and ExamMark routes use the Fire Counsel
  // Google session in production; the browser's local mock identity is never
  // an authentication substitute. No separate ExamMark sign-in UI is needed.
  if (process.env.NODE_ENV === 'production') {
    app.use('/api/bootstrap', requireFirebaseIdentity);
    app.use('/api/exams', requireFirebaseIdentity);
    app.use('/api/examiner', requireFirebaseIdentity, requireVerifiedRoles('examiner', 'admin'));
    app.use('/api/admin', requireFirebaseIdentity);
  }
  app.use(express.json({ limit: '24mb' }));

  // SSE stream for real-time updates between Admin Studio and Main App
  app.get('/api/events/stream', async (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    res.write(`data: ${JSON.stringify({ event: 'connected', ts: Date.now() })}\n\n`);
    sseClients.add(res);
    req.on('close', () => {
      sseClients.delete(res);
    });
  });

  // Bootstrap endpoint scopes exam submissions to a server-authenticated identity in production.
  // The query-string identity remains available only for the local mock app.
  app.get('/api/bootstrap', async (req, res) => {
    const serverAuthenticatedUser = getServerAuthenticatedExamUser(req);
    const requestedId = process.env.NODE_ENV === 'production'
      ? serverAuthenticatedUser?.id
      : (req.query.userId as string) || 'u-chioma';
    const currentUser = requestedId
      ? db.users.find((u) => u.id === requestedId) ?? (process.env.NODE_ENV === 'production' ? undefined : db.users[0])
      : (process.env.NODE_ENV === 'production' ? undefined : db.users[0]);
    const uid = currentUser?.id ?? (process.env.NODE_ENV === 'production' ? '' : 'u-chioma');

    // Only return conversations the user participates in & not blocked
    const userConversations = db.conversations.filter((c) =>
      canAccessConversation(uid, c, db.blocks)
    );
    const allowedConvIds = new Set(userConversations.map((c) => c.id));
    const userMessages = db.messages.filter((m) => allowedConvIds.has(m.conversationId));

    // Only return notifications belonging to current user
    const userNotifications = db.notifications.filter((n) => n.userId === uid);
    const userBookmarks = db.bookmarks.filter((b) => b.userId === uid);
    const userExams = process.env.NODE_ENV === 'production' && !serverAuthenticatedUser
      ? []
      : db.exams.filter((e) => e.userId === uid);

    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');
    res.json({
      currentUserId: uid,
      siteConfig: db.siteConfig,
      users: db.users.map((u) => {
        if (u.id === uid) return u;
        return {
          ...u,
          isOnline: u.privacy.showOnlineStatus ? u.isOnline : false,
          institutionName: u.privacy.showInstitution ? u.institutionName : 'Hidden by privacy settings',
        };
      }),
      institutions: db.institutions,
      courses: db.courses,
      sources: db.sources,
      exams: userExams,
      posts: db.posts.filter((p) => {
        if (p.status === 'removed') return false;
        if (p.authorId === uid) return true;
        if (p.status !== 'published') return false;
        if (p.audience === 'private') return false;
        if (isBlockedBetween(db.blocks, uid, p.authorId)) return false;
        return true;
      }),
      comments: db.comments,
      follows: db.follows,
      friendRequests: db.friendRequests.filter(
        (r) => r.fromUserId === uid || r.toUserId === uid
      ),
      friendships: db.friendships,
      blocks: db.blocks.filter((b) => b.blockerId === uid || b.blockedId === uid),
      bookmarks: userBookmarks,
      groups: db.groups.filter(
        (g) => g.visibility === 'public' || g.discoverable || g.memberIds.includes(uid)
      ),
      events: db.events,
      conversations: userConversations,
      messages: userMessages,
      notifications: userNotifications,
    });
  });

  // Search endpoint enforcing privacy & blocking
  app.get('/api/search', async (req, res) => {
    const q = String(req.query.q ?? '');
    const user = getRequestUser(req);
    const uid = user?.id ?? 'u-chioma';
    const results = filterPublicSearch(q, uid, {
      users: db.users,
      posts: db.posts,
      groups: db.groups,
      institutions: db.institutions,
      events: db.events,
      friendships: db.friendships,
      follows: db.follows,
      blocks: db.blocks,
    });
    res.json(results);
  });

  // --- USERS & PROFILES ---
  app.post('/api/users/register', async (req, res) => {
    if (!db.siteConfig.features.enableRegistration) {
      return res.status(403).json({ error: 'New account registration is currently paused by administrator.' });
    }
    const {
      displayName,
      username,
      institutionId,
      customInstitutionName,
      institutionType,
      country,
      faculty,
      academicLevel,
      professionalRole,
      bio,
    } = req.body ?? {};

    if (!displayName?.trim() || !username?.trim()) {
      return res.status(400).json({ error: 'Display name and username are required.' });
    }
    const cleanUsername = String(username).trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '');
    if (cleanUsername.length < 3) {
      return res.status(400).json({ error: 'Username must be at least 3 valid characters.' });
    }
    if (db.users.some((u) => u.username.toLowerCase() === cleanUsername)) {
      return res.status(409).json({ error: 'That username is already taken.' });
    }

    let inst = db.institutions.find((i) => i.id === institutionId);
    if (!inst && customInstitutionName?.trim()) {
      inst = {
        id: `inst-${Date.now()}`,
        name: String(customInstitutionName).trim(),
        shortName: String(customInstitutionName).trim().slice(0, 12),
        country: country || 'Global',
        type: institutionType || 'University',
        website: '',
        verified: false,
        status: 'pending',
      };
      db.institutions.push(inst);
    }

    const newUser: UserProfile = {
      id: `u-${Date.now()}`,
      username: cleanUsername,
      displayName: String(displayName).trim(),
      avatarUrl: '',
      coverUrl: '',
      bio: String(bio ?? '').trim() || 'Academic scholar and lifelong learner on Fire Counsel.',
      country: country || inst?.country || 'Nigeria',
      institutionId: inst?.id ?? 'inst-ind',
      institutionName: inst?.name ?? 'Independent Scholars & Practitioners',
      institutionType: inst?.type ?? institutionType ?? 'Independent',
      faculty: String(faculty ?? '').trim() || 'General Studies',
      academicLevel: String(academicLevel ?? '').trim() || 'Scholar',
      professionalRole: String(professionalRole ?? '').trim() || 'Student',
      skills: ['Research', 'Critical Writing'],
      careerInterests: ['Academia', 'Policy'],
      researchInterests: ['Interdisciplinary Studies'],
      achievements: [],
      website: '',
      verified: false, // Self-declared institution never auto-receives verified badge
      role: 'member',
      status: 'active',
      isOnline: true,
      privacy: {
        profileVisibility: 'public',
        showInstitution: true,
        showOnlineStatus: true,
        allowMessagesFrom: 'everyone',
      },
      studyHoursThisWeek: 0,
      studyStreakDays: 1,
      createdAt: new Date().toISOString(),
    };

    db.users.push(newUser);
    await saveDb();
    broadcastSync('user_registered', { userId: newUser.id });
    res.status(201).json({ user: newUser });
  });

  app.patch('/api/users/:id', async (req, res) => {
    const actor = getRequestUser(req);
    const target = db.users.find((u) => u.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found.' });
    if (!actor || (actor.id !== target.id && actor.role !== 'admin')) {
      return res.status(403).json({ error: 'Not authorized to edit this profile.' });
    }

    const body = req.body ?? {};
    // Prevent non-admins from escalating role, verified status, or account status
    const allowedFields: (keyof UserProfile)[] = [
      'displayName',
      'bio',
      'country',
      'institutionId',
      'institutionName',
      'institutionType',
      'faculty',
      'academicLevel',
      'professionalRole',
      'skills',
      'careerInterests',
      'researchInterests',
      'achievements',
      'website',
      'avatarUrl',
      'coverUrl',
      'privacy',
    ];
    for (const key of allowedFields) {
      if (body[key] !== undefined) {
        (target as unknown as Record<string, unknown>)[key] = body[key];
      }
    }
    if (body.username && typeof body.username === 'string') {
      const clean = body.username.trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '');
      if (
        clean.length >= 3 &&
        !db.users.some((u) => u.id !== target.id && u.username.toLowerCase() === clean)
      ) {
        target.username = clean;
      }
    }

    await saveDb();
    broadcastSync('state_updated', { scope: 'users' });
    res.json({ user: target });
  });

  // --- INSTITUTIONS ---
  app.post('/api/institutions', async (req, res) => {
    const actor = getRequestUser(req);
    const { name, shortName, country, type, website } = req.body ?? {};
    if (!name?.trim() || !country?.trim()) {
      return res.status(400).json({ error: 'Institution name and country are required.' });
    }
    const inst: Institution = {
      id: `inst-${Date.now()}`,
      name: String(name).trim(),
      shortName: String(shortName || name).trim().slice(0, 14),
      country: String(country).trim(),
      type: type || 'University',
      website: String(website ?? '').trim(),
      verified: false,
      status: 'pending',
      suggestedBy: actor?.id,
    };
    db.institutions.push(inst);
    await saveDb();
    broadcastSync('state_updated', { scope: 'institutions' });
    res.status(201).json({ institution: inst });
  });

  // --- POSTS, ARTICLES, REACTIONS, COMMENTS, BOOKMARKS ---
  app.post('/api/posts', async (req, res) => {
    const actor = getRequestUser(req);
    if (!actor || actor.status === 'suspended') {
      return res.status(403).json({ error: 'Account cannot publish content.' });
    }
    if (!checkRateLimit(`post:${actor.id}`, 25)) {
      return res.status(429).json({ error: 'Posting too quickly. Please wait a moment.' });
    }

    const {
      type = 'post',
      title,
      subtitle,
      body,
      coverImage,
      mediaUrls = [],
      documentAttachment,
      linkPreview,
      references,
      topicTags = [],
      category = 'Academic Discussion',
      groupId,
      audience = 'public',
      pollOptions,
      status = 'published',
    } = req.body ?? {};

    if (!body?.trim() && !title?.trim()) {
      return res.status(400).json({ error: 'Post content cannot be empty.' });
    }

    if (groupId) {
      const grp = db.groups.find((g) => g.id === groupId);
      if (!grp || !grp.memberIds.includes(actor.id)) {
        return res.status(403).json({ error: 'Join this group before posting to it.' });
      }
    }

    const post: Post = {
      id: `post-${Date.now()}`,
      authorId: actor.id,
      type,
      title: title?.trim() || undefined,
      subtitle: subtitle?.trim() || undefined,
      body: String(body ?? '').trim(),
      coverImage: coverImage || undefined,
      mediaUrls: Array.isArray(mediaUrls) ? mediaUrls.slice(0, 6) : [],
      documentAttachment: documentAttachment || undefined,
      linkPreview: linkPreview || undefined,
      references: references?.trim() || undefined,
      topicTags: Array.isArray(topicTags) ? topicTags : [],
      category: String(category),
      groupId: groupId || undefined,
      audience: groupId ? 'group' : audience,
      pollOptions: Array.isArray(pollOptions)
        ? pollOptions
            .filter((o: string) => String(o).trim())
            .map((o: string, idx: number) => ({
              id: `opt-${Date.now()}-${idx}`,
              text: String(o).trim(),
              voterIds: [],
            }))
        : undefined,
      status: status === 'draft' ? 'draft' : 'published',
      reactionsByUser: {},
      repostUserIds: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    db.posts.unshift(post);
    await saveDb();
    broadcastSync('state_updated', { scope: 'posts' });
    res.status(201).json({ post });
  });

  app.patch('/api/posts/:id', async (req, res) => {
    const actor = getRequestUser(req);
    const post = db.posts.find((p) => p.id === req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found.' });
    if (!actor || (post.authorId !== actor.id && actor.role !== 'admin' && actor.role !== 'moderator')) {
      return res.status(403).json({ error: 'Cannot edit another user’s post.' });
    }
    const { title, subtitle, body, audience, status, category, references, topicTags } = req.body ?? {};
    if (title !== undefined) post.title = title;
    if (subtitle !== undefined) post.subtitle = subtitle;
    if (body !== undefined) post.body = body;
    if (audience !== undefined) post.audience = audience;
    if (status !== undefined) post.status = status;
    if (category !== undefined) post.category = category;
    if (references !== undefined) post.references = references;
    if (Array.isArray(topicTags)) post.topicTags = topicTags;
    post.updatedAt = new Date().toISOString();

    await saveDb();
    broadcastSync('state_updated', { scope: 'posts' });
    res.json({ post });
  });

  app.delete('/api/posts/:id', async (req, res) => {
    const actor = getRequestUser(req);
    const post = db.posts.find((p) => p.id === req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found.' });
    if (!actor || (post.authorId !== actor.id && actor.role !== 'admin' && actor.role !== 'moderator')) {
      return res.status(403).json({ error: 'Cannot delete this post.' });
    }
    post.status = 'removed';
    await saveDb();
    broadcastSync('state_updated', { scope: 'posts' });
    res.json({ ok: true });
  });

  app.post('/api/posts/:id/react', async (req, res) => {
    const actor = getRequestUser(req);
    const post = db.posts.find((p) => p.id === req.params.id);
    if (!actor || !post) return res.status(404).json({ error: 'Not found.' });
    const kind: ReactionKind = req.body?.kind || 'like';
    if (post.reactionsByUser[actor.id] === kind) {
      delete post.reactionsByUser[actor.id];
    } else {
      post.reactionsByUser[actor.id] = kind;
      pushNotification(
        post.authorId,
        'reaction',
        `${actor.displayName} reacted (${kind}) to your post.`,
        actor.id,
        post.id
      );
    }
    await saveDb();
    broadcastSync('state_updated', { scope: 'posts' });
    res.json({ post });
  });

  app.post('/api/posts/:id/repost', async (req, res) => {
    const actor = getRequestUser(req);
    const post = db.posts.find((p) => p.id === req.params.id);
    if (!actor || !post) return res.status(404).json({ error: 'Not found.' });
    if (post.repostUserIds.includes(actor.id)) {
      post.repostUserIds = post.repostUserIds.filter((id) => id !== actor.id);
    } else {
      post.repostUserIds.push(actor.id);
      pushNotification(
        post.authorId,
        'repost',
        `${actor.displayName} reposted your publication.`,
        actor.id,
        post.id
      );
    }
    await saveDb();
    broadcastSync('state_updated', { scope: 'posts' });
    res.json({ post });
  });

  app.post('/api/posts/:id/bookmark', async (req, res) => {
    const actor = getRequestUser(req);
    const post = db.posts.find((p) => p.id === req.params.id);
    if (!actor || !post) return res.status(404).json({ error: 'Not found.' });
    const exists = db.bookmarks.findIndex((b) => b.userId === actor.id && b.postId === post.id);
    if (exists >= 0) {
      db.bookmarks.splice(exists, 1);
    } else {
      db.bookmarks.unshift({
        userId: actor.id,
        postId: post.id,
        createdAt: new Date().toISOString(),
      });
    }
    await saveDb();
    broadcastSync('state_updated', { scope: 'bookmarks' });
    res.json({ bookmarked: exists < 0 });
  });

  app.post('/api/posts/:id/vote', async (req, res) => {
    const actor = getRequestUser(req);
    const post = db.posts.find((p) => p.id === req.params.id);
    if (!actor || !post || !post.pollOptions) return res.status(404).json({ error: 'Poll not found.' });
    const { optionId } = req.body ?? {};
    for (const opt of post.pollOptions) {
      opt.voterIds = opt.voterIds.filter((id) => id !== actor.id);
      if (opt.id === optionId) {
        opt.voterIds.push(actor.id);
      }
    }
    await saveDb();
    broadcastSync('state_updated', { scope: 'posts' });
    res.json({ post });
  });

  app.post('/api/posts/:id/comments', async (req, res) => {
    const actor = getRequestUser(req);
    const post = db.posts.find((p) => p.id === req.params.id);
    if (!actor || !post) return res.status(404).json({ error: 'Post not found.' });
    const { body, parentId } = req.body ?? {};
    if (!body?.trim()) return res.status(400).json({ error: 'Comment cannot be empty.' });

    const comment: Comment = {
      id: `com-${Date.now()}`,
      postId: post.id,
      parentId: parentId || undefined,
      authorId: actor.id,
      body: String(body).trim(),
      reactionsByUser: {},
      createdAt: new Date().toISOString(),
    };
    db.comments.push(comment);
    pushNotification(
      post.authorId,
      'comment',
      `${actor.displayName} commented on your post.`,
      actor.id,
      post.id
    );
    // Notify @mentioned usernames
    const mentions = String(body).match(/@([a-z0-9_.-]+)/gi) ?? [];
    for (const m of mentions) {
      const uname = m.slice(1).toLowerCase();
      const target = db.users.find((u) => u.username.toLowerCase() === uname);
      if (target) {
        pushNotification(
          target.id,
          'mention',
          `${actor.displayName} mentioned you in a discussion.`,
          actor.id,
          post.id
        );
      }
    }
    await saveDb();
    broadcastSync('state_updated', { scope: 'comments' });
    res.status(201).json({ comment });
  });

  app.delete('/api/comments/:id', async (req, res) => {
    const actor = getRequestUser(req);
    const com = db.comments.find((c) => c.id === req.params.id);
    if (!com) return res.status(404).json({ error: 'Comment not found.' });
    if (!actor || (com.authorId !== actor.id && actor.role !== 'admin' && actor.role !== 'moderator')) {
      return res.status(403).json({ error: 'Cannot delete this comment.' });
    }
    com.deleted = true;
    com.body = '[Comment removed]';
    await saveDb();
    broadcastSync('state_updated', { scope: 'comments' });
    res.json({ ok: true });
  });

  // --- SOCIAL GRAPH (FOLLOW, FRIEND, BLOCK) ---
  app.post('/api/social/follow', async (req, res) => {
    const actor = getRequestUser(req);
    const { targetUserId } = req.body ?? {};
    if (!actor || !targetUserId || actor.id === targetUserId) {
      return res.status(400).json({ error: 'Invalid follow target.' });
    }
    if (isBlockedBetween(db.blocks, actor.id, targetUserId)) {
      return res.status(403).json({ error: 'Blocked users cannot follow each other.' });
    }
    const idx = db.follows.findIndex(
      (f) => f.followerId === actor.id && f.followingId === targetUserId
    );
    if (idx >= 0) {
      db.follows.splice(idx, 1);
    } else {
      db.follows.push({
        followerId: actor.id,
        followingId: targetUserId,
        createdAt: new Date().toISOString(),
      });
      pushNotification(
        targetUserId,
        'follow',
        `${actor.displayName} started following you.`,
        actor.id,
        actor.id
      );
    }
    await saveDb();
    broadcastSync('state_updated', { scope: 'social' });
    res.json({ following: idx < 0 });
  });

  app.post('/api/social/friend-request', async (req, res) => {
    const actor = getRequestUser(req);
    const { targetUserId, action = 'send' } = req.body ?? {};
    if (!actor) return res.status(401).json({ error: 'User required.' });

    if (action === 'cancel') {
      db.friendRequests = db.friendRequests.filter(
        (r) => !(r.fromUserId === actor.id && r.toUserId === targetUserId && r.status === 'pending')
      );
      await saveDb();
      broadcastSync('state_updated', { scope: 'social' });
      return res.json({ ok: true });
    }

    const check = validateFriendRequestAction(
      actor.id,
      targetUserId,
      db.friendships,
      db.friendRequests,
      db.blocks
    );
    if (!check.ok) {
      return res.status(400).json({ error: check.error });
    }

    const reqItem = {
      id: `fr-${Date.now()}`,
      fromUserId: actor.id,
      toUserId: targetUserId,
      status: 'pending' as const,
      createdAt: new Date().toISOString(),
    };
    db.friendRequests.unshift(reqItem);
    pushNotification(
      targetUserId,
      'friend_request',
      `${actor.displayName} sent you a friend request.`,
      actor.id,
      reqItem.id
    );
    await saveDb();
    broadcastSync('state_updated', { scope: 'social' });
    res.status(201).json({ request: reqItem });
  });

  app.post('/api/social/friend-respond', async (req, res) => {
    const actor = getRequestUser(req);
    const { requestId, decision } = req.body ?? {};
    const fr = db.friendRequests.find((r) => r.id === requestId);
    if (!actor || !fr || fr.toUserId !== actor.id || fr.status !== 'pending') {
      return res.status(404).json({ error: 'Pending friend request not found.' });
    }
    if (decision === 'accept') {
      fr.status = 'accepted';
      if (!areFriends(db.friendships, fr.fromUserId, fr.toUserId)) {
        db.friendships.push({
          id: `fs-${Date.now()}`,
          userA: fr.fromUserId,
          userB: fr.toUserId,
          createdAt: new Date().toISOString(),
        });
      }
      pushNotification(
        fr.fromUserId,
        'friend_accept',
        `${actor.displayName} accepted your friend request.`,
        actor.id,
        actor.id
      );
    } else {
      fr.status = 'rejected';
    }
    await saveDb();
    broadcastSync('state_updated', { scope: 'social' });
    res.json({ request: fr });
  });

  app.post('/api/social/unfriend', async (req, res) => {
    const actor = getRequestUser(req);
    const { targetUserId } = req.body ?? {};
    if (!actor) return res.status(401).json({ error: 'Unauthorized.' });
    db.friendships = db.friendships.filter(
      (f) =>
        !(
          (f.userA === actor.id && f.userB === targetUserId) ||
          (f.userA === targetUserId && f.userB === actor.id)
        )
    );
    await saveDb();
    broadcastSync('state_updated', { scope: 'social' });
    res.json({ ok: true });
  });

  app.post('/api/social/block', async (req, res) => {
    const actor = getRequestUser(req);
    const { targetUserId } = req.body ?? {};
    if (!actor || !targetUserId || actor.id === targetUserId) {
      return res.status(400).json({ error: 'Invalid block target.' });
    }
    const idx = db.blocks.findIndex(
      (b) => b.blockerId === actor.id && b.blockedId === targetUserId
    );
    if (idx >= 0) {
      db.blocks.splice(idx, 1);
    } else {
      db.blocks.push({
        blockerId: actor.id,
        blockedId: targetUserId,
        createdAt: new Date().toISOString(),
      });
      // Sever follows & friendships on block
      db.follows = db.follows.filter(
        (f) =>
          !(
            (f.followerId === actor.id && f.followingId === targetUserId) ||
            (f.followerId === targetUserId && f.followingId === actor.id)
          )
      );
      db.friendships = db.friendships.filter(
        (f) =>
          !(
            (f.userA === actor.id && f.userB === targetUserId) ||
            (f.userA === targetUserId && f.userB === actor.id)
          )
      );
      db.friendRequests = db.friendRequests.filter(
        (r) =>
          !(
            (r.fromUserId === actor.id && r.toUserId === targetUserId) ||
            (r.fromUserId === targetUserId && r.toUserId === actor.id)
          )
      );
    }
    await saveDb();
    broadcastSync('state_updated', { scope: 'social' });
    res.json({ blocked: idx < 0 });
  });

  // --- MESSAGING (STRICT SERVER MEMBERSHIP CHECK) ---
  app.get('/api/conversations/:id', async (req, res) => {
    const actor = getRequestUser(req);
    const conv = db.conversations.find((c) => c.id === req.params.id);
    if (!conv) return res.status(404).json({ error: 'Conversation not found.' });
    if (!actor || !canAccessConversation(actor.id, conv, db.blocks)) {
      return res.status(403).json({ error: 'Forbidden: you are not a participant of this conversation.' });
    }
    const messages = db.messages.filter((m) => m.conversationId === conv.id);
    res.json({ conversation: conv, messages });
  });

  app.post('/api/conversations', async (req, res) => {
    const actor = getRequestUser(req);
    const { recipientId, participantIds, title, isGroup } = req.body ?? {};
    if (!actor) return res.status(401).json({ error: 'Unauthorized.' });

    if (!isGroup && recipientId) {
      const target = db.users.find((u) => u.id === recipientId);
      if (!target) return res.status(404).json({ error: 'Recipient not found.' });
      const check = canSendMessage(actor.id, target, db.friendships, db.follows, db.blocks);
      if (!check.allowed) {
        return res.status(403).json({ error: check.reason });
      }
      const existing = db.conversations.find(
        (c) =>
          !c.isGroup &&
          c.participantIds.length === 2 &&
          c.participantIds.includes(actor.id) &&
          c.participantIds.includes(recipientId)
      );
      if (existing) return res.json({ conversation: existing });
      const conv: Conversation = {
        id: `conv-${Date.now()}`,
        isGroup: false,
        participantIds: [actor.id, recipientId],
        mutedBy: [],
        updatedAt: new Date().toISOString(),
      };
      db.conversations.unshift(conv);
      await saveDb();
      broadcastSync('state_updated', { scope: 'messages' });
      return res.status(201).json({ conversation: conv });
    }

    const members = Array.from(new Set([actor.id, ...(Array.isArray(participantIds) ? participantIds : [])]));
    const conv: Conversation = {
      id: `conv-${Date.now()}`,
      isGroup: true,
      title: String(title || 'Study Group Chat').trim(),
      participantIds: members,
      mutedBy: [],
      updatedAt: new Date().toISOString(),
    };
    db.conversations.unshift(conv);
    await saveDb();
    broadcastSync('state_updated', { scope: 'messages' });
    res.status(201).json({ conversation: conv });
  });

  app.post('/api/conversations/:id/messages', async (req, res) => {
    const actor = getRequestUser(req);
    const conv = db.conversations.find((c) => c.id === req.params.id);
    if (!conv) return res.status(404).json({ error: 'Conversation not found.' });
    if (!actor || !canAccessConversation(actor.id, conv, db.blocks)) {
      return res.status(403).json({ error: 'Forbidden: non-members cannot send messages here.' });
    }
    const { body, replyToId, attachment } = req.body ?? {};
    if (!body?.trim() && !attachment) {
      return res.status(400).json({ error: 'Message cannot be empty.' });
    }
    const msg: Message = {
      id: `msg-${Date.now()}`,
      conversationId: conv.id,
      senderId: actor.id,
      body: String(body ?? '').trim(),
      replyToId: replyToId || undefined,
      attachment: attachment || undefined,
      reactionsByUser: {},
      readBy: [actor.id],
      createdAt: new Date().toISOString(),
    };
    db.messages.push(msg);
    conv.updatedAt = msg.createdAt;
    for (const pid of conv.participantIds) {
      if (pid !== actor.id && !conv.mutedBy.includes(pid)) {
        pushNotification(
          pid,
          'message',
          `${actor.displayName} sent a message${conv.isGroup ? ` in ${conv.title}` : ''}.`,
          actor.id,
          conv.id
        );
      }
    }
    await saveDb();
    broadcastSync('state_updated', { scope: 'messages' });
    res.status(201).json({ message: msg });
  });

  app.patch('/api/messages/:id', async (req, res) => {
    const actor = getRequestUser(req);
    const msg = db.messages.find((m) => m.id === req.params.id);
    if (!actor || !msg) return res.status(404).json({ error: 'Message not found.' });
    const { body, deleted, reaction } = req.body ?? {};
    if (reaction !== undefined) {
      if (msg.reactionsByUser[actor.id] === reaction) delete msg.reactionsByUser[actor.id];
      else msg.reactionsByUser[actor.id] = reaction;
      await saveDb();
      broadcastSync('state_updated', { scope: 'messages' });
      return res.json({ message: msg });
    }
    if (msg.senderId !== actor.id) {
      return res.status(403).json({ error: 'Only the sender can edit or delete their message.' });
    }
    if (deleted) {
      msg.deleted = true;
      msg.body = '[Message deleted]';
    } else if (body !== undefined) {
      msg.body = String(body).trim();
      msg.editedAt = new Date().toISOString();
    }
    await saveDb();
    broadcastSync('state_updated', { scope: 'messages' });
    res.json({ message: msg });
  });

  app.post('/api/conversations/:id/read', async (req, res) => {
    const actor = getRequestUser(req);
    const conv = db.conversations.find((c) => c.id === req.params.id);
    if (!actor || !conv || !canAccessConversation(actor.id, conv, db.blocks)) {
      return res.status(403).json({ error: 'Forbidden.' });
    }
    for (const m of db.messages) {
      if (m.conversationId === conv.id && !m.readBy.includes(actor.id)) {
        m.readBy.push(actor.id);
      }
    }
    await saveDb();
    res.json({ ok: true });
  });

  app.post('/api/conversations/:id/mute', async (req, res) => {
    const actor = getRequestUser(req);
    const conv = db.conversations.find((c) => c.id === req.params.id);
    if (!actor || !conv || !canAccessConversation(actor.id, conv, db.blocks)) {
      return res.status(403).json({ error: 'Forbidden.' });
    }
    if (conv.mutedBy.includes(actor.id)) {
      conv.mutedBy = conv.mutedBy.filter((id) => id !== actor.id);
    } else {
      conv.mutedBy.push(actor.id);
    }
    await saveDb();
    broadcastSync('state_updated', { scope: 'messages' });
    res.json({ muted: conv.mutedBy.includes(actor.id) });
  });

  // --- GROUPS & EVENTS ---
  app.post('/api/groups', async (req, res) => {
    const actor = getRequestUser(req);
    const { name, description, category, visibility = 'public', institutionSpan, rules } = req.body ?? {};
    if (!actor || !name?.trim()) return res.status(400).json({ error: 'Group name required.' });
    const grp: Group = {
      id: `grp-${Date.now()}`,
      name: String(name).trim(),
      description: String(description ?? '').trim() || 'Academic study and research community.',
      category: String(category || 'Study Group'),
      visibility: visibility === 'private' ? 'private' : 'public',
      discoverable: true,
      rules: Array.isArray(rules) && rules.length ? rules : ['Cite sources and engage constructively.'],
      institutionSpan: String(institutionSpan || actor.institutionName || 'Cross-University'),
      memberIds: [actor.id],
      pendingIds: [],
      adminIds: [actor.id],
      accentTone: '#F97316',
      createdAt: new Date().toISOString(),
    };
    db.groups.unshift(grp);
    await saveDb();
    broadcastSync('state_updated', { scope: 'groups' });
    res.status(201).json({ group: grp });
  });

  app.post('/api/groups/:id/join', async (req, res) => {
    const actor = getRequestUser(req);
    const grp = db.groups.find((g) => g.id === req.params.id);
    if (!actor || !grp) return res.status(404).json({ error: 'Group not found.' });
    if (grp.memberIds.includes(actor.id)) {
      return res.json({ group: grp, status: 'member' });
    }
    if (grp.visibility === 'private') {
      if (!grp.pendingIds.includes(actor.id)) grp.pendingIds.push(actor.id);
      await saveDb();
      broadcastSync('state_updated', { scope: 'groups' });
      return res.json({ group: grp, status: 'pending' });
    }
    grp.memberIds.push(actor.id);
    await saveDb();
    broadcastSync('state_updated', { scope: 'groups' });
    res.json({ group: grp, status: 'member' });
  });

  app.post('/api/groups/:id/leave', async (req, res) => {
    const actor = getRequestUser(req);
    const grp = db.groups.find((g) => g.id === req.params.id);
    if (!actor || !grp) return res.status(404).json({ error: 'Group not found.' });
    grp.memberIds = grp.memberIds.filter((id) => id !== actor.id);
    grp.pendingIds = grp.pendingIds.filter((id) => id !== actor.id);
    await saveDb();
    broadcastSync('state_updated', { scope: 'groups' });
    res.json({ group: grp });
  });

  app.post('/api/events', async (req, res) => {
    const actor = getRequestUser(req);
    const { title, description, dateTime, timezone, format, venueOrLink, groupId } = req.body ?? {};
    if (!actor || !title?.trim() || !dateTime) {
      return res.status(400).json({ error: 'Title and date/time are required.' });
    }
    const ev: EventItem = {
      id: `ev-${Date.now()}`,
      title: String(title).trim(),
      description: String(description ?? '').trim(),
      dateTime,
      timezone: timezone || 'WAT (UTC+1)',
      format: format || 'Online',
      venueOrLink: String(venueOrLink ?? '').trim() || 'TBA',
      organizerId: actor.id,
      groupId: groupId || undefined,
      visibility: 'public',
      attendingIds: [actor.id],
      interestedIds: [],
      cancelled: false,
      createdAt: new Date().toISOString(),
    };
    db.events.unshift(ev);
    await saveDb();
    broadcastSync('state_updated', { scope: 'events' });
    res.status(201).json({ event: ev });
  });

  app.post('/api/events/:id/rsvp', async (req, res) => {
    const actor = getRequestUser(req);
    const ev = db.events.find((e) => e.id === req.params.id);
    if (!actor || !ev) return res.status(404).json({ error: 'Event not found.' });
    const mode = req.body?.mode || 'attending';
    ev.attendingIds = ev.attendingIds.filter((id) => id !== actor.id);
    ev.interestedIds = ev.interestedIds.filter((id) => id !== actor.id);
    if (mode === 'attending') ev.attendingIds.push(actor.id);
    else if (mode === 'interested') ev.interestedIds.push(actor.id);
    await saveDb();
    broadcastSync('state_updated', { scope: 'events' });
    res.json({ event: ev });
  });

  // --- NOTIFICATIONS ---
  app.post('/api/notifications/read-all', async (req, res) => {
    const actor = getRequestUser(req);
    if (!actor) return res.status(401).json({ error: 'Unauthorized.' });
    for (const n of db.notifications) {
      if (n.userId === actor.id) n.read = true;
    }
    await saveDb();
    broadcastSync('state_updated', { scope: 'notifications' });
    res.json({ ok: true });
  });

  app.post('/api/notifications/:id/read', async (req, res) => {
    const actor = getRequestUser(req);
    const n = db.notifications.find((item) => item.id === req.params.id);
    if (!actor || !n || n.userId !== actor.id) return res.status(404).json({ error: 'Not found.' });
    n.read = true;
    await saveDb();
    res.json({ notification: n });
  });

  // --- EXAMS ---
  app.post('/api/exams', async (req, res) => {
    const actor = getExplicitExamUser(req);
    if (!actor) return res.status(401).json({ error: 'Unauthorized.' });
    const {
      title,
      courseId,
      sourceIds = [],
      format = 'Problem question',
      durationMinutes = 120,
      questionCount = 3,
      difficulty = 'Moderate',
      markingOption = 'Fire Counsel marking guide',
    } = req.body ?? {};
    if (typeof courseId !== 'string' || !courseId.trim()) return res.status(400).json({ error: 'A valid course is required.' });
    const course = db.courses.find((item) => item.id === courseId);
    if (!course) return res.status(404).json({ error: 'Course not found.' });
    if (!Array.isArray(sourceIds) || sourceIds.length > 50 || sourceIds.some((id: unknown) => typeof id !== 'string') || new Set(sourceIds).size !== sourceIds.length) {
      return res.status(400).json({ error: 'Choose up to 50 unique study source IDs.' });
    }
    const validFormats = ['Essay', 'Problem question', 'Mixed'];
    const validDifficulties = ['Foundational', 'Moderate', 'Rigorous'];
    const validMarkingOptions = ['Fire Counsel marking guide', 'Upload my marking scheme', 'Combined'];
    if (!validFormats.includes(format) || !validDifficulties.includes(difficulty) || !validMarkingOptions.includes(markingOption)) {
      return res.status(400).json({ error: 'Exam format, difficulty, or marking option is invalid.' });
    }
    const requestedSourceIds = new Set(sourceIds as string[]);
    const selectedSources = db.sources.filter((source) =>
      source.courseId === course.id && (!requestedSourceIds.size || requestedSourceIds.has(source.id))
    );
    if (!selectedSources.length || selectedSources.length !== requestedSourceIds.size && requestedSourceIds.size > 0) {
      return res.status(400).json({ error: 'Choose at least one study source belonging to this course.' });
    }
    const countValue = Number(questionCount);
    if (!Number.isInteger(countValue) || countValue < 1 || countValue > 5) {
      return res.status(400).json({ error: 'Question count must be between 1 and 5.' });
    }
    const durationValue = Number(durationMinutes);
    if (!Number.isInteger(durationValue) || durationValue < 5 || durationValue > 360) {
      return res.status(400).json({ error: 'Exam duration must be between 5 and 360 minutes.' });
    }
    const count = countValue;
    const duration = durationValue;
    const baseMarks = Math.floor(100 / count);

    const questions: ExamQuestion[] = Array.from({ length: count }).map((_, idx) => {
      const src = selectedSources[idx % Math.max(1, selectedSources.length)];
      const marks = idx === count - 1 ? 100 - baseMarks * (count - 1) : baseMarks;
      const prompt = src
        ? format === 'Essay'
          ? `Critically evaluate the core doctrines in ${src.title} (${src.citation}), assessing their contemporary application in ${course.title}.`
          : `Problem Question ${idx + 1}: Applying ${src.title} (${src.citation}) and related principles in ${course.title}, advise the parties on their rights, liabilities, and remedies.`
        : `Analyze the foundational doctrines of ${course.title} with reference to leading authorities.`;

      return {
        id: `eq-${crypto.randomUUID()}`,
        prompt,
        marks,
        sourceIds: src ? [src.id] : [],
        expectedConcepts: src?.keywords ?? ['authority', 'principle', 'application'],
        modelAnswer: src
          ? `${src.summary} Key principles: ${src.content}`
          : 'Identify legal issues, state the governing rule and authorities, apply rigorously to facts, and conclude.',
      };
    });

    const examStartedAt = new Date().toISOString();
    const exam: ExamRecord = {
      id: `exam-${crypto.randomUUID()}`,
      userId: actor.id,
      title: String(typeof title === 'string' && title.trim() ? title : `${course.title} — Practice Exam`).trim().slice(0, 120),
      courseId: course.id,
      courseName: course.title,
      sourceIds: selectedSources.map((s) => s.id),
      format,
      durationMinutes: duration,
      questionCount: count,
      difficulty,
      markingOption,
      status: 'in_progress',
      scheduledDate: examStartedAt,
      questions,
      answers: {},
      startedAt: examStartedAt,
      createdAt: examStartedAt,
    };
    db.exams.unshift(exam);
    await saveDb();
    broadcastSync('state_updated', { scope: 'exams' });
    res.status(201).json({ exam });
  });

  app.post('/api/exams/:id/submit', async (req, res) => {
    const actor = getExplicitExamUser(req);
    const exam = db.exams.find((e) => e.id === req.params.id);
    if (!actor || !exam || exam.userId !== actor.id) return res.status(404).json({ error: 'Exam not found.' });
    if (!checkRateLimit(`exam-submit:${actor.id}`, 10)) return res.status(429).json({ error: 'Too many submissions. Please try again shortly.' });
    const incoming = req.body?.answers ?? {};
    const aiProcessingConsented = req.body?.allowAiProcessing === true;
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return res.status(400).json({ error: 'Answers must be an object keyed by question ID.' });
    const questionIds = new Set(exam.questions.map((question) => question.id));
    if (Object.keys(incoming).some((questionId) => !questionIds.has(questionId))) {
      return res.status(400).json({ error: 'Submission contains an unknown question ID.' });
    }
    const answers: Record<string, string> = {};
    for (const question of exam.questions) {
      const value = incoming[question.id];
      if (value !== undefined && typeof value !== 'string') return res.status(400).json({ error: 'Each answer must be text.' });
      if (typeof value === 'string' && value.length > 100_000) return res.status(413).json({ error: 'Each answer is limited to 100,000 characters.' });
      if (typeof value === 'string') answers[question.id] = value;
    }
    const documentIds = db.examDocuments
      .filter((document) => document.examId === exam.id && document.ownerId === actor.id)
      .map((document) => document.id);
    const canonical = JSON.stringify({ examId: exam.id, studentId: actor.id, answers, documentIds, aiProcessingConsented });
    const submissionHash = crypto.createHash('sha256').update(canonical).digest('hex');
    const existingJob = db.examMarkingJobs.find((item) => item.id === exam.markingJobId && item.studentId === actor.id);
    if (existingJob) {
      if (existingJob.submissionHash && existingJob.submissionHash !== submissionHash) {
        return res.status(409).json({ error: 'This examination has already been submitted. The saved submission cannot be replaced.' });
      }
      return res.status(202).json({
        exam,
        job: existingJob,
        report: studentFacingMarkingReport(db.examMarkingReports.find((report) => report.jobId === existingJob.id)),
        idempotentReplay: true,
      });
    }
    if (exam.status !== 'in_progress') return res.status(409).json({ error: 'This examination is not accepting a new submission.' });
    if (markingQueue.length + activeMarkingJobIds.size >= MAX_QUEUED_MARKING_JOBS) {
      return res.status(503).json({ error: 'Exam marking is at capacity. Your exam remains open; please retry submission shortly.' });
    }
    const requestedKey = String(req.get('Idempotency-Key') ?? req.body?.idempotencyKey ?? '').trim().slice(0, 160);
    const idempotencyKey = requestedKey || submissionHash;
    const duplicate = db.examMarkingJobs.find((item) => item.examId === exam.id && item.studentId === actor.id && item.idempotencyKey === idempotencyKey);
    if (duplicate) return res.status(202).json({ exam, job: duplicate, report: studentFacingMarkingReport(db.examMarkingReports.find((report) => report.jobId === duplicate.id)), idempotentReplay: true });

    exam.answers = answers;
    exam.status = 'completed';
    exam.result = undefined;
    const now = new Date().toISOString();
    exam.submittedAt = now;
    exam.aiProcessingConsented = aiProcessingConsented;
    exam.aiProcessingConsentAt = aiProcessingConsented ? now : undefined;
    const rubricFingerprint = exam.questions.every((question) => question.rubricCriteria?.length)
      ? computeExamRubricFingerprint(exam)
      : undefined;
    const job: ExamMarkingJob = {
      id: `exam-job-${crypto.randomUUID()}`,
      examId: exam.id,
      studentId: actor.id,
      submissionId: `exam-submission-${crypto.randomUUID()}`,
      idempotencyKey,
      aiProcessingConsented,
      authVerifiedAt: getVerifiedAuth(req) ? now : undefined,
      submissionHash,
      rubricFingerprint,
      documentIds,
      stage: 'SUBMITTED',
      completedStages: [],
      attempt: 1,
      createdAt: now,
      updatedAt: now,
    };
    exam.markingJobId = job.id;
    db.examMarkingJobs.unshift(job);
    const startedAtMs = Date.parse(exam.startedAt || exam.createdAt);
    const elapsedMs = Number.isFinite(startedAtMs) ? Math.max(0, Math.min(Date.now() - startedAtMs, exam.durationMinutes * 60_000)) : 0;
    actor.studyHoursThisWeek = Math.min(80, actor.studyHoursThisWeek + elapsedMs / 3_600_000);
    addAudit(actor.id, 'exam_marking_submitted', exam.id, `Marking job ${job.id} submitted (attempt ${job.attempt}).`);
    await saveDb();
    await updateMarkingStage(job, 'QUEUED');
    res.status(202).json({ exam, job, report: null });
    enqueueExamMarkingJob(job);
  });

  app.get('/api/exams/:id/marking', async (req, res) => {
    const actor = getExplicitExamUser(req);
    const exam = db.exams.find((item) => item.id === req.params.id);
    if (!actor || !exam || exam.userId !== actor.id) return res.status(404).json({ error: 'Exam not found.' });
    const job = db.examMarkingJobs.find((item) => item.id === exam.markingJobId && item.studentId === actor.id);
    if (!job) return res.status(404).json({ error: 'No marking job exists for this examination.' });
    const report = db.examMarkingReports.find((item) => item.jobId === job.id) ?? null;
    const documents = db.examDocuments
      .filter((document) => document.examId === exam.id && document.ownerId === actor.id)
      .map((document) => ({
        id: document.id,
        kind: document.kind,
        fileName: document.fileName,
        byteSize: document.byteSize,
        createdAt: document.createdAt,
        pageCount: document.extraction?.pageCount ?? 0,
        warnings: document.extraction?.warnings ?? [],
      }));
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ job, report: studentFacingMarkingReport(report), exam, documents });
  });

  app.post('/api/exams/:id/marking/retry', async (req, res) => {
    const actor = getExplicitExamUser(req);
    const exam = db.exams.find((item) => item.id === req.params.id);
    if (!actor || !exam || exam.userId !== actor.id) return res.status(404).json({ error: 'Exam not found.' });
    const job = db.examMarkingJobs.find((item) => item.id === exam.markingJobId && item.studentId === actor.id);
    if (!job || job.stage !== 'FAILED') return res.status(409).json({ error: 'Only failed marking jobs can be retried.' });
    if (markingQueue.length + activeMarkingJobIds.size >= MAX_QUEUED_MARKING_JOBS) {
      return res.status(503).json({ error: 'Exam marking is at capacity. Please retry shortly.' });
    }
    job.attempt += 1;
    job.error = undefined;
    job.reviewReason = undefined;
    job.idempotencyKey = `${job.idempotencyKey}:retry:${job.attempt}`;
    await updateMarkingStage(job, 'QUEUED');
    res.status(202).json({ exam, job });
    enqueueExamMarkingJob(job);
  });

  app.post('/api/exams/:id/marking/manual-review', async (req, res) => {
    const actor = getExplicitExamUser(req);
    const exam = db.exams.find((item) => item.id === req.params.id);
    if (!actor || !exam || exam.userId !== actor.id) return res.status(404).json({ error: 'Exam not found.' });
    const job = db.examMarkingJobs.find((item) => item.id === exam.markingJobId && item.studentId === actor.id);
    if (!job || job.stage !== 'FAILED') return res.status(409).json({ error: 'Only failed marking jobs can be sent for manual review.' });
    job.error = undefined;
    const reviewReason = 'The automated examiner could not complete this attempt. Your saved submission has been retained and is flagged for manual examiner review.';
    const report = createMarkingReport(job, exam, { status: 'NEEDS_MANUAL_REVIEW', reviewReason });
    exam.status = 'completed';
    addAudit(actor.id, 'exam_manual_review_requested', exam.id, `Manual review requested for submission ${job.submissionId}.`);
    await updateMarkingStage(job, 'NEEDS_MANUAL_REVIEW', { reviewReason });
    res.status(200).json({ exam, job, report: studentFacingMarkingReport(report) });
  });

  app.post('/api/exams/:id/documents', async (req, res) => {
    const actor = getExplicitExamUser(req);
    const exam = db.exams.find((item) => item.id === req.params.id);
    if (!actor || !exam || exam.userId !== actor.id) return res.status(404).json({ error: 'Exam not found.' });
    if (!checkRateLimit(`exam-document:${actor.id}`, 8)) return res.status(429).json({ error: 'Document upload limit reached. Try again later.' });
    const { fileName, mimeType, data, kind } = req.body ?? {};
    if (!['submission', 'rubric', 'reference'].includes(kind)) return res.status(400).json({ error: 'Document type must be submission, rubric, or reference.' });
    if (typeof fileName !== 'string' || typeof data !== 'string' || data.length > 21 * 1024 * 1024 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(data)) {
      return res.status(400).json({ error: 'A valid base64 document is required.' });
    }
    const ext = path.extname(fileName).toLowerCase();
    if (!['.pdf', '.jpg', '.jpeg', '.png', '.docx'].includes(ext)) return res.status(415).json({ error: 'Supported formats are PDF, JPG, JPEG, PNG, and DOCX.' });
    const bytes = Buffer.from(data, 'base64');
    if (!bytes.length || bytes.length > 15 * 1024 * 1024 || bytes.toString('base64') !== data) {
      return res.status(413).json({ error: 'Document must be valid and between 1 byte and 15 MB.' });
    }
    const isPdf = ext === '.pdf' && bytes.subarray(0, 5).toString('ascii') === '%PDF-';
    const isJpeg = ['.jpg', '.jpeg'].includes(ext) && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    const isPng = ext === '.png' && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const isDocx = ext === '.docx' && bytes[0] === 0x50 && bytes[1] === 0x4b;
    if (!(isPdf || isJpeg || isPng || isDocx)) return res.status(415).json({ error: 'The file content does not match its supported extension.' });
    if (kind === 'submission' && exam.markingJobId) return res.status(409).json({ error: 'An answer script cannot be changed after this examination is submitted.' });
    if (kind === 'submission' && db.examDocuments.some((document) => document.examId === exam.id && document.ownerId === actor.id && document.kind === 'submission')) {
      return res.status(409).json({ error: 'Only one answer-script file can be attached to an examination.' });
    }
    if (kind === 'rubric' && db.examDocuments.some((document) => document.examId === exam.id && document.ownerId === actor.id && document.kind === 'rubric')) {
      return res.status(409).json({ error: 'Only one marking-scheme version can be attached to an examination.' });
    }
    if (db.examDocuments.filter((document) => document.examId === exam.id).length >= 12) return res.status(413).json({ error: 'This examination has reached its document limit.' });

    const id = `exam-doc-${crypto.randomUUID()}`;
    const storedPath = path.join(EXAM_DOCUMENT_DIR, `${id}${ext}`);
    const mimeByExtension: Record<string, string> = {
      '.pdf': 'application/pdf',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
    try {
      const uploaded = await withDocumentExtractionPermit(async () => {
        if (kind === 'submission' && exam.markingJobId) {
          return { status: 409, body: { error: 'An answer script cannot be changed after this examination is submitted.' } };
        }
        if (kind === 'submission' && db.examDocuments.some((document) => document.examId === exam.id && document.ownerId === actor.id && document.kind === 'submission')) {
          return { status: 409, body: { error: 'Only one answer-script file can be attached to an examination.' } };
        }
        if (kind === 'rubric' && db.examDocuments.some((document) => document.examId === exam.id && document.ownerId === actor.id && document.kind === 'rubric')) {
          return { status: 409, body: { error: 'Only one marking-scheme version can be attached to an examination.' } };
        }
        if (db.examDocuments.filter((document) => document.examId === exam.id).length >= 12) {
          return { status: 413, body: { error: 'This examination has reached its document limit.' } };
        }
        await fs.promises.mkdir(EXAM_DOCUMENT_DIR, { recursive: true });
        await fs.promises.writeFile(storedPath, bytes, { flag: 'wx', mode: 0o600 });
        const scriptPath = path.join(__dirname, 'scripts', 'exammark_extract.py');
        const { stdout } = await execFileAsync(process.env.PYTHON_BIN || 'python3', [scriptPath, storedPath], {
          timeout: 120_000,
          maxBuffer: 12 * 1024 * 1024,
        });
        const extracted = JSON.parse(stdout) as {
          pageCount: number;
          text: string;
          containsOcr: boolean;
          warnings?: string[];
          pageResults?: { page: number; method: 'digital' | 'ocr' | 'mixed' | 'empty'; text: string; meanConfidence?: number; warnings?: string[] }[];
          handwritingRecognized: false;
        };
        if ((!extracted.text?.trim() || !extracted.pageCount) && kind !== 'submission') {
          await fs.promises.unlink(storedPath).catch(() => undefined);
          return { status: 422, body: { error: 'No readable printed text was extracted. The document was not retained.' } };
        }
        if (!extracted.pageCount || extracted.pageCount > 100 || !Array.isArray(extracted.pageResults) || extracted.pageResults.length !== extracted.pageCount) {
          throw new Error('Extraction returned invalid page metadata.');
        }
        const extractedText: NonNullable<ExamDocumentRecord['extraction']> = {
          pageCount: extracted.pageCount,
          text: (extracted.text ?? '').slice(0, 500_000),
          containsOcr: Boolean(extracted.containsOcr),
          handwritingRecognized: false,
          warnings: (extracted.warnings ?? []).slice(0, 100),
          pages: extracted.pageResults.map((page, index) => ({
            page: page.page,
            method: page.method,
            text: page.text.slice(0, 50_000),
            meanConfidence: Number.isFinite(page.meanConfidence) ? page.meanConfidence : 0,
            warnings: (page.warnings ?? []).slice(0, 10),
          })),
        };
        if (extractedText.pages?.some((page, index) => page.page !== index + 1 || !['digital', 'ocr', 'mixed', 'empty'].includes(page.method))) {
          throw new Error('Extraction returned invalid page sequence metadata.');
        }
        const document: ExamDocumentRecord = {
          id, examId: exam.id, ownerId: actor.id, kind,
          fileName: path.basename(fileName).replace(/[\\/\0]/g, '').slice(0, 180),
          storagePath: storedPath,
          mimeType: mimeByExtension[ext] ?? String(mimeType || 'application/octet-stream').slice(0, 100),
          byteSize: bytes.length,
          extraction: extractedText,
          createdAt: new Date().toISOString(),
        };
        db.examDocuments.unshift(document);
        addAudit(actor.id, 'exam_document_extracted', document.id, `Extracted ${document.kind} document (${extractedText.pageCount} pages; OCR: ${extractedText.containsOcr ? 'yes' : 'no'}).`);
        await saveDb();
        return { status: 201, body: { document: { ...document, storagePath: undefined } } };
      });
      res.status(uploaded.status).json(uploaded.body);
    } catch (error) {
      await fs.promises.unlink(storedPath).catch(() => undefined);
      const message = error instanceof Error ? error.message : '';
      if (message === 'DOCUMENT_EXTRACTION_CAPACITY') {
        return res.status(503).json({ error: 'Document extraction is at capacity. Please try again shortly.' });
      }
      res.status(message.includes('ENOENT') ? 503 : 422).json({ error: message.includes('ENOENT') ? 'The document extraction runtime is not installed on this server.' : 'Document extraction failed; the file was not retained.' });
    }
  });

  // --- EXAMINER REVIEW (verified examiner/admin role only in production) ---
  app.get('/api/examiner/reviews', async (req, res) => {
    const reviewer = requireExaminer(req, res);
    if (!reviewer) return;
    const requestedStatus = typeof req.query.status === 'string' ? req.query.status : '';
    if (requestedStatus && !['PROVISIONAL', 'NEEDS_MANUAL_REVIEW'].includes(requestedStatus)) {
      return res.status(400).json({ error: 'Status must be PROVISIONAL or NEEDS_MANUAL_REVIEW.' });
    }
    const reviews = db.examMarkingReports
      .filter((report) => report.status !== 'COMPLETED' && (!requestedStatus || report.status === requestedStatus))
      .map((report) => {
        const exam = db.exams.find((item) => item.id === report.examId);
        const job = db.examMarkingJobs.find((item) => item.id === report.jobId && item.examId === report.examId);
        if (!exam || !job) return undefined;
        return {
          examId: exam.id,
          reportId: report.id,
          jobId: job.id,
          submissionId: job.submissionId,
          studentId: exam.userId,
          studentName: db.users.find((user) => user.id === exam.userId)?.displayName ?? 'Fire Counsel student',
          title: exam.title,
          courseName: exam.courseName,
          submittedAt: exam.submittedAt ?? job.createdAt,
          stage: job.stage,
          attempt: job.attempt,
          status: report.status,
          reviewReason: report.reviewReason,
          generatedAt: report.generatedAt,
        };
      })
      .filter((review): review is NonNullable<typeof review> => Boolean(review));
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ reviews });
  });

  app.get('/api/examiner/reviews/:examId', async (req, res) => {
    const reviewer = requireExaminer(req, res);
    if (!reviewer) return;
    const exam = db.exams.find((item) => item.id === req.params.examId);
    const report = db.examMarkingReports.find((item) => item.examId === req.params.examId && item.status !== 'COMPLETED');
    const job = report && db.examMarkingJobs.find((item) => item.id === report.jobId && item.examId === req.params.examId);
    if (!exam || !report || !job) return res.status(404).json({ error: 'Open examiner review not found.' });
    const documents = db.examDocuments
      .filter((document) => document.examId === exam.id && document.ownerId === exam.userId)
      .map((document) => ({
        id: document.id,
        examId: document.examId,
        ownerId: document.ownerId,
        kind: document.kind,
        fileName: document.fileName,
        mimeType: document.mimeType,
        byteSize: document.byteSize,
        extraction: document.extraction,
        verification: document.verification,
        createdAt: document.createdAt,
      }));
    const sourceIds = new Set([
      ...exam.sourceIds,
      ...exam.questions.flatMap((question) => question.sourceIds),
      ...exam.questions.flatMap((question) => question.rubricCriteria?.flatMap((criterion) => criterion.sourceIds) ?? []),
    ]);
    const sources = db.sources.filter((source) => sourceIds.has(source.id));
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ exam, job, report, documents, sources });
  });

  app.get('/api/examiner/reviews/:examId/documents/:documentId', async (req, res) => {
    const reviewer = requireExaminer(req, res);
    if (!reviewer) return;
    const exam = db.exams.find((item) => item.id === req.params.examId);
    const report = db.examMarkingReports.find((item) => item.examId === req.params.examId && item.status !== 'COMPLETED');
    const document = db.examDocuments.find((item) => item.id === req.params.documentId && item.examId === req.params.examId && item.ownerId === exam?.userId);
    if (!exam || !report || !document) return res.status(404).json({ error: 'Examiner document not found.' });
    const documentRoot = path.resolve(EXAM_DOCUMENT_DIR);
    const storedName = path.basename(document.storagePath);
    const storedPath = path.resolve(documentRoot, storedName);
    if (!storedName || !storedPath.startsWith(`${documentRoot}${path.sep}`) || !fs.existsSync(storedPath)) {
      return res.status(404).json({ error: 'The retained original document is unavailable.' });
    }
    const downloadName = document.fileName.replace(/[\r\n"\\]/g, '_').slice(0, 180) || `exam-document-${document.id}`;
    res.setHeader('Cache-Control', 'private, no-store');
    return res.download(storedPath, downloadName, (error) => {
      if (error && !res.headersSent) res.status(404).json({ error: 'The retained original document is unavailable.' });
    });
  });

  app.post('/api/examiner/reviews/:examId/script-verification', async (req, res) => {
    const reviewer = requireExaminer(req, res);
    if (!reviewer) return;
    const exam = db.exams.find((item) => item.id === req.params.examId);
    const report = db.examMarkingReports.find((item) => item.examId === req.params.examId && item.status !== 'COMPLETED');
    const job = report && db.examMarkingJobs.find((item) => item.id === report.jobId && item.examId === req.params.examId);
    if (!exam || !report || !job) return res.status(404).json({ error: 'Open examiner review not found.' });
    const { documentId, confirmOriginalReviewed, mappings, notes } = req.body ?? {};
    if (confirmOriginalReviewed !== true || typeof documentId !== 'string' || !Array.isArray(mappings)) {
      return res.status(400).json({ error: 'Confirm the original was visually reviewed and provide page-to-question mappings.' });
    }
    if (notes !== undefined && (typeof notes !== 'string' || notes.length > 2000)) {
      return res.status(400).json({ error: 'Examiner notes must be text no longer than 2,000 characters.' });
    }
    const document = db.examDocuments.find((item) =>
      item.id === documentId && item.examId === exam.id && item.ownerId === exam.userId && item.kind === 'submission'
    );
    const pages = document?.extraction?.pages;
    if (!document || !pages?.length || pages.length !== document.extraction?.pageCount || mappings.length !== pages.length) {
      return res.status(409).json({ error: 'The uploaded answer script has no complete page extraction record to verify.' });
    }
    const pagesByNumber = new Map(pages.map((page) => [page.page, page]));
    const questionIds = new Set(exam.questions.map((question) => question.id));
    const mappedPages = new Map<number, { questionId: string; transcription: string }>();
    for (const rawMapping of mappings) {
      if (!isPlainRecord(rawMapping) || !Number.isInteger(rawMapping.page) || typeof rawMapping.questionId !== 'string' ||
        typeof rawMapping.transcription !== 'string' || !rawMapping.transcription.trim() || rawMapping.transcription.length > 50_000 ||
        mappedPages.has(rawMapping.page as number)) {
        return res.status(400).json({ error: 'Each script page needs one unique page number, question ID, and non-empty examiner-verified transcription.' });
      }
      const page = pagesByNumber.get(rawMapping.page as number);
      if (!page || !questionIds.has(rawMapping.questionId)) {
        return res.status(400).json({ error: 'A page number or question ID does not belong to this examination.' });
      }
      mappedPages.set(rawMapping.page as number, { questionId: rawMapping.questionId, transcription: rawMapping.transcription.trim() });
    }
    if (mappedPages.size !== pages.length || pages.some((page) => !mappedPages.has(page.page))) {
      return res.status(400).json({ error: 'Every extracted page must be mapped exactly once.' });
    }
    const textByQuestion = new Map<string, string[]>();
    for (const page of [...pages].sort((a, b) => a.page - b.page)) {
      const mapping = mappedPages.get(page.page);
      if (!mapping) continue;
      const chunks = textByQuestion.get(mapping.questionId) ?? [];
      chunks.push(mapping.transcription);
      textByQuestion.set(mapping.questionId, chunks);
    }
    const mergedAnswers = { ...exam.answers };
    for (const question of exam.questions) {
      const mappedText = textByQuestion.get(question.id)?.join('\n\n').trim();
      const existingText = mergedAnswers[question.id]?.trim();
      if (mappedText && existingText && normalizeAnswerText(mappedText) !== normalizeAnswerText(existingText)) {
        return res.status(409).json({ error: `The verified script conflicts with the saved typed answer for question ${question.id}. Keep this submission in manual review.` });
      }
      if (mappedText && !existingText) mergedAnswers[question.id] = mappedText;
      if (!mergedAnswers[question.id]?.trim()) {
        return res.status(409).json({ error: `The script does not contain verified answer text for question ${question.id}.` });
      }
    }
    const verifiedAt = new Date().toISOString();
    document.verification = {
      status: 'VERIFIED',
      verifiedBy: reviewer.id,
      verifiedAt,
      pageMappings: [...mappedPages.entries()].map(([page, mapping]) => ({
        page,
        questionId: mapping.questionId,
        sourceTextSha256: crypto.createHash('sha256').update(pagesByNumber.get(page)?.text ?? '').digest('hex'),
        transcription: mapping.transcription,
      })).sort((a, b) => a.page - b.page),
      notes: typeof notes === 'string' ? notes.trim().slice(0, 2000) || undefined : undefined,
    };
    exam.answers = mergedAnswers;
    report.answerWordCounts = Object.fromEntries(exam.questions.map((question) => [
      question.id,
      (exam.answers[question.id] ?? '').trim().split(/\\s+/).filter(Boolean).length,
    ]));
    addAudit(reviewer.id, 'exam_script_verified', exam.id, `Verified and mapped ${pages.length} answer-script page(s) for submission ${job.submissionId}.`);
    await saveDb();
    res.json({ examId: exam.id, documentId: document.id, verification: document.verification });
  });

  app.post('/api/examiner/reviews/:examId/approve', async (req, res) => {
    const reviewer = requireExaminer(req, res);
    if (!reviewer) return;
    const exam = db.exams.find((item) => item.id === req.params.examId);
    const report = db.examMarkingReports.find((item) => item.examId === req.params.examId && item.status !== 'COMPLETED');
    const job = report && db.examMarkingJobs.find((item) => item.id === report.jobId && item.examId === req.params.examId);
    if (!exam || !report || !job) return res.status(404).json({ error: 'Open examiner review not found.' });
    if (report.status !== 'PROVISIONAL' || !report.result?.provisional) {
      return res.status(409).json({ error: 'This review has no provisional AI result to approve. Submit a manually verified result instead.' });
    }
    const reviewNotes = req.body?.reviewNotes;
    if (reviewNotes !== undefined && (typeof reviewNotes !== 'string' || reviewNotes.length > 2000)) {
      return res.status(400).json({ error: 'Examiner notes must be text no longer than 2,000 characters.' });
    }
    const finalized = await finalizeExaminerResult(reviewer.id, exam, job, report, report.result, typeof reviewNotes === 'string' ? reviewNotes.trim() || undefined : undefined);
    if (!finalized.ok) return res.status(finalized.status).json({ error: finalized.error });
    res.json({ exam, job, report, result: finalized.result });
  });

  app.post('/api/examiner/reviews/:examId/result', async (req, res) => {
    const reviewer = requireExaminer(req, res);
    if (!reviewer) return;
    const exam = db.exams.find((item) => item.id === req.params.examId);
    const report = db.examMarkingReports.find((item) => item.examId === req.params.examId && item.status !== 'COMPLETED');
    const job = report && db.examMarkingJobs.find((item) => item.id === report.jobId && item.examId === req.params.examId);
    if (!exam || !report || !job) return res.status(404).json({ error: 'Open examiner review not found.' });
    const reviewNotes = req.body?.reviewNotes;
    if (reviewNotes !== undefined && (typeof reviewNotes !== 'string' || reviewNotes.length > 2000)) {
      return res.status(400).json({ error: 'Examiner notes must be text no longer than 2,000 characters.' });
    }
    const finalized = await finalizeExaminerResult(reviewer.id, exam, job, report, req.body?.result, typeof reviewNotes === 'string' ? reviewNotes.trim() || undefined : undefined);
    if (!finalized.ok) return res.status(finalized.status).json({ error: finalized.error });
    res.json({ exam, job, report, result: finalized.result });
  });

  // --- REPORTS & EXPORT ---
  app.post('/api/reports', async (req, res) => {
    const actor = getRequestUser(req);
    const { targetType, targetId, reason, details } = req.body ?? {};
    if (!actor || !targetType || !targetId || !reason) {
      return res.status(400).json({ error: 'Report target and reason are required.' });
    }
    const rep: ReportItem = {
      id: `rep-${Date.now()}`,
      reporterId: actor.id,
      targetType,
      targetId,
      reason: String(reason),
      details: String(details ?? '').trim(),
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    db.reports.unshift(rep);
    await saveDb();
    broadcastSync('state_updated', { scope: 'reports' });
    res.status(201).json({ report: rep });
  });

  app.get('/api/export/:userId', async (req, res) => {
    const actor = getRequestUser(req);
    if (!actor || actor.id !== req.params.userId) {
      return res.status(403).json({ error: 'You may only export your own account data.' });
    }
    const bundle = {
      exportedAt: new Date().toISOString(),
      profile: actor,
      posts: db.posts.filter((p) => p.authorId === actor.id),
      comments: db.comments.filter((c) => c.authorId === actor.id),
      bookmarks: db.bookmarks.filter((b) => b.userId === actor.id),
      exams: process.env.NODE_ENV === 'production' && getServerAuthenticatedExamUser(req)?.id !== actor.id
        ? []
        : db.exams.filter((e) => e.userId === actor.id),
    };
    res.json(bundle);
  });

  // ==========================================================
  // ADMIN STUDIO ENDPOINTS (Accessible for admin.html)
  // ==========================================================
  app.get('/api/admin/state', async (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    // Exam answers, document storage paths, extracted text, jobs, and reports are private student data.
    // Admin Studio does not use these collections; examiner access needs a separate authenticated workflow.
    res.json({
      ...db,
      exams: [],
      examMarkingJobs: [],
      examMarkingReports: [],
      examDocuments: [],
    });
  });

  app.put('/api/admin/config', async (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    const { theme, features, texts } = req.body ?? {};
    if (theme) {
      db.siteConfig.theme = { ...db.siteConfig.theme, ...theme };
    }
    if (features) {
      db.siteConfig.features = { ...db.siteConfig.features, ...features };
    }
    if (texts && typeof texts === 'object') {
      db.siteConfig.texts = { ...db.siteConfig.texts, ...texts };
      if (texts['brand.name']) {
        db.siteConfig.theme.brandName = texts['brand.name'];
      }
    }
    db.siteConfig.updatedAt = new Date().toISOString();
    addAudit(admin.id, 'Updated Site Copy & Configuration', 'SiteConfig', 'Published live changes from Admin Studio.');
    await saveDb();
    broadcastSync('config_updated', { siteConfig: db.siteConfig });
    res.json({ siteConfig: db.siteConfig });
  });

  app.post('/api/admin/texts/reset', async (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    const { key } = req.body ?? {};
    const defaults = buildDefaultTexts();
    if (key && defaults[key] !== undefined) {
      db.siteConfig.texts[key] = defaults[key];
      addAudit(admin.id, 'Reset Text Key', key, `Restored default copy: "${defaults[key]}"`);
    } else {
      db.siteConfig.texts = defaults;
      db.siteConfig.theme.brandName = defaults['brand.name'];
      addAudit(admin.id, 'Reset All Texts', 'All Copy Keys', 'Restored all text keys to default values.');
    }
    db.siteConfig.updatedAt = new Date().toISOString();
    await saveDb();
    broadcastSync('config_updated', { siteConfig: db.siteConfig });
    res.json({ siteConfig: db.siteConfig });
  });

  app.patch('/api/admin/users/:id', async (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    const target = db.users.find((u) => u.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found.' });
    const { verified, status, displayName, institutionName, faculty, bio } = req.body ?? {};
    if (Object.prototype.hasOwnProperty.call(req.body ?? {}, 'role')) {
      return res.status(400).json({ error: 'Roles are managed through trusted Firebase custom claims, not request bodies.' });
    }
    if (typeof verified === 'boolean') target.verified = verified;
    if (status === 'active' || status === 'suspended') target.status = status;
    if (displayName !== undefined) target.displayName = displayName;
    if (institutionName !== undefined) target.institutionName = institutionName;
    if (faculty !== undefined) target.faculty = faculty;
    if (bio !== undefined) target.bio = bio;
    addAudit(admin.id, 'Updated User Account', `${target.displayName} (@${target.username})`, `Verified=${target.verified}, Status=${target.status}`);
    await saveDb();
    broadcastSync('state_updated', { scope: 'admin' });
    res.json({ user: target });
  });

  app.patch('/api/admin/institutions/:id', async (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    const inst = db.institutions.find((i) => i.id === req.params.id);
    if (!inst) return res.status(404).json({ error: 'Institution not found.' });
    Object.assign(inst, req.body ?? {});
    addAudit(admin.id, 'Updated Institution', inst.name, `Status=${inst.status}, Verified=${inst.verified}`);
    await saveDb();
    broadcastSync('state_updated', { scope: 'institutions' });
    res.json({ institution: inst });
  });

  app.post('/api/admin/institutions', async (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    const { name, shortName, country, type, website } = req.body ?? {};
    if (!name?.trim()) return res.status(400).json({ error: 'Name required.' });
    const inst: Institution = {
      id: `inst-${Date.now()}`,
      name: String(name).trim(),
      shortName: String(shortName || name).trim().slice(0, 14),
      country: String(country || 'Nigeria'),
      type: type || 'University',
      website: String(website || ''),
      verified: true,
      status: 'approved',
    };
    db.institutions.push(inst);
    addAudit(admin.id, 'Added Institution', inst.name, `${inst.country} · ${inst.type}`);
    await saveDb();
    broadcastSync('state_updated', { scope: 'institutions' });
    res.status(201).json({ institution: inst });
  });

  app.delete('/api/admin/institutions/:id', async (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    const inst = db.institutions.find((i) => i.id === req.params.id);
    db.institutions = db.institutions.filter((i) => i.id !== req.params.id);
    if (inst) addAudit(admin.id, 'Removed Institution', inst.name, 'Deleted from directory.');
    await saveDb();
    broadcastSync('state_updated', { scope: 'institutions' });
    res.json({ ok: true });
  });

  app.post('/api/admin/courses', async (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    const { id, title, code, department, description, currentTopic } = req.body ?? {};
    if (!title?.trim()) return res.status(400).json({ error: 'Course title required.' });
    if (id) {
      const existing = db.courses.find((c) => c.id === id);
      if (existing) {
        Object.assign(existing, { title, code, department, description, currentTopic });
        addAudit(admin.id, 'Updated Course', existing.title, existing.code);
        await saveDb();
        broadcastSync('state_updated', { scope: 'courses' });
        return res.json({ course: existing });
      }
    }
    const course = {
      id: `course-${Date.now()}`,
      title: String(title).trim(),
      code: String(code || 'LAW 101').trim(),
      department: String(department || 'Academic Law').trim(),
      description: String(description || '').trim(),
      progressPercent: 0,
      currentTopic: String(currentTopic || 'Introduction').trim(),
    };
    db.courses.push(course);
    addAudit(admin.id, 'Created Course', course.title, course.code);
    await saveDb();
    broadcastSync('state_updated', { scope: 'courses' });
    res.status(201).json({ course });
  });

  app.post('/api/admin/sources', async (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    const { id, courseId, type, title, citation, summary, content, keywords } = req.body ?? {};
    if (!title?.trim() || !courseId) return res.status(400).json({ error: 'Course and title required.' });
    if (id) {
      const existing = db.sources.find((s) => s.id === id);
      if (existing) {
        Object.assign(existing, { courseId, type, title, citation, summary, content, keywords });
        addAudit(admin.id, 'Updated Study Source', existing.title, existing.type);
        await saveDb();
        broadcastSync('state_updated', { scope: 'sources' });
        return res.json({ source: existing });
      }
    }
    const source: StudySource = {
      id: `src-${Date.now()}`,
      courseId,
      type: type || 'topic',
      title: String(title).trim(),
      citation: String(citation || 'Study Material').trim(),
      summary: String(summary || '').trim(),
      content: String(content || '').trim(),
      keywords: Array.isArray(keywords)
        ? keywords
        : String(keywords || '')
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean),
    };
    db.sources.push(source);
    addAudit(admin.id, 'Created Study Source', source.title, `${source.type} · ${source.citation}`);
    await saveDb();
    broadcastSync('state_updated', { scope: 'sources' });
    res.status(201).json({ source });
  });

  app.delete('/api/admin/sources/:id', async (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    const src = db.sources.find((s) => s.id === req.params.id);
    db.sources = db.sources.filter((s) => s.id !== req.params.id);
    if (src) addAudit(admin.id, 'Deleted Study Source', src.title, src.id);
    await saveDb();
    broadcastSync('state_updated', { scope: 'sources' });
    res.json({ ok: true });
  });

  app.patch('/api/admin/groups/:id', async (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    const grp = db.groups.find((g) => g.id === req.params.id);
    if (!grp) return res.status(404).json({ error: 'Group not found.' });
    Object.assign(grp, req.body ?? {});
    addAudit(admin.id, 'Updated Group', grp.name, grp.visibility);
    await saveDb();
    broadcastSync('state_updated', { scope: 'groups' });
    res.json({ group: grp });
  });

  app.patch('/api/admin/events/:id', async (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    const ev = db.events.find((e) => e.id === req.params.id);
    if (!ev) return res.status(404).json({ error: 'Event not found.' });
    Object.assign(ev, req.body ?? {});
    addAudit(admin.id, 'Updated Event', ev.title, ev.cancelled ? 'Cancelled' : 'Active');
    await saveDb();
    broadcastSync('state_updated', { scope: 'events' });
    res.json({ event: ev });
  });

  app.post('/api/admin/reports/:id/resolve', async (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    const rep = db.reports.find((r) => r.id === req.params.id);
    if (!rep) return res.status(404).json({ error: 'Report not found.' });
    const { status = 'resolved', action = 'none', resolutionNote = '' } = req.body ?? {};
    rep.status = status;
    rep.resolutionNote = resolutionNote;
    rep.resolvedBy = admin.id;
    rep.resolvedAt = new Date().toISOString();

    if (action === 'remove_content' && rep.targetType === 'post') {
      const p = db.posts.find((item) => item.id === rep.targetId);
      if (p) p.status = 'removed';
    } else if (action === 'restore_content' && rep.targetType === 'post') {
      const p = db.posts.find((item) => item.id === rep.targetId);
      if (p) p.status = 'published';
    } else if (action === 'suspend_user') {
      const targetUser = db.users.find((u) => u.id === rep.targetId);
      if (targetUser) targetUser.status = 'suspended';
    }

    addAudit(admin.id, 'Resolved Moderation Report', `${rep.targetType}:${rep.targetId}`, `Status=${status}, Action=${action}`);
    await saveDb();
    broadcastSync('state_updated', { scope: 'moderation' });
    res.json({ report: rep });
  });

  // --- VITE / STATIC ENTRY POINTS (index.html & admin.html) ---
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.get(['/admin', '/admin.html', '/admin/*'], async (req, res, next) => {
      try {
        const htmlPath = path.resolve(__dirname, 'admin.html');
        let html = fs.readFileSync(htmlPath, 'utf-8');
        html = await vite.transformIndexHtml(req.originalUrl, html);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (e) {
        next(e);
      }
    });

    app.get('*', async (req, res, next) => {
      if (req.originalUrl.startsWith('/api/')) return next();
      try {
        const htmlPath = path.resolve(__dirname, 'index.html');
        let html = fs.readFileSync(htmlPath, 'utf-8');
        html = await vite.transformIndexHtml(req.originalUrl, html);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (e) {
        next(e);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(['/admin', '/admin.html', '/admin/*'], (_req, res) => {
      res.sendFile(path.join(distDir, 'admin.html'));
    });
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const code = databaseErrorCode(error);
    console.error('Fire Counsel request failed:', code);
    if (res.headersSent) return;
    res.status(503).json({
      error: 'A required service is temporarily unavailable. Your changes were not confirmed; please retry.',
      code: 'SERVICE_UNAVAILABLE',
    });
  });

  // Recover persisted jobs instead of leaving interrupted work pending indefinitely.
  for (const job of db.examMarkingJobs) {
    job.completedStages ??= [];
    if (TERMINAL_MARKING_STAGES.has(job.stage)) continue;
    if (job.stage === 'QUEUED') {
      enqueueExamMarkingJob(job);
    } else {
      await updateMarkingStage(job, 'FAILED', { error: 'Worker restarted during processing. Retry is available.' });
    }
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Fire Counsel running on http://0.0.0.0:${PORT} (Admin Studio at /admin.html)`);
  });
}

startServer().catch(async (error) => {
  console.error('Fire Counsel startup failed:', databaseErrorCode(error));
  await closeNeonPool().catch(() => undefined);
  process.exitCode = 1;
});
