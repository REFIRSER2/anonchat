import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Shield, Moon, Sun, LogOut, X, Volume2, BellRing, Palette, Plus, Trash2, Check,
  ChevronRight, ChevronLeft, Globe, User, MessageSquare, BellOff, Eye,
  Type, Minimize2, Info, Hash, Send, BookOpen, ToggleLeft, RotateCcw,
  Gamepad2, MapPin, Smile, MessageCircle, FolderTree, GripVertical, Paintbrush,
  Monitor, Power, Download, RefreshCw, Bell, Users, Mic, Headphones,
} from 'lucide-react';
import {
  useAuthStore,
  useUserStore,
  useTheme,
  useFeatureStore,
  useSettingsStore,
} from '@anon-chat/shared';
import type { UserBlock, UserState, ThemePreset, ThemeColors, FeatureFlagKey } from '@anon-chat/shared';
import { useVoiceStore, setPttMode } from '../voice';
import { useTranslation } from 'react-i18next';

const isElectron = !!(window as any).electronAPI?.isElectron;

const SWATCH_KEYS: (keyof ThemeColors)[] = ['bg', 'bgSecondary', 'text', 'bubbleMine', 'bubbleOther'];

const BASE_COLOR_KEYS: (keyof ThemeColors)[] = [
  'bg', 'bgSecondary', 'bgTertiary', 'bgElevated',
  'text', 'textSecondary', 'textTertiary',
  'border', 'borderSecondary',
  'bubbleMine', 'bubbleOther',
];

const ACCENT_COLOR_KEYS: (keyof ThemeColors)[] = [
  'accentColor', 'accentHoverColor',
  'categoryActiveColor', 'categoryActiveTextColor',
  'categoryInactiveColor', 'categoryInactiveTextColor',
];

const ALL_COLOR_KEYS: (keyof ThemeColors)[] = [
  ...BASE_COLOR_KEYS,
  ...ACCENT_COLOR_KEYS,
];

function makeEmptyColors(): ThemeColors {
  return {
    bg: '#1a1a2e',
    bgSecondary: '#16213e',
    bgTertiary: '#0f3460',
    bgElevated: '#1a1a3e',
    text: '#e0e0e0',
    textSecondary: '#a0a0b0',
    textTertiary: '#606070',
    border: '#2a2a4e',
    borderSecondary: '#1e1e3e',
    bubbleMine: '#4a6cf7',
    bubbleOther: '#2a2a4e',
    accentColor: '#5865f2',
    accentHoverColor: '#4752c4',
    categoryActiveColor: '#5865f2',
    categoryActiveTextColor: '#ffffff',
    categoryInactiveColor: '#2b2d31',
    categoryInactiveTextColor: '#b5bac1',
  };
}

function useColorLabelMap(): Record<keyof ThemeColors, string> {
  const { t } = useTranslation();
  return {
    bg: t('settings.colorBg'),
    bgSecondary: t('settings.colorBgSecondary'),
    bgTertiary: t('settings.colorBgTertiary'),
    bgElevated: t('settings.colorBgElevated'),
    text: t('settings.colorText'),
    textSecondary: t('settings.colorTextSecondary'),
    textTertiary: t('settings.colorTextTertiary'),
    border: t('settings.colorBorder'),
    borderSecondary: t('settings.colorBorderSecondary'),
    bubbleMine: t('settings.colorBubbleMine'),
    bubbleOther: t('settings.colorBubbleOther'),
    accentColor: t('settings.colorAccent'),
    accentHoverColor: t('settings.colorAccentHover'),
    categoryActiveColor: t('settings.colorCategoryActive'),
    categoryActiveTextColor: t('settings.colorCategoryActiveText'),
    categoryInactiveColor: t('settings.colorCategoryInactive'),
    categoryInactiveTextColor: t('settings.colorCategoryInactiveText'),
  };
}

function useSoundOptions() {
  const { t } = useTranslation();
  return [
    { value: 'default', label: t('settings.soundDefault') },
    { value: 'soft', label: t('settings.soundSoft') },
    { value: 'bright', label: t('settings.soundBright') },
    { value: 'none', label: t('settings.soundOff') },
  ];
}

/* ============================================================
   Reusable Settings Sub-Components
   ============================================================ */

function SettingsSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-6">
      <h3 className="px-4 py-2 text-[11px] font-semibold text-dark-text-tertiary uppercase tracking-wider">
        {title}
      </h3>
      <div className="bg-dark-bg-secondary mx-3 overflow-hidden divide-y divide-dark-border/50">
        {children}
      </div>
    </div>
  );
}

function SettingsNavItem({
  icon,
  label,
  value,
  onClick,
  danger,
}: {
  icon: React.ReactNode;
  label: string;
  value?: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-dark-bg-tertiary transition-colors"
    >
      <span className={danger ? 'text-red-400' : 'text-dark-text-secondary'}>{icon}</span>
      <span className={`flex-1 text-left text-sm ${danger ? 'text-red-400' : 'text-dark-text'}`}>{label}</span>
      {value && <span className="text-xs text-dark-text-tertiary mr-1">{value}</span>}
      <ChevronRight size={16} className="text-dark-text-tertiary" />
    </button>
  );
}

function SettingsToggleItem({
  icon,
  label,
  description,
  checked,
  onChange,
}: {
  icon: React.ReactNode;
  label: string;
  description?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-3.5">
      <span className="text-dark-text-secondary">{icon}</span>
      <div className="flex-1">
        <span className="text-sm text-dark-text">{label}</span>
        {description && <p className="text-[10px] text-dark-text-tertiary mt-0.5">{description}</p>}
      </div>
      <button
        onClick={() => onChange(!checked)}
        className={`w-11 h-6 transition-colors relative ${
          checked ? 'bg-blue-500' : 'bg-dark-bg-tertiary border border-dark-border'
        }`}
      >
        <div
          className={`w-5 h-5 bg-white shadow-sm absolute top-0.5 transition-transform ${
            checked ? 'translate-x-[22px]' : 'translate-x-0.5'
          }`}
        />
      </button>
    </div>
  );
}

function SettingsInfoItem({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-3.5">
      <span className="text-dark-text-secondary">{icon}</span>
      <span className="flex-1 text-sm text-dark-text">{label}</span>
      <span className="text-xs text-dark-text-tertiary">{value}</span>
    </div>
  );
}

function SettingsSelectItem({
  icon,
  label,
  description,
  value,
  options,
  onChange,
}: {
  icon: React.ReactNode;
  label: string;
  description?: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-3.5">
      <span className="text-dark-text-secondary">{icon}</span>
      <div className="flex-1">
        <span className="text-sm text-dark-text">{label}</span>
        {description && <p className="text-[10px] text-dark-text-tertiary mt-0.5">{description}</p>}
      </div>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="text-xs bg-dark-bg-tertiary text-dark-text border border-dark-border rounded-lg px-2 py-1.5 focus:outline-none focus:border-dark-text-tertiary cursor-pointer"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
    </div>
  );
}

/* ============================================================
   Main SettingsPage
   ============================================================ */

export default function SettingsPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const logout = useAuthStore((s) => s.logout);
  const user = useAuthStore((s) => s.user);
  const {
    theme,
    setTheme,
    currentColors,
    isDark,
    presets,
    customThemes,
    addCustomTheme,
    updateCustomTheme,
    removeCustomTheme,
  } = useTheme();

  // Feature flags
  const featureFlags = useFeatureStore((s) => s.flags);
  const toggleFeature = useFeatureStore((s) => s.toggle);
  const resetFeatures = useFeatureStore((s) => s.resetAll);

  const FEATURE_LIST: { key: FeatureFlagKey; icon: React.ReactNode; label: string; description: string }[] = [
    { key: 'overlayChat', icon: <Gamepad2 size={18} />, label: '게임 오버레이 채팅', description: '게임 중 오버레이로 채팅 표시' },
    { key: 'locationSharing', icon: <MapPin size={18} />, label: '위치 공유', description: '실시간 위치 공유 기능' },
    { key: 'emojiMarket', icon: <Smile size={18} />, label: '이모지 마켓', description: '이모지 팩 마켓플레이스' },
    // threadMessages is now always enabled — removed from UI
    { key: 'roomCategories', icon: <FolderTree size={18} />, label: '방 카테고리', description: '카테고리별 방 정리' },
    { key: 'dragReorder', icon: <GripVertical size={18} />, label: '드래그 정렬', description: '드래그 앤 드롭으로 방 순서 변경' },
    { key: 'customThemes', icon: <Paintbrush size={18} />, label: '커스텀 테마', description: '사용자 정의 테마 편집기' },
  ];

  // Existing modal states
  const [showBlocks, setShowBlocks] = useState(false);
  const [showThemePicker, setShowThemePicker] = useState(false);
  const [showSoundPicker, setShowSoundPicker] = useState(false);
  const [showColorEditor, setShowColorEditor] = useState(false);
  const [showLanguagePicker, setShowLanguagePicker] = useState(false);
  const [editingTheme, setEditingTheme] = useState<ThemePreset | null>(null);

  const soundOptions = useSoundOptions();

  // Settings store (reactive across all components)
  const notifSound = useSettingsStore((s) => s.notificationSound);
  const setNotifSound = useSettingsStore((s) => s.setNotificationSound);
  const messagePreview = useSettingsStore((s) => s.messagePreview);
  const setMessagePreview = useSettingsStore((s) => s.setMessagePreview);
  const enterSend = useSettingsStore((s) => s.enterSend);
  const setEnterSend = useSettingsStore((s) => s.setEnterSend);
  const fontSize = useSettingsStore((s) => s.fontSize);
  const setFontSize = useSettingsStore((s) => s.setFontSize);
  const compactMode = useSettingsStore((s) => s.compactMode);
  const setCompactMode = useSettingsStore((s) => s.setCompactMode);
  const dndMode = useSettingsStore((s) => s.dndMode);
  const setDndMode = useSettingsStore((s) => s.setDndMode);
  const showOnline = useSettingsStore((s) => s.showOnline);
  const setShowOnline = useSettingsStore((s) => s.setShowOnline);
  // Read receipts are always on — no toggle needed
  const overlayNotif = useSettingsStore((s) => s.overlayNotif);
  const setOverlayNotif = useSettingsStore((s) => s.setOverlayNotif);

  // Voice/Audio settings - use pre-initialized devices from voice store
  const voiceInputDeviceId = useVoiceStore((s) => s.inputDeviceId);
  const voiceOutputDeviceId = useVoiceStore((s) => s.outputDeviceId);
  const setVoiceInputDevice = useVoiceStore((s) => s.setInputDevice);
  const setVoiceOutputDevice = useVoiceStore((s) => s.setOutputDevice);
  const audioDevices = useVoiceStore((s) => s.availableDevices);
  const devicesReady = useVoiceStore((s) => s.devicesReady);
  const noiseGateEnabled = useVoiceStore((s) => s.noiseGateEnabled);
  const noiseGateThreshold = useVoiceStore((s) => s.noiseGateThreshold);
  const setNoiseGate = useVoiceStore((s) => s.setNoiseGate);
  const echoCancellation = useVoiceStore((s) => s.echoCancellation);
  const setEchoCancellation = useVoiceStore((s) => s.setEchoCancellation);
  const getInputLevel = useVoiceStore((s) => s.getInputLevel);
  const [micTestActive, setMicTestActive] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [noiseGateLevel, setNoiseGateLevel] = useState(0);
  const micTestRef = useRef<{ active: boolean; stream: MediaStream | null; ctx: AudioContext | null; interval: ReturnType<typeof setInterval> | null }>({ active: false, stream: null, ctx: null, interval: null });

  // PTT settings (Electron only)
  const [pttEnabled, setPttEnabled] = useState(false);
  const [pttKeybind, setPttKeybind] = useState('F13');
  const [pttMode, setPttModeLocal] = useState<'toggle' | 'hold'>('hold');
  const [pttCapturing, setPttCapturing] = useState(false);

  useEffect(() => {
    if (!isElectron) return;
    const electronAPI = (window as any).electronAPI;
    electronAPI?.pttGetConfig?.().then((config: any) => {
      if (config) {
        setPttEnabled(config.enabled ?? false);
        setPttKeybind(config.keybind ?? 'F13');
        setPttModeLocal(config.mode ?? 'hold');
      }
    });
  }, []);

  // Noise gate input level visualization
  useEffect(() => {
    if (!noiseGateEnabled) return;
    const interval = setInterval(() => {
      setNoiseGateLevel(getInputLevel());
    }, 60);
    return () => clearInterval(interval);
  }, [noiseGateEnabled, getInputLevel]);

  // Ensure devices are initialized when entering settings
  useEffect(() => {
    const state = useVoiceStore.getState();
    if (!state.devicesReady) {
      // First-time init (e.g., opened settings before auth completed)
      state.initDevices();
    } else if (state.availableDevices.length === 0) {
      // Devices were "initialized" but list is empty - retry
      state.refreshDevices();
    }
  }, []);

  // Desktop settings (Electron only)
  const [autoStartEnabled, setAutoStartEnabled] = useState(false);
  const [startMinimized, setStartMinimized] = useState(false);

  // Update check state (Electron only)
  type UpdateStatus = 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'up-to-date' | 'error' | 'dev-mode';
  const [appVersion, setAppVersion] = useState<string>('');
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>('idle');
  const [updateVersion, setUpdateVersion] = useState<string>('');
  const [downloadPercent, setDownloadPercent] = useState<number>(0);
  const [updateError, setUpdateError] = useState<string>('');

  useEffect(() => {
    if (!isElectron) return;
    const api = (window as any).electronAPI;
    api.getLoginItemSettings().then((settings: any) => {
      setAutoStartEnabled(settings?.openAtLogin ?? false);
    });
    api.getStartMinimized().then((enabled: boolean) => {
      setStartMinimized(enabled);
    });
  }, []);

  // Fetch app version and listen for auto-update events
  useEffect(() => {
    if (!isElectron) return;
    const api = (window as any).electronAPI;

    // Get current app version
    if (api.getAppVersion) {
      api.getAppVersion().then((version: string) => {
        setAppVersion(version || '');
      });
    }

    // Listen for update events from main process
    api.onUpdateAvailable?.((info: { version: string }) => {
      setUpdateStatus('available');
      setUpdateVersion(info.version);
    });
    api.onDownloadProgress?.((progress: { percent: number }) => {
      setUpdateStatus('downloading');
      setDownloadPercent(Math.round(progress.percent));
    });
    api.onUpdateDownloaded?.((info: { version: string }) => {
      setUpdateStatus('downloaded');
      setUpdateVersion(info.version);
    });
  }, []);

  // Toggle handler - store handles persistence automatically
  const handleToggle = (_key: string, setter: (v: boolean) => void) => (v: boolean) => {
    setter(v);
  };

  const handleSoundSelect = (value: string) => {
    setNotifSound(value);
  };

  const handleLogout = () => {
    if (confirm(t('settings.logoutConfirm'))) {
      // Clear auto-login credentials on explicit logout
      try { localStorage.removeItem('anonchat_auto_login'); } catch { /* ignore */ }
      logout();
    }
  };

  const handleCreateCustomTheme = () => {
    setEditingTheme(null);
    setShowColorEditor(true);
    setShowThemePicker(false);
  };

  const handleEditCustomTheme = (t: ThemePreset) => {
    setEditingTheme(t);
    setShowColorEditor(true);
    setShowThemePicker(false);
  };

  const handleSaveCustomTheme = (themeData: ThemePreset) => {
    if (editingTheme) {
      updateCustomTheme(editingTheme.id, themeData);
      setTheme(themeData.id);
    } else {
      addCustomTheme(themeData);
      setTheme(themeData.id);
    }
    setShowColorEditor(false);
    setEditingTheme(null);
  };

  const handleDeleteCustomTheme = (id: string) => {
    removeCustomTheme(id);
  };

  const currentThemeName = (() => {
    const allThemes = [...presets, ...customThemes];
    const found = allThemes.find((th) => th.id === theme);
    return found?.nameKo || (isDark ? t('settings.dark') : t('settings.light'));
  })();

  const currentLanguageLabel = i18n.language?.startsWith('en')
    ? t('settings.languageEn')
    : t('settings.languageKo');

  const currentSoundLabel =
    soundOptions.find((o) => o.value === notifSound)?.label || t('settings.soundDefault');

  const fontSizeLabels: Record<string, string> = {
    small: '작게',
    medium: '보통',
    large: '크게',
  };

  const handleCheckForUpdates = async () => {
    const api = (window as any).electronAPI;
    if (!api?.checkForUpdates) return;

    setUpdateStatus('checking');
    setUpdateError('');
    try {
      const result = await api.checkForUpdates();
      if (result?.error === 'dev-mode') {
        setUpdateStatus('dev-mode');
      } else if (result?.error) {
        setUpdateStatus('error');
        setUpdateError(result.error);
      } else if (result?.updateAvailable) {
        setUpdateStatus('available');
        setUpdateVersion(result.version || '');
      } else {
        setUpdateStatus('up-to-date');
      }
    } catch (err: any) {
      setUpdateStatus('error');
      setUpdateError(err?.message || '알 수 없는 오류');
    }
  };

  const handleInstallUpdate = () => {
    const api = (window as any).electronAPI;
    api?.installUpdate?.();
  };

  const handleTestNotification = () => {
    const soundType = localStorage.getItem('anonchat_notification_sound') || 'default';
    const cs = getComputedStyle(document.documentElement);
    (window as any).electronAPI.showNotification({
      roomId: 'test',
      roomTitle: t('settings.testRoomTitle'),
      senderNickname: t('settings.testSender'),
      avatarUrl: null,
      content: t('settings.testMessage'),
      type: 'text',
      soundType,
      themeColors: {
        bg: cs.getPropertyValue('--color-bg-tertiary').trim() || '#1a1a1e',
        border: cs.getPropertyValue('--color-border').trim() || 'rgba(255,255,255,0.06)',
        text: cs.getPropertyValue('--color-text').trim() || '#eee',
        textSecondary: cs.getPropertyValue('--color-text-tertiary').trim() || '#888',
        avatarBg: cs.getPropertyValue('--color-bg-secondary').trim() || '#2a2a30',
      },
    });
  };

  // Settings tab state
  type SettingsTab = 'general' | 'chat' | 'voice' | 'privacy' | 'desktop';
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general');

  const settingsTabs: { key: SettingsTab; label: string; icon: React.ReactNode; desktopOnly?: boolean }[] = [
    { key: 'general', label: '일반', icon: <User size={14} /> },
    { key: 'chat', label: '채팅', icon: <MessageSquare size={14} /> },
    { key: 'voice', label: '음성', icon: <Mic size={14} /> },
    { key: 'privacy', label: '개인정보', icon: <Eye size={14} /> },
    ...(isElectron ? [{ key: 'desktop' as SettingsTab, label: '데스크탑', icon: <Monitor size={14} />, desktopOnly: true }] : []),
  ];

  return (
    <div className={isElectron ? 'flex h-full bg-dark-bg' : 'flex flex-col h-full bg-dark-bg'}>
      {/* Desktop: Left sidebar | Web: Top header+tabs */}
      {isElectron ? (
        <div className="w-48 flex-shrink-0 border-r border-dark-border bg-dark-bg-secondary flex flex-col">
          <div className="px-4 pt-6 pb-4">
            <h1 className="text-lg font-bold text-dark-text">{t('settings.title')}</h1>
          </div>
          <nav className="flex-1 px-2">
            {settingsTabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setSettingsTab(tab.key)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium transition-colors ${
                  settingsTab === tab.key
                    ? 'bg-dark-bg text-dark-text'
                    : 'text-dark-text-secondary hover:bg-dark-bg-tertiary hover:text-dark-text'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </nav>
          <div className="px-3 py-3 border-t border-dark-border">
            <button
              onClick={() => navigate(-1)}
              className="w-full flex items-center gap-2 px-3 py-2 text-xs text-dark-text-secondary hover:text-dark-text transition-colors"
            >
              <ChevronLeft size={14} />
              뒤로가기
            </button>
          </div>
        </div>
      ) : (
        <div className="border-b border-dark-border">
          <div className="flex items-center gap-3 p-4 pb-3">
            <button
              onClick={() => navigate(-1)}
              className="text-dark-text-secondary hover:text-dark-text transition-colors"
            >
              <ChevronLeft size={20} />
            </button>
            <h2 className="text-lg font-semibold">{t('settings.title')}</h2>
          </div>
          <div className="flex gap-1 px-4 pb-2 overflow-x-auto">
            {settingsTabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setSettingsTab(tab.key)}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-colors ${
                  settingsTab === tab.key
                    ? 'bg-dark-text text-dark-bg'
                    : 'bg-dark-bg-tertiary text-dark-text-secondary hover:bg-dark-bg-secondary hover:text-dark-text'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Content area */}
      <div className={isElectron ? 'flex-1 overflow-y-auto py-6 px-8' : 'flex-1 overflow-y-auto py-4'}>
        <div className={isElectron ? 'max-w-2xl' : 'max-w-lg mx-auto'}>

          {/* ═══ General Tab ═══ */}
          {settingsTab === 'general' && (
            <>
              {/* Account */}
              <SettingsSection title="계정">
                <SettingsInfoItem
                  icon={<Hash size={18} />}
                  label="고유 태그"
                  value={user?.uniqueTag || '-'}
                />
                <SettingsNavItem
                  icon={<Shield size={18} />}
                  label={t('settings.blockList')}
                  onClick={() => setShowBlocks(true)}
                />
                <SettingsNavItem
                  icon={<LogOut size={18} />}
                  label={t('settings.logout')}
                  onClick={handleLogout}
                  danger
                />
              </SettingsSection>

              {/* Display */}
              <SettingsSection title="화면">
                <SettingsNavItem
                  icon={<Palette size={18} />}
                  label={t('settings.theme')}
                  value={currentThemeName}
                  onClick={() => setShowThemePicker(true)}
                />
                <SettingsNavItem
                  icon={<Globe size={18} />}
                  label={t('settings.language')}
                  value={currentLanguageLabel}
                  onClick={() => setShowLanguagePicker(true)}
                />
                <SettingsNavItem
                  icon={<Type size={18} />}
                  label="글자 크기"
                  value={fontSizeLabels[fontSize] || '보통'}
                  onClick={() => {
                    const sizes: Array<'small' | 'medium' | 'large'> = ['small', 'medium', 'large'];
                    const currentIdx = sizes.indexOf(fontSize);
                    setFontSize(sizes[(currentIdx + 1) % sizes.length]);
                  }}
                />
                <SettingsToggleItem
                  icon={<Minimize2 size={18} />}
                  label="간결 모드"
                  description="채팅 UI를 더 간결하게 표시"
                  checked={compactMode}
                  onChange={handleToggle('anonchat_compact_mode', setCompactMode)}
                />
              </SettingsSection>

              {/* About */}
              <SettingsSection title="정보">
                <SettingsInfoItem
                  icon={<Info size={18} />}
                  label="버전"
                  value="AnonChat v1.0.0"
                />
                <SettingsInfoItem
                  icon={<BookOpen size={18} />}
                  label="오픈소스 라이선스"
                  value=""
                />
              </SettingsSection>
            </>
          )}

          {/* ═══ Chat Tab ═══ */}
          {settingsTab === 'chat' && (
            <>
              <SettingsSection title="채팅">
                <SettingsNavItem
                  icon={<Volume2 size={18} />}
                  label={t('settings.notificationSound')}
                  value={currentSoundLabel}
                  onClick={() => setShowSoundPicker(true)}
                />
                <SettingsToggleItem
                  icon={<MessageSquare size={18} />}
                  label="메시지 미리보기"
                  description="알림에 메시지 내용 표시"
                  checked={messagePreview}
                  onChange={handleToggle('anonchat_message_preview', setMessagePreview)}
                />
                <SettingsToggleItem
                  icon={<Send size={18} />}
                  label="엔터키로 전송"
                  description="Enter 키로 메시지 전송 (Shift+Enter로 줄바꿈)"
                  checked={enterSend}
                  onChange={handleToggle('anonchat_enter_send', setEnterSend)}
                />
              </SettingsSection>

              <SettingsSection title="알림">
                {isElectron && (
                  <SettingsNavItem
                    icon={<BellRing size={18} />}
                    label={t('settings.notificationTest')}
                    onClick={handleTestNotification}
                  />
                )}
                <SettingsToggleItem
                  icon={<BellOff size={18} />}
                  label="방해 금지"
                  description="모든 알림을 일시적으로 차단"
                  checked={dndMode}
                  onChange={handleToggle('anonchat_dnd', setDndMode)}
                />
              </SettingsSection>
            </>
          )}

          {/* ═══ Voice Tab ═══ */}
          {settingsTab === 'voice' && (
            <>
          <SettingsSection title="음성">
            {/* Device refresh + status */}
            {audioDevices.filter((d) => d.kind === 'audioinput').length === 0 && devicesReady && (
              <div className="flex items-center gap-2 px-4 py-2.5 bg-yellow-500/5">
                <span className="text-xs text-yellow-400">장치를 찾을 수 없습니다.</span>
                <button
                  onClick={async () => {
                    // Re-acquire mic permission and refresh devices
                    if (navigator.mediaDevices) {
                      try {
                        const s = await navigator.mediaDevices.getUserMedia({ audio: true });
                        s.getTracks().forEach((t) => t.stop());
                      } catch { /* ignore */ }
                    }
                    await useVoiceStore.getState().refreshDevices();
                  }}
                  className="text-xs text-blue-400 hover:text-blue-300 underline"
                >
                  장치 새로고침
                </button>
              </div>
            )}

            {/* Input device */}
            <div className="flex items-center gap-3 px-4 py-3.5">
              <span className="text-dark-text-secondary"><Mic size={18} /></span>
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-dark-text">입력 장치 (마이크)</span>
                  <button
                    onClick={async () => {
                      if (navigator.mediaDevices) {
                        try {
                          const s = await navigator.mediaDevices.getUserMedia({ audio: true });
                          s.getTracks().forEach((t) => t.stop());
                        } catch { /* ignore */ }
                      }
                      await useVoiceStore.getState().refreshDevices();
                    }}
                    className="text-dark-text-tertiary hover:text-dark-text-secondary transition-colors"
                    title="장치 목록 새로고침"
                  >
                    <RefreshCw size={13} />
                  </button>
                </div>
                <select
                  value={voiceInputDeviceId || ''}
                  onChange={(e) => {
                    const val = e.target.value || undefined;
                    setVoiceInputDevice(val);
                    localStorage.setItem('anonchat_voice_input_device', val || '');
                  }}
                  className="mt-1 w-full bg-dark-bg text-xs text-dark-text border border-dark-border px-2 py-1.5 focus:outline-none focus:border-blue-500"
                >
                  <option value="">기본 장치</option>
                  {audioDevices
                    .filter((d) => d.kind === 'audioinput')
                    .map((d) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label || `마이크 ${d.deviceId.slice(0, 8)}`}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            {/* Output device */}
            <div className="flex items-center gap-3 px-4 py-3.5">
              <span className="text-dark-text-secondary"><Headphones size={18} /></span>
              <div className="flex-1">
                <span className="text-sm text-dark-text">출력 장치 (스피커/헤드셋)</span>
                <select
                  value={voiceOutputDeviceId || ''}
                  onChange={(e) => {
                    const val = e.target.value || undefined;
                    setVoiceOutputDevice(val);
                    localStorage.setItem('anonchat_voice_output_device', val || '');
                  }}
                  className="mt-1 w-full bg-dark-bg text-xs text-dark-text border border-dark-border px-2 py-1.5 focus:outline-none focus:border-blue-500"
                >
                  <option value="">기본 장치</option>
                  {audioDevices
                    .filter((d) => d.kind === 'audiooutput')
                    .map((d) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label || `스피커 ${d.deviceId.slice(0, 8)}`}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            {/* Mic test */}
            <div className="flex items-center gap-3 px-4 py-3.5">
              <span className="text-dark-text-secondary"><Volume2 size={18} /></span>
              <div className="flex-1">
                <span className="text-sm text-dark-text">마이크 테스트</span>
                <div className="flex items-center gap-2 mt-1.5">
                  <button
                    onClick={async () => {
                      // Stop test if already active
                      if (micTestRef.current.active) {
                        micTestRef.current.active = false;
                        if (micTestRef.current.interval) clearInterval(micTestRef.current.interval);
                        micTestRef.current.stream?.getTracks().forEach((t) => t.stop());
                        micTestRef.current.ctx?.close().catch(() => {});
                        micTestRef.current = { active: false, stream: null, ctx: null, interval: null };
                        setMicTestActive(false);
                        setMicLevel(0);
                        return;
                      }
                      try {
                        if (!navigator.mediaDevices) {
                          // In Electron, try IPC to request mic permission first
                          const eAPI = (window as any).electronAPI;
                          if (eAPI?.requestMicPermission) {
                            const perm = await eAPI.requestMicPermission();
                            if (!perm?.granted) {
                              alert('마이크 권한을 얻을 수 없습니다: ' + (perm?.reason || '알 수 없는 오류'));
                              return;
                            }
                          }
                          // After IPC permission, check if mediaDevices is now available
                          if (!navigator.mediaDevices) {
                            alert('오디오 장치에 접근할 수 없습니다. 데스크탑 앱을 재시작해주세요.');
                            return;
                          }
                        }
                        // Try specific device first, fall back to default if stale
                        let stream: MediaStream;
                        try {
                          stream = await navigator.mediaDevices.getUserMedia({
                            audio: voiceInputDeviceId ? { deviceId: { ideal: voiceInputDeviceId } } : true,
                          });
                        } catch {
                          // Stale device ID - fall back to default
                          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                        }

                        // Validate stream has audio tracks
                        const tracks = stream.getAudioTracks();
                        if (tracks.length === 0) {
                          alert('마이크 스트림에 오디오 트랙이 없습니다.');
                          return;
                        }
                        console.log('[MicTest] Stream acquired:', tracks[0].label, 'state:', tracks[0].readyState);

                        const ctx = new AudioContext();
                        if (ctx.state === 'suspended') {
                          await ctx.resume();
                          console.log('[MicTest] AudioContext resumed, state:', ctx.state);
                        }
                        const source = ctx.createMediaStreamSource(stream);
                        const analyser = ctx.createAnalyser();
                        analyser.fftSize = 256;
                        source.connect(analyser);
                        const data = new Uint8Array(analyser.frequencyBinCount);

                        // Use ref to avoid stale closure issues with React state
                        micTestRef.current = { active: true, stream, ctx, interval: null };
                        setMicTestActive(true);

                        // Use setInterval (not requestAnimationFrame) - works in background tabs too
                        micTestRef.current.interval = setInterval(() => {
                          if (!micTestRef.current.active) {
                            if (micTestRef.current.interval) clearInterval(micTestRef.current.interval);
                            stream.getTracks().forEach((t) => t.stop());
                            ctx.close().catch(() => {});
                            return;
                          }
                          analyser.getByteFrequencyData(data);
                          let sum = 0;
                          for (let i = 0; i < data.length; i++) sum += data[i];
                          setMicLevel(Math.min(100, Math.round((sum / data.length / 128) * 100)));
                        }, 50);

                        // Auto stop after 30 seconds
                        setTimeout(() => {
                          if (micTestRef.current.active) {
                            micTestRef.current.active = false;
                            if (micTestRef.current.interval) clearInterval(micTestRef.current.interval);
                            stream.getTracks().forEach((t) => t.stop());
                            ctx.close().catch(() => {});
                            micTestRef.current = { active: false, stream: null, ctx: null, interval: null };
                            setMicTestActive(false);
                            setMicLevel(0);
                          }
                        }, 30000);
                      } catch (err: any) {
                        console.error('Mic test failed:', err);
                        const errMsg = err?.name === 'NotAllowedError'
                          ? '마이크 사용 권한이 거부되었습니다.'
                          : err?.name === 'NotFoundError'
                          ? '마이크가 연결되어 있지 않습니다.'
                          : `마이크 테스트 실패: ${err?.message || '알 수 없는 오류'}`;
                        alert(errMsg);
                      }
                    }}
                    className={`px-3 py-1 text-xs transition-colors ${
                      micTestActive
                        ? 'bg-red-500/20 text-red-400 hover:bg-red-500/30'
                        : 'bg-blue-500/20 text-blue-400 hover:bg-blue-500/30'
                    }`}
                  >
                    {micTestActive ? '테스트 중지' : '테스트 시작'}
                  </button>
                  {micTestActive && (
                    <div className="flex-1 h-2 bg-dark-bg-tertiary rounded-full overflow-hidden">
                      <div
                        className="h-full bg-green-400 rounded-full transition-all duration-75"
                        style={{ width: `${micLevel}%` }}
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Echo Cancellation */}
            <SettingsToggleItem
              icon={<Volume2 size={18} />}
              label="반향 제거 (에코 캔슬레이션)"
              description="음성 반향 및 울림을 줄여줍니다"
              checked={echoCancellation}
              onChange={(v) => setEchoCancellation(v)}
            />

            {/* Noise Gate */}
            <div className="flex items-center gap-3 px-4 py-3.5">
              <span className="text-dark-text-secondary"><Volume2 size={18} /></span>
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-sm text-dark-text">노이즈 게이트</span>
                    <p className="text-[10px] text-dark-text-tertiary mt-0.5">
                      설정한 임계값 이하의 소음을 차단합니다
                    </p>
                  </div>
                  <button
                    onClick={() => setNoiseGate(!noiseGateEnabled, noiseGateThreshold)}
                    className={`w-11 h-6 transition-colors relative ${
                      noiseGateEnabled ? 'bg-blue-500' : 'bg-dark-bg-tertiary border border-dark-border'
                    }`}
                  >
                    <div
                      className={`w-5 h-5 bg-white shadow-sm absolute top-0.5 transition-transform ${
                        noiseGateEnabled ? 'translate-x-[22px]' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>
                {noiseGateEnabled && (
                  <div className="mt-2 space-y-1.5">
                    {/* Input level visualization with threshold indicator */}
                    <div className="relative h-2 bg-dark-bg rounded overflow-hidden">
                      <div
                        className="absolute left-0 top-0 h-full bg-green-400/60 transition-all duration-75"
                        style={{ width: `${noiseGateLevel}%` }}
                      />
                      <div
                        className="absolute top-0 h-full w-0.5 bg-red-400"
                        style={{ left: `${noiseGateThreshold}%` }}
                        title={`임계값: ${noiseGateThreshold}%`}
                      />
                    </div>
                    {/* Threshold slider */}
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={noiseGateThreshold}
                      onChange={(e) => setNoiseGate(true, parseInt(e.target.value))}
                      className="w-full h-1 accent-blue-500"
                    />
                    <div className="flex justify-between text-[9px] text-dark-text-tertiary">
                      <span>민감</span>
                      <span>임계값: {noiseGateThreshold}%</span>
                      <span>둔감</span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Push-to-Talk (Electron only) */}
            {isElectron && (
              <div className="flex items-center gap-3 px-4 py-3.5">
                <span className="text-dark-text-secondary"><Gamepad2 size={18} /></span>
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-sm text-dark-text">Push-to-Talk</span>
                      <p className="text-[10px] text-dark-text-tertiary mt-0.5">
                        단축키로 마이크 제어 (다른 앱에서도 키 입력이 차단되지 않음)
                      </p>
                    </div>
                    <button
                      onClick={async () => {
                        const newEnabled = !pttEnabled;
                        setPttEnabled(newEnabled);
                        await (window as any).electronAPI?.pttSetConfig?.({ enabled: newEnabled });
                      }}
                      className={`w-11 h-6 transition-colors relative ${
                        pttEnabled ? 'bg-blue-500' : 'bg-dark-bg-tertiary border border-dark-border'
                      }`}
                    >
                      <div
                        className={`w-5 h-5 bg-white shadow-sm absolute top-0.5 transition-transform ${
                          pttEnabled ? 'translate-x-[22px]' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>
                  {pttEnabled && (
                    <>
                      {/* Mode selector */}
                      <div className="mt-2 flex items-center gap-2">
                        <span className="text-xs text-dark-text-tertiary">모드:</span>
                        <div className="flex rounded-lg overflow-hidden border border-dark-border">
                          <button
                            onClick={async () => {
                              setPttModeLocal('hold');
                              setPttMode('hold');
                              await (window as any).electronAPI?.pttSetConfig?.({ mode: 'hold' });
                            }}
                            className={`px-3 py-1 text-xs transition-colors ${
                              pttMode === 'hold'
                                ? 'bg-blue-500 text-white'
                                : 'bg-dark-bg text-dark-text-secondary hover:text-dark-text'
                            }`}
                          >
                            누르는 동안
                          </button>
                          <button
                            onClick={async () => {
                              setPttModeLocal('toggle');
                              setPttMode('toggle');
                              await (window as any).electronAPI?.pttSetConfig?.({ mode: 'toggle' });
                            }}
                            className={`px-3 py-1 text-xs transition-colors ${
                              pttMode === 'toggle'
                                ? 'bg-blue-500 text-white'
                                : 'bg-dark-bg text-dark-text-secondary hover:text-dark-text'
                            }`}
                          >
                            토글
                          </button>
                        </div>
                        <span className="text-[10px] text-dark-text-tertiary">
                          {pttMode === 'hold' ? '키를 누르는 동안만 마이크 활성화' : '키를 누를 때마다 마이크 켜기/끄기'}
                        </span>
                      </div>
                      {/* Keybind selector */}
                      <div className="mt-2 flex items-center gap-2">
                        <span className="text-xs text-dark-text-tertiary">단축키:</span>
                        {pttCapturing ? (
                          <div className="flex items-center gap-2">
                            <span className="px-3 py-1 bg-blue-500/20 text-xs text-blue-400 border border-blue-500/30 animate-pulse">
                              키를 누르세요...
                            </span>
                            <button
                              onClick={() => setPttCapturing(false)}
                              className="text-[10px] text-dark-text-tertiary hover:text-dark-text-secondary"
                            >
                              취소
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => {
                              setPttCapturing(true);
                              const handler = async (e: KeyboardEvent) => {
                                e.preventDefault();
                                e.stopPropagation();
                                // Convert browser KeyboardEvent.code to Electron accelerator format
                                // KeyV → V, Digit1 → 1, F13 → F13, Space → Space, etc.
                                let key = e.code;
                                if (key.startsWith('Key')) key = key.slice(3);           // KeyV → V
                                else if (key.startsWith('Digit')) key = key.slice(5);    // Digit1 → 1
                                else if (key === 'Backquote') key = '`';
                                else if (key === 'Space') key = 'Space';
                                else if (key === 'Minus') key = '-';
                                else if (key === 'Equal') key = '=';
                                else if (key === 'BracketLeft') key = '[';
                                else if (key === 'BracketRight') key = ']';
                                else if (key === 'Backslash') key = '\\';
                                else if (key === 'Semicolon') key = ';';
                                else if (key === 'Quote') key = "'";
                                else if (key === 'Comma') key = ',';
                                else if (key === 'Period') key = '.';
                                else if (key === 'Slash') key = '/';
                                // F1-F24, Tab, Enter, Backspace, Delete, Escape, etc. stay as-is
                                let accelerator = key;
                                if (e.ctrlKey) accelerator = `Ctrl+${accelerator}`;
                                if (e.shiftKey) accelerator = `Shift+${accelerator}`;
                                if (e.altKey) accelerator = `Alt+${accelerator}`;
                                setPttKeybind(accelerator);
                                setPttCapturing(false);
                                window.removeEventListener('keydown', handler, true);
                                await (window as any).electronAPI?.pttSetConfig?.({ keybind: accelerator });
                              };
                              window.addEventListener('keydown', handler, true);
                            }}
                            className="px-3 py-1 bg-dark-bg text-xs text-dark-text border border-dark-border hover:border-dark-text-tertiary transition-colors"
                          >
                            {pttKeybind}
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </SettingsSection>
            </>
          )}

          {/* ═══ Privacy Tab ═══ */}
          {settingsTab === 'privacy' && (
            <>
              <SettingsSection title="개인정보">
                <SettingsToggleItem
                  icon={<Eye size={18} />}
                  label="온라인 상태 표시"
                  description="다른 사용자에게 온라인 상태 표시"
                  checked={showOnline}
                  onChange={handleToggle('anonchat_show_online', setShowOnline)}
                />
              </SettingsSection>

              <SettingsSection title="기능 관리">
                {FEATURE_LIST.map((feat) => (
                  <SettingsToggleItem
                    key={feat.key}
                    icon={feat.icon}
                    label={feat.label}
                    description={feat.description}
                    checked={featureFlags[feat.key]}
                    onChange={() => toggleFeature(feat.key)}
                  />
                ))}
                <div className="px-4 py-3">
                  <button
                    onClick={() => {
                      if (confirm('모든 기능 설정을 기본값으로 초기화하시겠습니까?')) {
                        resetFeatures();
                      }
                    }}
                    className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-dark-bg-tertiary text-dark-text-secondary text-xs font-medium hover:text-dark-text hover:bg-dark-bg transition-colors"
                  >
                    <RotateCcw size={14} />
                    기본값으로 초기화
                  </button>
                </div>
              </SettingsSection>
            </>
          )}

          {/* ═══ Desktop Tab (Electron only) ═══ */}
          {settingsTab === 'desktop' && isElectron && (
            <>
            <SettingsSection title="데스크탑">
              <SettingsToggleItem
                icon={<Power size={18} />}
                label="윈도우 시작 시 자동 실행"
                description="컴퓨터를 켤 때 AnonChat이 자동으로 시작됩니다"
                checked={autoStartEnabled}
                onChange={(v) => {
                  setAutoStartEnabled(v);
                  (window as any).electronAPI.setLoginItemSettings(v);
                }}
              />
              <SettingsToggleItem
                icon={<Monitor size={18} />}
                label="트레이로 시작"
                description="시작 시 창을 숨기고 시스템 트레이에서만 실행"
                checked={startMinimized}
                onChange={(v) => {
                  setStartMinimized(v);
                  (window as any).electronAPI.setStartMinimized(v);
                }}
              />
              <SettingsToggleItem
                icon={<Bell size={18} />}
                label="오버레이 알림"
                description="게임 오버레이에서 새 메시지 알림 표시"
                checked={overlayNotif}
                onChange={(v) => {
                  setOverlayNotif(v);
                }}
              />

              {/* Version & Update */}
              <SettingsInfoItem
                icon={<Info size={18} />}
                label="버전"
                value={appVersion ? `v${appVersion}` : 'v1.0.0'}
              />

              {/* Update check / install */}
              {updateStatus === 'downloaded' ? (
                <button
                  onClick={handleInstallUpdate}
                  className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-dark-bg-tertiary transition-colors"
                >
                  <span className="text-green-400"><Download size={18} /></span>
                  <div className="flex-1 text-left">
                    <span className="text-sm text-green-400 font-medium">업데이트 설치</span>
                    <p className="text-[10px] text-dark-text-tertiary mt-0.5">
                      v{updateVersion} 다운로드 완료 — 클릭하면 재시작합니다
                    </p>
                  </div>
                  <ChevronRight size={16} className="text-green-400" />
                </button>
              ) : updateStatus === 'downloading' ? (
                <div className="flex items-center gap-3 px-4 py-3.5">
                  <span className="text-blue-400"><Download size={18} /></span>
                  <div className="flex-1">
                    <span className="text-sm text-dark-text">다운로드 중...</span>
                    <div className="mt-1.5 w-full bg-dark-bg-tertiary rounded-full h-1.5 overflow-hidden">
                      <div
                        className="h-full bg-blue-500 rounded-full transition-all duration-300"
                        style={{ width: `${downloadPercent}%` }}
                      />
                    </div>
                    <p className="text-[10px] text-dark-text-tertiary mt-1">{downloadPercent}%</p>
                  </div>
                </div>
              ) : (
                <button
                  onClick={handleCheckForUpdates}
                  disabled={updateStatus === 'checking'}
                  className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-dark-bg-tertiary transition-colors disabled:opacity-50"
                >
                  <span className="text-dark-text-secondary">
                    <RefreshCw size={18} className={updateStatus === 'checking' ? 'animate-spin' : ''} />
                  </span>
                  <div className="flex-1 text-left">
                    <span className="text-sm text-dark-text">
                      {updateStatus === 'checking' ? '확인 중...' : '업데이트 확인'}
                    </span>
                    {updateStatus === 'up-to-date' && (
                      <p className="text-[10px] text-green-400 mt-0.5">최신 버전입니다</p>
                    )}
                    {updateStatus === 'available' && (
                      <p className="text-[10px] text-blue-400 mt-0.5">
                        업데이트 가능: v{updateVersion}
                      </p>
                    )}
                    {updateStatus === 'dev-mode' && (
                      <p className="text-[10px] text-yellow-400 mt-0.5">
                        개발 모드에서는 자동 업데이트를 사용할 수 없습니다. 프로덕션 빌드에서만 자동 업데이트가 지원됩니다.
                      </p>
                    )}
                    {updateStatus === 'error' && (
                      <p className="text-[10px] text-red-400 mt-0.5">
                        오류: {updateError || '업데이트 확인 실패'}
                      </p>
                    )}
                  </div>
                  <ChevronRight size={16} className="text-dark-text-tertiary" />
                </button>
              )}
            </SettingsSection>
            </>
          )}

        </div>
      </div>

      {/* Modals (all existing modals preserved) */}
      {showBlocks && <BlockListModal onClose={() => setShowBlocks(false)} />}

      {showThemePicker && (
        <ThemePickerModal
          currentTheme={theme}
          presets={presets}
          customThemes={customThemes}
          onSelectTheme={(id) => setTheme(id)}
          onCreateCustom={handleCreateCustomTheme}
          onEditCustom={handleEditCustomTheme}
          onDeleteCustom={handleDeleteCustomTheme}
          onClose={() => setShowThemePicker(false)}
        />
      )}

      {showSoundPicker && (
        <SoundPickerModal
          currentSound={notifSound}
          onSelectSound={handleSoundSelect}
          onClose={() => setShowSoundPicker(false)}
        />
      )}

      {showColorEditor && (
        <CustomThemeEditorModal
          editingTheme={editingTheme}
          onSave={handleSaveCustomTheme}
          onCancel={() => {
            setShowColorEditor(false);
            setEditingTheme(null);
          }}
        />
      )}

      {showLanguagePicker && (
        <LanguagePickerModal onClose={() => setShowLanguagePicker(false)} />
      )}
    </div>
  );
}

/* --- Language Picker Modal --- */

function LanguagePickerModal({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const currentLang = i18n.language?.startsWith('en') ? 'en' : 'ko';

  const languages = [
    { code: 'ko', label: '한국어', description: 'Korean' },
    { code: 'en', label: 'English', description: '영어' },
  ];

  const handleSelect = (code: string) => {
    i18n.changeLanguage(code);
    localStorage.setItem('anonchat_language', code);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-dark-bg-elevated border border-dark-border rounded-2xl w-full max-w-md">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-dark-border">
          <h3 className="text-sm font-semibold">{t('settings.language')}</h3>
          <button
            onClick={onClose}
            className="text-dark-text-tertiary hover:text-dark-text transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Language Options */}
        <div className="p-2">
          {languages.map((lang) => {
            const isSelected = currentLang === lang.code;
            return (
              <button
                key={lang.code}
                onClick={() => handleSelect(lang.code)}
                className={`w-full flex items-center justify-between px-4 py-3 rounded-xl transition-colors ${
                  isSelected
                    ? 'bg-dark-bg-tertiary'
                    : 'hover:bg-dark-bg-tertiary'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Globe
                    size={16}
                    className={isSelected ? 'text-dark-text' : 'text-dark-text-tertiary'}
                  />
                  <div className="text-left">
                    <span className={`text-sm block ${isSelected ? 'font-medium' : 'text-dark-text-secondary'}`}>
                      {lang.label}
                    </span>
                    <span className="text-[10px] text-dark-text-tertiary">
                      {lang.description}
                    </span>
                  </div>
                </div>
                {isSelected && (
                  <Check size={16} className="text-dark-text" />
                )}
              </button>
            );
          })}
        </div>

        <div className="px-4 pb-4">
          <p className="text-[10px] text-dark-text-tertiary text-center">
            {t('settings.languageDescription')}
          </p>
        </div>
      </div>
    </div>
  );
}

/* --- Theme Picker Modal --- */

function ThemePickerModal({
  currentTheme,
  presets,
  customThemes,
  onSelectTheme,
  onCreateCustom,
  onEditCustom,
  onDeleteCustom,
  onClose,
}: {
  currentTheme: string;
  presets: ThemePreset[];
  customThemes: ThemePreset[];
  onSelectTheme: (id: string) => void;
  onCreateCustom: () => void;
  onEditCustom: (theme: ThemePreset) => void;
  onDeleteCustom: (id: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const colorLabelMap = useColorLabelMap();

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-dark-bg-elevated border border-dark-border rounded-2xl w-full max-w-lg">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-dark-border">
          <h3 className="text-sm font-semibold">{t('settings.theme')}</h3>
          <button
            onClick={onClose}
            className="text-dark-text-tertiary hover:text-dark-text transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Theme Grid */}
        <div className="max-h-[60vh] overflow-y-auto p-4">
          {/* Preset Themes */}
          <p className="text-xs text-dark-text-tertiary mb-3 font-medium">{t('settings.presetThemes')}</p>
          <div className="grid grid-cols-2 gap-3 mb-6">
            {presets.map((preset) => (
              <ThemeCard
                key={preset.id}
                theme={preset}
                isSelected={currentTheme === preset.id}
                onClick={() => onSelectTheme(preset.id)}
                colorLabelMap={colorLabelMap}
              />
            ))}
          </div>

          {/* Custom Themes */}
          {customThemes.length > 0 && (
            <>
              <p className="text-xs text-dark-text-tertiary mb-3 font-medium">{t('settings.customThemes')}</p>
              <div className="grid grid-cols-2 gap-3 mb-6">
                {customThemes.map((ct) => (
                  <ThemeCard
                    key={ct.id}
                    theme={ct}
                    isSelected={currentTheme === ct.id}
                    onClick={() => onSelectTheme(ct.id)}
                    onEdit={() => onEditCustom(ct)}
                    onDelete={() => onDeleteCustom(ct.id)}
                    isCustom
                    colorLabelMap={colorLabelMap}
                  />
                ))}
              </div>
            </>
          )}
        </div>

        {/* Create Custom Button */}
        <div className="p-4 border-t border-dark-border">
          <button
            onClick={onCreateCustom}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-dark-text text-dark-bg text-sm font-medium hover:opacity-90 transition-opacity"
          >
            <Plus size={16} />
            {t('settings.createCustomTheme')}
          </button>
        </div>
      </div>
    </div>
  );
}

/* --- Theme Card --- */

function ThemeCard({
  theme,
  isSelected,
  onClick,
  onEdit,
  onDelete,
  isCustom = false,
  colorLabelMap,
}: {
  theme: ThemePreset;
  isSelected: boolean;
  onClick: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  isCustom?: boolean;
  colorLabelMap: Record<keyof ThemeColors, string>;
}) {
  const { t } = useTranslation();

  return (
    <div
      className={`relative cursor-pointer rounded-xl border p-3 transition-all ${
        isSelected
          ? 'border-dark-text ring-1 ring-dark-text'
          : 'border-dark-border hover:border-dark-border-secondary'
      }`}
      onClick={onClick}
    >
      {/* Selected Checkmark */}
      {isSelected && (
        <div className="absolute top-2 right-2 w-5 h-5 bg-dark-text text-dark-bg rounded-full flex items-center justify-center">
          <Check size={12} />
        </div>
      )}

      {/* Color Swatches */}
      <div className="flex gap-1.5 mb-2">
        {SWATCH_KEYS.map((key) => (
          <div
            key={key}
            className="w-6 h-6 rounded-md border border-dark-border-secondary"
            style={{ backgroundColor: theme.colors[key] }}
            title={colorLabelMap[key]}
          />
        ))}
      </div>

      {/* Theme Name */}
      <p className="text-xs font-medium truncate">{theme.nameKo}</p>

      {/* Dark/Light indicator */}
      <p className="text-[10px] text-dark-text-tertiary mt-0.5">
        {theme.isDark ? t('settings.dark') : t('settings.light')}
      </p>

      {/* Custom theme actions */}
      {isCustom && (
        <div className="flex gap-1 mt-2">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onEdit?.();
            }}
            className="text-[10px] text-dark-text-secondary hover:text-dark-text px-1.5 py-0.5 rounded bg-dark-bg-tertiary transition-colors"
          >
            {t('settings.editBtn')}
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDelete?.();
            }}
            className="text-[10px] text-red-500 hover:text-red-400 px-1.5 py-0.5 rounded bg-dark-bg-tertiary transition-colors"
          >
            <Trash2 size={10} />
          </button>
        </div>
      )}
    </div>
  );
}

/* --- Theme Preview Panel --- */

const HIGHLIGHT_RING = '0 0 0 2px rgba(59,130,246,0.7)';

/** Mapping from each color key to which preview data-attribute(s) it highlights */
const COLOR_KEY_TO_PREVIEW: Record<keyof ThemeColors, string[]> = {
  bg: ['sidebar'],
  bgSecondary: ['content'],
  bgTertiary: ['header'],
  bgElevated: ['popup'],
  text: ['text-primary'],
  textSecondary: ['text-secondary'],
  textTertiary: ['text-tertiary'],
  border: ['border-primary'],
  borderSecondary: ['border-secondary'],
  bubbleMine: ['bubble-mine'],
  bubbleOther: ['bubble-other'],
  accentColor: ['accent-active'],
  accentHoverColor: ['accent-active'],
  categoryActiveColor: ['category-active'],
  categoryActiveTextColor: ['category-active'],
  categoryInactiveColor: ['category-inactive'],
  categoryInactiveTextColor: ['category-inactive'],
};

function ThemePreviewPanel({
  colors,
  hoveredKey,
}: {
  colors: ThemeColors;
  hoveredKey: keyof ThemeColors | null;
}) {
  const targets = hoveredKey ? COLOR_KEY_TO_PREVIEW[hoveredKey] ?? [] : [];
  const isLit = (tag: string) => targets.includes(tag);

  const highlight = (tag: string): React.CSSProperties =>
    isLit(tag)
      ? { boxShadow: HIGHLIGHT_RING, transition: 'box-shadow 0.2s ease' }
      : { transition: 'box-shadow 0.2s ease' };

  const textHighlight = (tag: string): React.CSSProperties =>
    isLit(tag)
      ? { textDecoration: 'underline', textDecorationColor: 'rgba(59,130,246,0.7)', textUnderlineOffset: '2px', transition: 'all 0.2s ease' }
      : { transition: 'all 0.2s ease' };

  return (
    <div
      style={{
        background: colors.bg,
        borderRadius: 12,
        overflow: 'hidden',
        border: `1px solid ${colors.border}`,
        fontSize: 10,
        lineHeight: 1.4,
        userSelect: 'none',
      }}
    >
      <div style={{ display: 'flex', height: 220 }}>
        {/* Sidebar */}
        <div
          data-preview="sidebar"
          style={{
            width: 72,
            flexShrink: 0,
            background: colors.bg,
            borderRight: `1px solid ${colors.border}`,
            display: 'flex',
            flexDirection: 'column',
            padding: 8,
            gap: 6,
            ...highlight('sidebar'),
          }}
        >
          <div
            style={{
              color: colors.text,
              fontWeight: 600,
              fontSize: 9,
              marginBottom: 4,
              ...textHighlight('text-primary'),
            }}
          >
            AnonChat
          </div>
          {/* Room list items */}
          {['# general', '# random', '# dev'].map((room, i) => (
            <div
              key={room}
              style={{
                padding: '3px 6px',
                borderRadius: 4,
                background: i === 0 ? colors.bgTertiary : 'transparent',
                color: i === 0 ? colors.text : colors.textSecondary,
                fontSize: 9,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                ...(i === 0 ? highlight('header') : {}),
              }}
            >
              {room}
            </div>
          ))}
          <div style={{ flex: 1 }} />
          <div
            style={{
              color: colors.textTertiary,
              fontSize: 8,
              ...textHighlight('text-tertiary'),
            }}
          >
            3개 방
          </div>
        </div>

        {/* Main content area */}
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            background: colors.bgSecondary,
            ...highlight('content'),
          }}
        >
          {/* Header bar */}
          <div
            data-preview="header"
            style={{
              background: colors.bgTertiary,
              padding: '6px 10px',
              borderBottom: `1px solid ${colors.border}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              ...highlight('header'),
            }}
          >
            <span
              style={{
                color: colors.text,
                fontWeight: 600,
                fontSize: 10,
                ...textHighlight('text-primary'),
              }}
            >
              # general
            </span>
            <span
              style={{
                color: colors.textTertiary,
                fontSize: 8,
                ...textHighlight('text-tertiary'),
              }}
            >
              3명 접속
            </span>
          </div>

          {/* Chat messages area */}
          <div
            style={{
              flex: 1,
              padding: 8,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              overflow: 'hidden',
            }}
          >
            {/* Other person's bubble */}
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 5 }}>
              <div
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: '50%',
                  background: colors.bgTertiary,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  color: colors.textSecondary,
                  fontSize: 8,
                  fontWeight: 600,
                }}
              >
                익
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}>
                <span
                  style={{
                    color: colors.textSecondary,
                    fontSize: 8,
                    ...textHighlight('text-secondary'),
                  }}
                >
                  익명#42
                </span>
                <div
                  data-preview="bubble-other"
                  style={{
                    background: colors.bubbleOther,
                    color: colors.text,
                    padding: '5px 8px',
                    borderRadius: '4px 18px 18px 18px',
                    maxWidth: '80%',
                    fontSize: 10,
                    ...highlight('bubble-other'),
                  }}
                >
                  안녕하세요!
                </div>
                <span
                  style={{
                    color: colors.textTertiary,
                    fontSize: 7,
                    ...textHighlight('text-tertiary'),
                  }}
                >
                  2:30 PM
                </span>
              </div>
            </div>

            {/* My bubble */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
              <div
                data-preview="bubble-mine"
                style={{
                  background: colors.bubbleMine,
                  color: '#ffffff',
                  padding: '5px 8px',
                  borderRadius: '18px 18px 4px 18px',
                  maxWidth: '80%',
                  fontSize: 10,
                  ...highlight('bubble-mine'),
                }}
              >
                좋아요! 테마 작업 중
              </div>
              <span
                style={{
                  color: colors.textTertiary,
                  fontSize: 7,
                  ...textHighlight('text-tertiary'),
                }}
              >
                2:31 PM
              </span>
            </div>

            {/* Another other bubble */}
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 5 }}>
              <div
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: '50%',
                  background: colors.bgTertiary,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  color: colors.textSecondary,
                  fontSize: 8,
                  fontWeight: 600,
                }}
              >
                익
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}>
                <span
                  style={{
                    color: colors.textSecondary,
                    fontSize: 8,
                    ...textHighlight('text-secondary'),
                  }}
                >
                  익명#42
                </span>
                <div
                  data-preview="bubble-other"
                  style={{
                    background: colors.bubbleOther,
                    color: colors.text,
                    padding: '5px 8px',
                    borderRadius: '4px 18px 18px 18px',
                    maxWidth: '80%',
                    fontSize: 10,
                    ...highlight('bubble-other'),
                  }}
                >
                  멋지네요!
                </div>
              </div>
            </div>
          </div>

          {/* Input bar with border examples */}
          <div
            style={{
              borderTop: `1px solid ${colors.border}`,
              padding: '6px 8px',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              ...highlight('border-primary'),
            }}
          >
            <div
              style={{
                flex: 1,
                background: colors.bg,
                border: `1px solid ${colors.borderSecondary}`,
                borderRadius: 6,
                padding: '4px 8px',
                color: colors.textTertiary,
                fontSize: 9,
                ...highlight('border-secondary'),
              }}
            >
              메시지 입력...
            </div>
            <div
              style={{
                width: 22,
                height: 22,
                borderRadius: 6,
                background: colors.bubbleMine,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                ...highlight('bubble-mine'),
              }}
            >
              <span style={{ color: '#fff', fontSize: 10 }}>&#8593;</span>
            </div>
          </div>
        </div>
      </div>

      {/* Popup/elevated element overlay */}
      <div
        data-preview="popup"
        style={{
          margin: '0 8px 8px 8px',
          background: colors.bgElevated,
          border: `1px solid ${colors.border}`,
          borderRadius: 8,
          padding: '6px 10px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          ...highlight('popup'),
        }}
      >
        <div>
          <div
            style={{
              color: colors.text,
              fontSize: 9,
              fontWeight: 600,
              ...textHighlight('text-primary'),
            }}
          >
            팝업 요소
          </div>
          <div
            style={{
              color: colors.textSecondary,
              fontSize: 8,
              marginTop: 1,
              ...textHighlight('text-secondary'),
            }}
          >
            배경 + 텍스트
          </div>
        </div>
        <div
          style={{
            width: 16,
            height: 16,
            borderRadius: 4,
            background: colors.bgTertiary,
            border: `1px solid ${colors.borderSecondary}`,
            ...highlight('header'),
          }}
        />
      </div>

      {/* Category / Accent buttons preview */}
      <div
        style={{
          margin: '0 8px 8px 8px',
          display: 'flex',
          gap: 4,
        }}
      >
        <div
          data-preview="category-active"
          style={{
            flex: 1,
            padding: '4px 8px',
            borderRadius: 6,
            textAlign: 'center',
            fontSize: 9,
            fontWeight: 600,
            background: colors.categoryActiveColor,
            color: colors.categoryActiveTextColor,
            ...highlight('category-active'),
          }}
        >
          활성 탭
        </div>
        <div
          data-preview="category-inactive"
          style={{
            flex: 1,
            padding: '4px 8px',
            borderRadius: 6,
            textAlign: 'center',
            fontSize: 9,
            fontWeight: 500,
            background: colors.categoryInactiveColor,
            color: colors.categoryInactiveTextColor,
            ...highlight('category-inactive'),
          }}
        >
          비활성 탭
        </div>
        <div
          data-preview="accent-active"
          style={{
            flex: 1,
            padding: '4px 8px',
            borderRadius: 6,
            textAlign: 'center',
            fontSize: 9,
            fontWeight: 600,
            background: colors.accentColor,
            color: '#fff',
            ...highlight('accent-active'),
          }}
        >
          강조
        </div>
      </div>
    </div>
  );
}

/* --- Custom Theme Editor Modal --- */

function CustomThemeEditorModal({
  editingTheme,
  onSave,
  onCancel,
}: {
  editingTheme: ThemePreset | null;
  onSave: (theme: ThemePreset) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const colorLabelMap = useColorLabelMap();
  const [themeName, setThemeName] = useState(editingTheme?.nameKo || '');
  const [isDark, setIsDark] = useState(editingTheme?.isDark ?? true);
  const [colors, setColors] = useState<ThemeColors>(
    editingTheme?.colors || makeEmptyColors(),
  );
  const [hoveredColorKey, setHoveredColorKey] = useState<keyof ThemeColors | null>(null);

  const handleColorChange = (key: keyof ThemeColors, value: string) => {
    setColors((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = () => {
    const name = themeName.trim() || t('settings.customThemeDefault');
    const id = editingTheme?.id || `custom-${Date.now()}`;
    onSave({
      id,
      name: name.replace(/\s+/g, '-').toLowerCase(),
      nameKo: name,
      isDark,
      colors,
    });
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-dark-bg-elevated border border-dark-border rounded-2xl w-full max-w-2xl">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-dark-border">
          <h3 className="text-sm font-semibold">
            {editingTheme ? t('settings.editCustomTheme') : t('settings.createCustomTheme')}
          </h3>
          <button
            onClick={onCancel}
            className="text-dark-text-tertiary hover:text-dark-text transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Editor Body - side-by-side on wider screens, stacked on narrow */}
        <div className="max-h-[70vh] overflow-hidden p-4">
          <div className="flex flex-col lg:flex-row gap-4 h-full max-h-[calc(70vh-2rem)]">
            {/* Left: Live Preview - sticky */}
            <div className="lg:w-[320px] flex-shrink-0 lg:self-start lg:sticky lg:top-0">
              <p className="text-xs text-dark-text-tertiary font-medium mb-2">Live Preview</p>
              <ThemePreviewPanel colors={colors} hoveredKey={hoveredColorKey} />
            </div>

            {/* Right: Editor controls - scrollable */}
            <div className="flex-1 space-y-4 min-w-0 overflow-y-auto max-h-[calc(70vh-2rem)] pr-1">
              {/* Theme Name */}
              <div>
                <label className="block text-xs text-dark-text-secondary mb-1.5">{t('settings.themeName')}</label>
                <input
                  type="text"
                  value={themeName}
                  onChange={(e) => setThemeName(e.target.value)}
                  placeholder={t('settings.themeNamePlaceholder')}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-dark-bg-secondary border border-dark-border text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text transition-colors"
                />
              </div>

              {/* isDark Toggle */}
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isDark}
                    onChange={(e) => setIsDark(e.target.checked)}
                    className="w-4 h-4 rounded accent-dark-text"
                  />
                  <span className="text-xs text-dark-text-secondary">
                    {t('settings.darkMode')} {isDark ? <Moon size={12} className="inline" /> : <Sun size={12} className="inline" />}
                  </span>
                </label>
              </div>

              {/* Color Fields - Base */}
              <div className="space-y-2.5">
                <p className="text-xs text-dark-text-tertiary font-medium">{t('settings.colorSettings')}</p>
                {BASE_COLOR_KEYS.map((key) => (
                  <div
                    key={key}
                    className="flex items-center justify-between rounded-lg px-2 py-1 -mx-2 transition-colors"
                    style={{
                      backgroundColor: hoveredColorKey === key ? 'rgba(59,130,246,0.08)' : 'transparent',
                    }}
                    onMouseEnter={() => setHoveredColorKey(key)}
                    onMouseLeave={() => setHoveredColorKey(null)}
                  >
                    <label className="text-xs text-dark-text-secondary">{colorLabelMap[key]}</label>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-dark-text-tertiary font-mono">
                        {colors[key]}
                      </span>
                      <input
                        type="color"
                        value={colors[key]}
                        onChange={(e) => handleColorChange(key, e.target.value)}
                        onFocus={() => setHoveredColorKey(key)}
                        onBlur={() => setHoveredColorKey(null)}
                        className="w-8 h-8 border border-dark-border cursor-pointer bg-transparent"
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Color Fields - Accent */}
              <div className="space-y-2.5">
                <p className="text-xs text-dark-text-tertiary font-medium">{t('settings.accentColorSettings')}</p>
                {ACCENT_COLOR_KEYS.map((key) => (
                  <div
                    key={key}
                    className="flex items-center justify-between rounded-lg px-2 py-1 -mx-2 transition-colors"
                    style={{
                      backgroundColor: hoveredColorKey === key ? 'rgba(59,130,246,0.08)' : 'transparent',
                    }}
                    onMouseEnter={() => setHoveredColorKey(key)}
                    onMouseLeave={() => setHoveredColorKey(null)}
                  >
                    <label className="text-xs text-dark-text-secondary">{colorLabelMap[key]}</label>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-dark-text-tertiary font-mono">
                        {colors[key]}
                      </span>
                      <input
                        type="color"
                        value={colors[key]}
                        onChange={(e) => handleColorChange(key, e.target.value)}
                        onFocus={() => setHoveredColorKey(key)}
                        onBlur={() => setHoveredColorKey(null)}
                        className="w-8 h-8 border border-dark-border cursor-pointer bg-transparent"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Footer Buttons */}
        <div className="flex gap-2 p-4 border-t border-dark-border">
          <button
            onClick={onCancel}
            className="flex-1 py-2.5 px-4 rounded-xl bg-dark-bg-tertiary text-sm font-medium hover:opacity-80 transition-opacity"
          >
            {t('common.cancel')}
          </button>
          <button
            onClick={handleSave}
            className="flex-1 py-2.5 px-4 rounded-xl bg-dark-text text-dark-bg text-sm font-medium hover:opacity-90 transition-opacity"
          >
            {t('common.save')}
          </button>
        </div>
      </div>
    </div>
  );
}

/* --- Sound Picker Modal --- */

function SoundPickerModal({
  currentSound,
  onSelectSound,
  onClose,
}: {
  currentSound: string;
  onSelectSound: (value: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const soundOptions = useSoundOptions();

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-dark-bg-elevated border border-dark-border rounded-2xl w-full max-w-md">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-dark-border">
          <h3 className="text-sm font-semibold">{t('settings.notificationSound')}</h3>
          <button
            onClick={onClose}
            className="text-dark-text-tertiary hover:text-dark-text transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Sound Options */}
        <div className="p-2">
          {soundOptions.map((option) => {
            const isSelected = currentSound === option.value;
            return (
              <button
                key={option.value}
                onClick={() => {
                  onSelectSound(option.value);
                  onClose();
                }}
                className={`w-full flex items-center justify-between px-4 py-3 rounded-xl transition-colors ${
                  isSelected
                    ? 'bg-dark-bg-tertiary'
                    : 'hover:bg-dark-bg-tertiary'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Volume2
                    size={16}
                    className={isSelected ? 'text-dark-text' : 'text-dark-text-tertiary'}
                  />
                  <span className={`text-sm ${isSelected ? 'font-medium' : 'text-dark-text-secondary'}`}>
                    {option.label}
                  </span>
                </div>
                {isSelected && (
                  <Check size={16} className="text-dark-text" />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* --- Block List Modal --- */

function BlockListModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const blockedUsers = useUserStore((s: UserState) => s.blockedUsers);
  const fetchBlocks = useUserStore((s: UserState) => s.fetchBlocks);
  const unblockUser = useUserStore((s: UserState) => s.unblockUser);

  useEffect(() => {
    fetchBlocks();
  }, [fetchBlocks]);

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-dark-bg-elevated border border-dark-border rounded-2xl w-full max-w-md">
        <div className="flex items-center justify-between p-4 border-b border-dark-border">
          <h3 className="text-sm font-semibold">{t('settings.blockList')}</h3>
          <button
            onClick={onClose}
            className="text-dark-text-tertiary hover:text-dark-text-primary transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {blockedUsers.length === 0 ? (
            <p className="text-sm text-dark-text-tertiary text-center py-8">
              {t('settings.noBlocks')}
            </p>
          ) : (
            blockedUsers.map((block: UserBlock) => (
              <div
                key={block.id}
                className="flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-dark-bg-tertiary transition-colors"
              >
                <span className="text-sm text-dark-text-secondary">
                  {block.blockedId.slice(0, 8)}...
                </span>
                <button
                  onClick={() => unblockUser(block.id)}
                  className="text-xs text-red-500 hover:text-red-400 transition-colors px-2 py-1"
                >
                  {t('settings.unblock')}
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
