// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CloudAuthBackend, CloudUser } from '../cloud/cloudBackend';
import { getFirebaseConfig } from '../cloud/cloudConfig';
import { AUTH_HINT_KEY, CloudSyncController } from '../cloud/cloudSync';
import type { LevelDefinition, SyncedAccountData } from '../music/types';
import {
  DEFAULT_LEVEL_ID,
  createDefaultProfile,
  getActiveProfile,
  useAppStore,
} from '../store/useAppStore';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

function createFakeBackend() {
  let authListener: ((user: CloudUser | null) => void) | null = null;
  const docs = new Map<string, SyncedAccountData>();
  let failWrites = false;

  const backend: CloudAuthBackend = {
    onAuthStateChanged: (cb) => {
      authListener = cb;
      return () => {
        authListener = null;
      };
    },
    signInWithGoogle: vi.fn(async () => {
      authListener?.({ uid: 'user-1', email: 'a@example.com', displayName: 'Alice' });
      return { ok: true };
    }),
    signInWithEmail: vi.fn(async (email) => {
      authListener?.({ uid: 'user-1', email, displayName: null });
      return { ok: true };
    }),
    createAccountWithEmail: vi.fn(async (email) => {
      authListener?.({ uid: 'user-2', email, displayName: null });
      return { ok: true };
    }),
    sendPasswordReset: vi.fn(async () => ({ ok: true })),
    signOut: vi.fn(async () => {
      authListener?.(null);
    }),
    readAccountData: vi.fn(async (uid) => docs.get(uid) ?? null),
    writeAccountData: vi.fn(async (uid, data) => {
      if (failWrites) throw new Error('offline');
      docs.set(uid, JSON.parse(JSON.stringify(data)) as SyncedAccountData);
    }),
  };

  return {
    backend,
    docs,
    setFailWrites: (v: boolean) => {
      failWrites = v;
    },
    emitUser: (user: CloudUser | null) => {
      authListener?.(user);
    },
  };
}

const SAMPLE_CONFIG = {
  apiKey: 'AIzaTest',
  authDomain: 'keyhop-app.firebaseapp.com',
  projectId: 'keyhop-app',
  appId: '1:123:web:abc',
};

const SAMPLE_CUSTOM_LEVEL: LevelDefinition = {
  id: 'custom-1',
  name: 'My Scales',
  subtitle: 'Treble: 2 notes × 2',
  clef: 'treble',
  category: 'custom',
  notes: [{ note: 'C4' }, { note: 'D4' }],
  repeats: 2,
};

describe('getFirebaseConfig', () => {
  it('returns null when any required env var is missing', () => {
    expect(getFirebaseConfig({})).toBeNull();
    expect(
      getFirebaseConfig({
        VITE_FIREBASE_API_KEY: 'key',
        VITE_FIREBASE_AUTH_DOMAIN: 'auth',
        VITE_FIREBASE_PROJECT_ID: 'proj',
      })
    ).toBeNull();
  });

  it('parses required and optional env vars', () => {
    const cfg = getFirebaseConfig({
      VITE_FIREBASE_API_KEY: ' key ',
      VITE_FIREBASE_AUTH_DOMAIN: 'auth.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'proj',
      VITE_FIREBASE_APP_ID: '1:2:web:3',
      VITE_FIREBASE_STORAGE_BUCKET: 'proj.appspot.com',
    });
    expect(cfg).toEqual({
      apiKey: 'key',
      authDomain: 'auth.firebaseapp.com',
      projectId: 'proj',
      appId: '1:2:web:3',
      storageBucket: 'proj.appspot.com',
    });
  });
});

describe('multi-profile store', () => {
  beforeEach(() => {
    useAppStore.getState().resetSyncedData();
    useAppStore.getState().setTheme('fruit-smash');
    useAppStore.getState().setCalibration({ calibrated: true, centsOffset: 5 });
  });

  it('isolates bestRecords and selectedLevelId per profile while sharing customLevels', () => {
    const store = useAppStore.getState();
    store.renameProfile('default', 'Emma');
    store.saveCustomLevel(SAMPLE_CUSTOM_LEVEL);
    store.recordRoundResult({
      levelId: SAMPLE_CUSTOM_LEVEL.id,
      levelName: SAMPLE_CUSTOM_LEVEL.name,
      totalNotes: 4,
      rawTimeSeconds: 5,
      penaltyTimeSeconds: 0,
      effectiveTimeSeconds: 5,
      avgSecondsPerNote: 1.25,
      wrongAttempts: 0,
      stars: 5,
      diamondPerfect: true,
      isNewBest: true,
    });

    store.addProfile('Liam');
    const stateAfterAdd = useAppStore.getState();
    const liam = getActiveProfile(stateAfterAdd.profiles, stateAfterAdd.activeProfileId);
    expect(liam.name).toBe('Liam');
    expect(liam.bestRecords).toEqual({});
    expect(liam.selectedLevelId).toBe(DEFAULT_LEVEL_ID);
    expect(stateAfterAdd.customLevels).toHaveLength(1);

    // Resetting Liam's progress doesn't affect Emma or calibration
    store.resetActiveProfileProgress();
    const emma = useAppStore.getState().profiles.find((p) => p.name === 'Emma')!;
    expect(emma.bestRecords[SAMPLE_CUSTOM_LEVEL.id]?.bestStars).toBe(5);
    expect(useAppStore.getState().calibration.calibrated).toBe(true);

    // Deleting custom level cleans up all profiles
    store.deleteCustomLevel(SAMPLE_CUSTOM_LEVEL.id);
    const updatedEmma = useAppStore.getState().profiles.find((p) => p.name === 'Emma')!;
    expect(useAppStore.getState().customLevels).toHaveLength(0);
    expect(updatedEmma.bestRecords[SAMPLE_CUSTOM_LEVEL.id]).toBeUndefined();
    expect(updatedEmma.selectedLevelId).toBe(DEFAULT_LEVEL_ID);
  });

  it('keeps at least one profile when deleting and preserves device settings on resetSyncedData', () => {
    const store = useAppStore.getState();
    store.deleteProfile('default');
    expect(useAppStore.getState().profiles).toHaveLength(1);

    store.addProfile('Noah');
    const noahId = useAppStore.getState().activeProfileId;
    store.deleteProfile(noahId);
    expect(useAppStore.getState().profiles).toHaveLength(1);
    expect(useAppStore.getState().activeProfileId).toBe('default');

    store.setTheme('space');
    store.resetSyncedData();
    expect(useAppStore.getState().theme).toBe('space');
    expect(useAppStore.getState().calibration.calibrated).toBe(true);
    expect(useAppStore.getState().profiles).toHaveLength(1);
    expect(useAppStore.getState().profiles[0].name).toBe('Player 1');
  });
});

describe('CloudSyncController', () => {
  it('never loads Firebase backend for anonymous users', () => {
    const storage = createMemoryStorage();
    const loadBackend = vi.fn();
    let localData: SyncedAccountData = {
      activeProfileId: 'default',
      profiles: [createDefaultProfile()],
      customLevels: [],
    };

    const controller = new CloudSyncController({
      config: SAMPLE_CONFIG,
      storage,
      loadBackend,
      getLocalData: () => localData,
      applyCloudData: (d) => {
        localData = d;
      },
      resetLocalData: () => {},
      writeDebounceMs: 0,
    });

    controller.init();
    expect(loadBackend).not.toHaveBeenCalled();
    expect(controller.getState()).toEqual({ configured: true, user: null });
    controller.destroy();
  });

  it('loads cloud state as source of truth on sign-in and propagates edits/deletes + sign-out reset', async () => {
    const storage = createMemoryStorage();
    const fake = createFakeBackend();
    const cloudDoc: SyncedAccountData = {
      activeProfileId: 'p-kid',
      profiles: [
        createDefaultProfile({ id: 'p-kid', name: 'Kid A', selectedLevelId: 'level-3' }),
      ],
      customLevels: [SAMPLE_CUSTOM_LEVEL],
    };
    fake.docs.set('user-1', cloudDoc);

    let localData: SyncedAccountData = {
      activeProfileId: 'default',
      profiles: [createDefaultProfile()],
      customLevels: [],
    };
    const resetLocalData = vi.fn(() => {
      localData = {
        activeProfileId: 'default',
        profiles: [createDefaultProfile()],
        customLevels: [],
      };
    });

    const controller = new CloudSyncController({
      config: SAMPLE_CONFIG,
      storage,
      loadBackend: async () => fake.backend,
      getLocalData: () => localData,
      applyCloudData: (d) => {
        localData = d;
      },
      resetLocalData,
      writeDebounceMs: 0,
    });

    controller.init();
    const res = await controller.signInWithGoogle();
    expect(res.ok).toBe(true);
    await Promise.resolve();
    await Promise.resolve();

    expect(storage.getItem(AUTH_HINT_KEY)).toBe('1');
    expect(localData.profiles[0].name).toBe('Kid A');
    expect(localData.customLevels).toHaveLength(1);

    // Deleting a custom level locally writes updated state to Firestore
    localData = { ...localData, customLevels: [] };
    controller.notifyLocalChange();
    await Promise.resolve();
    expect(fake.docs.get('user-1')?.customLevels).toEqual([]);

    // Offline write failure retries on 'online'
    fake.setFailWrites(true);
    localData = {
      ...localData,
      profiles: [createDefaultProfile({ id: 'p-kid', name: 'Kid Renamed' })],
    };
    controller.notifyLocalChange();
    await Promise.resolve();
    expect(fake.docs.get('user-1')?.profiles[0].name).toBe('Kid A');

    fake.setFailWrites(false);
    window.dispatchEvent(new Event('online'));
    await Promise.resolve();
    expect(fake.docs.get('user-1')?.profiles[0].name).toBe('Kid Renamed');

    // Sign out clears auth hint and resets local synced data for shared-device safety
    await controller.signOut();
    expect(storage.getItem(AUTH_HINT_KEY)).toBeNull();
    expect(resetLocalData).toHaveBeenCalledTimes(1);
    expect(localData.profiles[0].name).toBe('Player 1');
    // Cloud doc remains intact
    expect(fake.docs.get('user-1')?.profiles[0].name).toBe('Kid Renamed');
    controller.destroy();
  });

  it('seeds cloud when signing into a brand-new account with no Firestore doc', async () => {
    const storage = createMemoryStorage();
    const fake = createFakeBackend();
    let localData: SyncedAccountData = {
      activeProfileId: 'default',
      profiles: [createDefaultProfile({ name: 'Local Kid' })],
      customLevels: [SAMPLE_CUSTOM_LEVEL],
    };

    const controller = new CloudSyncController({
      config: SAMPLE_CONFIG,
      storage,
      loadBackend: async () => fake.backend,
      getLocalData: () => localData,
      applyCloudData: (d) => {
        localData = d;
      },
      resetLocalData: () => {},
      writeDebounceMs: 0,
    });

    controller.init();
    await controller.createAccountWithEmail('new@example.com', 'password123');
    await Promise.resolve();
    await Promise.resolve();

    expect(fake.docs.get('user-2')?.profiles[0].name).toBe('Local Kid');
    expect(fake.docs.get('user-2')?.customLevels).toHaveLength(1);
    controller.destroy();
  });
});
