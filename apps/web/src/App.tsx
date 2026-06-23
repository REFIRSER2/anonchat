import { Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { Agentation } from 'agentation';
import { useEffect, useRef, useState, useCallback } from 'react';
import {
  useAuthStore,
  useChatStore,
  useRoomStore,
  useEmojiStore,
  useThreadStore,
  useFriendStore,
  getSocket,
  SERVER_EVENTS,
  ThemeProvider,
  useTheme,
  getRefreshToken,
  apiClient,
  initApiUrl,
} from '@anon-chat/shared';
import type { EmojiState, ChatState, RoomState, ThreadState, AuthState, FriendState } from '@anon-chat/shared';
import MainLayout from './layouts/MainLayout';
import RoomListPage from './pages/RoomListPage';
import ChatPage from './pages/ChatPage';
import EmojiMarketPage from './pages/EmojiMarketPage';
import ProfilePage from './pages/ProfilePage';
import UserProfilePage from './pages/UserProfilePage';
import AuthPage from './pages/AuthPage';
import FriendsPage from './pages/FriendsPage';
import AdminPage from './pages/AdminPage';
import SettingsPage from './pages/SettingsPage';
import NoticesPage from './pages/NoticesPage';
import NoticeDetailPage from './pages/NoticeDetailPage';
import ChatPanelPage, { ThreadViewPage } from './pages/ChatPanelPage';
import MediaViewerPage from './pages/MediaViewerPage';
import RoomDetailPage from './pages/RoomDetailPage';
import LocationMapPage from './pages/LocationMapPage';
import ProfileSettingsPage from './pages/ProfileSettingsPage';
import MorePage from './pages/MorePage';
import OverlayChatPage from './pages/OverlayChatPage';
import AnnotationOverlayPage from './pages/AnnotationOverlayPage';
import VoiceChannelPage from './pages/VoiceChannelPage';
import VoicePanelPage from './pages/VoicePanelPage';
import VoiceControlPage from './pages/VoiceControlPage';
import ScreenSharePage from './pages/ScreenSharePage';
import BoardListPage from './pages/BoardListPage';
import BoardDetailPage from './pages/BoardDetailPage';
import BoardPostPage from './pages/BoardPostPage';
import PostEditorPage from './pages/PostEditorPage';
import AiAssistantPage from './pages/AiAssistantPage';
import TitleBar from './components/TitleBar';
import { useVoiceStore, initPushToTalk, initTrayVoiceCommands } from './voice';

const isElectron = !!(window as any).electronAPI?.isElectron;

/** Check if the user is currently viewing a specific room (this window only) */
function isViewingRoom(roomId: string): boolean {
  return window.location.pathname.includes(`/room/${roomId}`);
}

/**
 * Check if a room is actively viewed in ANY Electron window.
 * Used to suppress notifications when a child window has the room open.
 */
let _crossWindowActiveRooms = new Set<string>();

function useSocketListeners() {
  const onNewMessage = useChatStore((s: ChatState) => s.onNewMessage);
  const onMessageDeleted = useChatStore((s: ChatState) => s.onMessageDeleted);
  const onMessageHidden = useChatStore((s: ChatState) => s.onMessageHidden);
  const onMessageEdited = useChatStore((s: ChatState) => s.onMessageEdited);
  const onMessageRecalled = useChatStore((s: ChatState) => s.onMessageRecalled);
  const onTypingUpdate = useChatStore((s: ChatState) => s.onTypingUpdate);
  const onReadUpdate = useChatStore((s: ChatState) => s.onReadUpdate);
  const onReadUpdateBatch = useChatStore((s: ChatState) => s.onReadUpdateBatch);
  const onRoomUpdated = useRoomStore((s: RoomState) => s.onRoomUpdated);
  const onRoomDeleted = useRoomStore((s: RoomState) => s.onRoomDeleted);
  const onMemberJoined = useRoomStore((s: RoomState) => s.onMemberJoined);
  const onMemberLeft = useRoomStore((s: RoomState) => s.onMemberLeft);
  const onMemberUpdated = useRoomStore((s: RoomState) => s.onMemberUpdated);
  const onMemberKicked = useRoomStore((s: RoomState) => s.onMemberKicked);
  const onRoomEmojiAdded = useEmojiStore((s: EmojiState) => s.onRoomEmojiAdded);
  const onRoomEmojiRemoved = useEmojiStore((s: EmojiState) => s.onRoomEmojiRemoved);
  const onThreadCreated = useThreadStore((s: ThreadState) => s.onThreadCreated);
  const onThreadMessageNew = useThreadStore((s: ThreadState) => s.onThreadMessageNew);
  const addPendingRequest = useFriendStore((s: FriendState) => s.addPendingRequest);
  const onRequestAccepted = useFriendStore((s: FriendState) => s.onRequestAccepted);
  const onRequestDeclined = useFriendStore((s: FriendState) => s.onRequestDeclined);
  const onFriendRemoved = useFriendStore((s: FriendState) => s.onFriendRemoved);
  const onFriendStatusChanged = useFriendStore((s: FriendState) => s.onFriendStatusChanged);
  const isAuthenticated = useAuthStore((s: AuthState) => s.isAuthenticated);

  // Track window focus state (more reliable than document.hidden for Electron)
  const windowFocusedRef = useRef(document.hasFocus());

  useEffect(() => {
    const onFocus = () => { windowFocusedRef.current = true; };
    const onBlur = () => { windowFocusedRef.current = false; };
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // Track active rooms across all Electron windows (for notification suppression)
  useEffect(() => {
    const eApi = (window as any).electronAPI;
    if (!eApi?.onActiveRoomsUpdate) return;
    if (eApi.getActiveRooms) {
      eApi.getActiveRooms().then((roomIds: string[]) => {
        _crossWindowActiveRooms = new Set(roomIds);
      });
    }
    const cleanup = eApi.onActiveRoomsUpdate((roomIds: string[]) => {
      _crossWindowActiveRooms = new Set(roomIds);
    });
    return () => {
      if (typeof cleanup === 'function') cleanup();
    };
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;

    const socket = getSocket();

    const isChild = !!(window as any).electronAPI?.isChildWindow;

    // Get current theme colors from CSS variables for notifications
    const getThemeColors = () => {
      const cs = getComputedStyle(document.documentElement);
      return {
        bg: cs.getPropertyValue('--color-bg-tertiary').trim() || '#1a1a1e',
        border: cs.getPropertyValue('--color-border').trim() || 'rgba(255,255,255,0.06)',
        text: cs.getPropertyValue('--color-text').trim() || '#eee',
        textSecondary: cs.getPropertyValue('--color-text-tertiary').trim() || '#888',
        avatarBg: cs.getPropertyValue('--color-bg-secondary').trim() || '#2a2a30',
      };
    };

    socket.on(SERVER_EVENTS.CHAT_MESSAGE_NEW, (data: any) => {
      onNewMessage(data);

      // Only fire notifications from the main window (child windows also have socket listeners)
      if (isChild) return;

      // Don't notify for own messages
      const currentUserId = useAuthStore.getState().user?.id;
      if (data.userId === currentUserId) return;

      // Don't notify if the room is being viewed in this window (when focused)
      if (windowFocusedRef.current && isViewingRoom(data.roomId)) return;
      // Don't notify if the room is being viewed in ANY Electron window
      if (_crossWindowActiveRooms.has(data.roomId)) return;
      // Don't notify if this window is viewing the room (even if not focused, Electron child windows)
      if (isViewingRoom(data.roomId)) return;

      // Don't notify in DND mode
      if (localStorage.getItem('anonchat_dnd') === 'true') return;

      // Check muted rooms
      const mutedRooms = JSON.parse(localStorage.getItem('anonchat_muted_rooms') || '[]');
      if (mutedRooms.includes(data.roomId)) return;

      // Get room title from store
      const rooms = useRoomStore.getState().rooms;
      const room = rooms.find((r: any) => r.id === data.roomId);
      const roomTitle = room?.title || '새 메시지';
      const senderNickname = data.senderNickname || '';
      const showPreview = localStorage.getItem('anonchat_message_preview') !== 'false';
      const content = showPreview
        ? (data.type === 'text' ? (data.content?.substring(0, 100) || '') : `[${data.type}]`)
        : '새 메시지가 있습니다';
      const soundType = localStorage.getItem('anonchat_notification_sound') || 'default';
      const avatarUrl = data.senderProfileType === 'main'
        ? data.senderAvatarUrl
        : data.senderAnonAvatarUrl;

      if ((window as any).electronAPI?.showNotification) {
        (window as any).electronAPI.showNotification({
          roomId: data.roomId,
          roomTitle,
          senderNickname,
          avatarUrl: avatarUrl || null,
          content,
          type: data.type,
          soundType,
          themeColors: getThemeColors(),
        });
      } else if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(roomTitle, {
          body: senderNickname ? `${senderNickname}: ${content}` : content,
        });
      }
    });
    socket.on(SERVER_EVENTS.CHAT_MESSAGE_DELETED, ({ messageId, roomId }: any) => {
      onMessageDeleted(messageId, roomId);
    });
    socket.on(SERVER_EVENTS.CHAT_MESSAGE_HIDDEN, ({ messageId, roomId }: any) => {
      onMessageHidden(messageId, roomId);
    });
    socket.on(SERVER_EVENTS.CHAT_MESSAGE_EDITED, ({ messageId, roomId, content, editedAt }: any) => {
      onMessageEdited(messageId, roomId, content, editedAt);
    });
    socket.on(SERVER_EVENTS.CHAT_MESSAGE_RECALLED, ({ messageId, roomId }: any) => {
      onMessageRecalled(messageId, roomId);
    });
    socket.on(SERVER_EVENTS.CHAT_TYPING_UPDATE, ({ roomId, userId, nickname, isTyping }: any) => {
      onTypingUpdate(roomId, userId, nickname, isTyping);
    });
    socket.on(SERVER_EVENTS.CHAT_READ_UPDATE, ({ messageId, readCount }: any) => {
      onReadUpdate(messageId, readCount);
    });
    socket.on(SERVER_EVENTS.CHAT_READ_UPDATE_BATCH, ({ updates }: any) => {
      onReadUpdateBatch(updates);
    });
    socket.on(SERVER_EVENTS.ROOM_UPDATED, ({ roomId, changes }: any) => {
      onRoomUpdated(roomId, changes);
    });
    socket.on(SERVER_EVENTS.ROOM_DELETED, ({ roomId }: any) => {
      onRoomDeleted(roomId);
      // Close all Electron child windows for the deleted room
      if ((window as any).electronAPI?.closeWindowsByPrefix) {
        (window as any).electronAPI.closeWindowsByPrefix(`/room/${roomId}`);
      }
    });
    socket.on(SERVER_EVENTS.ROOM_MEMBER_JOINED, ({ roomId, member }: any) => {
      onMemberJoined(roomId, member);
    });
    socket.on(SERVER_EVENTS.ROOM_MEMBER_LEFT, ({ roomId, userId }: any) => {
      onMemberLeft(roomId, userId);
    });
    socket.on(SERVER_EVENTS.ROOM_MEMBER_UPDATED, ({ roomId, userId, changes }: any) => {
      onMemberUpdated(roomId, userId, changes);
    });
    socket.on(SERVER_EVENTS.ROOM_MEMBER_KICKED, ({ roomId, userId }: any) => {
      onMemberKicked(roomId, userId);
    });
    socket.on(SERVER_EVENTS.ROOM_EMOJI_ADDED, ({ roomId, pack }: any) => {
      onRoomEmojiAdded(roomId, pack);
    });
    socket.on(SERVER_EVENTS.ROOM_EMOJI_REMOVED, ({ roomId, packId }: any) => {
      onRoomEmojiRemoved(roomId, packId);
    });
    socket.on(SERVER_EVENTS.THREAD_CREATED, onThreadCreated);
    socket.on(SERVER_EVENTS.THREAD_MESSAGE_NEW, onThreadMessageNew);
    // Friend events: direct state updates for real-time UI (no API round-trip)
    socket.on(SERVER_EVENTS.FRIEND_REQUEST_RECEIVED, (data: { friendship: any }) => {
      addPendingRequest(data.friendship);
    });
    socket.on(SERVER_EVENTS.FRIEND_REQUEST_ACCEPTED, (data: { friendship: any }) => {
      onRequestAccepted(data.friendship);
    });
    socket.on(SERVER_EVENTS.FRIEND_REQUEST_DECLINED, (data: { friendshipId: string }) => {
      onRequestDeclined(data.friendshipId);
    });
    socket.on(SERVER_EVENTS.FRIEND_REMOVED, (data: { friendId: string }) => {
      onFriendRemoved(data.friendId);
    });
    socket.on(SERVER_EVENTS.FRIEND_STATUS_CHANGED, (data: { userId: string; isOnline: boolean }) => {
      onFriendStatusChanged(data.userId, data.isOnline);
    });
    socket.on(SERVER_EVENTS.MENTION_NOTIFICATION, (data: any) => {
      // Don't notify in DND mode
      if (localStorage.getItem('anonchat_dnd') === 'true') return;
      // Check if notification is muted for this room
      const mutedRooms = JSON.parse(localStorage.getItem('anonchat_muted_rooms') || '[]');
      if (mutedRooms.includes(data.roomId)) return;

      // Get room title from store
      const rooms = useRoomStore.getState().rooms;
      const room = rooms.find((r: any) => r.id === data.roomId);
      const roomTitle = room?.title || '멘션';
      const mentionerName = data.mentionerName || '멘션';
      const messagePreview = data.messagePreview || '새로운 멘션이 있습니다';

      const soundType = localStorage.getItem('anonchat_notification_sound') || 'default';
      if ((window as any).electronAPI?.showNotification) {
        (window as any).electronAPI.showNotification({
          roomId: data.roomId,
          roomTitle,
          senderNickname: `@${mentionerName}`,
          avatarUrl: null,
          content: messagePreview,
          type: 'text',
          soundType,
          themeColors: getThemeColors(),
        });
      } else if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(roomTitle, {
          body: `@${mentionerName}: ${messagePreview}`,
        });
      }
    });

    return () => {
      socket.off(SERVER_EVENTS.CHAT_MESSAGE_NEW);
      socket.off(SERVER_EVENTS.CHAT_MESSAGE_DELETED);
      socket.off(SERVER_EVENTS.CHAT_MESSAGE_HIDDEN);
      socket.off(SERVER_EVENTS.CHAT_MESSAGE_EDITED);
      socket.off(SERVER_EVENTS.CHAT_MESSAGE_RECALLED);
      socket.off(SERVER_EVENTS.CHAT_TYPING_UPDATE);
      socket.off(SERVER_EVENTS.CHAT_READ_UPDATE);
      socket.off(SERVER_EVENTS.CHAT_READ_UPDATE_BATCH);
      socket.off(SERVER_EVENTS.ROOM_UPDATED);
      socket.off(SERVER_EVENTS.ROOM_DELETED);
      socket.off(SERVER_EVENTS.ROOM_MEMBER_JOINED);
      socket.off(SERVER_EVENTS.ROOM_MEMBER_LEFT);
      socket.off(SERVER_EVENTS.ROOM_MEMBER_UPDATED);
      socket.off(SERVER_EVENTS.ROOM_MEMBER_KICKED);
      socket.off(SERVER_EVENTS.ROOM_EMOJI_ADDED);
      socket.off(SERVER_EVENTS.ROOM_EMOJI_REMOVED);
      socket.off(SERVER_EVENTS.THREAD_CREATED);
      socket.off(SERVER_EVENTS.THREAD_MESSAGE_NEW);
      socket.off(SERVER_EVENTS.FRIEND_REQUEST_RECEIVED);
      socket.off(SERVER_EVENTS.FRIEND_REQUEST_ACCEPTED);
      socket.off(SERVER_EVENTS.FRIEND_REQUEST_DECLINED);
      socket.off(SERVER_EVENTS.FRIEND_REMOVED);
      socket.off(SERVER_EVENTS.FRIEND_STATUS_CHANGED);
      socket.off(SERVER_EVENTS.MENTION_NOTIFICATION);
    };
  }, [
    isAuthenticated,
    onNewMessage,
    onMessageDeleted,
    onMessageHidden,
    onMessageEdited,
    onMessageRecalled,
    onTypingUpdate,
    onReadUpdate,
    onReadUpdateBatch,
    onRoomUpdated,
    onRoomDeleted,
    onMemberJoined,
    onMemberLeft,
    onMemberUpdated,
    onMemberKicked,
    onRoomEmojiAdded,
    onRoomEmojiRemoved,
    onThreadCreated,
    onThreadMessageNew,
    addPendingRequest,
    onRequestAccepted,
    onRequestDeclined,
    onFriendRemoved,
    onFriendStatusChanged,
  ]);
}

// Child/voice windows don't need splash, skeleton, or fade-in.
// Set fadeIn=true and skip initialization dance to prevent stuck opacity-0.
const _isChildOrVoiceWindow = !!(
  (window as any).electronAPI?.isChildWindow ||
  (window as any).electronAPI?.isVoicePanelWindow ||
  (window as any).electronAPI?.isVoiceControlWindow ||
  (window as any).electronAPI?.isScreenShareViewer
);

function AppInner() {
  const refresh = useAuthStore((s: AuthState) => s.refresh);
  const isAuthenticated = useAuthStore((s: AuthState) => s.isAuthenticated);
  const isInitialized = useAuthStore((s: AuthState) => s.isInitialized);
  const [refreshStarted, setRefreshStarted] = useState(false);
  const [fadeIn, setFadeIn] = useState(_isChildOrVoiceWindow); // Child windows start visible
  const [fullBanMessage, setFullBanMessage] = useState<string | null>(null);
  const [serverOffline, setServerOffline] = useState(false);
  const navigate = useNavigate();

  const { theme, setTheme, currentColors, isDark } = useTheme();

  useSocketListeners();

  // Server connectivity check - detect when server goes down while app is open
  const checkServerConnection = useCallback(async () => {
    try {
      await apiClient.get('/api/health', { timeout: 5000 });
      setServerOffline(false);
    } catch (err: any) {
      if (err.code === 'ERR_NETWORK' || err.code === 'ECONNABORTED' || !err.response) {
        setServerOffline(true);
      } else {
        // Server responded (even with error) - it's reachable
        setServerOffline(false);
      }
    }
  }, []);

  // Periodically check server connection when authenticated
  useEffect(() => {
    if (!isAuthenticated || !isInitialized) return;
    checkServerConnection();
    const interval = setInterval(checkServerConnection, 30000);
    return () => clearInterval(interval);
  }, [isAuthenticated, isInitialized, checkServerConnection]);

  // Auto-retry when server comes back online
  const handleRetryConnection = useCallback(async () => {
    try {
      await apiClient.get('/api/health', { timeout: 5000 });
      setServerOffline(false);
      window.location.reload();
    } catch {
      // still offline
    }
  }, []);

  // Listen for notification click navigation from Electron main process
  useEffect(() => {
    const api = (window as any).electronAPI;
    if (api?.onNavigateToRoom) {
      api.onNavigateToRoom((data: { roomId: string }) => {
        if (data.roomId) {
          navigate(`/room/${data.roomId}`);
        }
      });
    }
    // Navigate to home when main window is restored from tray (fresh start)
    if (api?.onNavigateHome) {
      api.onNavigateHome(() => {
        navigate('/');
      });
    }
  }, [navigate]);

  // Listen for full_ban events from API interceptor
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      setFullBanMessage(detail?.message || '계정이 정지되었습니다');
    };
    window.addEventListener('anonchat:full-ban', handler);
    return () => window.removeEventListener('anonchat:full-ban', handler);
  }, []);

  // Listen for session-expired from API interceptor (refresh token failed)
  // This ensures the auth store reflects the actual token state, preventing
  // stale isAuthenticated=true while tokens are already cleared.
  useEffect(() => {
    const handler = () => {
      const auth = useAuthStore.getState();
      if (auth.isAuthenticated) {
        auth.logout();
      }
    };
    window.addEventListener('anonchat:session-expired', handler);
    return () => window.removeEventListener('anonchat:session-expired', handler);
  }, []);

  useEffect(() => {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  }, []);

  // Broadcast theme change to all Electron windows (CSS vars + class are handled by ThemeProvider)
  useEffect(() => {
    const api = (window as any).electronAPI;
    if (api?.broadcastTheme) {
      api.broadcastTheme(theme);
    }
  }, [theme]);

  // Listen for theme changes from other Electron windows
  useEffect(() => {
    const api = (window as any).electronAPI;
    if (api?.onThemeUpdate) {
      api.onThemeUpdate((newTheme: string) => {
        if (newTheme) {
          setTheme(newTheme);
        }
      });
    }
  }, [setTheme]);

  // On mount, try to restore session from stored refresh token
  useEffect(() => {
    if (refreshStarted) return;
    setRefreshStarted(true);

    // Fire-and-forget: resolve API URL for Electron app:// protocol (no-op on HTTP origins).
    // This runs in the background; on web/dev, getBaseUrl() already uses window.location.origin.
    initApiUrl().catch(() => {});

    // Electron child/voice-panel windows share localStorage tokens with main window.
    // Skip refresh() to avoid token rotation race condition (multiple windows calling
    // /api/auth/refresh simultaneously → server rotates token → later requests fail
    // with old token → clearTokens → session-expired → all windows log out).
    const eApi = (window as any).electronAPI;
    if (eApi?.isChildWindow || eApi?.isVoicePanelWindow || eApi?.isVoiceControlWindow) {
      // Restore user data from localStorage (main window saves it on auth)
      const savedUser = localStorage.getItem('anonchat_user');
      if (savedUser) {
        try {
          useAuthStore.setState({ isInitialized: true, user: JSON.parse(savedUser), isAuthenticated: true });
        } catch {
          useAuthStore.setState({ isInitialized: true });
        }
      } else {
        useAuthStore.setState({ isInitialized: true });
      }
      return;
    }

    const token = getRefreshToken();
    if (token) {
      // Safety timeout: if refresh takes too long, force initialization
      // Also clear optimistic auth so user sees login page instead of broken main layout
      const timeout = setTimeout(() => {
        const state = useAuthStore.getState();
        if (!state.user) {
          // Refresh hasn't succeeded — clear optimistic auth to avoid rendering
          // MainLayout with null user data (which can crash and show black screen)
          useAuthStore.setState({ isInitialized: true, isAuthenticated: false });
        } else {
          useAuthStore.setState({ isInitialized: true });
        }
      }, 3000);
      refresh().finally(() => {
        clearTimeout(timeout);
      });
    }
    // If no token, isInitialized is already true from store creation
  }, [refreshStarted, refresh]);

  // Persist user to localStorage so Electron child windows can restore auth state
  // without calling refresh() (which causes token rotation race conditions).
  useEffect(() => {
    const eApi = (window as any).electronAPI;
    if (eApi?.isChildWindow || eApi?.isVoicePanelWindow) return; // Only main window saves
    const unsub = useAuthStore.subscribe((state) => {
      if (state.user) {
        localStorage.setItem('anonchat_user', JSON.stringify(state.user));
      } else {
        localStorage.removeItem('anonchat_user');
      }
    });
    return unsub;
  }, []);

  // Minimum splash display time before showing app content.
  // Electron: splash already removed by index.html inline script, skip entirely.
  // Web: show cyberpunk grid intro for at least 5 seconds.
  const [splashMinReached, setSplashMinReached] = useState(isElectron);
  useEffect(() => {
    if (isElectron) return; // Already true, no timer needed
    const timer = setTimeout(() => setSplashMinReached(true), 5000);
    return () => clearTimeout(timer);
  }, []);

  // Trigger fade-in once BOTH initialized AND minimum splash time elapsed
  useEffect(() => {
    if (isInitialized && splashMinReached) {
      if (isElectron) {
        // Electron: no web splash to fade — show content immediately
        setFadeIn(true);
        return;
      }
      // Web: fade out and remove the HTML splash screen (cyberpunk grid intro)
      const splash = document.getElementById('splash');
      if (splash) {
        splash.classList.add('fade-out');
        setTimeout(() => {
          splash.remove();
          // Stop the canvas animation
          if ((window as any).__stopSplash) (window as any).__stopSplash();
        }, 1100);
      }
      // Use rAF to ensure the opacity-0 frame renders first
      const raf = requestAnimationFrame(() => setFadeIn(true));
      // Safety: force fade-in even if rAF doesn't fire (e.g., hidden tab)
      const safety = setTimeout(() => setFadeIn(true), 300);
      return () => { cancelAnimationFrame(raf); clearTimeout(safety); };
    }
  }, [isInitialized, splashMinReached]);

  // Electron absolute safety timeout: force fade-in after 10s if still not visible
  useEffect(() => {
    if (!isElectron) return;
    const safetyTimer = setTimeout(() => {
      if (!fadeIn) {
        console.warn('[Electron] 10s absolute safety timeout triggered — forcing fadeIn');
        setFadeIn(true);
      }
    }, 10000);
    return () => clearTimeout(safetyTimer);
  }, [fadeIn]);

  // Last room restoration removed — always start fresh on app launch

  // Pre-acquire mic permission and enumerate audio devices at app startup (Discord-like).
  // This ensures device labels are available when the user opens voice settings or joins a channel.
  const hasInitDevices = useRef(false);
  useEffect(() => {
    if (!isInitialized || !isAuthenticated || hasInitDevices.current) return;
    hasInitDevices.current = true;
    useVoiceStore.getState().initDevices();
    initPushToTalk();
    initTrayVoiceCommands();
  }, [isInitialized, isAuthenticated]);

  // Before initialization OR splash minimum time, show a minimal skeleton.
  // This prevents a black screen (opacity-0 content) when refresh completes
  // before the splash timer, since the splash overlay covers this skeleton.
  // Child/voice windows skip skeleton entirely — they render Routes immediately.
  if ((!isInitialized || !splashMinReached) && !_isChildOrVoiceWindow) {
    return (
      <div className="flex flex-col h-screen bg-dark-bg text-dark-text">
        <TitleBar />
        <div className="flex-1 flex">
          {/* Skeleton sidebar */}
          <div className="hidden md:flex w-64 lg:w-72 xl:w-80 flex-col border-r border-dark-border bg-dark-bg flex-shrink-0">
            <div className="px-4 py-3 border-b border-dark-border">
              <div className="h-6 w-24 bg-dark-bg-tertiary rounded animate-pulse" />
            </div>
            <div className="p-2 space-y-1">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-10 bg-dark-bg-tertiary rounded-lg animate-pulse" />
              ))}
            </div>
          </div>
          {/* Skeleton content */}
          <div className="flex-1 bg-dark-bg-secondary" />
        </div>
      </div>
    );
  }

  return (
    <div className={`flex flex-col h-screen transition-opacity duration-200 ${fadeIn ? 'opacity-100' : 'opacity-0'}`}>
      <TitleBar />
      <div className="flex-1 min-h-0">
      <Routes>
        <Route path="/auth" element={
          isAuthenticated ? <Navigate to="/friends" replace /> : <AuthPage />
        } />
        {/* Media viewer - standalone route (no layout wrapper, works in child windows) */}
        <Route path="/media-viewer" element={<MediaViewerPage />} />
        {/* Room detail - standalone route for Electron child windows */}
        <Route path="/explore/room/:roomId" element={<RoomDetailPage />} />
        {/* Location map - standalone route for Electron child windows */}
        <Route path="/room/:roomId/location/:sessionId" element={<LocationMapPage />} />
        {/* Voice/video meeting - standalone route for popup/Electron child windows */}
        <Route path="/voice/:roomId/:channelId" element={<VoiceChannelPage />} />
        {/* Voice panel - standalone Electron window with magnetic snap to main window */}
        <Route path="/voice-panel/:roomId" element={<VoicePanelPage />} />
        {/* Voice control bar - standalone Electron window chained to voice panel */}
        <Route path="/voice-control/:roomId" element={<VoiceControlPage />} />
        {/* Screen share viewer - standalone Electron window attached to voice panel */}
        <Route path="/screen-share-viewer" element={<ScreenSharePage />} />
        {/* Game overlay chat - transparent overlay window */}
        <Route path="/overlay" element={<OverlayChatPage />} />
        {/* Annotation overlay - TeamViewer-style desktop annotations */}
        <Route path="/annotation-overlay" element={<AnnotationOverlayPage />} />
        {isAuthenticated ? (
          <Route element={<MainLayout />}>
            <Route index element={<Navigate to="/friends" replace />} />
            <Route path="/chat" element={<RoomListPage />} />
            <Route path="/room/:roomId" element={<ChatPage />} />
            <Route path="/room/:roomId/panel/:panelType" element={<ChatPanelPage />} />
            <Route path="/room/:roomId/thread/:threadId" element={<ThreadViewPage />} />
            <Route path="/more" element={<MorePage />} />
            <Route path="/emoji-market" element={<EmojiMarketPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/profile/settings" element={<ProfileSettingsPage />} />
            <Route path="/user/:userId" element={<UserProfilePage />} />
            <Route path="/friends" element={<FriendsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/notices" element={<NoticesPage />} />
            <Route path="/notices/:noticeId" element={<NoticeDetailPage />} />
            <Route path="/boards" element={<BoardListPage />} />
            <Route path="/boards/:boardId" element={<BoardDetailPage />} />
            <Route path="/boards/:boardId/post/:postId" element={<BoardPostPage />} />
            <Route path="/boards/:boardId/write" element={<PostEditorPage />} />
            <Route path="/ai" element={<AiAssistantPage />} />
            <Route path="/admin" element={<AdminPage />} />
            {/* Catch-all: redirect unmatched paths to /friends (e.g., /index.html from app:// protocol) */}
            <Route path="*" element={<Navigate to="/friends" replace />} />
          </Route>
        ) : (
          <Route path="*" element={<Navigate to="/auth" replace />} />
        )}
      </Routes>
      </div>

      {/* Server offline overlay */}
      {serverOffline && isAuthenticated && (
        <div className="fixed top-0 left-0 right-0 z-[9998] flex items-center justify-center gap-3 px-4 py-2.5 bg-yellow-600/90 backdrop-blur-sm">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-yellow-100 flex-shrink-0">
            <line x1="2" x2="22" y1="2" y2="22"/><path d="M8.5 16.5a5 5 0 0 1 7 0"/><path d="M2 8.82a15 15 0 0 1 4.17-2.65"/><path d="M10.66 5c4.01-.36 8.14.9 11.34 3.76"/><path d="M16.85 11.25a10 10 0 0 1 2.22 1.68"/><path d="M5 13a10 10 0 0 1 5.24-2.76"/>
          </svg>
          <span className="text-sm font-medium text-yellow-50">
            서버에 연결할 수 없습니다. 재연결 시도 중...
          </span>
          <button
            onClick={handleRetryConnection}
            className="px-3 py-1 text-xs font-semibold bg-yellow-800/50 hover:bg-yellow-800/80 text-yellow-50 rounded-lg transition-colors"
          >
            재시도
          </button>
        </div>
      )}

      {/* Full ban overlay modal */}
      {fullBanMessage && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-[9999] p-4 anim-fade-in">
          <div className="bg-dark-bg-elevated border border-red-500/30 rounded-2xl w-full max-w-sm p-6 text-center anim-scale-in">
            <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-red-500/10 flex items-center justify-center">
              <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-red-400">
                <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>
              </svg>
            </div>
            <h3 className="text-lg font-bold text-red-300 mb-2">계정 정지</h3>
            <p className="text-sm text-dark-text-secondary mb-6">{fullBanMessage}</p>
            <button
              onClick={() => setFullBanMessage(null)}
              className="px-6 py-2.5 bg-dark-bg-tertiary border border-dark-border rounded-xl text-sm font-medium text-white hover:bg-dark-bg-secondary transition-colors"
            >
              확인
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider defaultTheme="dark" storageKey="anonchat-theme">
      <AppInner />
      {process.env.NODE_ENV === 'development' && <Agentation />}
    </ThemeProvider>
  );
}
