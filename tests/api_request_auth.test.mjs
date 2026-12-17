import assert from 'node:assert/strict';
import test from 'node:test';
import { applyApiRequestIdentity } from '../src/app/apiRequestAuth.ts';

const origin = 'https://fire-counsel.example';

async function apply(requestUrl, overrides = {}) {
  return applyApiRequestIdentity({
    requestUrl,
    origin,
    headers: new Headers({
      'x-user-id': 'browser-selected-user',
      'x-role': 'admin',
      'x-user-role': 'examiner',
      'x-admin-studio': 'true',
    }),
    isProduction: true,
    activeUserId: 'browser-selected-user',
    getIdToken: async () => 'verified-firebase-id-token',
    ...overrides,
  });
}

test('production bootstrap and ExamMark requests use only the existing Firebase ID token', async () => {
  let tokenRequests = 0;
  for (const requestUrl of [
    '/api/bootstrap?userId=someone-else',
    '/api/exams',
    '/api/exams/exam-123/submit',
    '/api/examiner/reviews',
  ]) {
    const headers = await apply(requestUrl, {
      getIdToken: async () => {
        tokenRequests += 1;
        return 'verified-firebase-id-token';
      },
    });
    assert.equal(headers.get('authorization'), 'Bearer verified-firebase-id-token');
    assert.equal(headers.has('x-user-id'), false);
    assert.equal(headers.has('x-role'), false);
    assert.equal(headers.has('x-user-role'), false);
    assert.equal(headers.has('x-admin-studio'), false);
  }
  assert.equal(tokenRequests, 4);
});

test('production removes mock identity even from other API requests', async () => {
  const headers = await apply('/api/posts', { getIdToken: async () => assert.fail('unprotected request should not fetch a token') });
  assert.equal(headers.has('x-user-id'), false);
  assert.equal(headers.has('authorization'), false);
  assert.equal(headers.has('x-role'), false);
});

test('local preview retains its seeded user and never sends browser-supplied roles', async () => {
  const headers = await apply('/api/exams', {
    isProduction: false,
    activeUserId: 'u-chioma',
    getIdToken: async () => assert.fail('local mock mode should not request a Firebase token'),
  });
  assert.equal(headers.get('x-user-id'), 'u-chioma');
  assert.equal(headers.has('authorization'), false);
  assert.equal(headers.has('x-role'), false);
  assert.equal(headers.has('x-user-role'), false);
  assert.equal(headers.has('x-admin-studio'), false);
});

test('a production Firebase token cannot be sent to a cross-origin API URL', async () => {
  let tokenRequested = false;
  await assert.rejects(
    apply('https://attacker.example/api/exams', {
      getIdToken: async () => {
        tokenRequested = true;
        return 'verified-firebase-id-token';
      },
    }),
    /same-origin API/
  );
  assert.equal(tokenRequested, false);
});
