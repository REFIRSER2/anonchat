import { create } from 'zustand';

export interface FeatureFlags {
  overlayChat: boolean;       // Game overlay chat
  locationSharing: boolean;   // Location sharing
  emojiMarket: boolean;       // Emoji marketplace
  /** @deprecated Thread messages are now always enabled. */
  threadMessages: true;       // Thread/reply system — always on
  roomCategories: boolean;    // Room category organization
  dragReorder: boolean;       // Drag-and-drop room reordering
  customThemes: boolean;      // Custom theme editor
}

export type FeatureFlagKey = keyof FeatureFlags;

const STORAGE_KEY = 'anonchat_feature_flags';

const DEFAULT_FLAGS: FeatureFlags = {
  overlayChat: true,
  locationSharing: true,
  emojiMarket: true,
  threadMessages: true,
  roomCategories: true,
  dragReorder: true,
  customThemes: true,
};

function loadFlags(): FeatureFlags {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      // Merge with defaults so new flags get default values
      // Force threadMessages to always be true (no longer user-configurable)
      return { ...DEFAULT_FLAGS, ...parsed, threadMessages: true };
    }
  } catch {
    // ignore parse errors
  }
  return { ...DEFAULT_FLAGS };
}

function saveFlags(flags: FeatureFlags): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(flags));
  } catch {
    // ignore storage errors
  }
}

export interface FeatureState {
  flags: FeatureFlags;
  isEnabled: (flag: FeatureFlagKey) => boolean;
  toggle: (flag: FeatureFlagKey) => void;
  setFlag: (flag: FeatureFlagKey, value: boolean) => void;
  resetAll: () => void;
}

export const useFeatureStore = create<FeatureState>((set, get) => ({
  flags: loadFlags(),

  isEnabled: (flag: FeatureFlagKey) => {
    return get().flags[flag] ?? true;
  },

  toggle: (flag: FeatureFlagKey) => {
    const current = get().flags;
    const updated = { ...current, [flag]: !current[flag] };
    saveFlags(updated);
    set({ flags: updated });
  },

  setFlag: (flag: FeatureFlagKey, value: boolean) => {
    const current = get().flags;
    const updated = { ...current, [flag]: value };
    saveFlags(updated);
    set({ flags: updated });
  },

  resetAll: () => {
    const defaults = { ...DEFAULT_FLAGS };
    saveFlags(defaults);
    set({ flags: defaults });
  },
}));
