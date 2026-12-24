import assert from 'node:assert/strict';
import test from 'node:test';
import { generateKeyPairSync } from 'node:crypto';
import { isFirebaseAdminConfigured } from '../src/server/auth/firebaseAdmin.ts';
import {
  createFirebaseTokenVerifier,
  requireVerifiedRoles,
  rolesFromVerifiedClaims,
} from '../src/server/auth/verifyFirebaseToken.ts';

function responseMock() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('Firebase verifier validates a Bearer ID token with revocation checking and populates req.auth from verified claims', async () => {
  let verificationArguments;
  const verify = createFirebaseTokenVerifier(() => ({
    verifyIdToken: async (...args) => {
      verificationArguments = args;
      return {
        uid: 'firebase-user-42',
        email: 'examiner@example.test',
        name: 'Examiner Example',
        picture: 'https://lh3.googleusercontent.com/a/test-avatar',
        email_verified: true,
        auth_time: 1_800_000_000,
        firebase: { sign_in_provider: 'google.com' },
        admin: false,
        roles: ['examiner', 'member', 'owner'],
      };
    },
  }));
  const req = { headers: { authorization: 'Bearer firebase-id-token' } };
  const res = responseMock();
  let nextCalled = false;
  await verify(req, res, (error) => {
    assert.equal(error, undefined);
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(verificationArguments, ['firebase-id-token', true]);
  assert.deepEqual(req.auth, {
    userId: 'firebase-user-42',
    email: 'examiner@example.test',
    name: 'Examiner Example',
    picture: 'https://lh3.googleusercontent.com/a/test-avatar',
    emailVerified: true,
    authTime: 1_800_000_000,
    roles: ['examiner'],
  });
});

test('Firebase verifier fails closed for a missing token, non-Google sign-in, and invalid credentials', async () => {
  let providerCalled = false;
  const verify = createFirebaseTokenVerifier(() => {
    providerCalled = true;
    return { verifyIdToken: async () => ({}) };
  });
  const missingResponse = responseMock();
  await verify({ headers: {} }, missingResponse, () => assert.fail('missing token must not continue'));
  assert.equal(missingResponse.statusCode, 401);
  assert.equal(providerCalled, false);

  const nonGoogle = createFirebaseTokenVerifier(() => ({
    verifyIdToken: async () => ({ uid: 'user-1', firebase: { sign_in_provider: 'password' } }),
  }));
  const nonGoogleResponse = responseMock();
  const nonGoogleRequest = { headers: { authorization: 'Bearer token' } };
  await nonGoogle(nonGoogleRequest, nonGoogleResponse, () => assert.fail('non-Google token must not continue'));
  assert.equal(nonGoogleResponse.statusCode, 403);
  assert.equal(nonGoogleRequest.auth, undefined);

  const invalidToken = createFirebaseTokenVerifier(() => ({
    verifyIdToken: async () => { throw Object.assign(new Error('expired'), { code: 'auth/id-token-expired' }); },
  }));
  const invalidResponse = responseMock();
  await invalidToken({ headers: { authorization: 'Bearer expired-token' } }, invalidResponse, () => assert.fail('invalid token must not continue'));
  assert.equal(invalidResponse.statusCode, 401);
  assert.equal(invalidResponse.body.code, 'INVALID_AUTH_TOKEN');
});

test('Firebase Admin readiness validates the existing project and service-account key without exposing it', () => {
  const previousProject = process.env.FIREBASE_PROJECT_ID;
  const previousAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  try {
    const { privateKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });
    process.env.FIREBASE_PROJECT_ID = 'fire-counsel';
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
      type: 'service_account',
      project_id: 'fire-counsel',
      client_email: 'test-admin@fire-counsel.iam.gserviceaccount.com',
      private_key: privateKey,
    });
    assert.equal(isFirebaseAdminConfigured(), true);
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = '{invalid';
    assert.equal(isFirebaseAdminConfigured(), false);
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
      type: 'service_account',
      project_id: 'another-project',
      client_email: 'test-admin@example.test',
      private_key: privateKey,
    });
    assert.equal(isFirebaseAdminConfigured(), false);
  } finally {
    if (previousProject === undefined) delete process.env.FIREBASE_PROJECT_ID;
    else process.env.FIREBASE_PROJECT_ID = previousProject;
    if (previousAccount === undefined) delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    else process.env.FIREBASE_SERVICE_ACCOUNT_JSON = previousAccount;
  }
});

test('verified roles come only from explicit trusted claims and examiner/admin routes reject unverified roles', () => {
  assert.deepEqual(rolesFromVerifiedClaims({
    admin: true,
    moderator: false,
    examiner: true,
    roles: ['examiner', 'member', 'owner', 7],
  }), ['admin', 'examiner']);

  const requireExaminerOrAdmin = requireVerifiedRoles('examiner', 'admin');
  const memberResponse = responseMock();
  let memberNext = false;
  requireExaminerOrAdmin({ auth: { userId: 'member-1', roles: ['member'] } }, memberResponse, () => { memberNext = true; });
  assert.equal(memberNext, false);
  assert.equal(memberResponse.statusCode, 403);

  const anonymousResponse = responseMock();
  requireExaminerOrAdmin({ headers: {} }, anonymousResponse, () => assert.fail('missing verified auth must not continue'));
  assert.equal(anonymousResponse.statusCode, 401);

  const examinerResponse = responseMock();
  let examinerNext = false;
  requireExaminerOrAdmin({ auth: { userId: 'examiner-1', roles: ['examiner'] } }, examinerResponse, () => { examinerNext = true; });
  assert.equal(examinerNext, true);
  assert.equal(examinerResponse.statusCode, 200);
});
