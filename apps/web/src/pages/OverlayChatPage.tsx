import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  useAuthStore,
  useRoomStore,
  useChatStore,
  getSocket,
  connectSocket,
  isSocketConnected,
  getMyRooms,
} from '@anon-chat/shared';
import type { AuthState, ChatState, Message, Room } from '@anon-chat/shared';
import {
  Send, ChevronDown, ChevronUp, WifiOff, Loader2,
  Eye, Keyboard, Bell, BellOff, GripHorizontal,
  MonitorCog, FileText, Download, ExternalLink,
  Mic, MicOff, Headphones, HeadphonesIcon,
} from 'lucide-react';

/* ---- Types & Constants ---- */

const electronAPI = (window as any).electronAPI;

type OverlayMode = 'hidden' | 'readonly' | 'input';
type NotifPosition = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';

const NOTIF_POSITION_LABELS: Record<NotifPosition, string> = {
  'top-right': '우상단',
  'top-left': '좌상단',
  'bottom-right': '우하단',
  'bottom-left': '좌하단',
};
const NOTIF_POSITIONS: NotifPosition[] = ['top-right', 'top-left', 'bottom-right', 'bottom-left'];

// Stable empty array to avoid re-render loops with Zustand selectors
const EMPTY_MESSAGES: Message[] = [];

// Common text shadow for legibility on transparent/gaming backgrounds
const TEXT_SHADOW = '0 1px 3px rgba(0,0,0,0.7), 0 0px 6px rgba(0,0,0,0.3)';
const TEXT_SHADOW_LIGHT = '0 1px 2px rgba(0,0,0,0.5)';

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

/* ---- Overlay CSS Variable Injection ---- */

const OVERLAY_STYLE_ID = 'overlay-theme-vars';

function applyOverlayVars(opaque: boolean) {
  let el = document.getElementById(OVERLAY_STYLE_ID) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement('style');
    el.id = OVERLAY_STYLE_ID;
    document.head.appendChild(el);
  }

  if (opaque) {
    // Solid mode - fully opaque backgrounds
    document.body.classList.remove('overlay-transparent');
    el.textContent = `
      :root {
        --overlay-bg-primary: var(--color-bg);
        --overlay-bg-secondary: color-mix(in srgb, var(--color-bg) 98%, var(--color-bg-secondary));
        --overlay-bg-message: var(--color-bg);
        --overlay-bg-panel: var(--color-bg);
        --overlay-blur: blur(12px);
      }
    `;
  } else {
    // Transparent mode - truly see-through for gaming overlay
    document.body.classList.add('overlay-transparent');
    el.textContent = `
      :root {
        --overlay-bg-primary: color-mix(in srgb, var(--color-bg) 25%, transparent);
        --overlay-bg-secondary: color-mix(in srgb, var(--color-bg) 20%, transparent);
        --overlay-bg-message: color-mix(in srgb, var(--color-bg) 15%, transparent);
        --overlay-bg-panel: color-mix(in srgb, var(--color-bg) 20%, transparent);
        --overlay-blur: none;
      }
      body.overlay-transparent,
      body.overlay-transparent #root {
        background: transparent !important;
      }
    `;
  }
}

/* ---- Message Content Renderer ---- */

function OverlayMessageContent({ msg }: { msg: Message }) {
  const meta = msg.metadata;

  switch (msg.type) {
    case 'image':
      return meta?.imageUrl ? (
        <img
          src={meta.imageUrl}
          alt={msg.content}
          className="max-w-[200px] max-h-[150px] rounded-lg cursor-pointer object-cover"
          onClick={(e) => {
            e.stopPropagation();
            if (electronAPI?.openMediaViewer) {
              electronAPI.openMediaViewer(meta.imageUrl!, 'image');
            } else {
              window.open(meta.imageUrl!, '_blank');
            }
          }}
          onError={(e) => {
            (e.target as HTMLImageElement).style.display = 'none';
          }}
        />
      ) : (
        <span style={{ color: 'var(--color-text-tertiary)', textShadow: TEXT_SHADOW_LIGHT }}>[이미지]</span>
      );

    case 'video':
      return meta?.videoUrl ? (
        <div className="relative max-w-[200px] group">
          <video
            src={meta.videoUrl}
            controls
            className="w-full rounded-lg"
            style={{ maxHeight: 150 }}
            onClick={(e) => e.stopPropagation()}
          />
          <button
            className="absolute top-1 right-1 p-1 bg-black/60 hover:bg-black/80 rounded-full text-white opacity-0 group-hover:opacity-100 transition-opacity z-10"
            onClick={(e) => {
              e.stopPropagation();
              if (electronAPI?.openMediaViewer) {
                electronAPI.openMediaViewer(meta.videoUrl!, 'video');
              } else {
                window.open(meta.videoUrl!, '_blank');
              }
            }}
          >
            <ExternalLink size={10} />
          </button>
        </div>
      ) : (
        <span style={{ color: 'var(--color-text-tertiary)', textShadow: TEXT_SHADOW_LIGHT }}>[동영상]</span>
      );

    case 'file':
      return meta?.fileUrl ? (
        <a
          href={meta.fileUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-1.5 min-w-[120px] px-2 py-1.5 rounded-lg transition-colors"
          style={{
            background: 'color-mix(in srgb, var(--color-text) 8%, transparent)',
          }}
        >
          <FileText size={14} className="flex-shrink-0 opacity-60" style={{ color: 'var(--color-text)' }} />
          <div className="flex-1 min-w-0">
            <p className="text-[10px] truncate" style={{ color: 'var(--color-text)', textShadow: TEXT_SHADOW_LIGHT }}>
              {meta.fileName || msg.content}
            </p>
            {meta.fileSize != null && (
              <p className="text-[8px] opacity-60" style={{ color: 'var(--color-text-secondary)' }}>
                {formatFileSize(meta.fileSize)}
              </p>
            )}
          </div>
          <Download size={12} className="flex-shrink-0 opacity-60" style={{ color: 'var(--color-text)' }} />
        </a>
      ) : (
        <span style={{ color: 'var(--color-text-tertiary)', textShadow: TEXT_SHADOW_LIGHT }}>[파일]</span>
      );

    case 'emoji':
      return meta?.emojiImageUrl ? (
        <img
          src={meta.emojiImageUrl}
          alt={msg.content}
          className="w-[60px] h-[60px] object-contain"
          draggable={false}
        />
      ) : (
        <span style={{ textShadow: TEXT_SHADOW_LIGHT }}>{msg.content}</span>
      );

    default:
      return (
        <span style={{ textShadow: TEXT_SHADOW_LIGHT }}>{msg.content}</span>
      );
  }
}

/* ---- Main Component ---- */

export default function OverlayChatPage() {
  /* ---- Store selectors ---- */
  const isAuthenticated = useAuthStore((s: AuthState) => s.isAuthenticated);
  const isInitialized = useAuthStore((s: AuthState) => s.isInitialized);
  const currentUser = useAuthStore((s: AuthState) => s.user);

  // Use local state for joined rooms (not the generic room store which fetches all public rooms)
  const [myRooms, setMyRooms] = useState<Room[]>([]);

  const messagesByRoom = useChatStore((s: ChatState) => s.messagesByRoom);
  const fetchMessages = useChatStore((s: ChatState) => s.fetchMessages);
  const sendMessage = useChatStore((s: ChatState) => s.sendMessage);
  const joinSocketRoom = useChatStore((s: ChatState) => s.joinSocketRoom);
  const leaveSocketRoom = useChatStore((s: ChatState) => s.leaveSocketRoom);

  /* ---- Local state ---- */
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [showRoomList, setShowRoomList] = useState(false);
  const [mode, setMode] = useState<OverlayMode>('readonly');
  const [inputText, setInputText] = useState('');
  const [socketConnected, setSocketConnected] = useState(false);

  // Transparency toggle (Ctrl+Shift+T)
  const [isOpaque, setIsOpaque] = useState(false);

  // Overlay notification settings
  const [overlayNotifEnabled, setOverlayNotifEnabled] = useState(
    () => localStorage.getItem('anonchat_overlay_notif') !== 'false',
  );
  const [notifPosition, setNotifPosition] = useState<NotifPosition>(
    () => (localStorage.getItem('anonchat_overlay_notif_position') as NotifPosition) || 'top-right',
  );
  const [notifCustomX, setNotifCustomX] = useState<number | null>(null);
  const [notifCustomY, setNotifCustomY] = useState<number | null>(null);
  const [showPositionPanel, setShowPositionPanel] = useState(false);

  // Voice status from main window broadcast
  const [voiceStatus, setVoiceStatus] = useState<{
    connected: boolean;
    channelName: string | null;
    muted: boolean;
    deafened: boolean;
    participants: Array<{ userId: string; nickname: string }>;
    speakingUserIds: string[];
  } | null>(null);

  /* ---- Refs ---- */
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const prevRoomIdRef = useRef<string | null>(null);
  const modeRef = useRef(mode);
  const overlayNotifEnabledRef = useRef(overlayNotifEnabled);

  useEffect(() => { modeRef.current = mode; }, [mode]);
  useEffect(() => { overlayNotifEnabledRef.current = overlayNotifEnabled; }, [overlayNotifEnabled]);

  /* ---- Inject overlay CSS variables on opacity change ---- */
  useEffect(() => {
    applyOverlayVars(isOpaque);
  }, [isOpaque]);

  // Initialize on mount
  useEffect(() => {
    applyOverlayVars(false);
    return () => {
      const el = document.getElementById(OVERLAY_STYLE_ID);
      if (el) el.remove();
      document.body.classList.remove('overlay-transparent');
    };
  }, []);

  /* ---- IPC: Listen for opacity toggle from main process (Ctrl+Shift+T) ---- */
  useEffect(() => {
    if (electronAPI?.onOverlayOpacityChanged) {
      electronAPI.onOverlayOpacityChanged((opaque: boolean) => {
        setIsOpaque(opaque);
      });
    }
    // Get initial opacity state
    electronAPI?.overlayGetOpacity?.().then((opaque: boolean) => setIsOpaque(opaque));
  }, []);

  /* ---- IPC: Listen for mode changes from main process ---- */
  useEffect(() => {
    if (electronAPI?.onOverlayModeChanged) {
      electronAPI.onOverlayModeChanged((newMode: OverlayMode) => {
        setMode(newMode);
        if (newMode === 'input') {
          setTimeout(() => inputRef.current?.focus(), 50);
        }
      });
    }
    electronAPI?.overlayGetMode?.().then((m: OverlayMode) => setMode(m));
  }, []);

  /* ---- Send notification position to main on change ---- */
  useEffect(() => {
    localStorage.setItem('anonchat_overlay_notif_position', notifPosition);
    electronAPI?.overlaySetNotifPosition?.(notifPosition);
  }, [notifPosition]);

  // Initialize notification position from main process (loads saved config)
  useEffect(() => {
    electronAPI?.overlayGetNotifPosition?.().then((result: any) => {
      if (result && typeof result === 'object') {
        // New format: { position, customX, customY }
        if (result.position) setNotifPosition(result.position);
        if (result.customX != null) setNotifCustomX(result.customX);
        if (result.customY != null) setNotifCustomY(result.customY);
      } else if (typeof result === 'string') {
        // Legacy format: just a position string
        setNotifPosition(result as NotifPosition);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---- ESC key handler ---- */
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && mode === 'input') {
        e.preventDefault();
        electronAPI?.overlayExitInput();
      }
    };
    document.addEventListener('keydown', handleGlobalKeyDown);
    return () => document.removeEventListener('keydown', handleGlobalKeyDown);
  }, [mode]);

  /* ---- Socket connection monitoring ---- */
  useEffect(() => {
    if (!isAuthenticated) return;

    const checkConnection = () => setSocketConnected(isSocketConnected());
    checkConnection();
    if (!isSocketConnected()) connectSocket();

    const socket = getSocket();
    socket.on('connect', checkConnection);
    socket.on('disconnect', checkConnection);
    const interval = setInterval(checkConnection, 3000);

    return () => {
      socket.off('connect', checkConnection);
      socket.off('disconnect', checkConnection);
      clearInterval(interval);
    };
  }, [isAuthenticated]);

  /* ---- Load my joined rooms ---- */
  const fetchMyRoomsRef = useRef<() => void>(() => {});
  const fetchMyRooms = useCallback(() => {
    if (!isAuthenticated) return;
    getMyRooms()
      .then((r) => {
        const rooms = r.data || [];
        setMyRooms(rooms);
        // Auto-select first room if none selected
        if (rooms.length > 0 && !selectedRoomId) {
          setSelectedRoomId(rooms[0].id);
        }
      })
      .catch(() => {});
  }, [isAuthenticated, selectedRoomId]);
  fetchMyRoomsRef.current = fetchMyRooms;

  // Fetch on initial socket connect and when socket reconnects
  useEffect(() => {
    if (isAuthenticated && socketConnected) {
      fetchMyRooms();
    }
  }, [isAuthenticated, socketConnected, fetchMyRooms]);

  // Re-fetch rooms when entering input mode (ensures fresh list when user interacts)
  useEffect(() => {
    if (mode === 'input') {
      fetchMyRooms();
    }
  }, [mode, fetchMyRooms]);

  // Periodic room list refresh (every 30s) to catch changes from other windows
  useEffect(() => {
    if (!isAuthenticated) return;
    const interval = setInterval(() => {
      fetchMyRoomsRef.current();
    }, 30000);
    return () => clearInterval(interval);
  }, [isAuthenticated]);

  // Listen for room changes broadcast from other windows (Electron IPC)
  useEffect(() => {
    if (!electronAPI?.onDataUpdate) return;
    const handler = (payload: any) => {
      if (payload?.type === 'rooms-changed' || payload?.type === 'room-created' || payload?.type === 'room-joined' || payload?.type === 'room-left') {
        fetchMyRoomsRef.current();
      }
      // Voice status from main window
      if (payload?.type === 'voice-status') {
        setVoiceStatus({
          connected: payload.connected,
          channelName: payload.channelName,
          muted: payload.muted,
          deafened: payload.deafened,
          participants: payload.participants || [],
          speakingUserIds: payload.speakingUserIds || [],
        });
      }
      // Speaking state updates (throttled ~150ms)
      if (payload?.type === 'voice-speaking') {
        setVoiceStatus((prev) =>
          prev ? { ...prev, speakingUserIds: payload.speakingUserIds || [] } : prev,
        );
      }
    };
    electronAPI.onDataUpdate(handler);
  }, []);

  /* ---- Join/leave socket rooms ---- */
  useEffect(() => {
    if (!selectedRoomId || !socketConnected) return;

    if (prevRoomIdRef.current && prevRoomIdRef.current !== selectedRoomId) {
      leaveSocketRoom(prevRoomIdRef.current);
    }
    prevRoomIdRef.current = selectedRoomId;

    joinSocketRoom(selectedRoomId);
    fetchMessages(selectedRoomId);
  }, [selectedRoomId, socketConnected, joinSocketRoom, leaveSocketRoom, fetchMessages]);

  /* ---- Detect new messages → send overlay toast via IPC ---- */
  const prevMessageCountsRef = useRef<Record<string, number>>({});
  useEffect(() => {
    const unsubscribe = useChatStore.subscribe((state) => {
      const currentMode = modeRef.current;
      if (currentMode === 'input') return;
      if (!overlayNotifEnabledRef.current) return;

      const myUserId = useAuthStore.getState().user?.id;
      const roomsSnapshot = useRoomStore.getState().rooms.length > 0 ? useRoomStore.getState().rooms : myRooms;
      const prevCounts = prevMessageCountsRef.current;

      for (const [roomId, messages] of Object.entries(state.messagesByRoom)) {
        const prevCount = prevCounts[roomId] || 0;
        if (messages.length > prevCount) {
          const newMessages = messages.slice(prevCount);
          for (const msg of newMessages) {
            if (msg.userId === myUserId) continue;

            const room = roomsSnapshot.find((r) => r.id === msg.roomId);
            const roomTitle = room?.title || 'Unknown Room';
            const content =
              msg.type === 'text'
                ? msg.content.length > 50
                  ? msg.content.slice(0, 50) + '...'
                  : msg.content
                : `[${msg.type}]`;

            // Send toast to main process → overlay toast window
            electronAPI?.overlayShowToast?.({
              nickname: msg.senderNickname || '???',
              content,
              roomTitle,
            });
          }
        }
      }

      // Update tracked counts
      const newCounts: Record<string, number> = {};
      for (const [roomId, messages] of Object.entries(state.messagesByRoom)) {
        newCounts[roomId] = messages.length;
      }
      prevMessageCountsRef.current = newCounts;
    });

    // Initialize counts
    const currentState = useChatStore.getState();
    const initialCounts: Record<string, number> = {};
    for (const [roomId, messages] of Object.entries(currentState.messagesByRoom)) {
      initialCounts[roomId] = messages.length;
    }
    prevMessageCountsRef.current = initialCounts;

    return unsubscribe;
  }, []);

  /* ---- Messages derivation ---- */
  const roomMessages = useMemo(() => {
    if (!selectedRoomId) return EMPTY_MESSAGES;
    return messagesByRoom[selectedRoomId] ?? EMPTY_MESSAGES;
  }, [selectedRoomId, messagesByRoom]);

  const messageCount = roomMessages.length;
  const lastMessageId = messageCount > 0 ? roomMessages[messageCount - 1]?.id : null;

  const displayMessages = useMemo(() => {
    const limit = 50;
    return roomMessages.slice(-limit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomMessages, messageCount, lastMessageId]);

  /* ---- Auto-scroll ---- */
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [displayMessages, messageCount]);

  /* ---- Handlers ---- */
  const handleSend = useCallback(() => {
    if (!inputText.trim() || !selectedRoomId) return;
    sendMessage(selectedRoomId, 'text', inputText.trim());
    setInputText('');
    electronAPI?.overlayExitInput();
  }, [inputText, selectedRoomId, sendMessage]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const toggleOpacity = useCallback(() => {
    electronAPI?.overlayToggleOpacity?.();
  }, []);

  const cycleNotifPosition = useCallback(() => {
    setNotifPosition((prev) => {
      const idx = NOTIF_POSITIONS.indexOf(prev);
      return NOTIF_POSITIONS[(idx + 1) % NOTIF_POSITIONS.length];
    });
    // Clear custom position when cycling presets
    setNotifCustomX(null);
    setNotifCustomY(null);
  }, []);

  /* ---- Derived ---- */
  const selectedRoom = myRooms.find((r) => r.id === selectedRoomId);
  const getDisplayNickname = (msg: Message) => msg.senderNickname || '???';
  const checkIsMine = (msg: Message) => currentUser?.id ? msg.userId === currentUser.id : false;
  const getAvatarUrl = (msg: Message) => {
    const profileType = msg.senderProfileType || 'anonymous';
    return profileType === 'main'
      ? (msg.senderAvatarUrl || msg.senderAnonAvatarUrl)
      : (msg.senderAnonAvatarUrl || msg.senderAvatarUrl);
  };

  const isInputMode = mode === 'input';
  const isReadonly = mode === 'readonly';

  /* ======== RENDER ======== */

  // Connection status dot (reused)
  const connectionDot = (
    <div
      className="w-1.5 h-1.5 rounded-full flex-shrink-0"
      style={{
        backgroundColor: socketConnected ? '#4ade80' : '#f87171',
        boxShadow: socketConnected
          ? '0 0 4px rgba(74,222,128,0.5)'
          : '0 0 4px rgba(248,113,113,0.5)',
      }}
    />
  );

  // ---- HIDDEN MODE ----
  if (mode === 'hidden') {
    return <div className="w-full h-full" style={{ background: 'transparent' }} />;
  }

  // ---- NOT INITIALIZED ----
  if (!isInitialized) {
    return (
      <div className="w-full h-full flex items-center justify-center" style={{ background: 'transparent' }}>
        <Loader2 size={16} className="animate-spin" style={{ color: 'var(--color-accent)' }} />
      </div>
    );
  }

  // ---- NOT AUTHENTICATED ----
  if (!isAuthenticated) {
    return (
      <div
        className="w-full h-full flex flex-col items-center justify-center gap-2"
        style={{
          background: 'var(--overlay-bg-primary)',
          backdropFilter: 'var(--overlay-blur, blur(12px))',
          WebkitBackdropFilter: 'var(--overlay-blur, blur(12px))',
          borderRadius: 12,
        }}
      >
        <WifiOff size={18} style={{ color: 'var(--color-text-tertiary)' }} />
        <p className="text-xs font-medium" style={{ color: 'var(--color-text-tertiary)', textShadow: TEXT_SHADOW }}>
          로그인 필요
        </p>
      </div>
    );
  }

  // ── UNIFIED LAYOUT for both readonly and input mode ──
  return (
    <div
      className="w-full h-full flex flex-col select-none"
      style={{
        background: 'transparent',
        fontFamily: "'Segoe UI', -apple-system, sans-serif",
        borderRadius: 12,
        overflow: 'hidden',
      }}
    >
      {/* Header bar (draggable) */}
      <div
        className="flex items-center gap-2 px-3 py-2"
        style={{
          background: 'var(--overlay-bg-primary)',
          backdropFilter: 'var(--overlay-blur, blur(12px))',
          WebkitBackdropFilter: 'var(--overlay-blur, blur(12px))',
          WebkitAppRegion: 'drag',
          cursor: 'grab',
          borderBottom: '1px solid var(--color-border-secondary)',
        } as React.CSSProperties}
      >
        <GripHorizontal size={14} className="flex-shrink-0" style={{ color: 'var(--color-text-tertiary)' }} />
        {isInputMode ? (
          <Keyboard size={13} className="flex-shrink-0" style={{ color: 'var(--color-accent)' }} />
        ) : (
          <Eye size={13} className="flex-shrink-0" style={{ color: 'var(--color-text-secondary)' }} />
        )}
        <span
          className="text-xs font-semibold truncate flex-1"
          style={{ color: 'var(--color-text)', textShadow: TEXT_SHADOW_LIGHT }}
        >
          {selectedRoom ? `# ${selectedRoom.title}` : 'AnonChat Overlay'}
        </span>

        {/* Connection dot */}
        <div style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
          {connectionDot}
        </div>

        {/* Voice status indicator */}
        {voiceStatus?.connected && (
          <div
            className="flex items-center gap-1 px-1.5 py-0.5 rounded-full flex-shrink-0"
            style={{
              background: 'rgba(74, 222, 128, 0.15)',
              border: '1px solid rgba(74, 222, 128, 0.2)',
              WebkitAppRegion: 'no-drag',
            } as React.CSSProperties}
          >
            {voiceStatus.muted ? (
              <MicOff size={9} style={{ color: '#f87171' }} />
            ) : (
              <Mic size={9} style={{ color: '#4ade80' }} />
            )}
            <span className="text-[8px]" style={{ color: '#4ade80' }}>
              {voiceStatus.channelName || '음성'}
            </span>
            <span className="text-[8px]" style={{ color: 'var(--color-text-tertiary)' }}>
              {voiceStatus.participants?.length || 0}
            </span>
          </div>
        )}

        {/* Opacity toggle */}
        <button
          onClick={toggleOpacity}
          className="p-1 rounded transition-colors"
          style={{
            color: isOpaque ? 'var(--color-accent)' : 'var(--color-text-tertiary)',
            WebkitAppRegion: 'no-drag',
          } as React.CSSProperties}
          title={`투명도 전환 (Ctrl+Shift+T) — ${isOpaque ? '불투명' : '투명'}`}
        >
          <MonitorCog size={11} />
        </button>

        {/* Notification toggle */}
        <button
          onClick={() => {
            const next = !overlayNotifEnabled;
            setOverlayNotifEnabled(next);
            localStorage.setItem('anonchat_overlay_notif', String(next));
          }}
          className="p-1 rounded transition-colors"
          style={{
            color: overlayNotifEnabled ? 'var(--color-accent)' : 'var(--color-text-tertiary)',
            WebkitAppRegion: 'no-drag',
          } as React.CSSProperties}
          title={overlayNotifEnabled ? '알림 켜짐' : '알림 꺼짐'}
        >
          {overlayNotifEnabled ? <Bell size={11} /> : <BellOff size={11} />}
        </button>

        {/* Notification position control */}
        <button
          onClick={() => setShowPositionPanel((v) => !v)}
          className="text-[8px] px-1 py-0.5 rounded transition-colors"
          style={{
            color: showPositionPanel ? 'var(--color-accent)' : 'var(--color-text-secondary)',
            background: showPositionPanel
              ? 'color-mix(in srgb, var(--color-accent) 15%, transparent)'
              : 'color-mix(in srgb, var(--color-text) 8%, transparent)',
            WebkitAppRegion: 'no-drag',
          } as React.CSSProperties}
          title={`알림 위치: ${notifCustomX != null ? `커스텀(${notifCustomX},${notifCustomY})` : NOTIF_POSITION_LABELS[notifPosition]}`}
        >
          {notifCustomX != null ? '커스텀' : NOTIF_POSITION_LABELS[notifPosition]}
        </button>

        {/* Mode badge */}
        <span
          className="text-[9px] px-1.5 py-0.5 rounded-full font-medium"
          style={{
            background: isInputMode
              ? 'color-mix(in srgb, var(--color-accent) 20%, transparent)'
              : 'color-mix(in srgb, var(--color-text) 10%, transparent)',
            color: isInputMode ? 'var(--color-accent)' : 'var(--color-text-secondary)',
            border: isInputMode
              ? '1px solid color-mix(in srgb, var(--color-accent) 15%, transparent)'
              : '1px solid color-mix(in srgb, var(--color-text) 8%, transparent)',
            WebkitAppRegion: 'no-drag',
            textShadow: TEXT_SHADOW_LIGHT,
          } as React.CSSProperties}
        >
          {isInputMode ? '입력 모드' : '읽기 전용'}
        </span>

        {/* Shortcut hint */}
        <span
          className="text-[9px]"
          style={{ color: 'var(--color-text-tertiary)', WebkitAppRegion: 'no-drag', textShadow: TEXT_SHADOW_LIGHT } as React.CSSProperties}
        >
          {isInputMode ? 'ESC' : 'Ctrl+Shift+Enter'}
        </span>
      </div>

      {/* Notification position control panel */}
      {showPositionPanel && isInputMode && (
        <div
          className="px-3 py-2 flex flex-col gap-2"
          style={{
            background: 'var(--overlay-bg-secondary)',
            backdropFilter: 'var(--overlay-blur, blur(12px))',
            WebkitBackdropFilter: 'var(--overlay-blur, blur(12px))',
            borderBottom: '1px solid var(--color-border-secondary)',
          }}
        >
          {/* Preset positions */}
          <div className="flex items-center gap-1">
            <span className="text-[9px] flex-shrink-0" style={{ color: 'var(--color-text-tertiary)' }}>위치</span>
            {NOTIF_POSITIONS.map((pos) => (
              <button
                key={pos}
                onClick={() => {
                  setNotifPosition(pos);
                  setNotifCustomX(null);
                  setNotifCustomY(null);
                  electronAPI?.overlaySetNotifPosition?.(pos);
                }}
                className="text-[8px] px-1.5 py-0.5 rounded transition-colors"
                style={{
                  color: notifPosition === pos && notifCustomX == null
                    ? 'var(--color-accent)'
                    : 'var(--color-text-secondary)',
                  background: notifPosition === pos && notifCustomX == null
                    ? 'color-mix(in srgb, var(--color-accent) 15%, transparent)'
                    : 'color-mix(in srgb, var(--color-text) 5%, transparent)',
                }}
              >
                {NOTIF_POSITION_LABELS[pos]}
              </button>
            ))}
          </div>
          {/* Custom X/Y position */}
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] flex-shrink-0" style={{ color: 'var(--color-text-tertiary)' }}>커스텀</span>
            <label className="text-[8px] flex-shrink-0" style={{ color: 'var(--color-text-tertiary)' }}>X</label>
            <input
              type="number"
              value={notifCustomX ?? ''}
              onChange={(e) => {
                const v = e.target.value === '' ? null : parseInt(e.target.value, 10);
                setNotifCustomX(v);
              }}
              onBlur={() => {
                if (notifCustomX != null && notifCustomY != null) {
                  electronAPI?.overlaySetNotifCustomPosition?.(notifCustomX, notifCustomY);
                }
              }}
              placeholder="auto"
              className="w-14 text-[9px] px-1.5 py-0.5 rounded outline-none"
              style={{
                background: 'color-mix(in srgb, var(--color-text) 7%, transparent)',
                color: 'var(--color-text)',
                border: '1px solid var(--color-border)',
              }}
            />
            <label className="text-[8px] flex-shrink-0" style={{ color: 'var(--color-text-tertiary)' }}>Y</label>
            <input
              type="number"
              value={notifCustomY ?? ''}
              onChange={(e) => {
                const v = e.target.value === '' ? null : parseInt(e.target.value, 10);
                setNotifCustomY(v);
              }}
              onBlur={() => {
                if (notifCustomX != null && notifCustomY != null) {
                  electronAPI?.overlaySetNotifCustomPosition?.(notifCustomX, notifCustomY);
                }
              }}
              placeholder="auto"
              className="w-14 text-[9px] px-1.5 py-0.5 rounded outline-none"
              style={{
                background: 'color-mix(in srgb, var(--color-text) 7%, transparent)',
                color: 'var(--color-text)',
                border: '1px solid var(--color-border)',
              }}
            />
            <button
              onClick={() => {
                if (notifCustomX != null && notifCustomY != null) {
                  electronAPI?.overlaySetNotifCustomPosition?.(notifCustomX, notifCustomY);
                }
              }}
              className="text-[8px] px-1.5 py-0.5 rounded transition-colors"
              style={{
                color: 'var(--color-accent)',
                background: 'color-mix(in srgb, var(--color-accent) 12%, transparent)',
              }}
            >
              적용
            </button>
            {notifCustomX != null && (
              <button
                onClick={() => {
                  setNotifCustomX(null);
                  setNotifCustomY(null);
                  electronAPI?.overlayClearNotifCustomPosition?.();
                }}
                className="text-[8px] px-1.5 py-0.5 rounded transition-colors"
                style={{
                  color: 'var(--color-text-tertiary)',
                  background: 'color-mix(in srgb, var(--color-text) 5%, transparent)',
                }}
              >
                초기화
              </button>
            )}
          </div>
        </div>
      )}

      {/* Room selector — interactive in input mode, display-only in readonly */}
      <div
        className="relative"
        style={{
          background: 'var(--overlay-bg-secondary)',
          backdropFilter: 'var(--overlay-blur, blur(12px))',
          WebkitBackdropFilter: 'var(--overlay-blur, blur(12px))',
          WebkitAppRegion: 'no-drag',
          borderBottom: '1px solid var(--color-border-secondary)',
          pointerEvents: isReadonly ? 'none' : 'auto',
        } as React.CSSProperties}
      >
        <button
          onClick={() => isInputMode && setShowRoomList(!showRoomList)}
          className="w-full flex items-center justify-between px-3 py-1.5 text-xs transition-colors"
          style={{
            color: selectedRoom ? 'var(--color-text)' : 'var(--color-text-secondary)',
            textShadow: TEXT_SHADOW_LIGHT,
          }}
        >
          <span className="truncate">
            {selectedRoom ? `# ${selectedRoom.title}` : '채팅방 선택...'}
          </span>
          {isInputMode && (showRoomList ? <ChevronUp size={12} /> : <ChevronDown size={12} />)}
        </button>

        {showRoomList && isInputMode && (
          <div
            className="absolute left-0 right-0 top-full z-50 max-h-40 overflow-y-auto"
            style={{
              background: 'var(--overlay-bg-primary)',
              backdropFilter: 'var(--overlay-blur, blur(16px))',
              WebkitBackdropFilter: 'var(--overlay-blur, blur(16px))',
              borderTop: '1px solid var(--color-border-secondary)',
              borderRadius: '0 0 8px 8px',
              boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
            }}
          >
            {myRooms.length === 0 ? (
              <p className="text-xs px-3 py-2" style={{ color: 'var(--color-text-tertiary)', textShadow: TEXT_SHADOW_LIGHT }}>
                {socketConnected ? '참여 중인 채팅방 없음' : '연결 중...'}
              </p>
            ) : (
              myRooms.map((room) => (
                <button
                  key={room.id}
                  onClick={() => {
                    setSelectedRoomId(room.id);
                    setShowRoomList(false);
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs truncate transition-colors"
                  style={{
                    color: room.id === selectedRoomId ? 'var(--color-accent)' : 'var(--color-text-secondary)',
                    background: room.id === selectedRoomId
                      ? 'color-mix(in srgb, var(--color-accent) 10%, transparent)'
                      : 'transparent',
                    textShadow: TEXT_SHADOW_LIGHT,
                  }}
                  onMouseEnter={(e) => {
                    if (room.id !== selectedRoomId) {
                      e.currentTarget.style.background = 'color-mix(in srgb, var(--color-text) 5%, transparent)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (room.id !== selectedRoomId) {
                      e.currentTarget.style.background = 'transparent';
                    }
                  }}
                >
                  # {room.title}
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* Messages area — same full layout for both modes */}
      <div
        className="flex-1 overflow-y-auto px-3 py-2 space-y-2"
        style={{
          background: 'var(--overlay-bg-message)',
          backdropFilter: 'var(--overlay-blur, blur(12px))',
          WebkitBackdropFilter: 'var(--overlay-blur, blur(12px))',
          WebkitAppRegion: 'no-drag',
          // In readonly mode, allow scrolling but no pointer events on messages
          ...(isReadonly ? { pointerEvents: 'none' } : {}),
        } as React.CSSProperties}
      >
        {!selectedRoomId ? (
          <div className="flex items-center justify-center h-full">
            <p className="text-xs" style={{ color: 'var(--color-text-tertiary)', textShadow: TEXT_SHADOW }}>
              {isInputMode ? '채팅방을 선택하세요' : 'Ctrl+Shift+Enter 로 채팅방 선택'}
            </p>
          </div>
        ) : !socketConnected ? (
          <div className="flex flex-col items-center justify-center h-full gap-2">
            <Loader2 size={16} className="animate-spin" style={{ color: 'var(--color-accent)' }} />
            <p className="text-xs" style={{ color: 'var(--color-text-tertiary)', textShadow: TEXT_SHADOW }}>연결 중...</p>
          </div>
        ) : displayMessages.length === 0 ? (
          <div className="flex items-center justify-center h-full">
            <p className="text-xs" style={{ color: 'var(--color-text-tertiary)', textShadow: TEXT_SHADOW }}>메시지 없음</p>
          </div>
        ) : (
          displayMessages.map((msg) => {
            if (msg.deletedAt) {
              return (
                <div key={msg.id} className="flex justify-center">
                  <span
                    className="text-[10px] italic"
                    style={{ color: 'var(--color-text-tertiary)', opacity: 0.5, textShadow: TEXT_SHADOW_LIGHT }}
                  >
                    삭제된 메시지
                  </span>
                </div>
              );
            }

            if (msg.type === 'system') {
              return (
                <div key={msg.id} className="flex justify-center">
                  <span
                    className="text-[10px] italic"
                    style={{ color: 'var(--color-text-tertiary)', textShadow: TEXT_SHADOW_LIGHT }}
                  >
                    {msg.content}
                  </span>
                </div>
              );
            }

            const mine = checkIsMine(msg);
            const avatarUrl = getAvatarUrl(msg);
            const nickname = getDisplayNickname(msg);

            if (mine) {
              return (
                <div
                  key={msg.id}
                  className={`flex justify-end ${msg._status === 'pending' ? 'opacity-60' : ''}`}
                >
                  <div className="flex flex-col items-end gap-0.5 max-w-[80%]">
                    <div
                      className="text-xs px-3 py-2 break-words"
                      style={{
                        background: 'var(--color-bubble-mine)',
                        color: 'var(--color-bg)',
                        borderRadius: '18px 18px 4px 18px',
                        textShadow: '0 1px 1px rgba(0,0,0,0.2)',
                      }}
                    >
                      <OverlayMessageContent msg={msg} />
                    </div>
                    {msg._status === 'pending' && (
                      <span className="text-[9px] italic" style={{ color: 'var(--color-text-tertiary)', textShadow: TEXT_SHADOW_LIGHT }}>
                        전송 중...
                      </span>
                    )}
                    {msg._status === 'failed' && (
                      <span className="text-[9px]" style={{ color: '#f87171', textShadow: TEXT_SHADOW_LIGHT }}>실패</span>
                    )}
                  </div>
                </div>
              );
            }

            return (
              <div key={msg.id} className="flex gap-2">
                <div
                  className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 overflow-hidden"
                  style={{
                    background: 'var(--color-bg-tertiary)',
                    border: '1px solid var(--color-border)',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
                  }}
                >
                  {avatarUrl ? (
                    <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <span
                      className="text-[10px] font-bold"
                      style={{ color: 'var(--color-text-secondary)', textShadow: TEXT_SHADOW_LIGHT }}
                    >
                      {nickname[0]?.toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="flex flex-col gap-0.5 min-w-0 max-w-[75%]">
                  <span
                    className="text-[10px] font-semibold"
                    style={{ color: 'var(--color-accent)', textShadow: TEXT_SHADOW }}
                  >
                    {nickname}
                  </span>
                  <div
                    className="text-xs px-3 py-2 break-words"
                    style={{
                      background: 'var(--color-bubble-other)',
                      color: 'var(--color-text)',
                      borderRadius: '4px 18px 18px 18px',
                      textShadow: TEXT_SHADOW_LIGHT,
                    }}
                  >
                    <OverlayMessageContent msg={msg} />
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Mini voice control bar — visible when voice connected + input mode */}
      {isInputMode && voiceStatus?.connected && (
        <div
          className="flex items-center gap-2 px-3 py-1.5"
          style={{
            background: 'color-mix(in srgb, var(--color-bg) 30%, transparent)',
            backdropFilter: 'var(--overlay-blur, blur(12px))',
            WebkitBackdropFilter: 'var(--overlay-blur, blur(12px))',
            WebkitAppRegion: 'no-drag',
            borderTop: '1px solid color-mix(in srgb, var(--color-accent) 15%, transparent)',
          } as React.CSSProperties}
        >
          {/* Mute toggle */}
          <button
            onClick={() => electronAPI?.broadcastDataUpdate?.({ type: 'voice-command', command: 'toggle-mute' })}
            className="p-1 rounded transition-colors"
            style={{
              background: voiceStatus.muted
                ? 'rgba(248, 113, 113, 0.15)'
                : 'rgba(74, 222, 128, 0.1)',
              color: voiceStatus.muted ? '#f87171' : '#4ade80',
            }}
            title={voiceStatus.muted ? '마이크 켜기' : '마이크 끄기'}
          >
            {voiceStatus.muted ? <MicOff size={12} /> : <Mic size={12} />}
          </button>

          {/* Deafen toggle */}
          <button
            onClick={() => electronAPI?.broadcastDataUpdate?.({ type: 'voice-command', command: 'toggle-deafen' })}
            className="p-1 rounded transition-colors"
            style={{
              background: voiceStatus.deafened
                ? 'rgba(248, 113, 113, 0.15)'
                : 'rgba(74, 222, 128, 0.1)',
              color: voiceStatus.deafened ? '#f87171' : '#4ade80',
            }}
            title={voiceStatus.deafened ? '헤드셋 켜기' : '헤드셋 끄기'}
          >
            {voiceStatus.deafened ? <HeadphonesIcon size={12} /> : <Headphones size={12} />}
          </button>

          {/* Channel name */}
          <span className="text-[9px] flex-shrink-0" style={{ color: '#4ade80', textShadow: TEXT_SHADOW_LIGHT }}>
            {voiceStatus.channelName || '음성'}
          </span>

          {/* Participant avatars */}
          <div className="flex items-center gap-0.5 flex-1 overflow-hidden">
            {(voiceStatus.participants || []).slice(0, 8).map((p) => {
              const isSpeaking = voiceStatus.speakingUserIds?.includes(p.userId);
              return (
                <div
                  key={p.userId}
                  className="flex-shrink-0 flex items-center justify-center rounded-full text-[7px] font-bold"
                  style={{
                    width: 18,
                    height: 18,
                    background: isSpeaking
                      ? 'rgba(74, 222, 128, 0.25)'
                      : 'color-mix(in srgb, var(--color-text) 12%, transparent)',
                    color: isSpeaking ? '#4ade80' : 'var(--color-text-secondary)',
                    border: isSpeaking
                      ? '1.5px solid #4ade80'
                      : '1px solid color-mix(in srgb, var(--color-text) 15%, transparent)',
                    transition: 'all 0.15s ease',
                  }}
                  title={p.nickname}
                >
                  {(p.nickname || '?')[0].toUpperCase()}
                </div>
              );
            })}
            {(voiceStatus.participants || []).length > 8 && (
              <span className="text-[8px] ml-0.5" style={{ color: 'var(--color-text-tertiary)' }}>
                +{voiceStatus.participants.length - 8}
              </span>
            )}
          </div>

          {/* Disconnect button */}
          <button
            onClick={() => electronAPI?.broadcastDataUpdate?.({ type: 'voice-command', command: 'disconnect' })}
            className="p-1 rounded transition-colors"
            style={{
              background: 'rgba(248, 113, 113, 0.1)',
              color: '#f87171',
            }}
            title="음성 연결 끊기"
          >
            <WifiOff size={10} />
          </button>
        </div>
      )}

      {/* Input area — shown in input mode, hidden hints bar in readonly */}
      <div
        className="flex items-center gap-2 px-3 py-2.5"
        style={{
          background: 'var(--overlay-bg-primary)',
          backdropFilter: 'var(--overlay-blur, blur(12px))',
          WebkitBackdropFilter: 'var(--overlay-blur, blur(12px))',
          WebkitAppRegion: 'no-drag',
          borderTop: '1px solid var(--color-border-secondary)',
        } as React.CSSProperties}
      >
        {isInputMode ? (
          selectedRoomId ? (
            <>
              <input
                ref={inputRef}
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="메시지 입력... (Enter: 전송, ESC: 닫기)"
                className="flex-1 text-xs px-3 py-2 outline-none transition-colors"
                style={{
                  background: 'color-mix(in srgb, var(--color-text) 7%, transparent)',
                  color: 'var(--color-text)',
                  borderRadius: 8,
                  border: '1px solid var(--color-border)',
                }}
                onFocus={(e) => {
                  e.currentTarget.style.borderColor = 'var(--color-accent)';
                }}
                onBlur={(e) => {
                  e.currentTarget.style.borderColor = 'var(--color-border)';
                }}
                autoFocus
              />
              <button
                onClick={handleSend}
                disabled={!inputText.trim()}
                className="p-2 rounded-lg transition-all"
                style={{
                  background: inputText.trim()
                    ? 'color-mix(in srgb, var(--color-accent) 30%, transparent)'
                    : 'color-mix(in srgb, var(--color-accent) 10%, transparent)',
                  color: inputText.trim() ? 'var(--color-accent)' : 'var(--color-text-tertiary)',
                  cursor: inputText.trim() ? 'pointer' : 'default',
                }}
              >
                <Send size={13} />
              </button>
            </>
          ) : (
            <p className="text-[10px] flex-1 text-center" style={{ color: 'var(--color-text-tertiary)', textShadow: TEXT_SHADOW_LIGHT }}>
              {socketConnected ? '채팅방을 먼저 선택하세요' : '서버 연결 중...'}
            </p>
          )
        ) : (
          /* Readonly mode: show hint bar instead of input */
          <div className="flex items-center justify-center gap-2 flex-1 pointer-events-none">
            <Eye size={10} style={{ color: 'var(--color-text-tertiary)' }} />
            <span className="text-[9px]" style={{ color: 'var(--color-text-tertiary)', textShadow: TEXT_SHADOW_LIGHT }}>
              읽기 전용 | Ctrl+Shift+Enter: 입력 모드 | Ctrl+Shift+T: {isOpaque ? '투명' : '불투명'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
