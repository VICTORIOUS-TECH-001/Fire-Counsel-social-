import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createSeedDatabase } from '../src/shared/seedData.ts';
import { computeExamRubricFingerprint } from '../src/server/examinerResults.ts';

const repoRoot = process.cwd();
let tempDir;
let serverProcess;
let baseUrl;

async function getFreePort() {
  const listener = net.createServer();
  await new Promise((resolve, reject) => listener.listen(0, '127.0.0.1', (error) => error ? reject(error) : resolve()));
  const port = listener.address().port;
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function waitForHealth(url) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (serverProcess.exitCode !== null) throw new Error(`Test server exited with code ${serverProcess.exitCode}`);
    try {
      const response = await fetch(`${url}/api/health`);
      if (response.ok) return response.json();
    } catch {
      // Server is still binding; retry briefly.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Test server did not become healthy within 20 seconds.');
}

test('examiner routes verify scripts and publish only validated question-level results', async (t) => {
  tempDir = await mkdtemp(path.join(os.tmpdir(), 'fire-counsel-examiner-'));
  const dataDir = path.join(tempDir, 'exam-documents');
  await mkdir(dataDir, { recursive: true });
  const originalPath = path.join(dataDir, 'exam-script-fixture.pdf');
  await writeFile(originalPath, Buffer.from('test-only examiner fixture'));

  const db = createSeedDatabase();
  const source = db.sources.find((item) => item.id === 'src-offer-acceptance');
  assert.ok(source);
  const answer = 'The postal rule applies when an acceptance is posted to the offeror.';
  const exam = {
    id: 'exam-review-fixture',
    userId: 'u-chioma',
    title: 'Examiner review fixture',
    courseId: source.courseId,
    courseName: db.courses.find((item) => item.id === source.courseId).title,
    sourceIds: [source.id],
    format: 'Problem question',
    durationMinutes: 60,
    questionCount: 1,
    difficulty: 'Moderate',
    markingOption: 'Fire Counsel marking guide',
    status: 'completed',
    scheduledDate: new Date().toISOString(),
    questions: [{
      id: 'review-question-1',
      prompt: 'Explain the postal acceptance rule.',
      marks: 5,
      sourceIds: [source.id],
      expectedConcepts: ['postal acceptance'],
      modelAnswer: 'Not used by the examiner result endpoint.',
      rubricCriteria: [
        { id: 'criterion-rule', description: 'State the approved rule.', marks: 3, sourceIds: [source.id] },
        { id: 'criterion-application', description: 'Apply the rule to the answer.', marks: 2, sourceIds: [source.id] },
      ],
    }],
    answers: {},
    markingJobId: 'job-review-fixture',
    submittedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  };
  const rubricFingerprint = computeExamRubricFingerprint(exam);
  const job = {
    id: 'job-review-fixture',
    examId: exam.id,
    studentId: exam.userId,
    submissionId: 'submission-review-fixture',
    idempotencyKey: 'review-fixture-idempotency-key',
    aiProcessingConsented: false,
    rubricFingerprint,
    documentIds: ['document-review-fixture'],
    stage: 'NEEDS_MANUAL_REVIEW',
    completedStages: ['SUBMITTED', 'QUEUED', 'EXTRACTING'],
    attempt: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    reviewReason: 'Uploaded script requires examiner verification.',
  };
  const report = {
    id: 'report-review-fixture',
    jobId: job.id,
    submissionId: job.submissionId,
    examId: exam.id,
    studentId: exam.userId,
    status: 'NEEDS_MANUAL_REVIEW',
    generatedAt: new Date().toISOString(),
    sourceIds: [source.id],
    rubricFingerprint,
    reviewReason: 'Uploaded script requires examiner verification.',
    answerWordCounts: { 'review-question-1': 0 },
    studyPlan: [],
  };
  const document = {
    id: 'document-review-fixture',
    examId: exam.id,
    ownerId: exam.userId,
    kind: 'submission',
    fileName: 'answer-script.pdf',
    storagePath: originalPath,
    mimeType: 'application/pdf',
    byteSize: Buffer.byteLength('test-only examiner fixture'),
    extraction: {
      pageCount: 1,
      text: '',
      containsOcr: true,
      handwritingRecognized: false,
      pages: [{ page: 1, method: 'empty', text: '', meanConfidence: 0, warnings: ['No printed text recognized; examiner manually transcribes the original.'] }],
    },
    createdAt: new Date().toISOString(),
  };
  db.exams.unshift(exam);
  db.examMarkingJobs.unshift(job);
  db.examMarkingReports.unshift(report);
  db.examDocuments.unshift(document);
  const databasePath = path.join(tempDir, 'test-db.json');
  await writeFile(databasePath, JSON.stringify(db));

  const port = await getFreePort();
  baseUrl = `http://127.0.0.1:${port}`;
  serverProcess = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: repoRoot,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(port),
      FIRE_COUNSEL_DB_FILE: databasePath,
      FIRE_COUNSEL_EXAM_DOCUMENT_DIR: dataDir,
      EXAM_MARKING_ENABLED: 'false',
    },
  });
  let logs = '';
  serverProcess.stdout.on('data', (chunk) => { logs = `${logs}${chunk}`.slice(-5000); });
  serverProcess.stderr.on('data', (chunk) => { logs = `${logs}${chunk}`.slice(-5000); });
  t.after(async () => {
    if (serverProcess && serverProcess.exitCode === null) {
      serverProcess.kill('SIGTERM');
      await Promise.race([once(serverProcess, 'exit'), new Promise((resolve) => setTimeout(resolve, 3000))]);
    }
    if (tempDir) await rm(tempDir, { recursive: true, force: true });
  });

  await waitForHealth(baseUrl);
  const memberQueue = await fetch(`${baseUrl}/api/examiner/reviews`, { headers: { 'x-user-id': 'u-chioma' } });
  assert.equal(memberQueue.status, 403, logs);
  const examinerHeaders = { 'content-type': 'application/json', 'x-user-id': 'u-victor' };
  const queue = await fetch(`${baseUrl}/api/examiner/reviews`, { headers: examinerHeaders });
  assert.equal(queue.status, 200, logs);
  assert.ok((await queue.json()).reviews.some((item) => item.examId === exam.id));

  const detail = await fetch(`${baseUrl}/api/examiner/reviews/${exam.id}`, { headers: examinerHeaders });
  assert.equal(detail.status, 200, logs);
  const detailBody = await detail.json();
  assert.equal(detailBody.exam.questions[0].id, 'review-question-1');
  assert.equal(detailBody.sources[0].id, source.id);
  assert.equal(JSON.stringify(detailBody.documents).includes(originalPath), false);

  const originalDownload = await fetch(`${baseUrl}/api/examiner/reviews/${exam.id}/documents/${document.id}`, { headers: examinerHeaders });
  assert.equal(originalDownload.status, 200);
  assert.equal(await originalDownload.text(), 'test-only examiner fixture');

  const invalidMapping = await fetch(`${baseUrl}/api/examiner/reviews/${exam.id}/script-verification`, {
    method: 'POST',
    headers: examinerHeaders,
    body: JSON.stringify({
      documentId: document.id,
      confirmOriginalReviewed: true,
      mappings: [{ page: 1, questionId: 'not-a-real-question', transcription: answer }],
    }),
  });
  assert.equal(invalidMapping.status, 400);

  const verifiedMapping = await fetch(`${baseUrl}/api/examiner/reviews/${exam.id}/script-verification`, {
    method: 'POST',
    headers: examinerHeaders,
    body: JSON.stringify({
      documentId: document.id,
      confirmOriginalReviewed: true,
      mappings: [{ page: 1, questionId: 'review-question-1', transcription: answer }],
      notes: 'Compared with the retained original.',
    }),
  });
  assert.equal(verifiedMapping.status, 200, logs);
  const verifiedBody = await verifiedMapping.json();
  assert.equal(verifiedBody.verification.status, 'VERIFIED');
  assert.equal(verifiedBody.verification.verifiedBy, 'u-victor');

  const resultDraft = {
    totalScore: 999,
    maxScore: 999,
    percentage: 100,
    band: 'Distinction',
    breakdown: [{
      questionId: 'review-question-1',
      awardedMarks: 3,
      maxMarks: 5,
      feedback: 'The rule is identified and partly applied.',
      matchedConcepts: ['postal rule'],
      missingConcepts: ['full explanation of its effect'],
      criterionBreakdown: [
        { criterionId: 'criterion-rule', awardedMarks: 2, maxMarks: 3, evidence: 'postal rule applies', rationale: 'The rule is accurately identified.' },
        { criterionId: 'criterion-application', awardedMarks: 1, maxMarks: 2, evidence: 'acceptance is posted', rationale: 'Some application is present.' },
      ],
    }],
  };
  const invalidResult = structuredClone(resultDraft);
  invalidResult.breakdown[0].criterionBreakdown[0].evidence = 'accepted by email';
  const rejectedResult = await fetch(`${baseUrl}/api/examiner/reviews/${exam.id}/result`, {
    method: 'POST',
    headers: examinerHeaders,
    body: JSON.stringify({ result: invalidResult }),
  });
  assert.equal(rejectedResult.status, 400);

  const finalized = await fetch(`${baseUrl}/api/examiner/reviews/${exam.id}/result`, {
    method: 'POST',
    headers: examinerHeaders,
    body: JSON.stringify({ result: resultDraft, reviewNotes: 'Question-level marks reviewed against the approved rubric.' }),
  });
  assert.equal(finalized.status, 200, logs);
  const finalBody = await finalized.json();
  assert.equal(finalBody.result.totalScore, 3);
  assert.equal(finalBody.result.maxScore, 5);
  assert.equal(finalBody.result.percentage, 60);
  assert.equal(finalBody.result.band, 'Credit');
  assert.equal(finalBody.result.provisional, false);
  assert.equal(finalBody.exam.result.totalScore, 3);
  assert.equal(finalBody.job.stage, 'COMPLETED');
  assert.equal(finalBody.report.status, 'COMPLETED');
  assert.equal(finalBody.report.reviewedBy, 'u-victor');
  assert.equal(finalBody.report.reviewNotes, 'Question-level marks reviewed against the approved rubric.');
  const studentStatus = await fetch(`${baseUrl}/api/exams/${exam.id}/marking`, { headers: { 'x-user-id': exam.userId } });
  assert.equal(studentStatus.status, 200);
  const studentReport = (await studentStatus.json()).report;
  assert.equal(Object.hasOwn(studentReport, 'reviewedBy'), false);
  assert.equal(Object.hasOwn(studentReport, 'reviewNotes'), false);

  const persisted = JSON.parse(await readFile(databasePath, 'utf8'));
  assert.equal(persisted.exams.find((item) => item.id === exam.id).result.percentage, 60);
  assert.equal(persisted.examMarkingReports.find((item) => item.id === report.id).status, 'COMPLETED');
});
