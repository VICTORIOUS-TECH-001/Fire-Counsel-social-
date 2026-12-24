import { getApps, initializeApp, type FirebaseOptions } from '@firebase/app';
import { getAuth, type Auth } from '@firebase/auth';

// These are the public Web SDK settings used by Fire Counsel's existing Google
// sign-in. They identify the Firebase project; they are not Admin credentials.
// Optional Vite overrides let deployment keep the public config in its own
// client settings without changing the service-account secret on the server.
const firebaseConfig: FirebaseOptions = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyA8dUZ2F2cMVVxN8j9DoplnOqDBaCi0-gg',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'fire-counsel.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'fire-counsel',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'fire-counsel.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '754484132934',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:754484132934:web:d39c2075187f754a195e47',
};

let firebaseAuth: Auth | null = null;
let firebaseAuthSetupError: string | null = null;

try {
  if (!firebaseConfig.apiKey || !firebaseConfig.authDomain || !firebaseConfig.projectId || !firebaseConfig.appId) {
    throw new Error('Firebase Web configuration is incomplete.');
  }

  // Reuse Fire Counsel's default Firebase app so Firebase Auth can restore the
  // existing Google session. ExamMark deliberately does not create a second
  // account or show a separate sign-in flow.
  const existingApp = getApps().find((app) => app.name === '[DEFAULT]');
  if (existingApp && (
    existingApp.options.projectId !== firebaseConfig.projectId
    || existingApp.options.apiKey !== firebaseConfig.apiKey
  )) {
    throw new Error('The active Firebase app does not match Fire Counsel.');
  }
  const app = existingApp ?? initializeApp(firebaseConfig);
  firebaseAuth = getAuth(app);
} catch {
  // Keep the local mock workspace usable, but fail closed for production API
  // calls when the existing Fire Counsel Firebase app cannot be restored.
  firebaseAuthSetupError = 'The existing Fire Counsel Google session could not be initialized.';
}

export { firebaseAuth, firebaseAuthSetupError };

/**
 * Reuse the current Fire Counsel Google session and return its Firebase ID
 * token. This never starts a sign-in or accepts an identity supplied by UI.
 */
export async function getGoogleIdToken(forceRefresh = false): Promise<string> {
  if (!firebaseAuth) {
    throw new Error(firebaseAuthSetupError || 'Firebase authentication is unavailable.');
  }

  await firebaseAuth.authStateReady();
  const user = firebaseAuth.currentUser;
  if (!user) {
    throw new Error('Use your existing Fire Counsel Google session to continue. No separate ExamMark sign-in is needed.');
  }

  const tokenResult = await user.getIdTokenResult(forceRefresh);
  if (firebaseAuth.currentUser !== user) {
    throw new Error('Your Fire Counsel account changed. Refresh the page and try again.');
  }
  const firebaseClaims = tokenResult.claims.firebase as { sign_in_provider?: unknown } | undefined;
  if (firebaseClaims?.sign_in_provider !== 'google.com') {
    throw new Error('Continue with the Google account you already use for Fire Counsel.');
  }

  const token = await user.getIdToken(forceRefresh);
  if (firebaseAuth.currentUser !== user) {
    throw new Error('Your Fire Counsel account changed. Refresh the page and try again.');
  }
  return token;
}
