import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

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

test('submission persistence, owner scoping, upload safeguards, and production fail-closed behavior', async (t) => {
  tempDir = await mkdtemp(path.join(os.tmpdir(), 'fire-counsel-exammark-api-'));
  const port = await getFreePort();
  baseUrl = `http://127.0.0.1:${port}`;
  serverProcess = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: repoRoot,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(port),
      FIRE_COUNSEL_DB_FILE: path.join(tempDir, 'test-db.json'),
      FIRE_COUNSEL_EXAM_DOCUMENT_DIR: path.join(tempDir, 'exam-documents'),
      AI_API_KEY: 'test-router-key-must-not-be-used-without-consent',
      AI_BASE_URL: 'https://new-engine.victorioustechaistudio.workers.dev/v1',
      AI_DEFAULT_MODEL: 'auto',
      EXAM_MARKING_ENABLED: 'true',
      EXAM_MARKING_CONCURRENCY: '1',
    },
  });
  let logs = '';
  serverProcess.stdout.on('data', (chunk) => { logs = `${logs}${chunk}`.slice(-4000); });
  serverProcess.stderr.on('data', (chunk) => { logs = `${logs}${chunk}`.slice(-4000); });
  t.after(async () => {
    if (serverProcess && serverProcess.exitCode === null) {
      serverProcess.kill('SIGTERM');
      await Promise.race([once(serverProcess, 'exit'), new Promise((resolve) => setTimeout(resolve, 3000))]);
    }
    if (tempDir) await rm(tempDir, { recursive: true, force: true });
  });

  const health = await waitForHealth(baseUrl);
  assert.equal(health.ok, true);
  assert.equal(health.examMarking.ready, true);
  assert.equal(health.examMarking.vision, 'unsupported');
  assert.equal(Object.hasOwn(health.examMarking, 'apiKey'), false);

  const headers = { 'content-type': 'application/json', 'x-user-id': 'u-chioma' };
  const anonymousCreate = await fetch(`${baseUrl}/api/exams`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title: 'Must reject missing identity', courseId: 'course-contract', sourceIds: ['src-offer-acceptance'], questionCount: 1 }),
  });
  assert.equal(anonymousCreate.status, 401);

  const created = await fetch(`${baseUrl}/api/exams`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      title: 'Integration test exam',
      courseId: 'course-contract',
      sourceIds: ['src-offer-acceptance'],
      questionCount: 1,
    }),
  });
  assert.equal(created.status, 201, logs);
  const { exam } = await created.json();
  const answers = { [exam.questions[0].id]: 'A valid typed answer for a saved submission.' };

  const submitted = await fetch(`${baseUrl}/api/exams/${exam.id}/submit`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ answers }),
  });
  assert.equal(submitted.status, 202);
  const first = await submitted.json();
  assert.ok(first.job.id);
  assert.ok(first.job.submissionId);
  assert.equal(first.job.aiProcessingConsented, false);

  let status;
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    const response = await fetch(`${baseUrl}/api/exams/${exam.id}/marking`, { headers: { 'x-user-id': 'u-chioma' } });
    assert.equal(response.status, 200);
    status = await response.json();
    if (['COMPLETED', 'NEEDS_MANUAL_REVIEW', 'FAILED'].includes(status.job.stage)) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(status.job.stage, 'NEEDS_MANUAL_REVIEW');
  assert.equal(status.report.status, 'NEEDS_MANUAL_REVIEW');
  assert.equal(status.exam.result, undefined);
  assert.match(status.report.reviewReason, /AI processing was not authorized/i);

  const replay = await fetch(`${baseUrl}/api/exams/${exam.id}/submit`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ answers }),
  });
  assert.equal(replay.status, 202);
  const replayBody = await replay.json();
  assert.equal(replayBody.job.id, first.job.id);
  assert.equal(replayBody.idempotentReplay, true);

  const secondExamResponse = await fetch(`${baseUrl}/api/exams`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ title: 'Blank script test', courseId: 'course-contract', sourceIds: ['src-offer-acceptance'], questionCount: 1 }),
  });
  assert.equal(secondExamResponse.status, 201);
  const { exam: secondExam } = await secondExamResponse.json();
  const blankPdfPath = path.join(tempDir, 'blank-script.pdf');
  execFileSync('python3', ['-c', 'import pymupdf as fitz,sys; doc=fitz.open(); doc.new_page(); doc.save(sys.argv[1])', blankPdfPath]);
  const blankPdf = await readFile(blankPdfPath);
  const upload = await fetch(`${baseUrl}/api/exams/${secondExam.id}/documents`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ fileName: 'blank-script.pdf', mimeType: 'application/pdf', data: blankPdf.toString('base64'), kind: 'submission' }),
  });
  assert.equal(upload.status, 201);
  const { document } = await upload.json();
  assert.equal(Object.hasOwn(document, 'storagePath'), false);
  assert.equal(document.extraction.pageCount, 1);
  assert.equal(document.extraction.pages[0].method, 'empty');
  assert.equal(document.extraction.handwritingRecognized, false);

  const secondSubmit = await fetch(`${baseUrl}/api/exams/${secondExam.id}/submit`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ answers: { [secondExam.questions[0].id]: 'A typed answer remains associated with the exact question.' } }),
  });
  assert.equal(secondSubmit.status, 202);
  const secondSubmitBody = await secondSubmit.json();
  const secondStatus = await fetch(`${baseUrl}/api/exams/${secondExam.id}/marking`, { headers: { 'x-user-id': 'u-chioma' } });
  assert.equal(secondStatus.status, 200);
  const secondStatusBody = await secondStatus.json();
  assert.ok(secondStatusBody.documents.some((item) => item.kind === 'submission' && item.fileName === 'blank-script.pdf'));
  assert.equal(JSON.stringify(secondStatusBody.documents).includes('storagePath'), false);

  const changedAnswers = await fetch(`${baseUrl}/api/exams/${exam.id}/submit`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ answers: { [exam.questions[0].id]: 'An attempt to replace the saved answer.' } }),
  });
  assert.equal(changedAnswers.status, 409);
  const lateScript = await fetch(`${baseUrl}/api/exams/${secondExam.id}/documents`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ fileName: 'late.pdf', mimeType: 'application/pdf', data: blankPdf.toString('base64'), kind: 'submission' }),
  });
  assert.equal(lateScript.status, 409);
  const otherUser = await fetch(`${baseUrl}/api/exams/${exam.id}/marking`, { headers: { 'x-user-id': 'u-victor' } });
  assert.equal(otherUser.status, 404);

  const adminStateResponse = await fetch(`${baseUrl}/api/admin/state`, { headers: { 'x-admin-studio': 'true' } });
  assert.equal(adminStateResponse.status, 200);
  const adminState = await adminStateResponse.json();
  assert.deepEqual(adminState.exams, []);
  assert.deepEqual(adminState.examMarkingJobs, []);
  assert.deepEqual(adminState.examMarkingReports, []);
  assert.deepEqual(adminState.examDocuments, []);
  assert.equal(JSON.stringify(adminState).includes('blank-script.pdf'), false);
  const attemptedRoleEscalation = await fetch(`${baseUrl}/api/admin/users/u-chioma`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', 'x-admin-studio': 'true' },
    body: JSON.stringify({ role: 'admin' }),
  });
  assert.equal(attemptedRoleEscalation.status, 400);
  assert.match((await attemptedRoleEscalation.json()).error, /trusted Firebase custom claims/);

  const studentReviewQueue = await fetch(`${baseUrl}/api/examiner/reviews`, { headers: { 'x-user-id': 'u-chioma' } });
  assert.equal(studentReviewQueue.status, 403);
  const examinerReviewQueue = await fetch(`${baseUrl}/api/examiner/reviews`, { headers: { 'x-user-id': 'u-victor' } });
  assert.equal(examinerReviewQueue.status, 200);
  const { reviews } = await examinerReviewQueue.json();
  assert.ok(reviews.some((item) => item.examId === exam.id));
  const examinerReviewDetail = await fetch(`${baseUrl}/api/examiner/reviews/${exam.id}`, { headers: { 'x-user-id': 'u-victor' } });
  assert.equal(examinerReviewDetail.status, 200);
  const examinerDetail = await examinerReviewDetail.json();
  assert.equal(examinerDetail.exam.answers[exam.questions[0].id], answers[exam.questions[0].id]);
  assert.equal(JSON.stringify(examinerDetail.documents).includes('storagePath'), false);

  // Production must never silently fall back to the JSON file, even when the legacy file is present.
  const localProcess = serverProcess;
  localProcess.kill('SIGTERM');
  await Promise.race([once(localProcess, 'exit'), new Promise((resolve) => setTimeout(resolve, 3000))]);
  const persistedDbPath = path.join(tempDir, 'test-db.json');
  const localSnapshotBeforeProduction = await readFile(persistedDbPath, 'utf8');
  const localSnapshot = JSON.parse(localSnapshotBeforeProduction);
  assert.ok(localSnapshot.exams.some((item) => item.id === exam.id));

  const productionPort = await getFreePort();
  serverProcess = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: repoRoot,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(productionPort),
      DATABASE_URL: '',
      FIRE_COUNSEL_DB_FILE: persistedDbPath,
      FIRE_COUNSEL_EXAM_DOCUMENT_DIR: path.join(tempDir, 'exam-documents'),
      FIREBASE_SERVICE_ACCOUNT_JSON: '',
    },
  });
  serverProcess.stdout.on('data', (chunk) => { logs = `${logs}${chunk}`.slice(-4000); });
  serverProcess.stderr.on('data', (chunk) => { logs = `${logs}${chunk}`.slice(-4000); });
  const [productionExitCode] = await once(serverProcess, 'exit');
  assert.equal(productionExitCode, 1);
  assert.match(logs, /database_url_missing/);
  assert.deepEqual(await readFile(persistedDbPath, 'utf8'), localSnapshotBeforeProduction);
});
