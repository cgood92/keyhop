import type { SyncedAccountData } from '../music/types';
import type { AuthActionResult, CloudAuthBackend, CloudUser } from './cloudBackend';
import type { FirebaseWebConfig } from './cloudConfig';
import { getFirebaseConfig } from './cloudConfig';

export const AUTH_HINT_KEY = 'keyhop-auth-hint';

export interface CloudSyncState {
  configured: boolean;
  user: CloudUser | null;
}

export interface CloudSyncOptions {
  config?: FirebaseWebConfig | null;
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  loadBackend?: (config: FirebaseWebConfig) => Promise<CloudAuthBackend>;
  getLocalData: () => SyncedAccountData;
  applyCloudData: (data: SyncedAccountData) => void;
  resetLocalData: () => void;
  writeDebounceMs?: number;
}

export class CloudSyncController {
  private readonly config: FirebaseWebConfig | null;
  private readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  private readonly loadBackendFn: (config: FirebaseWebConfig) => Promise<CloudAuthBackend>;
  private readonly getLocalData: () => SyncedAccountData;
  private readonly applyCloudData: (data: SyncedAccountData) => void;
  private readonly resetLocalData: () => void;
  private readonly writeDebounceMs: number;

  private backendPromise: Promise<CloudAuthBackend> | null = null;
  private backend: CloudAuthBackend | null = null;
  private unsubAuth: (() => void) | null = null;
  private user: CloudUser | null = null;
  private pendingWrite = false;
  private writeTimer: ReturnType<typeof setTimeout> | null = null;
  private initialized = false;
  private listeners = new Set<(state: CloudSyncState) => void>();

  constructor(options: CloudSyncOptions) {
    this.config = options.config !== undefined ? options.config : getFirebaseConfig();
    this.storage =
      options.storage !== undefined
        ? options.storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    this.loadBackendFn =
      options.loadBackend ??
      (async (cfg) => {
        const mod = await import('./cloudBackend');
        return mod.createFirebaseBackend(cfg);
      });
    this.getLocalData = options.getLocalData;
    this.applyCloudData = options.applyCloudData;
    this.resetLocalData = options.resetLocalData;
    this.writeDebounceMs = options.writeDebounceMs ?? 250;
  }

  getState(): CloudSyncState {
    return {
      configured: this.config !== null,
      user: this.user,
    };
  }

  subscribe(listener: (state: CloudSyncState) => void): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snapshot = this.getState();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  init(): void {
    if (this.initialized || !this.config) return;
    this.initialized = true;

    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleOnline);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }

    if (this.storage?.getItem(AUTH_HINT_KEY) === '1') {
      void this.ensureBackend();
    }
  }

  destroy(): void {
    if (this.writeTimer) {
      clearTimeout(this.writeTimer);
      this.writeTimer = null;
    }
    this.unsubAuth?.();
    this.unsubAuth = null;
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnline);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    this.initialized = false;
  }

  private handleOnline = (): void => {
    if (!this.user) return;
    if (this.pendingWrite) {
      void this.flushWrite();
    } else {
      void this.pullFromCloud();
    }
  };

  private handleVisibilityChange = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      if (this.user && !this.pendingWrite) {
        void this.pullFromCloud();
      }
    }
  };

  private async ensureBackend(): Promise<CloudAuthBackend | null> {
    if (!this.config) return null;
    if (this.backend) return this.backend;
    if (!this.backendPromise) {
      this.backendPromise = this.loadBackendFn(this.config).then((b) => {
        this.backend = b;
        this.unsubAuth = b.onAuthStateChanged((nextUser) => {
          void this.handleAuthChange(nextUser);
        });
        return b;
      });
    }
    return this.backendPromise;
  }

  private async handleAuthChange(nextUser: CloudUser | null): Promise<void> {
    const prevUid = this.user?.uid ?? null;
    this.user = nextUser;

    if (nextUser) {
      this.storage?.setItem(AUTH_HINT_KEY, '1');
      this.emit();
      if (nextUser.uid !== prevUid) {
        await this.pullFromCloud(true);
      }
    } else {
      this.storage?.removeItem(AUTH_HINT_KEY);
      this.pendingWrite = false;
      if (this.writeTimer) {
        clearTimeout(this.writeTimer);
        this.writeTimer = null;
      }
      this.emit();
    }
  }

  async pullFromCloud(seedIfMissing = false): Promise<void> {
    if (!this.user || !this.backend) return;
    const uid = this.user.uid;
    try {
      const remote = await this.backend.readAccountData(uid);
      if (this.user?.uid !== uid) return;
      if (remote) {
        this.applyCloudData(remote);
      } else if (seedIfMissing) {
        await this.backend.writeAccountData(uid, this.getLocalData());
      }
    } catch {
      // Offline or transient network error — keep current state silently
    }
  }

  notifyLocalChange(): void {
    if (!this.user || !this.backend) return;
    this.pendingWrite = true;
    if (this.writeTimer) {
      clearTimeout(this.writeTimer);
    }
    if (this.writeDebounceMs <= 0) {
      void this.flushWrite();
      return;
    }
    this.writeTimer = setTimeout(() => {
      this.writeTimer = null;
      void this.flushWrite();
    }, this.writeDebounceMs);
  }

  async flushWrite(): Promise<void> {
    if (!this.user || !this.backend) return;
    const uid = this.user.uid;
    try {
      await this.backend.writeAccountData(uid, this.getLocalData());
      if (this.user?.uid === uid) {
        this.pendingWrite = false;
      }
    } catch {
      this.pendingWrite = true;
    }
  }

  async signInWithGoogle(): Promise<AuthActionResult> {
    const backend = await this.ensureBackend();
    if (!backend) return { ok: false, error: 'Cloud sign-in is not configured.' };
    return backend.signInWithGoogle();
  }

  async signInWithEmail(email: string, password: string): Promise<AuthActionResult> {
    const backend = await this.ensureBackend();
    if (!backend) return { ok: false, error: 'Cloud sign-in is not configured.' };
    return backend.signInWithEmail(email, password);
  }

  async createAccountWithEmail(email: string, password: string): Promise<AuthActionResult> {
    const backend = await this.ensureBackend();
    if (!backend) return { ok: false, error: 'Cloud sign-in is not configured.' };
    return backend.createAccountWithEmail(email, password);
  }

  async sendPasswordReset(email: string): Promise<AuthActionResult> {
    const backend = await this.ensureBackend();
    if (!backend) return { ok: false, error: 'Cloud sign-in is not configured.' };
    return backend.sendPasswordReset(email);
  }

  async signOut(): Promise<void> {
    this.storage?.removeItem(AUTH_HINT_KEY);
    this.pendingWrite = false;
    if (this.writeTimer) {
      clearTimeout(this.writeTimer);
      this.writeTimer = null;
    }
    const backend = await this.ensureBackend();
    if (backend) {
      await backend.signOut();
    }
    this.user = null;
    this.resetLocalData();
    this.emit();
  }
}
