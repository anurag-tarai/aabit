import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut as fbSignOut,
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const REDIRECT_FLAG = 'aabit_google_redirect_pending';

export function isFirebaseConfigured(): boolean {
  return Boolean(firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId);
}

function getFirebaseAuth() {
  const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  return getAuth(app);
}

export async function signInWithGooglePopup(): Promise<string | null> {
  if (!isFirebaseConfigured()) {
    throw new Error('Google Sign-In is temporarily unavailable. Please try again later.');
  }
  const auth = getFirebaseAuth();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    localStorage.removeItem(REDIRECT_FLAG);
    const cred = await signInWithPopup(auth, provider);
    return await cred.user.getIdToken(true);
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      localStorage.setItem(REDIRECT_FLAG, '1');
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw err;
  }
}

export async function consumeGoogleRedirectToken(): Promise<{ token: string | null; dropped: boolean }> {
  if (!isFirebaseConfigured()) return { token: null, dropped: false };
  const wasPending = localStorage.getItem(REDIRECT_FLAG) === '1';
  const auth = getFirebaseAuth();
  const result = await getRedirectResult(auth);
  if (result?.user) {
    localStorage.removeItem(REDIRECT_FLAG);
    return { token: await result.user.getIdToken(true), dropped: false };
  }
  if (wasPending) {
    localStorage.removeItem(REDIRECT_FLAG);
    return { token: null, dropped: true };
  }
  return { token: null, dropped: false };
}

export async function signOutGoogle(): Promise<void> {
  if (!isFirebaseConfigured()) return;
  try {
    localStorage.removeItem(REDIRECT_FLAG);
    await fbSignOut(getFirebaseAuth());
  } catch {
    // ignore
  }
}
