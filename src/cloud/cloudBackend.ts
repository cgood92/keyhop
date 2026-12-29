import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { doc, getDoc, getFirestore, serverTimestamp, setDoc } from 'firebase/firestore';
import type { SyncedAccountData } from '../music/types';
import type { FirebaseWebConfig } from './cloudConfig';

export interface CloudUser {
  uid: string;
  email: string | null;
  displayName: string | null;
}

export interface AuthActionResult {
  ok: boolean;
  cancelled?: boolean;
  error?: string;
}

export interface CloudAuthBackend {
  onAuthStateChanged: (cb: (user: CloudUser | null) => void) => () => void;
  signInWithGoogle: () => Promise<AuthActionResult>;
  signInWithEmail: (email: string, password: string) => Promise<AuthActionResult>;
  createAccountWithEmail: (email: string, password: string) => Promise<AuthActionResult>;
  sendPasswordReset: (email: string) => Promise<AuthActionResult>;
  signOut: () => Promise<void>;
  readAccountData: (uid: string) => Promise<SyncedAccountData | null>;
  writeAccountData: (uid: string, data: SyncedAccountData) => Promise<void>;
}

function mapFirebaseError(err: unknown): AuthActionResult {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return { ok: false, cancelled: true };
  }

  switch (code) {
    case 'auth/invalid-email':
      return { ok: false, error: 'Please enter a valid email address.' };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return { ok: false, error: 'Incorrect email or password.' };
    case 'auth/email-already-in-use':
      return { ok: false, error: 'An account with this email already exists.' };
    case 'auth/weak-password':
      return { ok: false, error: 'Password should be at least 6 characters.' };
    case 'auth/too-many-requests':
      return { ok: false, error: 'Too many attempts. Please try again later.' };
    case 'auth/network-request-failed':
      return { ok: false, error: 'Network error. Check your connection and try again.' };
    case 'auth/popup-blocked':
      return { ok: false, error: 'Pop-up was blocked. Allow pop-ups and try again.' };
    default:
      return { ok: false, error: 'Sign-in failed. Please try again.' };
  }
}

function stripUndefined<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createFirebaseBackend(config: FirebaseWebConfig): CloudAuthBackend {
  const app = getApps().length > 0 ? getApp() : initializeApp(config);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({ prompt: 'select_account' });

  return {
    onAuthStateChanged(cb) {
      return onAuthStateChanged(auth, (fbUser) => {
        cb(
          fbUser
            ? {
                uid: fbUser.uid,
                email: fbUser.email,
                displayName: fbUser.displayName,
              }
            : null
        );
      });
    },

    async signInWithGoogle() {
      try {
        await signInWithPopup(auth, googleProvider);
        return { ok: true };
      } catch (err) {
        return mapFirebaseError(err);
      }
    },

    async signInWithEmail(email, password) {
      try {
        await signInWithEmailAndPassword(auth, email.trim(), password);
        return { ok: true };
      } catch (err) {
        return mapFirebaseError(err);
      }
    },

    async createAccountWithEmail(email, password) {
      try {
        await createUserWithEmailAndPassword(auth, email.trim(), password);
        return { ok: true };
      } catch (err) {
        return mapFirebaseError(err);
      }
    },

    async sendPasswordReset(email) {
      try {
        await sendPasswordResetEmail(auth, email.trim());
        return { ok: true };
      } catch (err) {
        return mapFirebaseError(err);
      }
    },

    async signOut() {
      await signOut(auth);
    },

    async readAccountData(uid) {
      const snap = await getDoc(doc(db, 'users', uid));
      if (!snap.exists()) return null;
      const raw = snap.data() as Partial<SyncedAccountData> | undefined;
      if (!raw) return null;
      return {
        activeProfileId: typeof raw.activeProfileId === 'string' ? raw.activeProfileId : 'default',
        profiles: Array.isArray(raw.profiles) ? raw.profiles : [],
        customLevels: Array.isArray(raw.customLevels) ? raw.customLevels : [],
      };
    },

    async writeAccountData(uid, data) {
      const clean = stripUndefined({
        activeProfileId: data.activeProfileId,
        profiles: data.profiles,
        customLevels: data.customLevels,
      });
      await setDoc(doc(db, 'users', uid), {
        schemaVersion: 1,
        ...clean,
        updatedAt: serverTimestamp(),
      });
    },
  };
}
