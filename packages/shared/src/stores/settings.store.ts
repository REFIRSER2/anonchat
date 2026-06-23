import { create } from 'zustand';

export type FontSize = 'small' | 'medium' | 'large';

export interface SettingsState {
  // Chat display
  fontSize: FontSize;
  compactMode: boolean;
  enterSend: boolean;
  messagePreview: boolean;

  // Privacy / status
  showOnline: boolean;
  /** @deprecated Read receipts are now always enabled. This field always returns true. */
  readReceipt: true;
  dndMode: boolean;

  // Notification
  notificationSound: string;
  overlayNotif: boolean;

  // Actions
  setFontSize: (size: FontSize) => void;
  setCompactMode: (v: boolean) => void;
  setEnterSend: (v: boolean) => void;
  setMessagePreview: (v: boolean) => void;
  setShowOnline: (v: boolean) => void;
  /** @deprecated No-op. Read receipts are always enabled. */
  setReadReceipt: (v: boolean) => void;
  setDndMode: (v: boolean) => void;
  setNotificationSound: (s: string) => void;
  setOverlayNotif: (v: boolean) => void;
}

const KEYS = {
  fontSize: 'anonchat_font_size',
  compactMode: 'anonchat_compact_mode',
  enterSend: 'anonchat_enter_send',
  messagePreview: 'anonchat_message_preview',
  showOnline: 'anonchat_show_online',
  readReceipt: 'anonchat_read_receipt',
  dndMode: 'anonchat_dnd',
  notificationSound: 'anonchat_notification_sound',
  overlayNotif: 'anonchat_overlay_notif',
} as const;

function getBool(key: string, defaultVal: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    if (v === null) return defaultVal;
    return v === 'true';
  } catch {
    return defaultVal;
  }
}

function getBoolInverted(key: string, defaultVal: boolean): boolean {
  // For keys where default is true and stored as 'false' to disable
  try {
    const v = localStorage.getItem(key);
    if (v === null) return defaultVal;
    return v !== 'false';
  } catch {
    return defaultVal;
  }
}

function getString(key: string, defaultVal: string): string {
  try {
    return localStorage.getItem(key) || defaultVal;
  } catch {
    return defaultVal;
  }
}

function persist(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore
  }
}

export const useSettingsStore = create<SettingsState>((set) => ({
  fontSize: getString(KEYS.fontSize, 'medium') as FontSize,
  compactMode: getBool(KEYS.compactMode, false),
  enterSend: getBoolInverted(KEYS.enterSend, true),
  messagePreview: getBoolInverted(KEYS.messagePreview, true),
  showOnline: getBoolInverted(KEYS.showOnline, true),
  readReceipt: true as const, // Always enabled — no longer user-configurable
  dndMode: getBool(KEYS.dndMode, false),
  notificationSound: getString(KEYS.notificationSound, 'default'),
  overlayNotif: getBoolInverted(KEYS.overlayNotif, true),

  setFontSize: (size) => {
    persist(KEYS.fontSize, size);
    set({ fontSize: size });
  },
  setCompactMode: (v) => {
    persist(KEYS.compactMode, String(v));
    set({ compactMode: v });
  },
  setEnterSend: (v) => {
    persist(KEYS.enterSend, String(v));
    set({ enterSend: v });
  },
  setMessagePreview: (v) => {
    persist(KEYS.messagePreview, String(v));
    set({ messagePreview: v });
  },
  setShowOnline: (v) => {
    persist(KEYS.showOnline, String(v));
    set({ showOnline: v });
  },
  setReadReceipt: (_v) => {
    // No-op: read receipts are always enabled
  },
  setDndMode: (v) => {
    persist(KEYS.dndMode, String(v));
    set({ dndMode: v });
  },
  setNotificationSound: (s) => {
    persist(KEYS.notificationSound, s);
    set({ notificationSound: s });
  },
  setOverlayNotif: (v) => {
    persist(KEYS.overlayNotif, String(v));
    set({ overlayNotif: v });
  },
}));
