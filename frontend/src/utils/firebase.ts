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
    const cred = await signInWithPopup(auth, provider);
    return await cred.user.getIdToken(true);
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw err;
  }
}

export async function consumeGoogleRedirectToken(): Promise<string | null> {
  if (!isFirebaseConfigured()) return null;
  const auth = getFirebaseAuth();
  const result = await getRedirectResult(auth);
  if (result?.user) {
    return result.user.getIdToken(true);
  }
  return null;
}

export async function signOutGoogle(): Promise<void> {
  if (!isFirebaseConfigured()) return;
  try {
    await fbSignOut(getFirebaseAuth());
  } catch {
    // ignore client signout errors
  }
}
