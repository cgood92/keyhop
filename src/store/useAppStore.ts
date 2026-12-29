import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { BUILT_IN_LEVELS } from '../music/builtInLevels';
import type {
  CalibrationState,
  GameSettings,
  LevelBestRecord,
  LevelDefinition,
  PlayerProfile,
  RoundResult,
  SyncedAccountData,
  ThemeId,
} from '../music/types';

export const MAX_PROFILES = 16;
export const DEFAULT_LEVEL_ID = BUILT_IN_LEVELS[0].id; // Level 1: C Position

export function createDefaultProfile(
  overrides?: Partial<PlayerProfile>
): PlayerProfile {
  return {
    id: 'default',
    name: 'Player 1',
    selectedLevelId: DEFAULT_LEVEL_ID,
    bestRecords: {},
    ...overrides,
  };
}

export function getActiveProfile(
  profiles: PlayerProfile[],
  activeProfileId: string
): PlayerProfile {
  return (
    profiles.find((p) => p.id === activeProfileId) ??
    profiles[0] ??
    createDefaultProfile()
  );
}

export function normalizeSyncedAccountData(
  data: Partial<SyncedAccountData> | null | undefined
): SyncedAccountData {
  const rawProfiles = Array.isArray(data?.profiles) ? data.profiles : [];
  const profiles: PlayerProfile[] = rawProfiles
    .filter((p): p is PlayerProfile => Boolean(p && typeof p.id === 'string' && p.id.trim()))
    .slice(0, MAX_PROFILES)
    .map((p) => ({
      id: p.id.slice(0, 64),
      name: (typeof p.name === 'string' ? p.name.trim() : '').slice(0, 40) || 'Player',
      selectedLevelId:
        typeof p.selectedLevelId === 'string' && p.selectedLevelId
          ? p.selectedLevelId
          : DEFAULT_LEVEL_ID,
      bestRecords:
        p.bestRecords && typeof p.bestRecords === 'object' ? p.bestRecords : {},
    }));

  if (profiles.length === 0) {
    profiles.push(createDefaultProfile());
  }

  const activeProfileId = profiles.some((p) => p.id === data?.activeProfileId)
    ? (data!.activeProfileId as string)
    : profiles[0].id;

  const customLevels = Array.isArray(data?.customLevels)
    ? data.customLevels.slice(0, 100)
    : [];

  return {
    activeProfileId,
    profiles,
    customLevels,
  };
}

interface AppState {
  activeProfileId: string;
  profiles: PlayerProfile[];
  theme: ThemeId;
  customLevels: LevelDefinition[];
  settings: GameSettings;
  calibration: CalibrationState;

  setSelectedLevelId: (id: string) => void;
  setTheme: (theme: ThemeId) => void;
  saveCustomLevel: (level: LevelDefinition) => void;
  deleteCustomLevel: (id: string) => void;
  recordRoundResult: (result: RoundResult) => void;
  updateSettings: (partial: Partial<GameSettings>) => void;
  setCalibration: (partial: Partial<CalibrationState>) => void;
  resetActiveProfileProgress: () => void;

  switchProfile: (id: string) => void;
  addProfile: (name: string) => void;
  renameProfile: (id: string, name: string) => void;
  deleteProfile: (id: string) => void;

  getSyncedData: () => SyncedAccountData;
  applyCloudData: (data: SyncedAccountData) => void;
  resetSyncedData: () => void;
}

const DEFAULT_SETTINGS: GameSettings = {
  inputMode: 'mic',
  selectedMidiInputId: null,
  hideTimer: false,
  landmarkHints: false,
  penalizeWrongNotes: true,
  penaltySeconds: 2.0,
  strictOctave: true,
  soundEffects: true,
  micSensitivity: 0.008,
  micClarityThreshold: 0.8,
};

const DEFAULT_CALIBRATION: CalibrationState = {
  calibrated: false,
  referenceNote: 'G4',
  centsOffset: 0,
  semitoneOffset: 0,
};

type SyncedChangeListener = () => void;
let syncedChangeListener: SyncedChangeListener | null = null;

export function setSyncedChangeListener(listener: SyncedChangeListener | null): void {
  syncedChangeListener = listener;
}

function notifySyncedChange(): void {
  syncedChangeListener?.();
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      activeProfileId: 'default',
      profiles: [createDefaultProfile()],
      theme: 'fruit-smash',
      customLevels: [],
      settings: DEFAULT_SETTINGS,
      calibration: DEFAULT_CALIBRATION,

      setSelectedLevelId: (id) => {
        set((state) => ({
          profiles: state.profiles.map((p) =>
            p.id === state.activeProfileId ? { ...p, selectedLevelId: id } : p
          ),
        }));
        notifySyncedChange();
      },

      setTheme: (theme) => set({ theme }),

      saveCustomLevel: (level) => {
        set((state) => {
          const exists = state.customLevels.some((l) => l.id === level.id);
          const customLevels = exists
            ? state.customLevels.map((l) => (l.id === level.id ? level : l))
            : [level, ...state.customLevels];
          const profiles = state.profiles.map((p) =>
            p.id === state.activeProfileId ? { ...p, selectedLevelId: level.id } : p
          );
          return { customLevels, profiles };
        });
        notifySyncedChange();
      },

      deleteCustomLevel: (id) => {
        set((state) => {
          const customLevels = state.customLevels.filter((l) => l.id !== id);
          const profiles = state.profiles.map((p) => {
            const { [id]: _removed, ...restRecords } = p.bestRecords;
            return {
              ...p,
              selectedLevelId:
                p.selectedLevelId === id ? DEFAULT_LEVEL_ID : p.selectedLevelId,
              bestRecords: restRecords,
            };
          });
          return { customLevels, profiles };
        });
        notifySyncedChange();
      },

      recordRoundResult: (result) => {
        const state = get();
        const active = getActiveProfile(state.profiles, state.activeProfileId);
        const existing = active.bestRecords[result.levelId];
        const nextBestTime =
          existing === undefined
            ? result.effectiveTimeSeconds
            : Math.min(existing.bestTimeSeconds, result.effectiveTimeSeconds);
        const nextStars =
          existing === undefined ? result.stars : Math.max(existing.bestStars, result.stars);
        const nextDiamond = (existing?.diamondPerfect ?? false) || result.diamondPerfect;

        const nextRecord: LevelBestRecord = {
          levelId: result.levelId,
          bestTimeSeconds: nextBestTime,
          bestStars: nextStars,
          diamondPerfect: nextDiamond,
          updatedAt: Date.now(),
        };

        set((curr) => ({
          profiles: curr.profiles.map((p) =>
            p.id === active.id
              ? {
                  ...p,
                  bestRecords: {
                    ...p.bestRecords,
                    [result.levelId]: nextRecord,
                  },
                }
              : p
          ),
        }));
        notifySyncedChange();
      },

      updateSettings: (partial) =>
        set((state) => ({
          settings: { ...state.settings, ...partial },
        })),

      setCalibration: (partial) =>
        set((state) => ({
          calibration: { ...state.calibration, ...partial },
        })),

      resetActiveProfileProgress: () => {
        set((state) => ({
          profiles: state.profiles.map((p) =>
            p.id === state.activeProfileId ? { ...p, bestRecords: {} } : p
          ),
        }));
        notifySyncedChange();
      },

      switchProfile: (id) => {
        const state = get();
        if (state.activeProfileId === id) return;
        if (!state.profiles.some((p) => p.id === id)) return;
        set({ activeProfileId: id });
        notifySyncedChange();
      },

      addProfile: (rawName) => {
        const state = get();
        if (state.profiles.length >= MAX_PROFILES) return;
        const name =
          rawName.trim().slice(0, 40) || `Player ${state.profiles.length + 1}`;
        const id = `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        const nextProfile = createDefaultProfile({ id, name });
        set({
          profiles: [...state.profiles, nextProfile],
          activeProfileId: id,
        });
        notifySyncedChange();
      },

      renameProfile: (id, rawName) => {
        const name = rawName.trim().slice(0, 40);
        if (!name) return;
        set((state) => ({
          profiles: state.profiles.map((p) => (p.id === id ? { ...p, name } : p)),
        }));
        notifySyncedChange();
      },

      deleteProfile: (id) => {
        const state = get();
        if (state.profiles.length <= 1) return;
        const remaining = state.profiles.filter((p) => p.id !== id);
        if (remaining.length === state.profiles.length) return;
        const nextActive =
          state.activeProfileId === id ? remaining[0].id : state.activeProfileId;
        set({
          profiles: remaining,
          activeProfileId: nextActive,
        });
        notifySyncedChange();
      },

      getSyncedData: () => {
        const state = get();
        return {
          activeProfileId: state.activeProfileId,
          profiles: state.profiles,
          customLevels: state.customLevels,
        };
      },

      applyCloudData: (data) => {
        const normalized = normalizeSyncedAccountData(data);
        set({
          activeProfileId: normalized.activeProfileId,
          profiles: normalized.profiles,
          customLevels: normalized.customLevels,
        });
      },

      resetSyncedData: () => {
        const fresh = createDefaultProfile();
        set({
          activeProfileId: fresh.id,
          profiles: [fresh],
          customLevels: [],
        });
      },
    }),
    {
      name: 'keyhop-storage-v1',
      version: 4,
      migrate: (persistedState: unknown, version: number) => {
        const state = (persistedState ?? {}) as Partial<AppState> & {
          selectedLevelId?: string;
          bestRecords?: Record<string, LevelBestRecord>;
        };

        let nextSettings = state.settings;
        if (nextSettings) {
          if (version < 2) {
            nextSettings = {
              ...DEFAULT_SETTINGS,
              ...nextSettings,
              micSensitivity: 0.008,
              micClarityThreshold: 0.8,
            };
          } else if (version < 3) {
            nextSettings = {
              ...DEFAULT_SETTINGS,
              ...nextSettings,
              micSensitivity:
                nextSettings.micSensitivity <= 0.005
                  ? 0.008
                  : nextSettings.micSensitivity,
            };
          }
        }

        let profiles = state.profiles;
        let activeProfileId = state.activeProfileId;

        if (version < 4 || !Array.isArray(profiles) || profiles.length === 0) {
          const migratedProfile = createDefaultProfile({
            selectedLevelId: state.selectedLevelId ?? DEFAULT_LEVEL_ID,
            bestRecords: state.bestRecords ?? {},
          });
          profiles = [migratedProfile];
          activeProfileId = migratedProfile.id;
        }

        return {
          ...state,
          ...(nextSettings ? { settings: nextSettings } : {}),
          profiles,
          activeProfileId: activeProfileId ?? profiles[0].id,
        };
      },
    }
  )
);

export function findLevelById(
  levelId: string,
  customLevels: LevelDefinition[]
): LevelDefinition {
  return (
    customLevels.find((l) => l.id === levelId) ??
    BUILT_IN_LEVELS.find((l) => l.id === levelId) ??
    BUILT_IN_LEVELS[0]
  );
}
