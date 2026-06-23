import { useState, useEffect, useCallback, useRef } from 'react';
import { Outlet, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  MessageCircle, Users, Store, X, Shield, Settings, Megaphone,
  Download, Bell, LayoutGrid, Smile, Bot, Hash, Copy, Check,
} from 'lucide-react';
import {
  useAuthStore,
  getActiveBanners,
  trackBannerClick,
  getPinnedNotices,
  getUnreadCounts,
  getSocket,
  SERVER_EVENTS,
  getBannerRotationInterval,
  getAppVersion,
} from '@anon-chat/shared';
import type { AppBanner, AppNotice } from '@anon-chat/shared';


const isElectron = !!(window as any).electronAPI?.isElectron;
const isElectronChild = !!(window as any).electronAPI?.isChildWindow;

// Smooth page transition wrapper with slide + fade
function PageTransition({ children, locationKey }: { children: React.ReactNode; locationKey: string }) {
  const [phase, setPhase] = useState<'enter' | 'visible'>('visible');
  const prevKey = useRef(locationKey);

  useEffect(() => {
    if (prevKey.current !== locationKey) {
      prevKey.current = locationKey;
      setPhase('enter');
      const raf = requestAnimationFrame(() => {
        requestAnimationFrame(() => setPhase('visible'));
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [locationKey]);

  return (
    <div
      className="flex-1 flex flex-col min-w-0 min-h-0"
      style={{
        transition: 'opacity 180ms ease-out, transform 180ms ease-out',
        opacity: phase === 'visible' ? 1 : 0,
        transform: phase === 'visible' ? 'translateY(0)' : 'translateY(6px)',
      }}
    >
      {children}
    </div>
  );
}

export default function MainLayout() {
  const authUser = useAuthStore((s) => s.user);
  const location = useLocation();
  const navigate = useNavigate();
  const isInChat = location.pathname.startsWith('/room/');
  // Hide chrome for sub-pages like /user/:id, /notices/:id, /settings, /admin, /more, /boards/*
  const isSubPage = location.pathname.startsWith('/user/') ||
    location.pathname.startsWith('/notices/') ||
    location.pathname.startsWith('/boards/') ||
    location.pathname === '/settings' ||
    location.pathname === '/admin' ||
    location.pathname === '/more';

  const [banners, setBanners] = useState<AppBanner[]>([]);
  const [bannerIndex, setBannerIndex] = useState(0);
  const bannerTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const bannerHoveredRef = useRef(false);
  const [bannerRotationMs, setBannerRotationMs] = useState(10000);

  // Pinned notices
  const [pinnedNotices, setPinnedNotices] = useState<AppNotice[]>([]);
  const [dismissedNoticeIds, setDismissedNoticeIds] = useState<Set<string>>(() => {
    try {
      const stored = localStorage.getItem('anonchat_dismissed_notices');
      return stored ? new Set(JSON.parse(stored)) : new Set();
    } catch { return new Set(); }
  });
  const [pinnedNoticeIdx, setPinnedNoticeIdx] = useState(0);

  // Total unread badge for the chat tab
  const [totalUnread, setTotalUnread] = useState(0);

  // Track rooms actively viewed in ALL Electron windows
  const activeRoomsRef = useRef<Set<string>>(new Set());

  // Auto-update banner state (Electron only)
  const [updateState, setUpdateState] = useState<'idle' | 'downloading' | 'downloaded'>('idle');
  const [downloadPercent, setDownloadPercent] = useState(0);
  const [updateVersion, setUpdateVersion] = useState('');
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);

  // Web version update check (non-Electron)
  const [webUpdateAvailable, setWebUpdateAvailable] = useState(false);
  const [webNewVersion, setWebNewVersion] = useState('');
  const [webUpdateDismissed, setWebUpdateDismissed] = useState(false);

  // Check for updates periodically via server API (works for both Web and Electron)
  // Electron: electron-updater may fail on external networks, so API check is a fallback
  useEffect(() => {
    const eApi = (window as any).electronAPI;

    const checkUpdate = async () => {
      try {
        // Get local version
        let localVersion: string | null = null;
        if (isElectron && eApi?.getAppVersion) {
          localVersion = await eApi.getAppVersion();
        } else {
          localVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '';
        }
        if (!localVersion) return;

        // Compare with server version
        const result = await getAppVersion();
        const serverVersion = result.data?.version;
        if (serverVersion && serverVersion !== localVersion) {
          if (isElectron) {
            // Try electron-updater as well (works on local network)
            eApi?.checkForUpdates?.();
          }
          // Show API-based update banner (works everywhere)
          setWebUpdateAvailable(true);
          setWebNewVersion(serverVersion);
          setWebUpdateDismissed(false);
        }
      } catch {
        // silent
      }
    };

    // First check after 10 seconds, then every 5 minutes
    const initialTimer = setTimeout(checkUpdate, 10000);
    const interval = setInterval(checkUpdate, 5 * 60 * 1000);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, []);

  // More dropdown
  const [moreOpen, setMoreOpen] = useState(false);
  const [tagCopied, setTagCopied] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);

  // Close more dropdown on outside click
  useEffect(() => {
    if (!moreOpen) return;
    const handler = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [moreOpen]);

  const refreshUnreadTotal = useCallback(async () => {
    try {
      const result = await getUnreadCounts();
      const counts: Record<string, number> = result.data;
      const total = Object.values(counts).reduce((sum, c) => sum + c, 0);
      setTotalUnread(total);
    } catch {
      // silent
    }
  }, []);

  // Listen for active rooms updates from all Electron windows
  useEffect(() => {
    const eApi = (window as any).electronAPI;
    if (!eApi?.onActiveRoomsUpdate) return;
    if (eApi.getActiveRooms) {
      eApi.getActiveRooms().then((roomIds: string[]) => {
        activeRoomsRef.current = new Set(roomIds);
      });
    }
    const cleanup = eApi.onActiveRoomsUpdate((roomIds: string[]) => {
      const prevSize = activeRoomsRef.current.size;
      activeRoomsRef.current = new Set(roomIds);
      if (roomIds.length > prevSize) {
        refreshUnreadTotal();
      }
    });
    return () => {
      if (typeof cleanup === 'function') cleanup();
    };
  }, [refreshUnreadTotal]);

  // Listen for auto-update IPC events from Electron main process
  useEffect(() => {
    const eApi = (window as any).electronAPI;
    if (!eApi?.isElectron) return;

    const cleanups: Array<() => void> = [];

    if (eApi.onUpdateAvailable) {
      const off = eApi.onUpdateAvailable((info: any) => {
        setUpdateState('downloading');
        setDownloadPercent(0);
        setUpdateBannerDismissed(false);
        if (info?.version) setUpdateVersion(info.version);
      });
      if (typeof off === 'function') cleanups.push(off);
    }

    if (eApi.onDownloadProgress) {
      const off = eApi.onDownloadProgress((progress: any) => {
        const pct = typeof progress === 'number' ? progress : progress?.percent ?? 0;
        setDownloadPercent(Math.round(pct));
      });
      if (typeof off === 'function') cleanups.push(off);
    }

    if (eApi.onUpdateDownloaded) {
      const off = eApi.onUpdateDownloaded((info: any) => {
        setUpdateState('downloaded');
        setUpdateBannerDismissed(false);
        if (info?.version) setUpdateVersion(info.version);
      });
      if (typeof off === 'function') cleanups.push(off);
    }

    return () => { cleanups.forEach((fn) => fn()); };
  }, []);

  // Auto-update banner JSX
  const updateBanner = isElectron && updateState !== 'idle' && !updateBannerDismissed ? (
    <div
      className="flex-shrink-0 transition-all duration-300 ease-in-out"
      style={{ maxHeight: 40, overflow: 'hidden' }}
    >
      {updateState === 'downloading' ? (
        <div className="flex items-center gap-2 px-4 h-[36px] bg-blue-600/20 border-b border-blue-500/30">
          <Download size={14} className="text-blue-400 flex-shrink-0 animate-pulse" />
          <span className="text-xs text-blue-300 font-medium truncate">
            업데이트 다운로드 중... {downloadPercent}%
          </span>
          <div className="flex-1 h-1.5 bg-blue-900/40 rounded-full overflow-hidden min-w-[60px] max-w-[160px]">
            <div
              className="h-full bg-blue-400 rounded-full transition-all duration-300 ease-out"
              style={{ width: `${downloadPercent}%` }}
            />
          </div>
          <button
            onClick={() => setUpdateBannerDismissed(true)}
            className="p-0.5 text-blue-400/60 hover:text-blue-300 rounded transition-colors flex-shrink-0"
            title="닫기"
          >
            <X size={13} />
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2 px-4 h-[36px] bg-green-600/20 border-b border-green-500/30">
          <Download size={14} className="text-green-400 flex-shrink-0" />
          <span className="text-xs text-green-300 font-medium truncate">
            새 버전{updateVersion ? ` (v${updateVersion})` : ''}이 준비되었습니다
          </span>
          <button
            onClick={() => (window as any).electronAPI?.installUpdate?.()}
            className="ml-auto px-2.5 py-0.5 text-[11px] font-semibold bg-green-500 hover:bg-green-400 text-white rounded transition-colors flex-shrink-0"
          >
            지금 설치
          </button>
          <button
            onClick={() => setUpdateBannerDismissed(true)}
            className="p-0.5 text-green-400/60 hover:text-green-300 rounded transition-colors flex-shrink-0"
            title="닫기"
          >
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  ) : null;

  // API-based update banner (works for both Web and Electron external network)
  // For Electron: shows when electron-updater hasn't detected the update (external network)
  // Skipped if electron-updater already showing its own banner
  const webUpdateBanner = webUpdateAvailable && !webUpdateDismissed && !(isElectron && updateState !== 'idle') ? (
    <div
      className="flex-shrink-0 transition-all duration-300 ease-in-out"
      style={{ maxHeight: 40, overflow: 'hidden' }}
    >
      <div className="flex items-center gap-2 px-4 h-[36px] bg-green-600/20 border-b border-green-500/30">
        <Download size={14} className="text-green-400 flex-shrink-0" />
        <span className="text-xs text-green-300 font-medium truncate">
          새 버전{webNewVersion ? ` (v${webNewVersion})` : ''}이 있습니다
        </span>
        <button
          onClick={() => {
            if (isElectron) {
              // In Electron, try triggering electron-updater download
              (window as any).electronAPI?.checkForUpdates?.();
            } else {
              window.location.reload();
            }
          }}
          className="ml-auto px-2.5 py-0.5 text-[11px] font-semibold bg-green-500 hover:bg-green-400 text-white rounded transition-colors flex-shrink-0"
        >
          {isElectron ? '업데이트 확인' : '새로고침'}
        </button>
        <button
          onClick={() => setWebUpdateDismissed(true)}
          className="p-0.5 text-green-400/60 hover:text-green-300 rounded transition-colors flex-shrink-0"
          title="닫기"
        >
          <X size={13} />
        </button>
      </div>
    </div>
  ) : null;

  // Fetch unread counts on mount + every 2 minutes
  useEffect(() => {
    refreshUnreadTotal();
    const interval = setInterval(refreshUnreadTotal, 120000);
    return () => clearInterval(interval);
  }, [refreshUnreadTotal]);

  // Increment unread when new message arrives for a room user is not viewing
  useEffect(() => {
    const socket = getSocket();
    const handleNewMessage = (data: any) => {
      const currentUserId = useAuthStore.getState().user?.id;
      if (data.userId === currentUserId) return;
      if (window.location.pathname.includes(`/room/${data.roomId}`)) return;
      if (activeRoomsRef.current.has(data.roomId)) return;
      setTotalUnread((prev) => prev + 1);
    };
    socket.on(SERVER_EVENTS.CHAT_MESSAGE_NEW, handleNewMessage);
    return () => { socket.off(SERVER_EVENTS.CHAT_MESSAGE_NEW, handleNewMessage); };
  }, []);

  // Reset unread total when navigating into a room
  useEffect(() => {
    if (isInChat) {
      const timer = setTimeout(refreshUnreadTotal, 1000);
      return () => clearTimeout(timer);
    }
  }, [isInChat, refreshUnreadTotal]);

  // Re-fetch on window focus
  useEffect(() => {
    const handleFocus = () => refreshUnreadTotal();
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [refreshUnreadTotal]);

  // In Electron child windows, render only the content (no chrome)
  if (isElectronChild) {
    return (
      <div className="flex flex-col h-full bg-dark-bg-secondary text-dark-text">
        <Outlet />
      </div>
    );
  }

  // Electron: start on profile page (disabled — now starts on chat)
  // useEffect(() => {
  //   if (isElectron && location.pathname === '/') {
  //     navigate('/profile', { replace: true });
  //   }
  // }, []);

  // Fetch app banners
  useEffect(() => {
    getActiveBanners().then((r) => setBanners(r.data)).catch(() => {});
    const interval = setInterval(() => {
      getActiveBanners().then((r) => setBanners(r.data)).catch(() => {});
    }, 60000);
    return () => clearInterval(interval);
  }, []);

  // Fetch pinned notices
  useEffect(() => {
    getPinnedNotices().then((r) => setPinnedNotices(r.data || [])).catch(() => {});
    const interval = setInterval(() => {
      getPinnedNotices().then((r) => setPinnedNotices(r.data || [])).catch(() => {});
    }, 120000);
    return () => clearInterval(interval);
  }, []);

  const visiblePinnedNotices = pinnedNotices.filter((n) => !dismissedNoticeIds.has(n.id));

  const dismissNotice = useCallback((noticeId: string) => {
    setDismissedNoticeIds((prev) => {
      const next = new Set(prev);
      next.add(noticeId);
      localStorage.setItem('anonchat_dismissed_notices', JSON.stringify([...next]));
      return next;
    });
  }, []);

  // Rotate pinned notices every 6 seconds
  useEffect(() => {
    if (visiblePinnedNotices.length <= 1) return;
    const timer = setInterval(() => {
      setPinnedNoticeIdx((prev) => (prev + 1) % visiblePinnedNotices.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [visiblePinnedNotices.length]);

  const TYPE_COLORS: Record<string, { accent: string; badge: string; badgeText: string; gradientFrom: string; gradientMid: string; gradientTo: string; iconBg: string }> = {
    announcement: { accent: '#3b82f6', badge: 'rgba(59,130,246,0.18)', badgeText: '#60a5fa', gradientFrom: 'rgba(59,130,246,0.12)', gradientMid: 'rgba(59,130,246,0.04)', gradientTo: 'transparent', iconBg: 'rgba(59,130,246,0.15)' },
    update: { accent: '#22c55e', badge: 'rgba(34,197,94,0.18)', badgeText: '#4ade80', gradientFrom: 'rgba(34,197,94,0.12)', gradientMid: 'rgba(34,197,94,0.04)', gradientTo: 'transparent', iconBg: 'rgba(34,197,94,0.15)' },
    event: { accent: '#a855f7', badge: 'rgba(168,85,247,0.18)', badgeText: '#c084fc', gradientFrom: 'rgba(168,85,247,0.12)', gradientMid: 'rgba(168,85,247,0.04)', gradientTo: 'transparent', iconBg: 'rgba(168,85,247,0.15)' },
    maintenance: { accent: '#f97316', badge: 'rgba(249,115,22,0.18)', badgeText: '#fb923c', gradientFrom: 'rgba(249,115,22,0.12)', gradientMid: 'rgba(249,115,22,0.04)', gradientTo: 'transparent', iconBg: 'rgba(249,115,22,0.15)' },
  };

  const TYPE_LABELS: Record<string, string> = {
    announcement: '공지',
    update: '업데이트',
    event: '이벤트',
    maintenance: '점검',
  };

  const pinnedNoticeBar = visiblePinnedNotices.length > 0 ? (() => {
    const safeIdx = pinnedNoticeIdx % visiblePinnedNotices.length;
    const notice = visiblePinnedNotices[safeIdx];
    const colors = TYPE_COLORS[notice.type] || TYPE_COLORS.announcement;
    const typeLabel = TYPE_LABELS[notice.type] || '공지';
    return (
      <div className="flex-shrink-0 border-b border-[var(--color-border)]/30">
        <div
          className="relative flex items-center gap-3 pl-4 pr-3 py-2.5 cursor-pointer transition-all duration-200 group"
          style={{
            background: `linear-gradient(135deg, ${colors.gradientFrom}, ${colors.gradientMid} 60%, ${colors.gradientTo})`,
          }}
          onClick={() => navigate(`/notices/${notice.id}`)}
        >
          <div
            className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full"
            style={{ backgroundColor: colors.accent }}
          />
          <div
            className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
            style={{ backgroundColor: colors.iconBg }}
          >
            <Megaphone size={14} style={{ color: colors.accent }} />
          </div>
          <span
            className="text-[10px] font-bold tracking-wider px-2 py-0.5 rounded-full flex-shrink-0"
            style={{ backgroundColor: colors.badge, color: colors.badgeText }}
          >
            {typeLabel}
          </span>
          <p className="text-sm text-[var(--color-text)] truncate flex-1 font-semibold group-hover:text-[var(--color-text-secondary)] transition-colors">{notice.title}</p>
          {visiblePinnedNotices.length > 1 && (
            <span
              className="text-[10px] font-medium flex-shrink-0 tabular-nums px-1.5 py-0.5 rounded-full"
              style={{ backgroundColor: colors.badge, color: colors.badgeText }}
            >
              {safeIdx + 1}/{visiblePinnedNotices.length}
            </span>
          )}
          <button
            onClick={(e) => { e.stopPropagation(); dismissNotice(notice.id); }}
            className="p-1 text-[var(--color-text-tertiary)] hover:text-[var(--color-text)] rounded-md hover:bg-[var(--color-bg-tertiary)]/50 transition-colors flex-shrink-0"
            title="닫기"
          >
            <X size={14} />
          </button>
        </div>
      </div>
    );
  })() : null;

  // Rotate banners with instant swap
  const advanceBanner = useCallback(() => {
    if (banners.length <= 1) return;
    setBannerIndex((prev) => (prev + 1) % banners.length);
  }, [banners.length]);

  useEffect(() => {
    getBannerRotationInterval()
      .then((r) => {
        const sec = r.data?.interval;
        if (sec && sec >= 5) setBannerRotationMs(sec * 1000);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (banners.length <= 1) return;
    bannerTimerRef.current = setInterval(() => {
      if (!bannerHoveredRef.current) advanceBanner();
    }, bannerRotationMs);
    return () => {
      if (bannerTimerRef.current) clearInterval(bannerTimerRef.current);
    };
  }, [banners.length, advanceBanner, bannerRotationMs]);

  const handleBannerMouseEnter = useCallback(() => {
    bannerHoveredRef.current = true;
  }, []);

  const handleBannerMouseLeave = useCallback(() => {
    bannerHoveredRef.current = false;
  }, []);

  const safeIndex = banners.length > 0 ? bannerIndex % banners.length : 0;
  const currentBanner = banners.length > 0 ? banners[safeIndex] : null;
  const showBannerArea = banners.length > 0;

  // Banner strip (shown at bottom of sidebar)
  const bannerStrip = showBannerArea && currentBanner ? (
    <a
      href={currentBanner.linkUrl || '#'}
      target="_blank"
      rel="noopener noreferrer"
      className="flex-shrink-0 flex justify-center items-center bg-dark-bg border-t border-dark-border-secondary cursor-pointer"
      style={{ height: 58 }}
      onMouseEnter={handleBannerMouseEnter}
      onMouseLeave={handleBannerMouseLeave}
      onClick={(e) => {
        if (!currentBanner.linkUrl) { e.preventDefault(); return; }
        trackBannerClick(currentBanner.id).catch(() => {});
      }}
    >
      <div className="relative overflow-hidden rounded-lg mx-1 my-1 w-full" style={{ height: 50 }}>
        <span className="absolute top-0.5 left-0.5 z-20 px-1 py-px text-[7px] font-semibold rounded bg-black/50 text-white/60">AD</span>
        <div className="absolute inset-0">
          <img src={currentBanner.imageUrl} alt={currentBanner.title} className="w-full h-full object-cover rounded-lg" />
        </div>
      </div>
    </a>
  ) : null;

  // Whether to show the left sidebar (visible in chat rooms too for navigation access)
  const showSidebar = !isSubPage;

  // ─── Top Profile Bar ───
  const topBar = (
    <header
      className="flex-shrink-0 flex items-center gap-3.5 px-4 h-16 border-b border-dark-border-secondary bg-dark-bg"
      style={isElectron ? { WebkitAppRegion: 'drag' } as React.CSSProperties : undefined}
    >
      {/* Profile avatar + status circle */}
      <button
        onClick={() => navigate('/profile')}
        className="relative flex-shrink-0"
        style={isElectron ? { WebkitAppRegion: 'no-drag' } as React.CSSProperties : undefined}
      >
        {authUser?.avatarUrl ? (
          <img
            src={authUser.avatarUrl}
            alt=""
            className="w-11 h-11 object-cover border border-dark-border"
          />
        ) : (
          <div className="w-11 h-11 bg-dark-bg-tertiary border border-dark-border flex items-center justify-center text-dark-text-tertiary text-base font-bold">
            {authUser?.nickname?.[0] || '?'}
          </div>
        )}
        {/* Online status indicator (green = online, since user is logged in) */}
        <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 bg-green-500 border-2 border-dark-bg" />
      </button>

      {/* Nickname + tag + status text */}
      <div
        className="flex flex-col items-start min-w-0"
        style={isElectron ? { WebkitAppRegion: 'no-drag' } as React.CSSProperties : undefined}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            onClick={() => navigate('/profile')}
            className="text-base font-bold text-dark-text truncate max-w-[160px] hover:underline"
          >
            {authUser?.nickname || '사용자'}
          </button>
          {authUser?.uniqueTag && (
            <span
              className="flex items-center gap-0.5 text-[11px] text-dark-text-tertiary cursor-pointer hover:text-dark-text-secondary transition-colors flex-shrink-0"
              title={tagCopied ? '복사됨!' : '태그 복사'}
              onClick={() => {
                const text = authUser.uniqueTag!;
                const onSuccess = () => {
                  setTagCopied(true);
                  setTimeout(() => setTagCopied(false), 2000);
                };
                if (navigator.clipboard?.writeText) {
                  navigator.clipboard.writeText(text).then(onSuccess).catch(() => {
                    const textarea = document.createElement('textarea');
                    textarea.value = text;
                    textarea.style.position = 'fixed';
                    textarea.style.opacity = '0';
                    document.body.appendChild(textarea);
                    textarea.select();
                    document.execCommand('copy');
                    document.body.removeChild(textarea);
                    onSuccess();
                  });
                } else {
                  const textarea = document.createElement('textarea');
                  textarea.value = text;
                  textarea.style.position = 'fixed';
                  textarea.style.opacity = '0';
                  document.body.appendChild(textarea);
                  textarea.select();
                  document.execCommand('copy');
                  document.body.removeChild(textarea);
                  onSuccess();
                }
              }}
            >
              <Hash size={10} />
              {authUser.uniqueTag}
              {tagCopied ? (
                <Check size={10} className="text-green-400" />
              ) : (
                <Copy size={10} className="opacity-50 hover:opacity-100" />
              )}
            </span>
          )}
        </div>
        {authUser?.statusText && (
          <span className="text-xs text-dark-text-tertiary truncate max-w-[200px] leading-tight">
            {authUser.statusText}
          </span>
        )}
      </div>

      {/* Spacer */}
      <div className="flex-1" />

      {/* More dropdown */}
      <div ref={moreRef} className="relative" style={isElectron ? { WebkitAppRegion: 'no-drag' } as React.CSSProperties : undefined}>
        <button
          onClick={() => setMoreOpen((v) => !v)}
          className={`w-9 h-9 flex items-center justify-center transition-colors ${
            moreOpen ? 'bg-dark-bg-tertiary text-dark-text' : 'text-dark-text-tertiary hover:bg-dark-bg-tertiary/50 hover:text-dark-text'
          }`}
        >
          <Settings size={20} />
        </button>
        {moreOpen && (
          <div className="absolute right-0 top-full mt-1 w-48 bg-dark-bg-elevated border border-dark-border shadow-xl z-50 py-1 anim-slide-down">
            <DropdownItem
              icon={<Settings size={16} />}
              label="설정"
              onClick={() => { setMoreOpen(false); navigate('/settings'); }}
            />
            <DropdownItem
              icon={<Smile size={16} />}
              label="이모지 마켓"
              onClick={() => { setMoreOpen(false); navigate('/emoji-market'); }}
            />
            <DropdownItem
              icon={<Bell size={16} />}
              label="공지사항"
              onClick={() => { setMoreOpen(false); navigate('/notices'); }}
            />
            {authUser?.isAdmin && (
              <DropdownItem
                icon={<Shield size={16} />}
                label="관리자"
                onClick={() => { setMoreOpen(false); navigate('/admin'); }}
              />
            )}
          </div>
        )}
      </div>
    </header>
  );

  // ─── Left Sidebar ───
  const sidebar = showSidebar ? (
    <nav className="flex-shrink-0 w-[60px] border-r border-dark-border-secondary bg-dark-bg flex flex-col">
      <div className="flex flex-col flex-1 pt-2">
        <SideTab to="/friends" icon={<Users size={22} />} label="친구" />
        <SideTab
          to="/chat"
          icon={<MessageCircle size={22} />}
          label="채팅"
          badge={totalUnread}
        />
        <SideTab to="/boards" icon={<LayoutGrid size={22} />} label="커뮤니티" />
        <SideTab to="/ai" icon={<Bot size={22} />} label="AI 비서" />
      </div>
      {/* Ad banner strip at bottom of sidebar */}
      {bannerStrip}
    </nav>
  ) : null;

  // ─── Main Layout ───
  return (
    <div className="flex flex-col h-full bg-dark-bg text-dark-text">
      {/* Top profile bar (full width) */}
      {topBar}

      {/* Below top bar: sidebar on the left + content on the right */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left sidebar */}
        {sidebar}

        {/* Content area */}
        <main className="flex-1 flex flex-col bg-dark-bg-secondary min-w-0 min-h-0 overflow-hidden">
          {updateBanner}
          {webUpdateBanner}
          {pinnedNoticeBar}
          <div className="flex-1 flex flex-col min-h-0">
            <PageTransition locationKey={location.pathname}>
              <Outlet />
            </PageTransition>
          </div>
        </main>

        {/* Voice panel portal target — rendered OUTSIDE <main> so it doesn't shrink message area */}
        <div id="voice-panel-portal" className="flex-shrink-0 h-full" />
      </div>
    </div>
  );
}

/* ---------- Side Tab ---------- */

function SideTab({
  to,
  icon,
  label,
  badge,
}: {
  to: string;
  icon: React.ReactNode;
  label: string;
  badge?: number;
}) {
  return (
    <NavLink
      to={to}
      end={to === '/chat'}
      className={({ isActive }) =>
        `flex flex-col items-center justify-center gap-1 py-3 transition-colors relative ${
          isActive
            ? 'text-blue-400'
            : 'text-dark-text-tertiary hover:text-dark-text-secondary'
        }`
      }
    >
      {({ isActive }) => (
        <>
          {/* Active indicator line (left border) */}
          {isActive && (
            <span className="absolute left-0 top-1/2 -translate-y-1/2 h-8 w-[2px] rounded-r-full bg-blue-400" />
          )}
          <span className="relative">
            {icon}
            {badge !== undefined && badge > 0 && (
              <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] flex items-center justify-center px-1 bg-red-500 text-white text-[9px] font-bold rounded-full">
                {badge > 99 ? '99+' : badge}
              </span>
            )}
          </span>
          <span className={`text-[10px] font-medium ${isActive ? 'text-blue-400' : ''}`}>
            {label}
          </span>
        </>
      )}
    </NavLink>
  );
}

/* ---------- Dropdown Item ---------- */

function DropdownItem({
  icon,
  label,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="w-full flex items-center gap-3 px-3 py-2.5 text-sm text-dark-text-secondary hover:bg-dark-bg-tertiary/50 hover:text-dark-text transition-colors"
    >
      <span className="flex-shrink-0 text-dark-text-tertiary">{icon}</span>
      <span>{label}</span>
    </button>
  );
}
