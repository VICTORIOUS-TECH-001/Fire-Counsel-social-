import { createPrivateKey } from 'node:crypto';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';

const APP_NAME = 'fire-counsel-social-api';
let cachedAuth: Auth | undefined;

export class FirebaseAdminConfigurationError extends Error {
  readonly code = 'FIREBASE_ADMIN_NOT_READY';

  constructor() {
    super('Firebase Admin authentication is not configured correctly.');
    this.name = 'FirebaseAdminConfigurationError';
  }
}

function loadServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) throw new FirebaseAdminConfigurationError();

  let account: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('invalid');
    account = parsed as Record<string, unknown>;
  } catch {
    throw new FirebaseAdminConfigurationError();
  }

  const projectId = process.env.FIREBASE_PROJECT_ID?.trim() || 'fire-counsel';
  const accountProjectId = typeof account.project_id === 'string' ? account.project_id.trim() : '';
  const clientEmail = typeof account.client_email === 'string' ? account.client_email.trim() : '';
  const rawPrivateKey = typeof account.private_key === 'string' ? account.private_key : '';
  const privateKey = rawPrivateKey.replace(/\\n/g, '\n');
  if (account.type !== 'service_account' || !projectId || !clientEmail || !privateKey || accountProjectId !== projectId) {
    throw new FirebaseAdminConfigurationError();
  }
  try {
    createPrivateKey(privateKey);
  } catch {
    throw new FirebaseAdminConfigurationError();
  }

  return {
    projectId,
    serviceAccount: {
      projectId: accountProjectId,
      clientEmail,
      privateKey,
    },
  };
}

export function isFirebaseAdminConfigured(): boolean {
  try {
    loadServiceAccount();
    return true;
  } catch {
    return false;
  }
}

export function getFirebaseAdminAuth(): Auth {
  if (cachedAuth) return cachedAuth;
  try {
    const { projectId, serviceAccount } = loadServiceAccount();
    const existing = getApps().find((app) => app.name === APP_NAME);
    const app = existing ?? initializeApp({ credential: cert(serviceAccount), projectId }, APP_NAME);
    cachedAuth = getAuth(app);
    return cachedAuth;
  } catch {
    throw new FirebaseAdminConfigurationError();
  }
}
