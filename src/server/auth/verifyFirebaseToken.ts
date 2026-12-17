import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { getFirebaseAdminAuth, FirebaseAdminConfigurationError } from './firebaseAdmin.ts';

export interface VerifiedRequestAuth {
  userId: string;
  email?: string;
  name?: string;
  picture?: string;
  emailVerified: boolean;
  authTime: number | null;
  roles: string[];
}

export interface FirebaseAuthenticatedRequest extends Request {
  /** Set only after Firebase Admin verifies the Bearer ID token and revocation state. */
  auth?: VerifiedRequestAuth;
}

interface FireCounselTokenClaims extends DecodedIdToken {
  admin?: unknown;
  examiner?: unknown;
  moderator?: unknown;
  roles?: unknown;
}

const SERVER_CREDENTIAL_CODES = new Set([
  'auth/insufficient-permission',
  'auth/internal-error',
  'auth/invalid-credential',
  'auth/project-not-found',
]);
const ALLOWED_CUSTOM_ROLES = new Set(['admin', 'moderator', 'examiner']);

export function rolesFromVerifiedClaims(claims: FireCounselTokenClaims): string[] {
  const roles = new Set<string>();
  if (claims.admin === true) roles.add('admin');
  if (claims.moderator === true) roles.add('moderator');
  if (claims.examiner === true) roles.add('examiner');
  if (Array.isArray(claims.roles)) {
    for (const role of claims.roles) {
      if (typeof role === 'string' && ALLOWED_CUSTOM_ROLES.has(role)) roles.add(role);
    }
  }
  return [...roles];
}

export function createFirebaseTokenVerifier(
  authProvider: () => Pick<ReturnType<typeof getFirebaseAdminAuth>, 'verifyIdToken'> = getFirebaseAdminAuth,
) {
  return async function verifyFirebaseToken(req: Request, res: Response, next: NextFunction) {
    const match = /^Bearer\s+([^\s]+)$/i.exec(String(req.headers.authorization ?? '').trim());
    if (!match || match[1].length > 8192) {
      return res.status(401).json({ error: 'Use your existing Fire Counsel Google session to continue. No separate ExamMark sign-in is needed.', code: 'AUTH_REQUIRED' });
    }

    let auth: Pick<ReturnType<typeof getFirebaseAdminAuth>, 'verifyIdToken'>;
    try {
      auth = authProvider();
    } catch {
      return res.status(503).json({ error: 'Authentication service is unavailable.', code: 'FIREBASE_ADMIN_NOT_READY' });
    }

    try {
      // Check revocation as well as signature, audience, issuer, and expiration.
      const decoded = await auth.verifyIdToken(match[1], true) as FireCounselTokenClaims;
      // Match the existing Fire Counsel sign-in policy; a linked Google provider
      // is insufficient unless this Firebase session was established with Google.
      if (decoded.firebase?.sign_in_provider !== 'google.com') {
        return res.status(403).json({ error: 'Use the Google session you already use for Fire Counsel.', code: 'GOOGLE_SIGN_IN_REQUIRED' });
      }
      if (typeof decoded.uid !== 'string' || !decoded.uid.trim()) {
        return res.status(401).json({ error: 'Authentication token is not valid.', code: 'INVALID_AUTH_TOKEN' });
      }

      (req as FirebaseAuthenticatedRequest).auth = {
        userId: decoded.uid,
        ...(typeof decoded.email === 'string' ? { email: decoded.email } : {}),
        ...(typeof decoded.name === 'string' ? { name: decoded.name } : {}),
        ...(typeof decoded.picture === 'string' ? { picture: decoded.picture } : {}),
        emailVerified: decoded.email_verified === true,
        authTime: Number.isInteger(decoded.auth_time) ? decoded.auth_time : null,
        roles: rolesFromVerifiedClaims(decoded),
      };
      return next();
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
      if (error instanceof FirebaseAdminConfigurationError || SERVER_CREDENTIAL_CODES.has(code) || code.startsWith('app/')) {
        console.error('Firebase token verification could not use server credentials:', code || 'configuration_error');
        return res.status(503).json({ error: 'Authentication service is unavailable.', code: 'FIREBASE_ADMIN_NOT_READY' });
      }
      console.warn('Firebase ID token verification failed:', code || 'invalid_token');
      return res.status(401).json({ error: 'Authentication token is invalid, expired, revoked, or disabled.', code: 'INVALID_AUTH_TOKEN' });
    }
  };
}

export function requireVerifiedRoles(...allowedRoles: Array<'admin' | 'moderator' | 'examiner'>) {
  const allowed = new Set(allowedRoles);
  return function requireVerifiedRole(req: Request, res: Response, next: NextFunction) {
    const auth = (req as FirebaseAuthenticatedRequest).auth;
    if (!auth?.userId) {
      return res.status(401).json({ error: 'Authentication required.', code: 'AUTH_REQUIRED' });
    }
    if (!auth.roles.some((role) => allowed.has(role as 'admin' | 'moderator' | 'examiner'))) {
      return res.status(403).json({ error: 'The verified account does not have the required role.', code: 'ROLE_REQUIRED' });
    }
    return next();
  };
}

export const verifyFirebaseToken = createFirebaseTokenVerifier();
