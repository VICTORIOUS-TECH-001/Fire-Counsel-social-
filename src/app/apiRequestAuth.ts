export interface ApiRequestIdentityOptions {
  requestUrl: string;
  origin: string;
  headers: Headers;
  isProduction: boolean;
  activeUserId: string;
  getIdToken: () => Promise<string>;
}

const FIREBASE_PROTECTED_PATH = /^\/api\/(?:bootstrap$|exams(?:\/|$)|examiner(?:\/|$)|admin(?:\/|$))/;

/** Apply identity headers without ever accepting roles from browser state. */
export async function applyApiRequestIdentity({
  requestUrl,
  origin,
  headers,
  isProduction,
  activeUserId,
  getIdToken,
}: ApiRequestIdentityOptions): Promise<Headers> {
  const result = new Headers(headers);
  const trustedOrigin = new URL(origin).origin;
  const target = new URL(requestUrl, trustedOrigin);
  const firebaseProtectedRequest = FIREBASE_PROTECTED_PATH.test(target.pathname);

  result.delete('x-role');
  result.delete('x-user-role');
  result.delete('x-admin-studio');

  if (isProduction) {
    // Never let the mock selector or caller-supplied headers impersonate an
    // account in a production build, including on unprotected API routes.
    result.delete('x-user-id');
    if (firebaseProtectedRequest) {
      if (target.origin !== trustedOrigin) {
        throw new Error('Fire Counsel authentication is only sent to its same-origin API.');
      }
      result.set('Authorization', `Bearer ${await getIdToken()}`);
    }
  } else {
    // The seeded user selector is a local-preview convenience only.
    result.set('x-user-id', activeUserId);
  }

  return result;
}
