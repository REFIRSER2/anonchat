import { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo } from 'react';
import ReactDOM from 'react-dom';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Settings, Send, Smile, Paperclip, X, Users, LogOut, Download, FileText, Shield, Plus, Trash2, VolumeX, Volume2, Image, ChevronDown, ChevronUp, ChevronRight, ChevronLeft, Crown, Edit2, Check, Reply, Pin, MessageSquare, Megaphone, BarChart3, Menu, Hash, Archive, Copy, SmilePlus, MoreHorizontal, Search, Bell, BellOff, Heart, Flag, AlertTriangle, ExternalLink, UserPlus, MapPin, Upload, EyeOff, Clock, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import ReportUserModal from '../components/ReportUserModal';
import LocationMap from '../components/LocationMap';
import { VoiceChannelList, VoiceControlBar, useVoiceStore, setVoiceEmitter, MediaPanel, MeetingPanel, ScreenSourcePicker } from '../voice';
import BannerCropModal from '../components/BannerCropModal';
import CountryFlag from '../components/CountryFlag';
import { Virtuoso, type VirtuosoHandle } from 'react-virtuoso';

import {
  useChatStore,
  useRoomStore,
  useAuthStore,
  useEmojiStore,
  useUserStore,
  useRoleStore,
  useThreadStore,
  getPresignedUrl,
  getRoomMedia,
  getMembers,
  formatFileSize,
  PERMISSION_LABELS,
  PERMISSIONS,
  getPinnedMessages,
  pinMessage as pinMessageApi,
  unpinMessage as unpinMessageApi,
  getMentionCandidates,
  getSocket,
  connectSocket,
  isSocketConnected,
  SOCKET_EVENTS,
  SERVER_EVENTS,
  getProfile,
  sendFriendRequest,
  blockUser as blockUserGlobal,
  createPoll,
  getPollByMessageId,
  votePoll,
  createStandaloneThread,
  updateRoomAnnouncement,
  getRoomAnnouncement,
  addReaction as addReactionApi,
  removeReaction as removeReactionApi,
  getReactions,
  getThreadMembers,
  updateThreadMemberPermission,
  transferOwnership,
  likeRoom as likeRoomApi,
  unlikeRoom as unlikeRoomApi,
  hasLikedRoom,
  createReport,
  getMyActiveBans,
  getFriends,
  inviteToGroupRoom,
  THEME_PRESETS,
  CSS_VAR_MAP,
  getThemeById,
  MAX_FILE_SIZE,
  MAX_UPLOAD_FILES,
  useSettingsStore,
  useFeatureStore,
  getUserFilesInRoom,
  getNicknameHistory,
} from '@anon-chat/shared';
import type { MySanctionBan, FriendUser, ThemeColors, AttachmentItem } from '@anon-chat/shared';
import type { Message, Room, RoomMember, Emoji, Role, Thread, ThreadMessage, MentionCandidate, Poll, PollOption, CreatePollParams, ReactionGroup, ThreadMemberPermission, EmojiState, UserState, RoleState, ChatState, RoomState, AuthState, ThreadState, UserBlock } from '@anon-chat/shared';

const isElectron = !!(window as any).electronAPI?.isElectron;
const isChildWindow = isElectron && !!(window as any).electronAPI?.isChildWindow;
const openChildWindow = (route: string, options?: { width?: number; height?: number; title?: string }) => {
  (window as any).electronAPI?.openWindow(route, options);
};

const EMPTY_MESSAGES: Message[] = [];
const EMPTY_TYPING: { userId: string; nickname: string }[] = [];
const EMPTY_MEMBERS: RoomMember[] = [];
const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🔥'];

const roleLabel = (role: string) => role === 'owner' ? '방장' : role === 'admin' ? '관리자' : '멤버';

const formatDateSeparator = (date: Date | string) => {
  const d = typeof date === 'string' ? new Date(date) : date;
  const days = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${days[d.getDay()]}`;
};

const stripAnnouncementMarkdown = (text: string): string => {
  return text
    .replace(/^#{1,3}\s+/gm, '')  // Remove heading markers
    .replace(/\*\*([^*]+)\*\*/g, '$1')  // Remove bold
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')  // [text](url) -> text
    .replace(/^>\s+/gm, '')  // Remove blockquote markers
    .replace(/^---$/gm, '')  // Remove hr
    .replace(/^[-*]\s+/gm, '- ')  // Normalize list markers
    .trim();
};

/** Compress an image file using canvas - returns a smaller JPEG/WebP blob */
async function compressImage(file: File, maxWidth = 1920, maxHeight = 1920, quality = 0.8): Promise<File> {
  // Safety net: never process GIFs - canvas destroys animation frames
  if (file.type === 'image/gif') return file;

  return new Promise((resolve) => {
    const img = new window.Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width, height } = img;

      // Only resize if larger than max dimensions
      if (width <= maxWidth && height <= maxHeight && file.size <= 2 * 1024 * 1024) {
        resolve(file); // Already small enough
        return;
      }

      // Calculate new dimensions maintaining aspect ratio
      if (width > maxWidth) {
        height = Math.round(height * (maxWidth / width));
        width = maxWidth;
      }
      if (height > maxHeight) {
        width = Math.round(width * (maxHeight / height));
        height = maxHeight;
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, width, height);

      // Try WebP first (better compression), fallback to JPEG
      canvas.toBlob(
        (blob) => {
          if (!blob) { resolve(file); return; }
          // Only use compressed version if actually smaller
          if (blob.size >= file.size) { resolve(file); return; }
          const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
          const name = file.name.replace(/\.[^.]+$/, `.${ext}`);
          resolve(new File([blob], name, { type: blob.type }));
        },
        'image/webp',
        quality,
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file); // Return original on error
    };
    img.src = url;
  });
}

/** Compress a video file by re-encoding with lower bitrate using MediaRecorder + Canvas.
 *  Falls back to original if compression fails or browser doesn't support it. */
async function compressVideo(file: File, maxSizeMB = 50): Promise<File> {
  // If already under the limit, skip compression
  if (file.size <= maxSizeMB * 1024 * 1024) return file;

  // Check if MediaRecorder is available with webm codec
  if (!window.MediaRecorder || !MediaRecorder.isTypeSupported('video/webm;codecs=vp8')) {
    return file; // Browser doesn't support re-encoding
  }

  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    const url = URL.createObjectURL(file);
    video.src = url;

    video.onloadedmetadata = () => {
      // Calculate target bitrate to fit under maxSizeMB
      const duration = video.duration;
      if (!duration || duration <= 0) { URL.revokeObjectURL(url); resolve(file); return; }

      // Target bitrate: (maxSizeMB * 8 * 1024 * 1024) / duration bits/sec, leave 10% margin
      const targetBitsPerSec = Math.floor((maxSizeMB * 0.9 * 8 * 1024 * 1024) / duration);
      // Cap at reasonable bitrate (max 2.5 Mbps for webm)
      const videoBitrate = Math.min(targetBitsPerSec, 2500000);

      const canvas = document.createElement('canvas');
      // Scale down if needed (max 1280x720)
      let w = video.videoWidth;
      let h = video.videoHeight;
      const maxDim = 1280;
      if (w > maxDim || h > maxDim) {
        if (w > h) { h = Math.round(h * (maxDim / w)); w = maxDim; }
        else { w = Math.round(w * (maxDim / h)); h = maxDim; }
      }
      // Ensure even dimensions
      w = w % 2 === 0 ? w : w + 1;
      h = h % 2 === 0 ? h : h + 1;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d')!;

      const stream = canvas.captureStream(30);
      const recorder = new MediaRecorder(stream, {
        mimeType: 'video/webm;codecs=vp8',
        videoBitsPerSecond: videoBitrate,
      });

      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
      recorder.onstop = () => {
        URL.revokeObjectURL(url);
        const blob = new Blob(chunks, { type: 'video/webm' });
        // Only use if actually smaller
        if (blob.size >= file.size) { resolve(file); return; }
        const name = file.name.replace(/\.[^.]+$/, '.webm');
        resolve(new File([blob], name, { type: 'video/webm' }));
      };

      recorder.start();
      video.play();

      const drawFrame = () => {
        if (video.paused || video.ended) {
          recorder.stop();
          return;
        }
        ctx.drawImage(video, 0, 0, w, h);
        requestAnimationFrame(drawFrame);
      };
      drawFrame();

      // Safety timeout: 2x video duration
      setTimeout(() => {
        if (recorder.state === 'recording') {
          video.pause();
          recorder.stop();
        }
      }, duration * 2000 + 5000);

      video.onended = () => { recorder.stop(); };
      video.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
    };

    video.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
  });
}

// --- Personal (per-user) room theme stored in localStorage ---
interface PersonalRoomTheme {
  chatTheme: string;
  chatBgColor: string;
  chatMsgBoxColor: string;
  chatTextColor: string;
  chatNicknameColor: string;
  chatTimestampColor: string;
  chatDateDividerColor: string;
  chatSystemMsgColor: string;
  categoryActiveColor?: string;
  categoryActiveTextColor?: string;
  categoryInactiveColor?: string;
  categoryInactiveTextColor?: string;
}

const PERSONAL_THEME_KEY_PREFIX = 'anonchat_room_theme_';

function getPersonalRoomTheme(roomId: string): PersonalRoomTheme | null {
  try {
    const raw = localStorage.getItem(`${PERSONAL_THEME_KEY_PREFIX}${roomId}`);
    if (!raw) return null;
    return JSON.parse(raw) as PersonalRoomTheme;
  } catch {
    return null;
  }
}

function savePersonalRoomTheme(roomId: string, theme: PersonalRoomTheme): void {
  localStorage.setItem(`${PERSONAL_THEME_KEY_PREFIX}${roomId}`, JSON.stringify(theme));
}

function clearPersonalRoomTheme(roomId: string): void {
  localStorage.removeItem(`${PERSONAL_THEME_KEY_PREFIX}${roomId}`);
}

type SettingsTab = 'info' | 'members' | 'roles' | 'media' | 'manage' | 'theme';
type RightPanelTab = 'members' | 'threads' | 'announcements';

export default function ChatPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();

  // Last room persistence removed — always start fresh on app launch

  // Track active room across all Electron windows (for cross-window unread badge)
  useEffect(() => {
    const eApi = (window as any).electronAPI;
    if (!eApi?.setActiveRoom || !roomId) return;
    eApi.setActiveRoom(roomId);
    return () => {
      eApi.clearActiveRoom(roomId);
    };
  }, [roomId]);

  // Settings
  const settingsFontSize = useSettingsStore((s) => s.fontSize);
  const settingsCompact = useSettingsStore((s) => s.compactMode);
  const settingsEnterSend = useSettingsStore((s) => s.enterSend);
  const settingsReadReceipt = useSettingsStore((s) => s.readReceipt);
  const featureFlags = useFeatureStore((s) => s.flags);

  const [input, setInput] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [pendingUploadFiles, setPendingUploadFiles] = useState<File[]>([]);
  const dragCounterRef = useRef(0);
  const [contextMenu, setContextMenu] = useState<{ messageId: string; userId: string; senderNickname: string; content: string; type: string; metadata?: any; createdAt?: Date; x: number; y: number } | null>(null);
  const [replyTo, setReplyTo] = useState<{ id: string; senderNickname: string; content: string } | null>(null);
  const [editingMessage, setEditingMessage] = useState<{ id: string; content: string } | null>(null);

  const [pinnedMessages, setPinnedMessages] = useState<any[]>([]);
  const [showPinned, setShowPinned] = useState(false);
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [isMember, setIsMember] = useState(false);
  const [checkingMembership, setCheckingMembership] = useState(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const virtuosoRef = useRef<VirtuosoHandle>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const emojiPickerRef = useRef<HTMLDivElement>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const threadMessagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const mentionPopupRef = useRef<HTMLDivElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const baseWindowWidthRef = useRef<number | null>(null);

  // Scroll state tracking for auto-scroll and new message popup
  const [isAtBottom, setIsAtBottom] = useState(true);
  const [isUserScrolling, setIsUserScrolling] = useState(false);
  const userScrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [newMessagePreview, setNewMessagePreview] = useState<Message | null>(null);

  // Thread & Mention state
  const [showThread, setShowThread] = useState(false);
  const [threadInput, setThreadInput] = useState('');
  const [showCreateThread, setShowCreateThread] = useState<string | null>(null);
  const [createThreadTitle, setCreateThreadTitle] = useState('');
  const [mentionCandidatesData, setMentionCandidatesData] = useState<MentionCandidate | null>(null);
  const [showMentionPopup, setShowMentionPopup] = useState(false);
  const [mentionFilter, setMentionFilter] = useState('');
  const [mentionStartIndex, setMentionStartIndex] = useState<number>(-1);
  const [profilePopup, setProfilePopup] = useState<{ userId: string; nickname: string; profileType?: string; x: number; y: number } | null>(null);

  // Right panel state
  const [showRightPanel, setShowRightPanel] = useState(false);
  const [rightPanelTab, setRightPanelTab] = useState<RightPanelTab>('members');

  // Room notification mute state
  const [isRoomMuted, setIsRoomMuted] = useState(() => {
    const mutedRooms = JSON.parse(localStorage.getItem('anonchat_muted_rooms') || '[]');
    return roomId ? mutedRooms.includes(roomId) : false;
  });

  // Announcement creation state
  const [roomAnnouncement, setRoomAnnouncement] = useState('');
  const [showAnnouncementEditor, setShowAnnouncementEditor] = useState(false);
  const [announcementEditorContent, setAnnouncementEditorContent] = useState('');
  const [isSavingAnnouncement, setIsSavingAnnouncement] = useState(false);

  // Poll creation state
  const [showPollForm, setShowPollForm] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [pollIsMultiple, setPollIsMultiple] = useState(false);
  const [isCreatingPoll, setIsCreatingPoll] = useState(false);

  // Room like state
  const [isLiked, setIsLiked] = useState(false);
  const [localLikeCount, setLocalLikeCount] = useState(0);

  // Reaction emoji picker (shown in context menu portal)
  const [showReactionEmojiPicker, setShowReactionEmojiPicker] = useState(false);

  // More menu (poll + thread + location)
  const [showMoreMenu, setShowMoreMenu] = useState(false);

  // Location sharing overlay
  const [activeLocationSession, setActiveLocationSession] = useState<{ sessionId: string; roomId: string } | null>(null);

  // Personal (per-user) room theme from localStorage
  const [personalTheme, setPersonalTheme] = useState<PersonalRoomTheme | null>(null);

  // Header tools dropdown
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);
  const headerMenuRef = useRef<HTMLDivElement>(null);

  // Announcement detail modal
  const [showAnnouncementDetail, setShowAnnouncementDetail] = useState(false);

  // Highlight message (scroll-to)
  const [highlightMsgId, setHighlightMsgId] = useState<string | null>(null);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Members for right panel
  const [panelMembers, setPanelMembers] = useState<RoomMember[]>([]);
  const [isLoadingPanel, setIsLoadingPanel] = useState(false);
  const [reactionsMap, setReactionsMap] = useState<Record<string, ReactionGroup[]>>({});
  const [memberSearchQuery, setMemberSearchQuery] = useState('');
  const [threadParticipants, setThreadParticipants] = useState<ThreadMemberPermission[]>([]);
  const [showThreadManage, setShowThreadManage] = useState(false);

  // Report modal state
  const [reportModal, setReportModal] = useState<{ userId: string; nickname: string } | null>(null);
  const [showRoomReport, setShowRoomReport] = useState(false);
  const [roomReportReason, setRoomReportReason] = useState('');
  const [isSubmittingRoomReport, setIsSubmittingRoomReport] = useState(false);

  // Ad banner state

  // Search state
  const [showSearch, setShowSearch] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [searchMatches, setSearchMatches] = useState<number[]>([]);
  const [currentMatchIdx, setCurrentMatchIdx] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Invite friends modal state (for group rooms)
  const [showInviteModal, setShowInviteModal] = useState(false);

  // Ban status for inline KakaoTalk-style mute notice
  const [activeMuteBan, setActiveMuteBan] = useState<MySanctionBan | null>(null);

  // Attendance check state
  const [attendanceChecked, setAttendanceChecked] = useState(false);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [attendanceResult, setAttendanceResult] = useState<{ xpEarned: number; leveledUp: boolean } | null>(null);

  // Voice panel state (window-expanding sidebar)
  const showVoicePanel = useVoiceStore((s) => s.showVoicePanel);
  const toggleVoicePanel = useVoiceStore((s) => s.toggleVoicePanel);
  const voiceConnectionState = useVoiceStore((s) => s.connectionState);
  const voiceChannels = useVoiceStore((s) => s.channels);

  // Portal target for voice panel (web browsers only — Electron uses separate window)
  const [voicePortalTarget, setVoicePortalTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (isElectron && !isChildWindow) return; // Electron uses separate voice panel window
    const el = document.getElementById('voice-panel-portal');
    if (el) setVoicePortalTarget(el);
  }, []);

  // Voice panel in Electron is auto-opened by main process via room-active IPC
  // (setActiveRoom above triggers it — no need for separate openVoicePanel call)

  // Screen source picker (Electron only)
  const showScreenPicker = useVoiceStore((s) => s.showScreenPicker);

  // Media panel state
  const showMediaPanel = useVoiceStore((s) => s.showMediaPanel);
  const showMeetingPanel = useVoiceStore((s) => s.showMeetingPanel);
  const currentChannelId = useVoiceStore((s) => s.currentChannelId);

  const user = useAuthStore((s) => s.user);
  const currentRoom = useRoomStore((s) => s.currentRoom);
  const fetchRoom = useRoomStore((s) => s.fetchRoom);
  const joinRoom = useRoomStore((s) => s.joinRoom);
  const roomLevelInfo = useRoomStore((s) => s.roomLevelInfo);
  const fetchRoomLevelInfo = useRoomStore((s) => s.fetchRoomLevelInfo);
  const checkAttendanceAction = useRoomStore((s) => s.checkAttendance);

  const messages = useChatStore(
    useCallback((s) => roomId ? (s.messagesByRoom[roomId] ?? EMPTY_MESSAGES) : EMPTY_MESSAGES, [roomId])
  );
  const typingByRoom = useChatStore((s) => s.typingByRoom);
  const typingUsers = (roomId && typingByRoom[roomId]) || EMPTY_TYPING;
  const isLoading = useChatStore((s) => s.isLoading);
  const fetchMessages = useChatStore((s) => s.fetchMessages);
  const sendMessage = useChatStore((s) => s.sendMessage);
  const deleteMessage = useChatStore((s) => s.deleteMessage);
  const hideMessageAction = useChatStore((s) => s.hideMessage);
  const editMessageAction = useChatStore((s) => s.editMessage);
  const recallMessageAction = useChatStore((s) => s.recallMessage);
  const setTyping = useChatStore((s) => s.setTyping);
  const joinSocketRoom = useChatStore((s) => s.joinSocketRoom);
  const leaveSocketRoom = useChatStore((s) => s.leaveSocketRoom);
  const markAsRead = useChatStore((s) => s.markAsRead);

  const fetchMyEmojiPacks = useEmojiStore((s: EmojiState) => s.fetchMyEmojiPacks);

  const fetchBlocks = useUserStore((s: UserState) => s.fetchBlocks);
  const isUserBlocked = useUserStore((s: UserState) => s.isUserBlocked);
  const blockUser = useUserStore((s: UserState) => s.blockUser);
  const unblockUser = useUserStore((s: UserState) => s.unblockUser);
  const blockedUsers = useUserStore((s: UserState) => s.blockedUsers);

  // Thread store selectors
  const threads = useThreadStore((s) => s.threads);
  const currentThread = useThreadStore((s) => s.currentThread);
  const threadMessages = useThreadStore((s) => s.threadMessages);
  const fetchThreads = useThreadStore((s) => s.fetchThreads);
  const fetchThread = useThreadStore((s) => s.fetchThread);
  const createThread = useThreadStore((s) => s.createThread);
  const fetchThreadMessages = useThreadStore((s) => s.fetchThreadMessages);
  const setCurrentThread = useThreadStore((s) => s.setCurrentThread);
  const clearThread = useThreadStore((s) => s.clearThread);
  const onThreadMessageNew = useThreadStore((s) => s.onThreadMessageNew);
  const onThreadCreated = useThreadStore((s) => s.onThreadCreated);

  // Check membership on mount
  useEffect(() => {
    if (!roomId || !user) return;

    setCheckingMembership(true);
    fetchRoom(roomId);
    fetchRoomLevelInfo(roomId);

    getMembers(roomId).then(async (result) => {
      const membersList = result.data;
      setPanelMembers(membersList);
      const isMem = membersList.some((m: any) => m.userId === user.id);
      setIsMember(isMem);
      if (!isMem) {
        // Auto-join for DM and group rooms with main profile
        const room = useRoomStore.getState().rooms.find((r) => r.id === roomId);
        if (room && (room.roomType === 'dm' || room.roomType === 'group')) {
          try {
            await handleJoinRoom(user.nickname || 'User', undefined, 'main');
            return;
          } catch {
            // Fall through to show join modal
          }
        }
        setShowJoinModal(true);
      }
      setCheckingMembership(false);
    }).catch((err: any) => {
      const code = err.response?.data?.error?.code;
      if (code === 'ROOM_NOT_FOUND' || err.response?.status === 404) {
        alert('존재하지 않거나 삭제된 채팅방입니다.');
        if (isElectron) {
          (window as any).electronAPI?.closeWindowsByPrefix?.(`/room/${roomId}`);
        }
        if (isElectron && (window as any).electronAPI?.isChildWindow) {
          (window as any).electronAPI.closeWindow();
        } else {
          navigate('/chat');
        }
        return;
      }
      setShowJoinModal(true);
      setCheckingMembership(false);
    });
  }, [roomId, user, fetchRoom, navigate]);

  // Fetch like status for open rooms
  useEffect(() => {
    if (!roomId) return;
    hasLikedRoom(roomId).then((r) => setIsLiked(r.data.liked)).catch(() => {});
  }, [roomId]);

  // Sync localLikeCount from currentRoom
  useEffect(() => {
    if (currentRoom) setLocalLikeCount(currentRoom.likeCount || 0);
  }, [currentRoom]);

  // Load personal room theme from localStorage on mount / room change
  // Falls back to room's server-side theme as initial default if no personal theme is saved
  useEffect(() => {
    if (!roomId) return;
    const saved = getPersonalRoomTheme(roomId);
    if (saved) {
      setPersonalTheme(saved);
    } else if (currentRoom?.chatTheme) {
      // No personal theme yet: use room's server-side defaults as fallback
      setPersonalTheme({
        chatTheme: currentRoom.chatTheme || '',
        chatBgColor: currentRoom.chatBgColor || '',
        chatMsgBoxColor: currentRoom.chatMsgBoxColor || '',
        chatTextColor: currentRoom.chatTextColor || '',
        chatNicknameColor: currentRoom.chatNicknameColor || '',
        chatTimestampColor: currentRoom.chatTimestampColor || '',
        chatDateDividerColor: currentRoom.chatDateDividerColor || '',
        chatSystemMsgColor: (currentRoom as any).chatSystemMsgColor || '',
      });
    } else {
      setPersonalTheme(null);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, currentRoom?.id]);

  // Room theme: apply CSS variables from personal theme (localStorage)
  const chatContainerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = chatContainerRef.current;
    if (!container) return;

    // If no personal theme is set, ensure we clean up any previously applied vars
    if (!personalTheme?.chatTheme) {
      Object.values(CSS_VAR_MAP).forEach((cssVar) => {
        container.style.removeProperty(cssVar);
      });
      return;
    }

    // Apply preset theme colors if the chatTheme matches a THEME_PRESETS id
    const preset = getThemeById(personalTheme.chatTheme);
    if (preset) {
      (Object.entries(CSS_VAR_MAP) as [keyof ThemeColors, string][]).forEach(([key, cssVar]) => {
        container.style.setProperty(cssVar, preset.colors[key]);
      });
    }

    // Apply individual color overrides (these take priority over preset)
    if (personalTheme.chatBgColor) container.style.setProperty('--color-bg', personalTheme.chatBgColor);
    if (personalTheme.chatMsgBoxColor) container.style.setProperty('--color-bubble-other', personalTheme.chatMsgBoxColor);
    if (personalTheme.chatTextColor) container.style.setProperty('--color-text', personalTheme.chatTextColor);
    if (personalTheme.chatNicknameColor) container.style.setProperty('--color-text-secondary', personalTheme.chatNicknameColor);
    if (personalTheme.chatTimestampColor) container.style.setProperty('--color-text-tertiary', personalTheme.chatTimestampColor);
    if (personalTheme.chatDateDividerColor) {
      // Date divider uses text-tertiary as well, but we also store it separately for inline usage
    }
    if (personalTheme.categoryActiveColor) container.style.setProperty('--color-category-active', personalTheme.categoryActiveColor);
    if (personalTheme.categoryActiveTextColor) container.style.setProperty('--color-category-active-text', personalTheme.categoryActiveTextColor);
    if (personalTheme.categoryInactiveColor) container.style.setProperty('--color-category-inactive', personalTheme.categoryInactiveColor);
    if (personalTheme.categoryInactiveTextColor) container.style.setProperty('--color-category-inactive-text', personalTheme.categoryInactiveTextColor);

    return () => {
      // Clean up: remove all CSS variable overrides
      Object.values(CSS_VAR_MAP).forEach((cssVar) => {
        container.style.removeProperty(cssVar);
      });
    };
  }, [
    personalTheme?.chatTheme,
    personalTheme?.chatBgColor,
    personalTheme?.chatMsgBoxColor,
    personalTheme?.chatTextColor,
    personalTheme?.chatNicknameColor,
    personalTheme?.chatTimestampColor,
    personalTheme?.chatDateDividerColor,
    personalTheme?.chatSystemMsgColor,
    personalTheme?.categoryActiveColor,
    personalTheme?.categoryActiveTextColor,
    personalTheme?.categoryInactiveColor,
    personalTheme?.categoryInactiveTextColor,
  ]);

  const handleToggleLike = async () => {
    if (!roomId) return;
    try {
      if (isLiked) {
        await unlikeRoomApi(roomId);
        setIsLiked(false);
        setLocalLikeCount((c) => Math.max(0, c - 1));
      } else {
        await likeRoomApi(roomId);
        setIsLiked(true);
        setLocalLikeCount((c) => c + 1);
      }
    } catch {
      // silent
    }
  };


  // Listen for room deletion (another user deleted the room)
  useEffect(() => {
    if (!roomId) return;
    const socket = getSocket();
    const handleRoomDeleted = ({ roomId: deletedRoomId }: { roomId: string }) => {
      if (deletedRoomId !== roomId) return;
      alert('이 채팅방이 삭제되었습니다.');
      if (isElectron) {
        (window as any).electronAPI?.closeWindowsByPrefix?.(`/room/${deletedRoomId}`);
      }
      if (isElectron && (window as any).electronAPI?.isChildWindow) {
        (window as any).electronAPI.closeWindow();
      } else {
        navigate('/chat');
      }
    };
    socket.on(SERVER_EVENTS.ROOM_DELETED, handleRoomDeleted);
    return () => { socket.off(SERVER_EVENTS.ROOM_DELETED, handleRoomDeleted); };
  }, [roomId, navigate]);

  // Load chat data once membership is confirmed
  useEffect(() => {
    if (!roomId || !isMember) return;

    // Ensure socket is connected before joining room
    if (!isSocketConnected()) connectSocket();

    fetchMessages(roomId);
    joinSocketRoom(roomId);
    fetchBlocks();
    fetchMyEmojiPacks();
    getMembers(roomId).then((r) => setPanelMembers(r.data)).catch(() => {});
    getRoomAnnouncement(roomId).then((r: any) => setRoomAnnouncement(r.data?.announcementContent || '')).catch(() => {});
    getPinnedMessages(roomId).then((r) => setPinnedMessages(r.data)).catch(() => {});
    fetchThreads(roomId);
    getMentionCandidates(roomId).then((r) => setMentionCandidatesData(r.data)).catch(() => {});
    // Fetch voice channels
    useVoiceStore.getState().fetchChannels(roomId);

    // Fetch active bans for inline mute display
    getMyActiveBans().then((r) => {
      const muteBan = r.data.find((b: MySanctionBan) => b.isActive && (b.banType === 'mute' || b.banType === 'full_ban'));
      setActiveMuteBan(muteBan || null);
    }).catch(() => {});

    // Re-join socket room on reconnect (socket gets new ID after reconnect)
    const socket = getSocket();
    const handleReconnect = () => {
      joinSocketRoom(roomId);
      // Re-fetch recent messages to catch anything missed during disconnect
      fetchMessages(roomId);
      // Re-fetch voice channels to catch any changes during disconnect
      useVoiceStore.getState().fetchChannels(roomId);
    };
    socket.on('connect', handleReconnect);

    return () => {
      socket.off('connect', handleReconnect);
      leaveSocketRoom(roomId);
    };
  }, [roomId, isMember, fetchMessages, joinSocketRoom, leaveSocketRoom, fetchMyEmojiPacks, fetchBlocks, fetchThreads]);

  // Voice socket events
  useEffect(() => {
    if (!roomId || !isMember) return;
    const socket = getSocket();
    const voiceStore = useVoiceStore.getState();

    // Set emitter for voice store to use.
    // Wraps socket.emit with connectivity check so voice:join ack callback
    // fires with an error when socket is not connected (instead of silently buffering).
    setVoiceEmitter((event, data, callback?) => {
      if (socket.connected) {
        socket.emit(event, data, callback);
        return;
      }

      // Socket not yet connected — wait up to 3 seconds for connection
      console.warn(`[VoiceEmitter] Socket not yet connected, waiting for connect event...`);
      const timeout = setTimeout(() => {
        socket.off('connect', onConnect);
        console.error('[VoiceEmitter] Socket connection timeout (3s)');
        if (typeof callback === 'function') {
          callback({ success: false, error: 'Socket not connected' });
        }
      }, 3000);

      const onConnect = () => {
        clearTimeout(timeout);
        socket.emit(event, data, callback);
      };
      socket.once('connect', onConnect);
    });

    const handleVoiceUserJoined = (payload: any) => {
      voiceStore.onVoiceUserJoined(payload.channelId, payload.participant);
    };
    const handleVoiceUserLeft = (payload: any) => {
      voiceStore.onVoiceUserLeft(payload.channelId, payload.userId);
    };
    const handleVoiceStateUpdated = (payload: any) => {
      voiceStore.onVoiceStateUpdated(payload.channelId, payload.userId, {
        isMuted: payload.isMuted,
        isDeafened: payload.isDeafened,
      });
    };
    const handleVoiceSignal = (payload: any) => {
      voiceStore.onVoiceSignal(payload.fromUserId, payload.channelId, payload.type, payload.data);
    };
    const handleVoiceChannelCreated = (payload: any) => {
      voiceStore.onVoiceChannelCreated(payload);
    };
    const handleVoiceChannelDeleted = (payload: any) => {
      voiceStore.onVoiceChannelDeleted(payload.channelId);
    };
    const handleVoiceCameraToggled = (payload: any) => {
      voiceStore.onVoiceCameraToggled(payload.channelId, payload.userId, payload.isCameraOn);
    };
    const handleVoiceScreenToggled = (payload: any) => {
      console.log('[ChatPage] voice:screen-toggled received:', payload);
      voiceStore.onVoiceScreenToggled(payload.channelId, payload.userId, payload.isScreenSharing);
    };
    const handleVoiceChatMessage = (data: { channelId: string; message: any }) => {
      useVoiceStore.getState().addVoiceChatMessage(data.message);
    };

    socket.on('voice:user-joined', handleVoiceUserJoined);
    socket.on('voice:user-left', handleVoiceUserLeft);
    socket.on('voice:state-updated', handleVoiceStateUpdated);
    socket.on('voice:signal', handleVoiceSignal);
    socket.on('voice:channel-created', handleVoiceChannelCreated);
    socket.on('voice:channel-deleted', handleVoiceChannelDeleted);
    socket.on('voice:camera-toggled', handleVoiceCameraToggled);
    socket.on('voice:screen-toggled', handleVoiceScreenToggled);
    socket.on('voice:chat-message', handleVoiceChatMessage);

    return () => {
      socket.off('voice:user-joined', handleVoiceUserJoined);
      socket.off('voice:user-left', handleVoiceUserLeft);
      socket.off('voice:state-updated', handleVoiceStateUpdated);
      socket.off('voice:signal', handleVoiceSignal);
      socket.off('voice:channel-created', handleVoiceChannelCreated);
      socket.off('voice:channel-deleted', handleVoiceChannelDeleted);
      socket.off('voice:camera-toggled', handleVoiceCameraToggled);
      socket.off('voice:screen-toggled', handleVoiceScreenToggled);
      socket.off('voice:chat-message', handleVoiceChatMessage);
      // Leave voice channel BEFORE clearing emitter so voice:leave is sent to server
      const { currentChannelId } = useVoiceStore.getState();
      if (currentChannelId) {
        useVoiceStore.getState().leaveChannel();
      }
      setVoiceEmitter(null);
    };
  }, [roomId, isMember]);

  // Leave voice channel on browser/tab close
  useEffect(() => {
    const handleBeforeUnload = () => {
      const { currentChannelId } = useVoiceStore.getState();
      if (currentChannelId) {
        const socket = getSocket();
        if (socket?.connected) {
          socket.emit('voice:leave', { channelId: currentChannelId });
        }
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  // Electron: listen for screen-sources-request from main process
  useEffect(() => {
    const eApi = (window as any).electronAPI;
    if (!eApi?.onScreenSourcesRequest) return;
    const cleanup = eApi.onScreenSourcesRequest(() => {
      useVoiceStore.getState().setShowScreenPicker(true);
    });
    return cleanup;
  }, []);

  // Voice panel width constants (web browser only — Electron uses separate window)
  const VOICE_TOGGLE_WIDTH = 32;  // toggle handle (always visible in room)
  const VOICE_CONTENT_WIDTH = 296; // 248 channel list + 48 control bar
  const VOICE_PANEL_TOTAL = VOICE_TOGGLE_WIDTH + VOICE_CONTENT_WIDTH; // 316px when fully open

  // Web browser: expand page rightward so voice panel doesn't shrink the chat area.
  // Electron: voice panel is in a separate BrowserWindow, no resize needed.
  useLayoutEffect(() => {
    // Electron & child windows: voice panel is separate window, skip width manipulation
    if (isElectron || isChildWindow) return;

    const extraWidth = roomId
      ? (showVoicePanel ? VOICE_PANEL_TOTAL : VOICE_TOGGLE_WIDTH)
      : 0;

    const rootEl = document.getElementById('root');
    if (!rootEl) return;

    // --- Web browser: calc(100% + Xpx) + overflow-x (viewport stays fixed) ---
    if (extraWidth > 0) {
      document.documentElement.style.setProperty('overflow-x', 'auto', 'important');
      document.body.style.setProperty('overflow-x', 'visible', 'important');
      rootEl.style.setProperty('overflow-x', 'visible', 'important');
      rootEl.style.setProperty('width', `calc(100% + ${extraWidth}px)`);
    } else {
      document.documentElement.style.removeProperty('overflow-x');
      document.body.style.removeProperty('overflow-x');
      rootEl.style.removeProperty('overflow-x');
      rootEl.style.removeProperty('width');
    }

    return () => {
      document.documentElement.style.removeProperty('overflow-x');
      document.body.style.removeProperty('overflow-x');
      rootEl.style.removeProperty('overflow-x');
      rootEl.style.removeProperty('width');
    };
  }, [showVoicePanel, roomId]);

  // Electron: animate window resize when media/meeting panel opens/closes
  const MEDIA_PANEL_WIDTH = 700;
  useEffect(() => {
    if (!isElectron) return;
    const eApi = (window as any).electronAPI;
    if (!eApi?.getWindowSize || !eApi?.setWindowSize) return;

    eApi.getWindowSize().then((size: number[] | { width: number; height: number }) => {
      const startW = Array.isArray(size) ? size[0] : size.width;
      const h = Array.isArray(size) ? size[1] : size.height;
      if (typeof startW !== 'number' || typeof h !== 'number' || !startW || !h) return;

      const panelOpen = showMediaPanel || showMeetingPanel;

      let targetW: number;
      if (panelOpen) {
        if (!baseWindowWidthRef.current) {
          baseWindowWidthRef.current = startW;
        }
        targetW = baseWindowWidthRef.current + MEDIA_PANEL_WIDTH;
      } else {
        targetW = baseWindowWidthRef.current || Math.max(600, startW - MEDIA_PANEL_WIDTH);
        baseWindowWidthRef.current = null;
      }

      const delta = targetW - startW;
      if (Math.abs(delta) < 2) return;

      const duration = 250;
      const startTime = performance.now();
      let rafId: number;
      const step = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        const currentW = Math.round(startW + delta * eased);
        eApi.setWindowSize(currentW, h);
        if (progress < 1) {
          rafId = requestAnimationFrame(step);
        }
      };
      rafId = requestAnimationFrame(step);
      return () => cancelAnimationFrame(rafId);
    });
  }, [showMediaPanel, showMeetingPanel]);

  // Reset attendance check state on room change
  useEffect(() => {
    if (!roomId) return;
    const today = new Date().toISOString().slice(0, 10);
    const key = `anonchat_attendance_${roomId}_${today}`;
    setAttendanceChecked(localStorage.getItem(key) === 'true');
    setAttendanceResult(null);
  }, [roomId]);

  const handleAttendance = async () => {
    if (!roomId || attendanceLoading || attendanceChecked) return;
    setAttendanceLoading(true);
    try {
      const result = await checkAttendanceAction(roomId);
      const today = new Date().toISOString().slice(0, 10);
      const key = `anonchat_attendance_${roomId}_${today}`;
      localStorage.setItem(key, 'true');
      setAttendanceChecked(true);
      setAttendanceResult(result);
      // Auto-hide success toast after 5 seconds
      setTimeout(() => setAttendanceResult(null), 5000);
    } catch (err) {
      console.error('Attendance check failed:', err);
    } finally {
      setAttendanceLoading(false);
    }
  };

  const handleJoinRoom = async (nickname: string, password?: string, profileType?: 'anonymous' | 'main') => {
    if (!roomId) return;
    try {
      await joinRoom(roomId, nickname, password, profileType);
      // Broadcast room join to other windows (overlay, etc.)
      (window as any).electronAPI?.broadcastDataUpdate?.({ type: 'room-joined', roomId });
      setIsMember(true);
      setShowJoinModal(false);
    } catch (err: any) {
      const code = err.response?.data?.error?.code;
      if (code === 'ALREADY_MEMBER') {
        // Already a member, just proceed
        setIsMember(true);
        setShowJoinModal(false);
      } else if (code === 'USER_BANNED') {
        const banMsg = err.response?.data?.error?.message || '제재로 인해 채팅방에 입장할 수 없습니다';
        alert(banMsg);
        navigate('/chat');
      } else if (code === 'ROOM_FULL') {
        alert(t('chat.roomFull'));
      } else {
        const msg = err.response?.data?.error?.message || '입장에 실패했습니다';
        alert(msg);
      }
    }
  };

  // Only auto-scroll on initial load (messages go from 0 to >0)
  // Virtuoso's followOutput + initialTopMostItemIndex handles most scrolling,
  // but this covers edge cases like room switching
  const prevMsgCountRef = useRef(0);
  useEffect(() => {
    const wasEmpty = prevMsgCountRef.current === 0;
    prevMsgCountRef.current = messages.length;
    if (wasEmpty && messages.length > 0) {
      virtuosoRef.current?.scrollToIndex({ index: messages.length - 1, behavior: 'auto' });
    }
  }, [messages]);

  // Cleanup userScrollTimeout on unmount
  useEffect(() => {
    return () => {
      if (userScrollTimeoutRef.current) {
        clearTimeout(userScrollTimeoutRef.current);
      }
    };
  }, []);

  // Show new message preview popup when scrolled up
  useEffect(() => {
    if (messages.length === 0) return;
    const lastMsg = messages[messages.length - 1];
    if (!lastMsg || lastMsg.userId === user?.id) return;
    if (!isAtBottom && lastMsg.type !== 'system') {
      setNewMessagePreview(lastMsg);
    }
  }, [messages.length]);

  // Auto-scroll thread messages
  useEffect(() => {
    threadMessagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [threadMessages]);

  // Listen for member nickname updates to refresh panelMembers
  useEffect(() => {
    if (!roomId || !isMember) return;
    const socket = getSocket();
    const handleMemberUpdated = (data: { roomId: string; userId: string; changes: Partial<RoomMember> }) => {
      if (data.roomId !== roomId) return;
      if (data.changes?.nickname) {
        setPanelMembers((prev) =>
          prev.map((m) => m.userId === data.userId ? { ...m, ...data.changes } : m)
        );
      }
    };
    socket.on(SERVER_EVENTS.ROOM_MEMBER_UPDATED, handleMemberUpdated);
    return () => { socket.off(SERVER_EVENTS.ROOM_MEMBER_UPDATED, handleMemberUpdated); };
  }, [roomId, isMember]);

  // Build a map of userId -> current nickname from room members
  const memberNicknameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of panelMembers) {
      map.set(m.userId, m.nickname);
    }
    return map;
  }, [panelMembers]);

  // Media panel participants (derived from voice channel data)
  const mediaParticipants = useMemo(() => {
    if (!currentChannelId) return [];
    const ch = voiceChannels.find((c: any) => c.id === currentChannelId);
    return ch?.participants || [];
  }, [currentChannelId, voiceChannels]);

  // Helper: get current display name for a user (prefers current member nickname over stored senderNickname)
  const getDisplayName = useCallback((userId: string, storedNickname: string) => {
    return memberNicknameMap.get(userId) || storedNickname || '?';
  }, [memberNicknameMap]);

  // Thread socket event listeners
  useEffect(() => {
    if (!roomId || !isMember) return;
    const socket = getSocket();
    const handleThreadMessageNew = (msg: ThreadMessage) => {
      onThreadMessageNew(msg);
    };
    const handleThreadCreated = (thread: Thread) => {
      onThreadCreated(thread);
    };
    socket.on(SERVER_EVENTS.THREAD_MESSAGE_NEW, handleThreadMessageNew);
    socket.on(SERVER_EVENTS.THREAD_CREATED, handleThreadCreated);
    return () => {
      socket.off(SERVER_EVENTS.THREAD_MESSAGE_NEW, handleThreadMessageNew);
      socket.off(SERVER_EVENTS.THREAD_CREATED, handleThreadCreated);
    };
  }, [roomId, isMember, onThreadMessageNew, onThreadCreated]);

  // Cross-window data sync (Electron): listen for announcement/thread updates from child windows
  useEffect(() => {
    if (!roomId) return;
    const handleDataUpdate = (payload: any) => {
      if (payload?.roomId !== roomId) return;
      if (payload?.type === 'announcement-updated') {
        getRoomAnnouncement(roomId).then((r: any) => setRoomAnnouncement(r.data?.announcementContent || '')).catch(() => {});
      }
      if (payload?.type === 'thread-created') {
        fetchThreads(roomId);
      }
    };
    const cleanup = (window as any).electronAPI?.onDataUpdate?.(handleDataUpdate);
    return () => {
      if (typeof cleanup === 'function') cleanup();
    };
  }, [roomId, fetchThreads]);


  // Close mention popup on outside click
  useEffect(() => {
    if (!showMentionPopup) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (mentionPopupRef.current && !mentionPopupRef.current.contains(e.target as Node)) {
        setShowMentionPopup(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showMentionPopup]);

  // Track last marked-as-read message ID to avoid duplicate emits
  const lastReadMsgIdRef = useRef<string>('');

  useEffect(() => {
    if (!roomId || messages.length === 0) return;
    const lastMsg = messages[messages.length - 1];
    if (lastMsg && lastMsg.userId !== user?.id && lastMsg.id !== lastReadMsgIdRef.current) {
      lastReadMsgIdRef.current = lastMsg.id;
      markAsRead(roomId, lastMsg.id);
    }
  }, [messages, roomId, user?.id, markAsRead]);

  // Re-mark as read when window gains focus (fixes multi-window unread badge)
  useEffect(() => {
    if (!roomId) return;
    const handleFocus = () => {
      if (messages.length === 0) return;
      const lastMsg = messages[messages.length - 1];
      if (lastMsg && lastMsg.userId !== user?.id) {
        // Always re-send on focus to ensure server catches up
        lastReadMsgIdRef.current = lastMsg.id;
        markAsRead(roomId, lastMsg.id);
      }
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [roomId, messages, user?.id, markAsRead]);

  useEffect(() => {
    if (!showEmojiPicker) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (emojiPickerRef.current && !emojiPickerRef.current.contains(e.target as Node)) {
        setShowEmojiPicker(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showEmojiPicker]);

  useEffect(() => {
    if (!contextMenu) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target as Node)) {
        setContextMenu(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [contextMenu]);

  // Close more menu on click outside
  useEffect(() => {
    if (!showMoreMenu) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setShowMoreMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showMoreMenu]);

  // Close header tools menu on click outside
  useEffect(() => {
    if (!showHeaderMenu) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
        setShowHeaderMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showHeaderMenu]);

  const handleSend = () => {
    if (!input.trim() || !roomId) return;
    if (editingMessage) {
      const editId = editingMessage.id;
      const editContent = input.trim();
      setEditingMessage(null);
      setInput('');
      editMessageAction(editId, roomId, editContent).catch(() => {
        // Revert UI on failure so user can retry
        setEditingMessage({ id: editId, content: editContent });
        setInput(editContent);
      });
      return;
    }
    sendMessage(roomId, 'text', input.trim(), undefined, replyTo?.id);
    setReplyTo(null);
    setInput('');
    setTyping(roomId, false);
    setIsAtBottom(true);
    setNewMessagePreview(null);
    setTimeout(() => virtuosoRef.current?.scrollToIndex({ index: messages.length - 1, behavior: 'smooth' }), 100);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && editingMessage) {
      setEditingMessage(null);
      setInput('');
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && settingsEnterSend) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setInput(val);
    if (roomId) {
      setTyping(roomId, val.length > 0);
    }

    // Mention detection
    const cursorPos = e.target.selectionStart ?? val.length;
    const textBeforeCursor = val.substring(0, cursorPos);
    const atMatch = textBeforeCursor.match(/@([^\s@]*)$/);
    if (atMatch && mentionCandidatesData) {
      setShowMentionPopup(true);
      setMentionFilter(atMatch[1].toLowerCase());
      setMentionStartIndex(cursorPos - atMatch[0].length);
    } else {
      setShowMentionPopup(false);
      setMentionFilter('');
      setMentionStartIndex(-1);
    }
  };

  const handleDelete = async (messageId: string) => {
    if (!roomId) return;
    if (!window.confirm('메시지를 삭제하시겠습니까?')) return;
    try {
      await deleteMessage(messageId, roomId);
    } catch {
      // Error handled by store
    }
  };

  const handleRecall = async (messageId: string) => {
    if (!roomId) return;
    if (!window.confirm('메시지를 회수하시겠습니까? 회수된 메시지는 모든 사용자에게 보이지 않습니다.')) return;
    try {
      await recallMessageAction(messageId, roomId);
    } catch {
      // Error handled by store
    }
  };

  // Shared file upload logic used by file input, paste, and drag-and-drop
  const uploadAndSendFile = useCallback(async (file: File) => {
    if (!roomId) return;

    // Check file size limit
    if (file.size > MAX_FILE_SIZE) {
      alert(t('chat.fileTooLarge', { maxSize: formatFileSize(MAX_FILE_SIZE) }));
      return;
    }

    setIsUploading(true);
    try {
      // Compress media before upload
      let processedFile = file;
      if (file.type.startsWith('image/') && file.type !== 'image/gif') {
        processedFile = await compressImage(file);
      } else if (file.type.startsWith('video/')) {
        processedFile = await compressVideo(file);
      }

      const isImage = processedFile.type.startsWith('image/');
      const isVideo = processedFile.type.startsWith('video/');
      const purpose = isImage ? 'chat-image' : isVideo ? 'chat-video' : 'chat-file';

      const result = await getPresignedUrl({
        fileName: processedFile.name,
        fileType: processedFile.type,
        fileSize: processedFile.size,
        purpose,
        roomId,
      });

      console.log(`[Upload] Uploading ${processedFile.name} (${processedFile.size} bytes) to: ${result.data.uploadUrl}`);
      const uploadRes = await fetch(result.data.uploadUrl, {
        method: 'PUT',
        body: processedFile,
        headers: { 'Content-Type': processedFile.type },
      });

      if (!uploadRes.ok) {
        const errBody = await uploadRes.text().catch(() => '');
        console.error(`[Upload] Failed (${uploadRes.status} ${uploadRes.statusText}):`, errBody, 'URL:', result.data.uploadUrl);
        alert(t('chat.uploadFailed', '파일 업로드에 실패했습니다.') + ` (${uploadRes.status})`);
        return;
      }
      console.log(`[Upload] Success: ${processedFile.name} → ${result.data.fileUrl}`);

      const fileUrl = result.data.fileUrl;

      if (isImage) {
        sendMessage(roomId, 'image', processedFile.name, { imageUrl: fileUrl, fileName: processedFile.name, fileSize: processedFile.size });
      } else if (isVideo) {
        sendMessage(roomId, 'video' as any, processedFile.name, { videoUrl: fileUrl, fileName: processedFile.name, fileSize: processedFile.size });
      } else {
        sendMessage(roomId, 'file', processedFile.name, { fileUrl, fileName: processedFile.name, fileSize: processedFile.size, fileMimeType: processedFile.type });
      }
      setIsAtBottom(true);
      setNewMessagePreview(null);
      setTimeout(() => virtuosoRef.current?.scrollToIndex({ index: messages.length - 1, behavior: 'smooth' }), 100);
    } catch (err) {
      console.error('[Upload] Error:', err);
      alert(t('chat.uploadFailed', '파일 업로드에 실패했습니다.'));
    } finally {
      setIsUploading(false);
    }
  }, [roomId, sendMessage, messages.length, t]);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    if (files.length === 1) {
      await uploadAndSendFile(files[0]);
    } else {
      const fileArray = Array.from(files).slice(0, MAX_UPLOAD_FILES);
      if (files.length > MAX_UPLOAD_FILES) {
        alert(t('chat.tooManyFiles', { max: MAX_UPLOAD_FILES }));
      }
      setPendingUploadFiles(fileArray);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Paste handler: detect pasted images from clipboard — show confirmation first
  const handlePaste = useCallback(async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items || !roomId) return;

    const files: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.startsWith('image/') || item.type.startsWith('video/') || item.kind === 'file') {
        const blob = item.getAsFile();
        if (!blob) continue;
        if (item.type.startsWith('image/') && !blob.name) {
          const ext = item.type.split('/')[1] || 'png';
          const fileName = `pasted-image-${Date.now()}.${ext}`;
          files.push(new File([blob], fileName, { type: item.type }));
        } else {
          files.push(blob);
        }
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      if (files.length > MAX_UPLOAD_FILES) {
        alert(t('chat.tooManyFiles', { max: MAX_UPLOAD_FILES }));
      }
      setPendingUploadFiles(files.slice(0, MAX_UPLOAD_FILES));
    }
  }, [roomId]);

  // Drag-and-drop handlers
  const handleDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current += 1;
    if (e.dataTransfer.types.includes('Files')) {
      setIsDragOver(true);
    }
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current -= 1;
    if (dragCounterRef.current === 0) {
      setIsDragOver(false);
    }
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDrop = useCallback(async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = 0;
    setIsDragOver(false);

    const droppedFiles = e.dataTransfer.files;
    if (!droppedFiles || droppedFiles.length === 0 || !roomId) return;

    const fileArray = Array.from(droppedFiles).slice(0, MAX_UPLOAD_FILES);
    if (droppedFiles.length > MAX_UPLOAD_FILES) {
      alert(t('chat.tooManyFiles', { max: MAX_UPLOAD_FILES }));
    }
    // Show confirmation dialog instead of auto-uploading
    setPendingUploadFiles(fileArray);
  }, [roomId]);

  const handleEmojiSelect = (emoji: Emoji) => {
    if (!roomId) return;
    sendMessage(roomId, 'emoji', emoji.name, {
      emojiPackId: emoji.packId,
      emojiId: emoji.id,
      emojiImageUrl: emoji.imageUrl,
    });
    setShowEmojiPicker(false);
    setIsAtBottom(true);
    setNewMessagePreview(null);
    setTimeout(() => virtuosoRef.current?.scrollToIndex({ index: messages.length - 1, behavior: 'smooth' }), 100);
  };

  const handleMessageClick = (msg: Message, e: React.MouseEvent) => {
    if (!roomId) return;
    e.stopPropagation();
    setContextMenu({ messageId: msg.id, userId: msg.userId, senderNickname: getDisplayName(msg.userId, msg.senderNickname), content: msg.content, type: msg.type, metadata: msg.metadata, createdAt: msg.createdAt, x: e.clientX, y: e.clientY });
  };

  const handleBlock = async (userId: string) => {
    if (!roomId) return;
    try {
      await blockUser(userId, roomId);
    } catch {
      // Error handled by store
    }
    setContextMenu(null);
  };

  const handleUnblock = async (userId: string) => {
    if (!roomId) return;
    const block = blockedUsers.find((b: UserBlock) => b.blockedId === userId && b.roomId === roomId);
    if (!block) return;
    try {
      await unblockUser(block.id);
    } catch {
      // Error handled by store
    }
    setContextMenu(null);
  };

  const handleReaction = async (messageId: string, emoji: string) => {
    if (!roomId) return;
    try {
      await addReactionApi(messageId, emoji);
      // Re-fetch reactions for this message
      const res = await getReactions(messageId);
      setReactionsMap(prev => ({ ...prev, [messageId]: res.data }));
    } catch {}
    setShowReactionEmojiPicker(false);
    setContextMenu(null);
  };

  const handleRemoveReaction = async (messageId: string, emoji: string) => {
    if (!roomId) return;
    try {
      await removeReactionApi(messageId, emoji);
      const res = await getReactions(messageId);
      setReactionsMap(prev => ({ ...prev, [messageId]: res.data }));
    } catch {}
  };

  const handleCopyMessage = (content: string) => {
    navigator.clipboard.writeText(content);
    setContextMenu(null);
  };

  // Thread handlers
  const handleOpenThread = useCallback(async (thread: Thread) => {
    setCurrentThread(thread);
    setShowThread(true);
    await fetchThreadMessages(thread.id);
    getThreadMembers(thread.id).then((r) => setThreadParticipants(r.data || [])).catch(() => {});
    const socket = getSocket();
    socket.emit(SOCKET_EVENTS.THREAD_JOIN, { threadId: thread.id });
  }, [setCurrentThread, fetchThreadMessages]);

  const handleCloseThread = useCallback(() => {
    if (currentThread) {
      const socket = getSocket();
      socket.emit(SOCKET_EVENTS.THREAD_LEAVE, { threadId: currentThread.id });
    }
    setShowThread(false);
    setShowThreadManage(false);
    clearThread();
    setThreadInput('');
  }, [currentThread, clearThread]);

  const handleSendThreadMessage = useCallback(() => {
    if (!threadInput.trim() || !currentThread) return;
    const socket = getSocket();
    socket.emit(SOCKET_EVENTS.THREAD_MESSAGE, {
      threadId: currentThread.id,
      type: 'text',
      content: threadInput.trim(),
    });
    setThreadInput('');
  }, [threadInput, currentThread]);

  const handleThreadKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendThreadMessage();
    }
  }, [handleSendThreadMessage]);

  const handleCreateThread = useCallback(async () => {
    if (!roomId || !createThreadTitle.trim()) return;
    try {
      const res = await createStandaloneThread(roomId, createThreadTitle.trim());
      setShowCreateThread(null);
      setCreateThreadTitle('');
      // Notify child windows of the new thread
      (window as any).electronAPI?.broadcastDataUpdate?.({ type: 'thread-created', roomId });
      if (res.data) handleOpenThread(res.data);
    } catch (err: any) {
      const msg = err?.response?.data?.error?.message || '세션 생성에 실패했습니다.';
      alert(msg);
    }
  }, [roomId, createThreadTitle, handleOpenThread]);

  const handleToggleThreadPermission = useCallback(async (
    userId: string,
    field: 'canView' | 'canJoin' | 'canSend',
    value: boolean
  ) => {
    if (!currentThread) return;
    try {
      const result = await updateThreadMemberPermission(currentThread.id, userId, { [field]: value });
      setThreadParticipants((prev) => {
        const exists = prev.find((p) => p.userId === userId);
        if (exists) {
          return prev.map((p) => p.userId === userId ? { ...p, [field]: value } : p);
        }
        return [...prev, { ...result.data, userId }];
      });
    } catch {
      // Silently fail
    }
  }, [currentThread]);


  const scrollToMessage = useCallback((messageId: string) => {
    const index = messages.findIndex((m) => m.id === messageId);
    if (index >= 0 && virtuosoRef.current) {
      virtuosoRef.current.scrollToIndex({ index, behavior: 'smooth', align: 'center' });
      setHighlightMsgId(messageId);
      setTimeout(() => setHighlightMsgId(null), 2000);
    } else {
      // Fallback for non-virtuoso contexts
      const el = messageRefs.current[messageId];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightMsgId(messageId);
        setTimeout(() => setHighlightMsgId(null), 2000);
      }
    }
  }, [messages]);

  // Search: compute matches when searchText changes
  useEffect(() => {
    if (!searchText.trim()) {
      setSearchMatches([]);
      setCurrentMatchIdx(0);
      return;
    }
    const query = searchText.toLowerCase();
    const matches: number[] = [];
    messages.forEach((msg, idx) => {
      if (!msg.deletedAt && msg.content.toLowerCase().includes(query)) {
        matches.push(idx);
      }
    });
    setSearchMatches(matches);
    setCurrentMatchIdx(matches.length > 0 ? matches.length - 1 : 0);
  }, [searchText, messages]);

  // Search: auto-scroll to current match when matches change
  useEffect(() => {
    if (searchMatches.length > 0 && virtuosoRef.current) {
      virtuosoRef.current.scrollToIndex({ index: searchMatches[currentMatchIdx], align: 'center', behavior: 'smooth' });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchMatches]);

  const goToNextMatch = useCallback(() => {
    if (searchMatches.length === 0) return;
    const next = (currentMatchIdx + 1) % searchMatches.length;
    setCurrentMatchIdx(next);
    virtuosoRef.current?.scrollToIndex({ index: searchMatches[next], align: 'center', behavior: 'smooth' });
  }, [searchMatches, currentMatchIdx]);

  const goToPrevMatch = useCallback(() => {
    if (searchMatches.length === 0) return;
    const prev = (currentMatchIdx - 1 + searchMatches.length) % searchMatches.length;
    setCurrentMatchIdx(prev);
    virtuosoRef.current?.scrollToIndex({ index: searchMatches[prev], align: 'center', behavior: 'smooth' });
  }, [searchMatches, currentMatchIdx]);

  const closeSearch = useCallback(() => {
    setShowSearch(false);
    setSearchText('');
    setSearchMatches([]);
    setCurrentMatchIdx(0);
  }, []);

  // Search: Escape key handler
  useEffect(() => {
    if (!showSearch) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeSearch();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (e.shiftKey) {
          goToPrevMatch();
        } else {
          goToNextMatch();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showSearch, closeSearch, goToNextMatch, goToPrevMatch]);

  // Mention handler
  const handleMentionSelect = useCallback((displayName: string) => {
    if (mentionStartIndex < 0) return;
    const before = input.substring(0, mentionStartIndex);
    const cursorPos = textareaRef.current?.selectionStart ?? input.length;
    const after = input.substring(cursorPos);
    const newValue = before + '@' + displayName + ' ' + after;
    setInput(newValue);
    setShowMentionPopup(false);
    setMentionFilter('');
    setMentionStartIndex(-1);
    // Focus the textarea
    setTimeout(() => {
      if (textareaRef.current) {
        const newCursorPos = before.length + displayName.length + 2;
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(newCursorPos, newCursorPos);
      }
    }, 0);
  }, [input, mentionStartIndex]);

  const filteredMentionMembers = mentionCandidatesData?.members.filter(
    (m) => m.nickname.toLowerCase().includes(mentionFilter)
  ) ?? [];
  const filteredMentionRoles = mentionCandidatesData?.roles.filter(
    (r) => r.name.toLowerCase().includes(mentionFilter)
  ) ?? [];

  const otherTyping = typingUsers.filter((t) => t.userId !== user?.id);

  // Announcement handlers
  const handleSaveAnnouncement = async () => {
    if (!roomId) return;
    setIsSavingAnnouncement(true);
    try {
      await updateRoomAnnouncement(roomId, announcementEditorContent);
      setRoomAnnouncement(announcementEditorContent);
      setShowAnnouncementEditor(false);
      // Notify child windows of the update
      (window as any).electronAPI?.broadcastDataUpdate?.({ type: 'announcement-updated', roomId });
    } catch {
      alert('공지 저장에 실패했습니다.');
    }
    setIsSavingAnnouncement(false);
  };

  // Poll handlers
  const handleCreatePoll = async () => {
    if (!roomId || !pollQuestion.trim() || pollOptions.filter((o) => o.trim()).length < 2) return;
    setIsCreatingPoll(true);
    try {
      await createPoll(roomId, {
        question: pollQuestion.trim(),
        options: pollOptions.filter((o) => o.trim()),
        isMultiple: pollIsMultiple,
      });
      setPollQuestion('');
      setPollOptions(['', '']);
      setPollIsMultiple(false);
      setShowPollForm(false);
      // Refresh messages to show the new poll message
      if (roomId) fetchMessages(roomId);
    } catch (err: any) {
      const msg = err?.response?.data?.error?.message || '투표 생성에 실패했습니다.';
      alert(msg);
    }
    setIsCreatingPoll(false);
  };

  // Right panel handlers
  const handleOpenRightPanel = (tab: RightPanelTab) => {
    setRightPanelTab(tab);
    setShowRightPanel(true);
    if (tab === 'members' && roomId) {
      setIsLoadingPanel(true);
      getMembers(roomId).then((r) => {
        setPanelMembers(r.data);
        setIsLoadingPanel(false);
      }).catch(() => setIsLoadingPanel(false));
    }
    if (tab === 'threads' && roomId) {
      fetchThreads(roomId);
    }
    if (tab === 'announcements' && roomId) {
      getRoomAnnouncement(roomId).then((r: any) => setRoomAnnouncement(r.data?.announcementContent || '')).catch(() => {});
    }
  };

  const toggleRoomMute = () => {
    const mutedRooms = JSON.parse(localStorage.getItem('anonchat_muted_rooms') || '[]');
    if (isRoomMuted) {
      localStorage.setItem('anonchat_muted_rooms', JSON.stringify(mutedRooms.filter((id: string) => id !== roomId)));
    } else {
      localStorage.setItem('anonchat_muted_rooms', JSON.stringify([...mutedRooms, roomId]));
    }
    setIsRoomMuted(!isRoomMuted);
  };

  // Show join modal if not a member
  if (showJoinModal) {
    return (
      <JoinNicknameModal
        roomTitle={currentRoom?.title ?? '채팅방'}
        hasPassword={currentRoom?.hasPassword}
        mainNickname={user?.nickname ?? ''}
        mainAvatarUrl={user?.avatarUrl || null}
        anonNickname={user?.anonNickname || ''}
        anonAvatarUrl={user?.anonAvatarUrl || null}
        onJoin={handleJoinRoom}
        onCancel={() => navigate('/chat')}
      />
    );
  }

  // Show skeleton while checking membership
  if (checkingMembership) {
    return (
      <div className="flex flex-col h-full bg-[var(--color-bg-secondary,#2b2d31)]">
        {/* Skeleton header */}
        <div className="flex items-center gap-3 px-4 h-14 border-b border-[var(--color-border,#3f4147)] bg-[var(--color-bg,#1e1f22)]">
          <div className="w-5 h-5 bg-[var(--color-bg-tertiary,#313338)] rounded animate-pulse" />
          <div className="h-4 w-32 bg-[var(--color-bg-tertiary,#313338)] rounded animate-pulse" />
          <div className="flex-1" />
          <div className="w-8 h-8 bg-[var(--color-bg-tertiary,#313338)] rounded animate-pulse" />
        </div>
        {/* Skeleton messages */}
        <div className="flex-1 p-4 space-y-5">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex items-start gap-3" style={{ opacity: 1 - i * 0.15 }}>
              <div className="w-9 h-9 rounded-full bg-[var(--color-bg-tertiary,#313338)] animate-pulse flex-shrink-0" />
              <div className="space-y-1.5 flex-1">
                <div className="flex items-center gap-2">
                  <div className="h-3 w-16 bg-[var(--color-bg-tertiary,#313338)] rounded animate-pulse" />
                  <div className="h-2.5 w-10 bg-[var(--color-bg-tertiary,#313338)] rounded animate-pulse" />
                </div>
                <div className="h-3.5 bg-[var(--color-bg-tertiary,#313338)] rounded animate-pulse" style={{ width: `${60 + i * 8}%` }} />
                {i % 2 === 0 && <div className="h-3.5 w-2/5 bg-[var(--color-bg-tertiary,#313338)] rounded animate-pulse" />}
              </div>
            </div>
          ))}
        </div>
        {/* Skeleton input bar */}
        <div className="px-4 py-3 border-t border-[var(--color-border,#3f4147)]">
          <div className="h-10 bg-[var(--color-bg-tertiary,#313338)] rounded-lg animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full overflow-hidden">
      {/* Main chat column */}
      <div
        ref={chatContainerRef}
        className="flex flex-col flex-1 h-full min-w-0 relative"
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
      >
        {/* Drag-and-drop overlay */}
        {isDragOver && (
          <div className="absolute inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center pointer-events-none">
            <div className="flex flex-col items-center gap-3 p-8 rounded-2xl border-2 border-dashed border-white/50 bg-white/10">
              <Upload size={48} className="text-white" />
              <p className="text-white text-lg font-semibold">{t('chat.dropFileHere')}</p>
              <p className="text-white/60 text-sm">{t('chat.dropFileHint', { maxSize: formatFileSize(MAX_FILE_SIZE) })}</p>
            </div>
          </div>
        )}

        {/* Upload confirmation modal for paste/drop */}
        {pendingUploadFiles.length > 0 && (
          <div className="absolute inset-0 z-[110] bg-black/60 flex items-center justify-center" onClick={() => setPendingUploadFiles([])}>
            <div className="bg-[var(--color-bg-elevated,#2b2d31)] border border-[var(--color-border,#3f4147)] rounded-2xl p-5 w-full max-w-sm mx-4" onClick={(e) => e.stopPropagation()}>
              <h3 className="text-sm font-semibold text-[var(--color-text,#f2f3f5)] mb-3">파일 업로드</h3>
              <div className="space-y-2 mb-4 max-h-40 overflow-y-auto">
                {pendingUploadFiles.map((file, i) => (
                  <div key={i} className="flex items-center gap-2 p-2 bg-[var(--color-bg-tertiary,#313338)] rounded-lg">
                    {file.type.startsWith('image/') ? (
                      <Image size={16} className="text-blue-400 flex-shrink-0" />
                    ) : (
                      <FileText size={16} className="text-[var(--color-text-tertiary,#6d6f78)] flex-shrink-0" />
                    )}
                    <span className="text-xs text-[var(--color-text,#f2f3f5)] truncate flex-1">{file.name}</span>
                    <span className="text-[10px] text-[var(--color-text-tertiary,#6d6f78)] flex-shrink-0">{formatFileSize(file.size)}</span>
                    <button
                      onClick={() => setPendingUploadFiles((prev) => prev.filter((_, idx) => idx !== i))}
                      className="p-0.5 hover:bg-[var(--color-bg,#1e1f22)] rounded"
                    >
                      <X size={12} className="text-[var(--color-text-tertiary,#6d6f78)]" />
                    </button>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-[var(--color-text-tertiary,#6d6f78)] mb-4">
                {pendingUploadFiles.length}개 파일을 업로드하시겠습니까?
              </p>
              <div className="flex gap-2 justify-end">
                <button
                  onClick={() => setPendingUploadFiles([])}
                  className="px-4 py-1.5 text-xs text-[var(--color-text-secondary,#b5bac1)] hover:text-[var(--color-text,#f2f3f5)] rounded-lg hover:bg-[var(--color-bg-tertiary,#313338)] transition-colors"
                >
                  취소
                </button>
                <button
                  onClick={async () => {
                    const files = [...pendingUploadFiles];
                    setPendingUploadFiles([]);
                    if (files.length === 1) {
                      await uploadAndSendFile(files[0]);
                    } else {
                      // Multi-file: upload all, then send ONE grouped message
                      setIsUploading(true);
                      try {
                        const attachments: AttachmentItem[] = [];
                        for (const file of files) {
                          if (file.size > MAX_FILE_SIZE) continue;
                          try {
                            // Compress media before upload
                            let processedFile = file;
                            if (file.type.startsWith('image/') && file.type !== 'image/gif') {
                              processedFile = await compressImage(file);
                            } else if (file.type.startsWith('video/')) {
                              processedFile = await compressVideo(file);
                            }
                            const isImage = processedFile.type.startsWith('image/');
                            const isVideo = processedFile.type.startsWith('video/');
                            const purpose = isImage ? 'chat-image' : isVideo ? 'chat-video' : 'chat-file';
                            const result = await getPresignedUrl({
                              fileName: processedFile.name,
                              fileType: processedFile.type,
                              fileSize: processedFile.size,
                              purpose,
                              roomId,
                            });
                            const uploadRes = await fetch(result.data.uploadUrl, {
                              method: 'PUT',
                              body: processedFile,
                              headers: { 'Content-Type': processedFile.type },
                            });
                            if (!uploadRes.ok) {
                              console.error(`[MultiUpload] Failed to upload ${file.name} (${uploadRes.status})`);
                              continue;
                            }
                            attachments.push({
                              type: isImage ? 'image' : isVideo ? 'video' : 'file',
                              url: result.data.fileUrl,
                              fileName: processedFile.name,
                              fileSize: processedFile.size,
                              mimeType: processedFile.type,
                            });
                          } catch (fileErr) {
                            console.error(`[MultiUpload] Error processing ${file.name}:`, fileErr);
                          }
                        }
                        if (attachments.length > 0 && roomId) {
                          const allImages = attachments.every(a => a.type === 'image');
                          sendMessage(roomId, allImages ? 'image' : 'file', `${attachments.length}개 파일`, { attachments });
                        }
                        setIsAtBottom(true);
                        setNewMessagePreview(null);
                        setTimeout(() => virtuosoRef.current?.scrollToIndex({ index: messages.length - 1, behavior: 'smooth' }), 100);
                      } catch (err) {
                        console.error('[MultiUpload] Error:', err);
                      } finally {
                        setIsUploading(false);
                      }
                    }
                  }}
                  className="px-4 py-1.5 text-xs bg-[var(--color-accent,#5865f2)] hover:bg-[var(--color-accent-hover,#4752c4)] text-white rounded-lg font-medium transition-colors"
                >
                  업로드
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="flex items-start gap-3 px-4 py-4 border-b border-dark-border bg-dark-bg">
          <button
            onClick={() => {
              if (isElectron && (window as any).electronAPI?.isChildWindow) {
                (window as any).electronAPI.closeWindow();
              } else {
                navigate('/chat');
              }
            }}
            className={`${isElectron ? '' : 'md:hidden '}p-1 hover:bg-dark-bg-tertiary rounded-lg transition-colors flex-shrink-0`}
          >
            <ArrowLeft size={20} />
          </button>
          {currentRoom?.logoImageUrl ? (
            <img src={currentRoom.logoImageUrl} alt="" className="w-14 h-14 object-cover flex-shrink-0" />
          ) : currentRoom?.roomType === 'dm' && currentRoom.dmPartnerAvatarUrl ? (
            <img src={currentRoom.dmPartnerAvatarUrl} alt="" className="w-14 h-14 object-cover flex-shrink-0" />
          ) : (
            <div className="w-14 h-14 bg-dark-bg-tertiary flex items-center justify-center flex-shrink-0">
              <span className="text-base font-bold text-dark-text-tertiary">{currentRoom?.title?.[0] || '?'}</span>
            </div>
          )}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold truncate">
                {currentRoom?.roomType === 'dm'
                  ? (currentRoom.dmPartnerNickname || currentRoom?.title)
                  : (currentRoom?.title ?? t('chat.loadingRoom'))}
              </h2>
              {roomLevelInfo && currentRoom?.roomType !== 'dm' && (
                <div className="flex items-center gap-1.5 flex-shrink-0" title={`XP: ${roomLevelInfo.xp}${roomLevelInfo.nextLevelConfig ? ` / ${roomLevelInfo.nextLevelConfig.requiredXp}` : ' (MAX)'}`}>
                  <span className="text-[10px] px-1.5 py-0.5 bg-blue-500/20 text-blue-400 font-bold rounded">
                    Lv.{roomLevelInfo.level}
                  </span>
                  {roomLevelInfo.nextLevelConfig && (
                    <>
                      <div className="w-16 h-1.5 bg-dark-bg-tertiary rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-500 rounded-full transition-all duration-300"
                          style={{ width: `${Math.min(100, (roomLevelInfo.xp / roomLevelInfo.nextLevelConfig.requiredXp) * 100)}%` }}
                        />
                      </div>
                      <span className="text-[9px] text-dark-text-tertiary font-medium">
                        {roomLevelInfo.xp}/{roomLevelInfo.nextLevelConfig.requiredXp}
                      </span>
                    </>
                  )}
                </div>
              )}
              {currentRoom && (
                <div className="flex items-center gap-2 text-dark-text-tertiary flex-shrink-0">
                  <div className="flex items-center gap-1" title={`${currentRoom.memberCount} / ${currentRoom.maxMembers}`}>
                    <Users size={14} />
                    <span className="text-xs font-medium">{currentRoom.memberCount}/{currentRoom.maxMembers}</span>
                  </div>
                  {currentRoom.roomType === 'open' && isMember && (
                    <button
                      onClick={handleToggleLike}
                      className="flex items-center gap-1 hover:text-red-400 transition-colors"
                      title={isLiked ? t('chat.unlike') : t('chat.like')}
                    >
                      <Heart size={14} className={isLiked ? 'fill-red-500 text-red-500' : ''} />
                      <span className="text-xs font-medium">{localLikeCount}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
            {currentRoom?.description && (
              <p className="text-[13px] text-dark-text-secondary mt-1.5 line-clamp-3 leading-relaxed">{currentRoom.description}</p>
            )}
            {currentRoom?.hashtags && currentRoom.hashtags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {currentRoom.hashtags.map((tag) => (
                  <span key={tag} className="text-[12px] px-2 py-1 bg-dark-bg-tertiary rounded-full text-dark-text-secondary font-medium">
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </div>
          <button
            onClick={() => { setShowSearch((v) => !v); if (!showSearch) setTimeout(() => searchInputRef.current?.focus(), 50); }}
            className={`p-2 hover:bg-dark-bg-tertiary rounded-lg transition-colors ${showSearch ? 'bg-dark-bg-tertiary' : ''}`}
            title={t('chat.searchMessages')}
          >
            <Search size={18} className="text-dark-text-secondary" />
          </button>
          <div ref={headerMenuRef} className="relative">
            <button
              onClick={() => setShowHeaderMenu(!showHeaderMenu)}
              className={`p-2 hover:bg-dark-bg-tertiary rounded-lg transition-colors ${showHeaderMenu ? 'bg-dark-bg-tertiary' : ''}`}
              title={t('chat.more')}
            >
              <MoreHorizontal size={18} className="text-dark-text-secondary" />
            </button>
            {showHeaderMenu && (
              <div className="absolute right-0 top-full mt-1 bg-dark-bg-elevated border border-dark-border rounded-xl shadow-lg py-1 min-w-[160px] z-[60]">
                <button
                  onClick={() => { setShowPinned(!showPinned); setShowHeaderMenu(false); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-dark-text-secondary hover:bg-dark-bg-tertiary transition-colors"
                >
                  <Pin size={15} />
                  <span>{t('chat.pinnedMessages')}</span>
                  {pinnedMessages.length > 0 && (
                    <span className="ml-auto text-[10px] bg-blue-500 text-white px-1.5 rounded-full">{pinnedMessages.length}</span>
                  )}
                </button>
                <button
                  onClick={() => { handleOpenRightPanel('members'); setShowHeaderMenu(false); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-dark-text-secondary hover:bg-dark-bg-tertiary transition-colors"
                >
                  <Users size={15} />
                  <span>{t('chat.members')}</span>
                </button>
                <button
                  onClick={() => { handleOpenRightPanel('announcements'); setShowHeaderMenu(false); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-dark-text-secondary hover:bg-dark-bg-tertiary transition-colors"
                >
                  <Hash size={15} />
                  <span>{t('chat.announcementsSessions')}</span>
                </button>
                {/* Voice panel toggle */}
                <button
                  onClick={async () => {
                    if (isElectron && !isChildWindow) {
                      const eApi = (window as any).electronAPI;
                      const isOpen = await eApi?.isVoicePanelOpen?.();
                      if (isOpen) {
                        eApi?.closeVoicePanel?.();
                      } else if (roomId) {
                        eApi?.openVoicePanel?.(roomId);
                      }
                    } else {
                      useVoiceStore.getState().toggleVoicePanel();
                    }
                    setShowHeaderMenu(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-dark-text-secondary hover:bg-dark-bg-tertiary transition-colors"
                >
                  <Volume2 size={15} className={useVoiceStore.getState().showVoicePanel ? 'text-green-400' : ''} />
                  <span>음성 채널</span>
                </button>
                {currentRoom?.roomType === 'group' && (
                  <button
                    onClick={() => { setShowInviteModal(true); setShowHeaderMenu(false); }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-dark-text-secondary hover:bg-dark-bg-tertiary transition-colors"
                  >
                    <UserPlus size={15} />
                    <span>{t('chat.inviteFriends')}</span>
                  </button>
                )}
                <div className="h-px bg-dark-border my-1" />
                <button
                  onClick={() => { toggleRoomMute(); setShowHeaderMenu(false); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-dark-text-secondary hover:bg-dark-bg-tertiary transition-colors"
                >
                  {isRoomMuted ? <BellOff size={15} /> : <Bell size={15} />}
                  <span>{isRoomMuted ? t('chat.unmuteNotifications') : t('chat.muteNotifications')}</span>
                </button>
                <button
                  onClick={() => { setShowRoomReport(true); setShowHeaderMenu(false); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-red-400 hover:bg-dark-bg-tertiary transition-colors"
                >
                  <Flag size={15} />
                  <span>{t('chat.reportRoomTitle')}</span>
                </button>
              </div>
            )}
          </div>
          <button
            onClick={() => {
              if (isElectron) {
                openChildWindow(`/room/${roomId}/panel/settings`, { width: 520, height: 700, title: t('chat.roomSettings') });
              } else {
                setShowSettings(true);
              }
            }}
            className="p-2 hover:bg-dark-bg-tertiary rounded-lg transition-colors"
            title="설정"
          >
            <Settings size={18} className="text-dark-text-secondary" />
          </button>
        </div>

        {showSearch && (
          <div className="flex items-center gap-2 px-3 py-2 bg-dark-bg-elevated border-b border-dark-border">
            <Search size={16} className="text-dark-text-tertiary flex-shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder={t('chat.searchMessagePlaceholder')}
              className="flex-1 bg-transparent text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none"
              autoFocus
            />
            {searchText.trim() && (
              <span className="text-xs text-dark-text-secondary whitespace-nowrap">
                {searchMatches.length > 0
                  ? `${currentMatchIdx + 1}/${searchMatches.length}`
                  : '0'}
              </span>
            )}
            <button
              onClick={goToPrevMatch}
              className="p-1 hover:bg-dark-bg-tertiary rounded transition-colors disabled:opacity-30"
              disabled={searchMatches.length === 0}
              title={t('chat.prevResult')}
            >
              <ChevronUp size={16} className="text-dark-text-secondary" />
            </button>
            <button
              onClick={goToNextMatch}
              className="p-1 hover:bg-dark-bg-tertiary rounded transition-colors disabled:opacity-30"
              disabled={searchMatches.length === 0}
              title={t('chat.nextResult')}
            >
              <ChevronDown size={16} className="text-dark-text-secondary" />
            </button>
            <button
              onClick={closeSearch}
              className="p-1 hover:bg-dark-bg-tertiary rounded transition-colors"
              title={t('chat.closeSearch')}
            >
              <X size={14} className="text-dark-text-secondary" />
            </button>
          </div>
        )}

        {roomAnnouncement && (
          <div
            onClick={() => {
              if (isElectron) {
                openChildWindow(`/room/${roomId}/panel/announcements`, { width: 560, height: 640, title: t('chat.announcement') });
              } else {
                setShowAnnouncementDetail(true);
              }
            }}
            className="px-4 py-2.5 bg-[var(--color-bg-elevated)] border-b border-[var(--color-border)] flex items-center gap-2.5 cursor-pointer hover:bg-[var(--color-bg-tertiary)] transition-colors"
          >
            <Megaphone size={16} className="text-[var(--color-text-secondary)] flex-shrink-0" />
            <span className="text-xs text-[var(--color-text)] font-medium flex-1 line-clamp-2">
              {stripAnnouncementMarkdown(roomAnnouncement.split('\n')[0])}
            </span>
            <ChevronDown size={14} className="text-[var(--color-text-tertiary)] flex-shrink-0" />
          </div>
        )}

        {showPinned && (
          <div className="border-b border-dark-border bg-dark-bg-elevated max-h-48 overflow-y-auto">
            <div className="px-4 py-2 flex items-center justify-between">
              <span className="text-xs font-medium text-dark-text-secondary">고정된 메시지 ({pinnedMessages.length})</span>
              <button onClick={() => setShowPinned(false)} className="text-dark-text-tertiary hover:text-dark-text">
                <X size={14} />
              </button>
            </div>
            {pinnedMessages.length === 0 ? (
              <p className="px-4 pb-3 text-xs text-dark-text-tertiary">고정된 메시지가 없습니다</p>
            ) : (
              pinnedMessages.map((pin: any) => (
                <div
                  key={pin.id}
                  className="px-4 py-2 border-t border-dark-border/50 hover:bg-dark-bg-tertiary/50 cursor-pointer"
                  onClick={() => { scrollToMessage(pin.messageId); setShowPinned(false); }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-dark-text-secondary font-medium">{pin.message.senderNickname}</span>
                    <span className="text-[10px] text-dark-text-tertiary">{new Date(pin.message.createdAt).toLocaleDateString('ko-KR')}</span>
                  </div>
                  <p className="text-xs text-dark-text-primary mt-0.5 truncate">{pin.message.content}</p>
                </div>
              ))
            )}
          </div>
        )}

        {/* Attendance banner */}
        {isMember && currentRoom?.roomType !== 'dm' && !attendanceChecked && (
          <div className="px-4 py-2.5 bg-gradient-to-r from-blue-500/10 via-purple-500/10 to-blue-500/10 border-b border-blue-500/20">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-blue-300">오늘의 출석 체크</span>
              <button
                onClick={handleAttendance}
                disabled={attendanceLoading}
                className="px-3 py-1 text-[11px] font-bold rounded bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 transition-colors disabled:opacity-50"
              >
                {attendanceLoading ? '...' : '출석'}
              </button>
            </div>
          </div>
        )}
        {attendanceResult && (
          <div className="px-4 py-2 bg-green-500/10 border-b border-green-500/20 flex items-center gap-2">
            <span className="text-xs font-medium text-green-400">
              출석 완료! +{attendanceResult.xpEarned} XP
              {attendanceResult.leveledUp && ' (레벨 업!)'}
            </span>
          </div>
        )}

        {isLoading && messages.length === 0 ? (
          <div className="flex-1 p-4 space-y-5" style={{ backgroundColor: personalTheme?.chatBgColor || undefined }}>
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="flex items-start gap-3" style={{ opacity: 1 - i * 0.18 }}>
                <div className="w-9 h-9 rounded-full bg-[var(--color-bg-tertiary,#313338)] animate-pulse flex-shrink-0" />
                <div className="space-y-1.5 flex-1">
                  <div className="h-3 w-20 bg-[var(--color-bg-tertiary,#313338)] rounded animate-pulse" />
                  <div className="h-3.5 bg-[var(--color-bg-tertiary,#313338)] rounded animate-pulse" style={{ width: `${50 + i * 10}%` }} />
                </div>
              </div>
            ))}
          </div>
        ) : messages.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-dark-text-tertiary text-sm" style={{ backgroundColor: personalTheme?.chatBgColor || undefined }}>
            첫 메시지를 보내보세요!
          </div>
        ) : (
          <Virtuoso
            ref={virtuosoRef}
            data={messages}
            followOutput={(isAtBottomVirtuoso) => {
              if (isAtBottomVirtuoso && !isUserScrolling) return 'smooth';
              return false;
            }}
            initialTopMostItemIndex={messages.length - 1}
            atBottomThreshold={100}
            atBottomStateChange={(atBottom) => {
              setIsAtBottom(atBottom);
              if (atBottom) {
                setNewMessagePreview(null);
              }
            }}
            isScrolling={(scrolling) => {
              if (scrolling) {
                setIsUserScrolling(true);
                if (userScrollTimeoutRef.current) {
                  clearTimeout(userScrollTimeoutRef.current);
                }
              } else {
                userScrollTimeoutRef.current = setTimeout(() => {
                  setIsUserScrolling(false);
                }, 150);
              }
            }}
            style={{ flex: 1, backgroundColor: personalTheme?.chatBgColor || undefined }}
            computeItemKey={(_index, msg) => msg.id}
            increaseViewportBy={{ top: 400, bottom: 200 }}
            itemContent={(index, msg) => {
              const blocked = roomId ? isUserBlocked(msg.userId, roomId) : false;
              const showDateSep = index === 0 ||
                new Date(messages[index - 1].createdAt).toDateString() !==
                new Date(msg.createdAt).toDateString();
              return (
                <div className={`px-4 ${settingsCompact ? 'pb-1' : 'pb-3'}`}>
                  {showDateSep && (
                    <div className="flex items-center gap-3 py-2">
                      <div className={`flex-1 h-px ${personalTheme?.chatDateDividerColor ? '' : 'bg-dark-border'}`} style={personalTheme?.chatDateDividerColor ? { backgroundColor: personalTheme.chatDateDividerColor } : undefined} />
                      <span className={`text-[11px] font-medium px-2 ${personalTheme?.chatDateDividerColor ? '' : 'text-dark-text-tertiary'}`} style={personalTheme?.chatDateDividerColor ? { color: personalTheme.chatDateDividerColor } : undefined}>
                        {formatDateSeparator(msg.createdAt)}
                      </span>
                      <div className={`flex-1 h-px ${personalTheme?.chatDateDividerColor ? '' : 'bg-dark-border'}`} style={personalTheme?.chatDateDividerColor ? { backgroundColor: personalTheme.chatDateDividerColor } : undefined} />
                    </div>
                  )}
                  <div
                    ref={(el) => { messageRefs.current[msg.id] = el; }}
                    className={`transition-colors duration-500 rounded-lg ${
                      highlightMsgId === msg.id
                        ? 'bg-blue-500/20 ring-1 ring-blue-500/40'
                        : showSearch && searchMatches.length > 0 && searchMatches[currentMatchIdx] === index
                          ? 'bg-yellow-500/20 ring-2 ring-yellow-500/50'
                          : showSearch && searchMatches.includes(index)
                            ? 'bg-yellow-500/10'
                            : ''
                    }`}
                  >
                    <MessageBubble
                      message={msg}
                      isMine={msg.userId === user?.id}
                      isBlocked={blocked}
                      memberProfileType={panelMembers.find((m) => m.userId === msg.userId)?.profileType}
                      displayName={getDisplayName(msg.userId, msg.senderNickname)}
                      onContextMenu={(e) => handleMessageClick(msg, e)}
                      onNicknameClick={msg.userId !== 'system' && msg.userId !== user?.id ? (e) => {
                        const msgMember = panelMembers.find((m) => m.userId === msg.userId);
                        setProfilePopup({ userId: msg.userId, nickname: getDisplayName(msg.userId, msg.senderNickname), profileType: msg.senderProfileType || msgMember?.profileType, x: e.clientX, y: e.clientY });
                      } : undefined}
                      onReply={() => setReplyTo({ id: msg.id, senderNickname: getDisplayName(msg.userId, msg.senderNickname), content: msg.content.substring(0, 100) })}
                      onReaction={(emoji) => handleReaction(msg.id, emoji)}
                      onRemoveReaction={(emoji) => handleRemoveReaction(msg.id, emoji)}
                      reactions={reactionsMap[msg.id]}
                      currentUserId={user?.id}
                      onScrollToMessage={scrollToMessage}
                      msgBoxColor={personalTheme?.chatMsgBoxColor || undefined}
                      textColor={personalTheme?.chatTextColor || undefined}
                      nicknameColor={personalTheme?.chatNicknameColor || undefined}
                      timestampColor={personalTheme?.chatTimestampColor || undefined}
                      systemMsgColor={personalTheme?.chatSystemMsgColor || undefined}
                      fontSize={settingsFontSize}
                      compact={settingsCompact}
                      onThreadClick={(threadId) => {
                        const thread = threads.find((t: Thread) => t.id === threadId);
                        if (thread) handleOpenThread(thread);
                      }}
                      memberCount={currentRoom?.memberCount || 0}
                      showReadReceipt={settingsReadReceipt}
                      onLocationClick={(sessionId) => {
                        if (isElectron) {
                          openChildWindow(`/room/${roomId}/location/${sessionId}`, { width: 700, height: 550, title: '위치 공유' });
                        } else {
                          setActiveLocationSession({ sessionId, roomId: roomId! });
                        }
                      }}
                    />
                  </div>
                </div>
              );
            }}
          />
        )}
        <div ref={messagesEndRef} className="hidden" />

        {contextMenu && roomId && ReactDOM.createPortal(
          <div
            ref={contextMenuRef}
            className="fixed bg-dark-bg-elevated border border-dark-border rounded-xl shadow-lg py-2 min-w-[200px]"
            style={{ left: Math.min(contextMenu.x, window.innerWidth - 220), top: Math.min(contextMenu.y, window.innerHeight - (showReactionEmojiPicker ? 580 : 350)), zIndex: 99999, maxHeight: window.innerHeight - 16, overflowY: 'auto' }}
          >
            {/* Quick Reactions Row */}
            <div className="flex items-center justify-center gap-1 px-3 py-1.5">
              {QUICK_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  onClick={() => handleReaction(contextMenu.messageId, emoji)}
                  className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-dark-bg-tertiary transition-colors text-lg"
                >
                  {emoji}
                </button>
              ))}
              <button
                onClick={() => setShowReactionEmojiPicker(!showReactionEmojiPicker)}
                className={`w-8 h-8 flex items-center justify-center rounded-full transition-colors ${showReactionEmojiPicker ? 'bg-dark-bg-tertiary' : 'hover:bg-dark-bg-tertiary'}`}
                title="이모지 반응 추가"
              >
                <SmilePlus size={18} className="text-dark-text-secondary" />
              </button>
            </div>
            {/* Reaction Emoji Picker (custom emoji packs) */}
            {showReactionEmojiPicker && (
              <div className="border-t border-dark-border/50 max-h-56 overflow-hidden flex flex-col">
                <ReactionEmojiPicker onSelect={(emoji) => {
                  const reactionKey = emoji.imageUrl ? `custom:${emoji.imageUrl}` : emoji.name;
                  handleReaction(contextMenu.messageId, reactionKey);
                  setShowReactionEmojiPicker(false);
                }} />
              </div>
            )}
            <div className="border-t border-dark-border/50 my-1" />
            <button
              onClick={() => {
                setReplyTo({ id: contextMenu.messageId, senderNickname: contextMenu.senderNickname, content: contextMenu.content.substring(0, 100) });
                setContextMenu(null);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 text-sm text-dark-text-secondary hover:bg-dark-bg-tertiary transition-colors"
            >
              <Reply size={14} />
              답글
            </button>
            {contextMenu.type === 'emoji' && contextMenu.metadata?.emojiPackId && (
              <button
                onClick={() => {
                  const packId = contextMenu.metadata?.emojiPackId;
                  setContextMenu(null);
                  navigate(`/emoji-market?pack=${packId}`);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-dark-text-secondary hover:bg-dark-bg-tertiary transition-colors"
              >
                <Smile size={14} />
                이모지 팩 보기
              </button>
            )}
            {contextMenu.type === 'text' && (
              <button
                onClick={() => handleCopyMessage(contextMenu.content)}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-dark-text-secondary hover:bg-dark-bg-tertiary transition-colors"
              >
                <Copy size={14} />
                복사
              </button>
            )}
            {pinnedMessages.some((p: any) => p.messageId === contextMenu.messageId) ? (
              <button
                onClick={async () => {
                  if (!roomId) return;
                  try {
                    await unpinMessageApi(roomId, contextMenu.messageId);
                    setPinnedMessages((prev) => prev.filter((p: any) => p.messageId !== contextMenu.messageId));
                  } catch {}
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-dark-text-secondary hover:bg-dark-bg-tertiary transition-colors"
              >
                <Pin size={14} />
                고정 해제
              </button>
            ) : (
              <button
                onClick={async () => {
                  if (!roomId) return;
                  try {
                    const r = await pinMessageApi(roomId, contextMenu.messageId);
                    setPinnedMessages((prev) => [r.data, ...prev]);
                  } catch {}
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-dark-text-secondary hover:bg-dark-bg-tertiary transition-colors"
              >
                <Pin size={14} />
                고정
              </button>
            )}
            <div className="border-t border-dark-border/50 my-1" />
            {contextMenu.userId === user?.id && contextMenu.type === 'text' && (
              <button
                onClick={() => {
                  setEditingMessage({ id: contextMenu.messageId, content: contextMenu.content });
                  setInput(contextMenu.content);
                  setReplyTo(null);
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-dark-text-secondary hover:bg-dark-bg-tertiary transition-colors"
              >
                <Edit2 size={14} />
                수정
              </button>
            )}
            {contextMenu.userId === user?.id && contextMenu.createdAt && (Date.now() - new Date(contextMenu.createdAt).getTime() < 5 * 60 * 1000) && (
              <button
                onClick={() => {
                  handleRecall(contextMenu.messageId);
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-yellow-400 hover:bg-dark-bg-tertiary transition-colors"
              >
                <RotateCcw size={14} />
                회수
              </button>
            )}
            {contextMenu.userId === user?.id && (
              <button
                onClick={() => {
                  handleDelete(contextMenu.messageId);
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-400 hover:bg-dark-bg-tertiary transition-colors"
              >
                <Trash2 size={14} />
                삭제
              </button>
            )}
            {contextMenu.userId !== user?.id && (
              <>
                {isUserBlocked(contextMenu.userId, roomId) ? (
                  <button
                    onClick={() => handleUnblock(contextMenu.userId)}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-green-400 hover:bg-dark-bg-tertiary transition-colors"
                  >
                    <Shield size={14} />
                    차단 해제
                  </button>
                ) : (
                  <button
                    onClick={() => handleBlock(contextMenu.userId)}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-400 hover:bg-dark-bg-tertiary transition-colors"
                  >
                    <Shield size={14} />
                    차단
                  </button>
                )}
                {(() => {
                  const me = panelMembers.find((m) => m.userId === user?.id);
                  return (me?.role === 'owner' || me?.role === 'admin') ? (
                    <button
                      onClick={async () => {
                        try {
                          await hideMessageAction(contextMenu.messageId, roomId!);
                        } catch {}
                        setContextMenu(null);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-sm text-yellow-400 hover:bg-dark-bg-tertiary transition-colors"
                    >
                      <VolumeX size={14} />
                      메시지 숨기기
                    </button>
                  ) : null;
                })()}
                <button
                  onClick={() => {
                    setReportModal({ userId: contextMenu.userId, nickname: contextMenu.senderNickname });
                    setContextMenu(null);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-orange-400 hover:bg-dark-bg-tertiary transition-colors"
                >
                  <Flag size={14} />
                  신고
                </button>
              </>
            )}
          </div>,
          document.body
        )}

        {/* New message popup when scrolled up */}
        {newMessagePreview && !isAtBottom && (
          <div
            className="absolute bottom-16 left-1/2 -translate-x-1/2 z-50 cursor-pointer"
            onClick={() => {
              virtuosoRef.current?.scrollToIndex({ index: messages.length - 1, behavior: 'smooth' });
              setNewMessagePreview(null);
            }}
          >
            <div className="flex items-center gap-2.5 px-3 py-2 bg-[var(--color-bg-elevated,#2b2d31)] border border-[var(--color-border,#3f4147)] rounded-xl shadow-lg max-w-[320px] hover:bg-[var(--color-bg-tertiary,#313338)] transition-colors">
              {/* Avatar */}
              <div className="w-7 h-7 rounded-full bg-dark-bg-tertiary flex-shrink-0 flex items-center justify-center overflow-hidden">
                {newMessagePreview.senderAvatarUrl || newMessagePreview.senderAnonAvatarUrl ? (
                  <img
                    src={newMessagePreview.senderAnonAvatarUrl || newMessagePreview.senderAvatarUrl || ''}
                    alt=""
                    className="w-7 h-7 rounded-full object-cover"
                  />
                ) : (
                  <span className="text-[10px] font-bold text-dark-text-tertiary">
                    {newMessagePreview.senderNickname?.[0] || '?'}
                  </span>
                )}
              </div>
              {/* Content */}
              <div className="flex-1 min-w-0">
                <span className="text-xs font-medium text-[var(--color-text,#f2f3f5)] block truncate">
                  {newMessagePreview.senderNickname}
                </span>
                <span className="text-[11px] text-[var(--color-text-secondary,#b5bac1)] block truncate">
                  {newMessagePreview.type === 'image' ? '사진' : newMessagePreview.type === 'file' ? '파일' : newMessagePreview.type === 'video' ? '동영상' : newMessagePreview.type === 'emoji' ? '이모지' : newMessagePreview.content}
                </span>
              </div>
              <ChevronDown size={16} className="text-[var(--color-text-tertiary,#6d6f78)] flex-shrink-0" />
            </div>
          </div>
        )}

        <div className="relative px-4 py-3 border-t border-dark-border bg-dark-bg flex-shrink-0">
          {activeMuteBan ? (
            /* KakaoTalk-style inline ban notice replacing the input area */
            <div className="flex items-center gap-3 px-4 py-3 bg-[#2a2520] rounded-xl border border-amber-900/30">
              <AlertTriangle size={18} className="text-amber-400 flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm text-amber-200/90 font-medium">
                  제재로 인해 메시지를 보낼 수 없습니다
                </p>
                <p className="text-xs text-amber-200/50 mt-0.5">
                  {activeMuteBan.reason && <span>사유: {activeMuteBan.reason}</span>}
                  {activeMuteBan.expiresAt
                    ? ` | 만료: ${new Date(activeMuteBan.expiresAt).toLocaleString('ko-KR')}`
                    : activeMuteBan.isPermanent ? ' | 영구 제재' : ''}
                </p>
              </div>
            </div>
          ) : (
          <>
          {otherTyping.length > 0 && (
            <div className="px-4 py-1">
              <span className="text-xs text-dark-text-tertiary">
                {otherTyping.map((t) => t.nickname).join(', ')}님이 입력 중...
              </span>
            </div>
          )}
          {showEmojiPicker && roomId && (
            <div ref={emojiPickerRef}>
              <EmojiPickerPopover roomId={roomId} onSelect={handleEmojiSelect} />
            </div>
          )}

          {isUploading && (
            <div className="flex items-center gap-2 mb-2 px-2">
              <div className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
              <span className="text-xs text-dark-text-secondary">파일 업로드 중...</span>
            </div>
          )}

          {replyTo && !editingMessage && (
            <div className="flex items-center gap-2.5 mb-2 px-3 py-2 bg-blue-500/8 rounded-xl border border-blue-500/20">
              <div className="w-0.5 h-8 bg-blue-400 rounded-full flex-shrink-0" />
              <Reply size={13} className="text-blue-400 flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <span className="text-[11px] text-blue-400 font-semibold">{replyTo.senderNickname}</span>
                <p className="text-xs text-dark-text-tertiary truncate mt-0.5">{replyTo.content}</p>
              </div>
              <button onClick={() => setReplyTo(null)} className="p-0.5 text-dark-text-tertiary hover:text-dark-text hover:bg-dark-bg-tertiary rounded-md transition-colors flex-shrink-0">
                <X size={14} />
              </button>
            </div>
          )}

          {editingMessage && (
            <div className="flex items-center gap-2.5 mb-2 px-3 py-2 bg-yellow-500/8 rounded-xl border border-yellow-500/20">
              <div className="w-0.5 h-8 bg-yellow-400 rounded-full flex-shrink-0" />
              <Edit2 size={13} className="text-yellow-400 flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <span className="text-[11px] text-yellow-400 font-semibold">메시지 수정 중</span>
                <p className="text-xs text-dark-text-tertiary truncate mt-0.5">{editingMessage.content}</p>
              </div>
              <button onClick={() => { setEditingMessage(null); setInput(''); }} className="text-[10px] text-dark-text-tertiary hover:text-dark-text px-1.5 py-0.5 rounded hover:bg-dark-bg-tertiary transition-colors flex-shrink-0">
                ESC
              </button>
              <button onClick={() => { setEditingMessage(null); setInput(''); }} className="p-0.5 text-dark-text-tertiary hover:text-dark-text hover:bg-dark-bg-tertiary rounded-md transition-colors flex-shrink-0">
                <X size={14} />
              </button>
            </div>
          )}

          {/* Mention autocomplete popup */}
          {showMentionPopup && (filteredMentionMembers.length > 0 || filteredMentionRoles.length > 0 || 'everyone'.includes(mentionFilter)) && (
            <div
              ref={mentionPopupRef}
              className="absolute bottom-full left-4 right-4 mb-1 max-h-48 overflow-y-auto bg-dark-bg-elevated border border-dark-border rounded-xl shadow-lg z-[60]"
            >
              {/* @everyone */}
              {'everyone'.includes(mentionFilter) && (
                <button
                  onClick={() => handleMentionSelect('everyone')}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-yellow-400 hover:bg-dark-bg-tertiary transition-colors"
                >
                  <Users size={14} className="flex-shrink-0" />
                  <span>@everyone</span>
                  <span className="text-[10px] text-dark-text-tertiary ml-auto">모든 멤버</span>
                </button>
              )}
              {filteredMentionMembers.length > 0 && (
                <>
                  <div className="px-3 py-1.5 text-[10px] text-dark-text-tertiary font-medium uppercase tracking-wide border-t border-dark-border">
                    멤버
                  </div>
                  {filteredMentionMembers.map((m) => (
                    <button
                      key={m.userId}
                      onClick={() => handleMentionSelect(m.nickname)}
                      className="w-full flex items-center gap-2 px-3 py-2 text-sm text-dark-text-secondary hover:bg-dark-bg-tertiary transition-colors"
                    >
                      <div className="w-6 h-6 rounded-full bg-dark-bg-tertiary border border-dark-border flex items-center justify-center flex-shrink-0">
                        <span className="text-[10px] font-bold">{m.nickname[0]}</span>
                      </div>
                      <span>{m.nickname}</span>
                    </button>
                  ))}
                </>
              )}
              {filteredMentionRoles.length > 0 && (
                <>
                  <div className="px-3 py-1.5 text-[10px] text-dark-text-tertiary font-medium uppercase tracking-wide border-t border-dark-border">
                    역할
                  </div>
                  {filteredMentionRoles.map((r) => (
                    <button
                      key={r.id}
                      onClick={() => handleMentionSelect(r.name)}
                      className="w-full flex items-center gap-2 px-3 py-2 text-sm text-dark-text-secondary hover:bg-dark-bg-tertiary transition-colors"
                    >
                      <div
                        className="w-3 h-3 rounded-full flex-shrink-0"
                        style={{ backgroundColor: r.color || '#888' }}
                      />
                      <span>@{r.name}</span>
                    </button>
                  ))}
                </>
              )}
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowEmojiPicker(!showEmojiPicker)}
              className={`p-2 rounded-lg transition-colors flex-shrink-0 ${
                showEmojiPicker ? 'bg-dark-bg-tertiary' : 'hover:bg-dark-bg-tertiary'
              }`}
            >
              <Smile size={20} className="text-dark-text-secondary" />
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="p-2 hover:bg-dark-bg-tertiary rounded-lg transition-colors flex-shrink-0 disabled:opacity-30"
              title={t('chat.attachFile')}
            >
              <Paperclip size={20} className="text-dark-text-secondary" />
            </button>
            <div ref={moreMenuRef} className="relative flex-shrink-0">
              <button
                onClick={() => setShowMoreMenu(!showMoreMenu)}
                className={`p-2 rounded-lg transition-colors ${showMoreMenu ? 'bg-dark-bg-tertiary' : 'hover:bg-dark-bg-tertiary'}`}
                title={t('chat.more')}
              >
                <Plus size={20} className="text-dark-text-secondary" />
              </button>
              {showMoreMenu && (
                <div className="absolute bottom-full left-0 mb-1 bg-dark-bg-elevated border border-dark-border rounded-xl shadow-lg py-1 min-w-[140px] z-[60]">
                  <button
                    onClick={() => {
                      setShowMoreMenu(false);
                      if (isElectron) {
                        openChildWindow(`/room/${roomId}/panel/poll`, { width: 420, height: 520, title: t('chat.createPoll') });
                      } else {
                        setShowPollForm(true);
                      }
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-dark-text-secondary hover:bg-dark-bg-tertiary transition-colors"
                  >
                    <BarChart3 size={15} className="text-blue-400" />
                    {t('chat.createPoll')}
                  </button>
                  {featureFlags.threadMessages && (
                  <button
                    onClick={() => { setShowCreateThread('__toolbar__'); setShowMoreMenu(false); }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-dark-text-secondary hover:bg-dark-bg-tertiary transition-colors"
                  >
                    <MessageSquare size={15} className="text-green-400" />
                    {t('chat.createSession')}
                  </button>
                  )}
                  {featureFlags.locationSharing && (
                  <button
                    onClick={() => {
                      setShowMoreMenu(false);
                      const socket = getSocket();
                      socket.emit(SOCKET_EVENTS.LOCATION_CREATE, { roomId });
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-dark-text-secondary hover:bg-dark-bg-tertiary transition-colors"
                  >
                    <MapPin size={15} className="text-orange-400" />
                    {t('chat.shareLocation')}
                  </button>
                  )}
                </div>
              )}
            </div>
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileSelect}
              accept="image/*,video/*,.pdf,.doc,.docx,.txt"
              multiple
              className="hidden"
            />
            <div className="flex-1 relative">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={handleInputChange}
                onKeyDown={handleKeyDown}
                onPaste={handlePaste}
                placeholder={t('chat.typeMessage')}
                rows={1}
                className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-none text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text resize-none max-h-[120px] overflow-y-auto transition-colors"
              />
            </div>
            <button
              onClick={handleSend}
              disabled={!input.trim()}
              className="px-3 py-2 bg-white text-black rounded-none border border-transparent hover:bg-gray-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors flex-shrink-0"
            >
              <Send size={18} />
            </button>
          </div>
          </>
          )}
        </div>

        {/* Ad banner moved to BoardDetailPage */}

        {showSettings && roomId && currentRoom && (
          <RoomSettingsModal
            roomId={roomId}
            room={currentRoom}
            onClose={() => setShowSettings(false)}
            onThemeChange={(theme) => setPersonalTheme(theme)}
          />
        )}
      </div>

      {/* Thread sidebar (popup overlay) */}
      {showThread && currentThread && (
        <>
        {/* Thread backdrop */}
        <div className="absolute inset-0 bg-black/30 z-[50]" onClick={handleCloseThread} />
        <div className="absolute right-0 top-0 w-80 h-full border-l border-dark-border flex flex-col bg-dark-bg-elevated z-[51] shadow-2xl">
          {/* Thread header */}
          <div className="px-4 py-3 border-b border-dark-border">
            <div className="flex items-center gap-2">
              <MessageSquare size={16} className="text-blue-400 flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-semibold truncate">{currentThread.title}</h3>
                <span className="text-[10px] text-dark-text-tertiary">{t('chat.messageCount', { count: currentThread.messageCount })}</span>
              </div>
              {(currentThread.creatorId === user?.id || currentRoom?.createdBy === user?.id || (() => { const me = panelMembers.find((m) => m.userId === user?.id); return me?.role === 'owner' || me?.role === 'admin'; })()) && (
                <button
                  onClick={() => {
                    setShowThreadManage((v) => {
                      if (!v && panelMembers.length === 0 && roomId) {
                        getMembers(roomId).then((r) => setPanelMembers(r.data)).catch(() => {});
                      }
                      return !v;
                    });
                  }}
                  className={`p-1 rounded-lg transition-colors flex-shrink-0 ${showThreadManage ? 'bg-dark-text text-dark-bg' : 'hover:bg-dark-bg-tertiary'}`}
                  title={t('chat.sessionManage')}
                >
                  <Shield size={14} className={showThreadManage ? '' : 'text-dark-text-secondary'} />
                </button>
              )}
              {isElectron && (
                <button
                  onClick={() => {
                    openChildWindow(`/room/${roomId}/thread/${currentThread.id}?child=1`, {
                      width: 420,
                      height: 640,
                      title: currentThread.title,
                    });
                    setShowThread(false);
                  }}
                  className="p-1 hover:bg-dark-bg-tertiary rounded-lg transition-colors flex-shrink-0"
                  title={t('chat.openInNewWindow')}
                >
                  <ExternalLink size={14} className="text-dark-text-secondary" />
                </button>
              )}
              <button
                onClick={handleCloseThread}
                className="p-1 hover:bg-dark-bg-tertiary rounded-lg transition-colors flex-shrink-0"
              >
                <X size={16} className="text-dark-text-secondary" />
              </button>
            </div>
            {threadParticipants.length > 0 && !showThreadManage && (
              <div className="mt-2">
                <div className="flex items-center gap-1.5 mb-1.5">
                  <Users size={11} className="text-dark-text-tertiary flex-shrink-0" />
                  <span className="text-[10px] text-dark-text-tertiary">{threadParticipants.length}명 참가</span>
                </div>
                <div className="space-y-0.5 max-h-32 overflow-y-auto">
                  {threadParticipants.map((p) => (
                    <div
                      key={p.userId}
                      className="flex items-center gap-1.5 px-1.5 py-1 rounded-lg hover:bg-dark-bg-tertiary transition-colors cursor-pointer"
                      onClick={(e) => {
                        if (p.userId !== user?.id) {
                          setProfilePopup({ userId: p.userId, nickname: p.nickname, x: e.clientX, y: e.clientY });
                        }
                      }}
                    >
                      <div className="w-5 h-5 rounded-full bg-dark-bg-tertiary border border-dark-border flex items-center justify-center flex-shrink-0">
                        <span className="text-[7px] font-bold text-dark-text-secondary">{p.nickname[0]}</span>
                      </div>
                      <span className="text-[11px] text-dark-text-secondary truncate">{p.nickname}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Thread management panel - shows ALL room members with per-user permissions */}
          {showThreadManage && (
            <div className="border-b border-dark-border max-h-72 overflow-y-auto">
              <div className="px-3 py-2">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-semibold text-dark-text-secondary">세션 권한 관리</span>
                  <span className="text-[9px] text-dark-text-tertiary">역할 또는 개별 권한 충족 시 허용</span>
                </div>
                <div className="grid grid-cols-[1fr_auto_auto_auto] gap-x-2 gap-y-1 items-center text-[9px] text-dark-text-tertiary mb-1">
                  <span></span>
                  <span className="text-center">보기</span>
                  <span className="text-center">참가</span>
                  <span className="text-center">전송</span>
                </div>
                {panelMembers.map((m: RoomMember) => {
                  const tp = threadParticipants.find((p) => p.userId === m.userId);
                  const isCreator = m.userId === currentThread.creatorId;
                  const isPrivileged = m.role === 'owner' || m.role === 'admin';
                  return (
                    <div key={m.userId} className="grid grid-cols-[1fr_auto_auto_auto] gap-x-2 gap-y-1 items-center py-1">
                      <div
                        className="flex items-center gap-1.5 min-w-0 cursor-pointer hover:opacity-80"
                        onClick={(e) => {
                          if (m.userId !== user?.id) {
                            setProfilePopup({ userId: m.userId, nickname: m.nickname, profileType: m.profileType, x: e.clientX, y: e.clientY });
                          }
                        }}
                      >
                        <div className="w-5 h-5 rounded-full bg-dark-bg-tertiary border border-dark-border flex items-center justify-center flex-shrink-0">
                          <span className="text-[8px] font-bold text-dark-text-secondary">
                            {m.nickname[0]}
                          </span>
                        </div>
                        <span className="text-[11px] truncate text-dark-text">
                          {m.nickname}
                        </span>
                        {isCreator && <Crown size={10} className="text-yellow-400 flex-shrink-0" />}
                        {isPrivileged && !isCreator && <Shield size={9} className="text-blue-400 flex-shrink-0" />}
                      </div>
                      <label className="flex justify-center">
                        <input
                          type="checkbox"
                          checked={tp ? tp.canView : true}
                          disabled={isCreator || isPrivileged}
                          onChange={(e) => handleToggleThreadPermission(m.userId, 'canView', e.target.checked)}
                          className="w-3.5 h-3.5 rounded accent-blue-500 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        />
                      </label>
                      <label className="flex justify-center">
                        <input
                          type="checkbox"
                          checked={tp ? tp.canJoin : true}
                          disabled={isCreator || isPrivileged}
                          onChange={(e) => handleToggleThreadPermission(m.userId, 'canJoin', e.target.checked)}
                          className="w-3.5 h-3.5 rounded accent-blue-500 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        />
                      </label>
                      <label className="flex justify-center">
                        <input
                          type="checkbox"
                          checked={tp ? tp.canSend : true}
                          disabled={isCreator || isPrivileged}
                          onChange={(e) => handleToggleThreadPermission(m.userId, 'canSend', e.target.checked)}
                          className="w-3.5 h-3.5 rounded accent-blue-500 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        />
                      </label>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Thread messages */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {threadMessages.length === 0 ? (
              <div className="flex items-center justify-center py-8 text-dark-text-tertiary text-xs">
                세션에 메시지가 없습니다
              </div>
            ) : (
              threadMessages.map((tmsg) => {
                const tmsgTime = new Date(tmsg.createdAt).toLocaleTimeString('ko-KR', {
                  hour: '2-digit',
                  minute: '2-digit',
                });
                return (
                  <div key={tmsg.id} className="flex gap-2">
                    <div
                      className={`w-6 h-6 rounded-full bg-dark-bg-tertiary border border-dark-border flex items-center justify-center flex-shrink-0 mt-0.5 ${tmsg.userId !== user?.id ? 'cursor-pointer' : ''}`}
                      onClick={(e) => {
                        if (tmsg.userId !== user?.id) {
                          setProfilePopup({ userId: tmsg.userId, nickname: tmsg.senderNickname, x: e.clientX, y: e.clientY });
                        }
                      }}
                    >
                      <span className="text-[9px] font-bold text-dark-text-secondary">
                        {(tmsg.senderNickname || '?')[0]}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-xs font-medium text-dark-text-secondary ${tmsg.userId !== user?.id ? 'cursor-pointer' : ''}`}
                          onClick={(e) => {
                            if (tmsg.userId !== user?.id) {
                              setProfilePopup({ userId: tmsg.userId, nickname: tmsg.senderNickname || '?', x: e.clientX, y: e.clientY });
                            }
                          }}
                        >{tmsg.senderNickname || '?'}</span>
                        <span className="text-[10px] text-dark-text-tertiary">{tmsgTime}</span>
                      </div>
                      <p className="text-xs text-dark-text mt-0.5 break-words">{tmsg.content}</p>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={threadMessagesEndRef} />
          </div>

          {/* Thread input */}
          <div className="px-3 py-2 border-t border-dark-border">
            <div className="flex items-end gap-2">
              <textarea
                value={threadInput}
                onChange={(e) => setThreadInput(e.target.value)}
                onKeyDown={handleThreadKeyDown}
                placeholder={t('chat.sessionReply')}
                rows={1}
                className="flex-1 px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-xl text-xs text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text resize-none transition-colors"
              />
              <button
                onClick={handleSendThreadMessage}
                disabled={!threadInput.trim()}
                className="p-1.5 bg-white text-black rounded-lg hover:bg-gray-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors flex-shrink-0"
              >
                <Send size={14} />
              </button>
            </div>
          </div>
        </div>
        </>
      )}

      {/* Right Panel Overlay — Members OR Announcements/Threads */}
      {showRightPanel && !showThread && (
        <>
        {/* Backdrop */}
        <div className="absolute inset-0 bg-black/30 z-[49]" onClick={() => setShowRightPanel(false)} />
        <div className="absolute right-0 top-0 w-80 h-full border-l border-dark-border flex flex-col bg-dark-bg-elevated z-[50] shadow-2xl">
          {/* Panel header */}
          <div className="flex items-center gap-1 px-2 py-2 border-b border-dark-border">
            {rightPanelTab === 'members' ? (
              <div className="flex-1 flex items-center gap-2 px-2">
                <Users size={14} className="text-dark-text-secondary" />
                <span className="text-[11px] font-semibold text-dark-text">{t('chat.members')}</span>
              </div>
            ) : (
              <>
                {(['announcements', 'threads'] as RightPanelTab[]).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => handleOpenRightPanel(tab)}
                    className="flex-1 px-2 py-1.5 text-[11px] font-medium rounded-lg transition-colors"
                    style={
                      rightPanelTab === tab
                        ? { backgroundColor: 'var(--color-category-active)', color: 'var(--color-category-active-text)' }
                        : { color: 'var(--color-category-inactive-text)' }
                    }
                  >
                    {tab === 'threads' ? t('chat.session') : t('chat.announcement')}
                  </button>
                ))}
              </>
            )}
            {isElectron && (
              <button
                onClick={() => {
                  setShowRightPanel(false);
                  if (rightPanelTab === 'members') {
                    openChildWindow(`/room/${roomId}/panel/members`, { width: 360, height: 600, title: t('chat.members') });
                  } else {
                    openChildWindow(`/room/${roomId}/panel/info`, { width: 400, height: 600, title: t('chat.announcementsSessions') });
                  }
                }}
                className="p-1 hover:bg-dark-bg-tertiary rounded-lg transition-colors flex-shrink-0"
                title={t('chat.openInNewWindow')}
              >
                <ExternalLink size={13} className="text-dark-text-tertiary" />
              </button>
            )}
            <button
              onClick={() => setShowRightPanel(false)}
              className="p-1 hover:bg-dark-bg-tertiary rounded-lg transition-colors ml-0.5 flex-shrink-0"
            >
              <X size={14} className="text-dark-text-secondary" />
            </button>
          </div>

          {/* Panel content */}
          <div className="flex-1 overflow-y-auto">
            {rightPanelTab === 'members' && (
              <div className="p-3 space-y-1">
                {/* Room Level & Attendance */}
                {roomLevelInfo && currentRoom?.roomType !== 'dm' && (
                  <div className="mb-3 p-3 bg-dark-bg-secondary rounded-lg border border-dark-border">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-dark-text">Lv.{roomLevelInfo.level}</span>
                      <span className="text-[10px] text-dark-text-tertiary">
                        {roomLevelInfo.xp}{roomLevelInfo.nextLevelConfig ? ` / ${roomLevelInfo.nextLevelConfig.requiredXp} XP` : ' XP (MAX)'}
                      </span>
                    </div>
                    {roomLevelInfo.nextLevelConfig && (
                      <div className="w-full h-1.5 bg-dark-bg-tertiary rounded-full overflow-hidden mb-2">
                        <div
                          className="h-full bg-blue-500 rounded-full transition-all duration-300"
                          style={{ width: `${Math.min(100, (roomLevelInfo.xp / roomLevelInfo.nextLevelConfig.requiredXp) * 100)}%` }}
                        />
                      </div>
                    )}
                    {roomLevelInfo.currentLevelConfig?.description && (
                      <p className="text-[10px] text-dark-text-tertiary mb-2">{roomLevelInfo.currentLevelConfig.description}</p>
                    )}
                    {isMember && (
                      <button
                        onClick={async () => {
                          if (!roomId) return;
                          try {
                            const result = await checkAttendanceAction(roomId);
                            alert(`출석 체크 완료! +${result.xpEarned} XP${result.leveledUp ? ' (레벨 업!)' : ''}`);
                            fetchRoomLevelInfo(roomId);
                          } catch (err: any) {
                            alert(err?.response?.data?.error?.message || '출석 체크에 실패했습니다');
                          }
                        }}
                        className="w-full py-1.5 text-xs font-semibold bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 rounded transition-colors"
                      >
                        출석 체크
                      </button>
                    )}
                  </div>
                )}
                {/* Member search */}
                <div className="relative mb-2">
                  <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-dark-text-tertiary" />
                  <input
                    type="text"
                    value={memberSearchQuery}
                    onChange={(e) => setMemberSearchQuery(e.target.value)}
                    placeholder={t('chat.searchByNickname')}
                    className="w-full pl-8 pr-3 py-1.5 bg-dark-bg-tertiary border border-dark-border rounded-lg text-xs text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text/30 transition-colors"
                  />
                  {memberSearchQuery && (
                    <button onClick={() => setMemberSearchQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-dark-text-tertiary hover:text-dark-text">
                      <X size={12} />
                    </button>
                  )}
                </div>
                {isLoadingPanel ? (
                  <div className="flex items-center justify-center py-8">
                    <div className="animate-spin w-5 h-5 border-2 border-white border-t-transparent rounded-full" />
                  </div>
                ) : panelMembers.length === 0 ? (
                  <p className="text-xs text-dark-text-tertiary text-center py-8">{t('chat.noMembers')}</p>
                ) : (
                  panelMembers.filter((m: RoomMember) => !memberSearchQuery || m.nickname.toLowerCase().includes(memberSearchQuery.toLowerCase())).map((m: RoomMember) => (
                    <div
                      key={m.id}
                      className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-dark-bg-tertiary transition-colors cursor-pointer"
                      onClick={(e) => {
                        if (m.userId !== user?.id) {
                          setProfilePopup({ userId: m.userId, nickname: m.nickname, profileType: m.profileType, x: e.clientX, y: e.clientY });
                        }
                      }}
                    >
                      <div className="w-7 h-7 rounded-full bg-dark-bg-tertiary border border-dark-border flex items-center justify-center flex-shrink-0">
                        <span className="text-[10px] font-bold text-dark-text-secondary">{m.nickname[0]}</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <span className="text-xs font-medium truncate block">{m.nickname}</span>
                        <span className="text-[10px] text-dark-text-tertiary capitalize">{roleLabel(m.role)}</span>
                      </div>
                      {m.role === 'owner' && <Crown size={12} className="text-yellow-400 flex-shrink-0" />}
                    </div>
                  ))
                )}
              </div>
            )}

            {rightPanelTab === 'threads' && (
              <div className="p-3 space-y-2">
                {threads.length === 0 ? (
                  <p className="text-xs text-dark-text-tertiary text-center py-8">{t('chat.noSessions')}</p>
                ) : (
                  threads.map((thr: Thread) => (
                    <div
                      key={thr.id}
                      className="px-3 py-2 bg-dark-bg-tertiary rounded-lg cursor-pointer hover:bg-dark-bg-secondary transition-colors"
                      onClick={() => handleOpenThread(thr)}
                    >
                      <div className="flex items-center gap-2">
                        <MessageSquare size={12} className="text-blue-400 flex-shrink-0" />
                        <span className="text-xs font-medium truncate flex-1">{thr.title}</span>
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-[10px] text-dark-text-tertiary">{t('chat.messageCount', { count: thr.messageCount })}</span>
                        {thr.isArchived && (
                          <span className="text-[9px] px-1.5 py-0.5 bg-dark-bg-secondary rounded text-dark-text-tertiary">{t('chat.archived')}</span>
                        )}
                      </div>
                      {thr.lastMessage && (
                        <p className="text-[10px] text-dark-text-tertiary mt-1 truncate">{thr.lastMessage.content}</p>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {rightPanelTab === 'announcements' && (
                <div className="p-3">
                  {currentRoom?.createdBy === user?.id && (
                    <button
                      onClick={() => {
                        if (isElectron) {
                          openChildWindow(`/room/${roomId}/panel/announcement-edit`, { width: 680, height: 700, title: t('chat.announcementEdit') });
                        } else {
                          setAnnouncementEditorContent(roomAnnouncement); setShowAnnouncementEditor(true);
                        }
                      }}
                      className="w-full flex items-center justify-center gap-1.5 px-3 py-2 mb-3 text-xs text-blue-400 border border-blue-500/30 rounded-lg hover:bg-blue-500/10 transition-colors"
                    >
                      <Edit2 size={13} />
                      {t('chat.editAnnouncement')}
                    </button>
                  )}
                  {roomAnnouncement ? (
                    <div
                      className="text-xs text-dark-text-primary cursor-pointer hover:bg-dark-bg-tertiary/50 rounded-lg p-2 transition-colors"
                      onClick={() => {
                        if (isElectron) {
                          openChildWindow(`/room/${roomId}/panel/announcements`, { width: 560, height: 640, title: t('chat.announcement') });
                        } else {
                          setShowAnnouncementDetail(true);
                        }
                      }}
                    >
                      <p className="line-clamp-5 whitespace-pre-wrap">{stripAnnouncementMarkdown(roomAnnouncement)}</p>
                      <span className="text-[10px] text-blue-400 mt-1 block">{t('chat.viewAll')}</span>
                    </div>
                  ) : (
                    <p className="text-xs text-dark-text-tertiary text-center py-6">{t('chat.noAnnouncements')}</p>
                  )}
                </div>
            )}
          </div>

          {/* Panel footer — Settings button */}
          <div className="px-3 py-2 border-t border-dark-border">
            <button
              onClick={() => {
                setShowRightPanel(false);
                if (isElectron) {
                  openChildWindow(`/room/${roomId}/panel/settings`, { width: 520, height: 700, title: t('chat.roomSettings') });
                } else {
                  setShowSettings(true);
                }
              }}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs text-dark-text-secondary hover:bg-dark-bg-tertiary rounded-lg transition-colors"
            >
              <Settings size={14} />
              {t('chat.roomSettings')}
            </button>
          </div>
        </div>
        </>
      )}

      {/* Poll creation modal */}
      {showPollForm && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50">
          <div className="bg-dark-bg-elevated border border-dark-border rounded-xl shadow-lg p-4 w-96">
            <div className="flex items-center gap-2 mb-3">
              <BarChart3 size={16} className="text-blue-400" />
              <h3 className="text-sm font-semibold flex-1">{t('chat.createPoll')}</h3>
              <button onClick={() => setShowPollForm(false)} className="p-1 hover:bg-dark-bg-tertiary rounded-lg text-dark-text-tertiary hover:text-dark-text">
                <X size={14} />
              </button>
            </div>
            <input
              type="text"
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              placeholder={t('chat.pollQuestion')}
              maxLength={500}
              className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text transition-colors mb-3"
              autoFocus
            />
            <div className="space-y-2 mb-3">
              <label className="text-[10px] text-dark-text-tertiary font-medium uppercase tracking-wide">{t('chat.pollOptions')}</label>
              {pollOptions.map((opt, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={opt}
                    onChange={(e) => {
                      const newOpts = [...pollOptions];
                      newOpts[i] = e.target.value;
                      setPollOptions(newOpts);
                    }}
                    placeholder={t('chat.pollOptionN', { n: i + 1 })}
                    maxLength={200}
                    className="flex-1 px-3 py-1.5 bg-dark-bg-tertiary border border-dark-border rounded-lg text-xs text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text transition-colors"
                  />
                  {pollOptions.length > 2 && (
                    <button
                      onClick={() => setPollOptions(pollOptions.filter((_, j) => j !== i))}
                      className="text-dark-text-tertiary hover:text-red-400"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              ))}
              {pollOptions.length < 10 && (
                <button
                  onClick={() => setPollOptions([...pollOptions, ''])}
                  className="flex items-center gap-1 text-xs text-dark-text-secondary hover:text-dark-text transition-colors"
                >
                  <Plus size={14} />
                  {t('chat.addOption')}
                </button>
              )}
            </div>
            <label className="flex items-center gap-2 mb-4 cursor-pointer">
              <input
                type="checkbox"
                checked={pollIsMultiple}
                onChange={(e) => setPollIsMultiple(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-dark-border"
              />
              <span className="text-xs text-dark-text-secondary">{t('chat.multipleChoice')}</span>
            </label>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => { setShowPollForm(false); setPollQuestion(''); setPollOptions(['', '']); setPollIsMultiple(false); }}
                className="px-3 py-1.5 text-xs text-dark-text-secondary hover:bg-dark-bg-tertiary rounded-lg transition-colors"
              >
                {t('common.cancel')}
              </button>
              <button
                onClick={handleCreatePoll}
                disabled={!pollQuestion.trim() || pollOptions.filter((o) => o.trim()).length < 2 || isCreatingPoll}
                className="px-3 py-1.5 text-xs bg-blue-500 text-white rounded-lg hover:bg-blue-400 disabled:opacity-30 disabled:cursor-not-allowed transition-colors font-medium"
              >
                {isCreatingPoll ? t('chat.createPollSubmitting') : t('chat.createPollSubmit')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Thread Modal */}
      {showCreateThread && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50">
          <div className="bg-dark-bg-elevated border border-dark-border rounded-xl shadow-lg p-4 w-80">
            <h3 className="text-sm font-semibold mb-3">{t('chat.createSession')}</h3>
            <input
              type="text"
              value={createThreadTitle}
              onChange={(e) => setCreateThreadTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleCreateThread();
                }
              }}
              placeholder={t('chat.sessionTitle')}
              className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text transition-colors mb-3"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => {
                  setShowCreateThread(null);
                  setCreateThreadTitle('');
                }}
                className="px-3 py-1.5 text-xs text-dark-text-secondary hover:bg-dark-bg-tertiary rounded-lg transition-colors"
              >
                {t('common.cancel')}
              </button>
              <button
                onClick={handleCreateThread}
                disabled={!createThreadTitle.trim()}
                className="px-3 py-1.5 text-xs bg-white text-black rounded-lg hover:bg-gray-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                {t('common.create')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Announcement Detail Modal */}
      {showAnnouncementDetail && (
        <AnnouncementDetailModal
          content={roomAnnouncement}
          isOwner={currentRoom?.createdBy === user?.id}
          onEdit={() => {
            if (isElectron) {
              openChildWindow(`/room/${roomId}/panel/announcement-edit`, { width: 680, height: 700, title: t('chat.announcementEdit') });
              setShowAnnouncementDetail(false);
            } else {
              setAnnouncementEditorContent(roomAnnouncement); setShowAnnouncementEditor(true); setShowAnnouncementDetail(false);
            }
          }}
          onClose={() => setShowAnnouncementDetail(false)}
          roomId={roomId}
        />
      )}

      {/* Announcement Editor Modal */}
      {showAnnouncementEditor && (
        <AnnouncementEditorModal
          value={announcementEditorContent}
          onChange={setAnnouncementEditorContent}
          isSaving={isSavingAnnouncement}
          onSave={handleSaveAnnouncement}
          onClose={() => setShowAnnouncementEditor(false)}
          roomId={roomId}
        />
      )}

      {profilePopup && (
        <ProfilePopupCard
          userId={profilePopup.userId}
          nickname={profilePopup.nickname}
          profileType={profilePopup.profileType}
          x={profilePopup.x}
          y={profilePopup.y}
          onClose={() => setProfilePopup(null)}
          navigate={navigate}
          onReport={profilePopup.userId !== user?.id ? () => setReportModal({ userId: profilePopup.userId, nickname: profilePopup.nickname }) : undefined}
        />
      )}

      {roomId && (
        <ReportUserModal
          isOpen={!!reportModal}
          onClose={() => setReportModal(null)}
          roomId={roomId}
          targetUserId={reportModal?.userId || ''}
          targetNickname={reportModal?.nickname || ''}
        />
      )}

      {/* Invite Friends Modal (group rooms) */}
      {showInviteModal && roomId && currentRoom?.roomType === 'group' && (
        <InviteFriendsModal
          roomId={roomId}
          existingMemberIds={panelMembers.map((m) => m.userId)}
          onClose={() => setShowInviteModal(false)}
          onSuccess={() => {
            // Refresh members list
            getMembers(roomId).then((result) => setPanelMembers(result.data)).catch(() => {});
          }}
        />
      )}

      {/* Room Report Modal */}
      {showRoomReport && roomId && (
        <>
          <div className="fixed inset-0 bg-black/60 z-[200]" onClick={() => { setShowRoomReport(false); setRoomReportReason(''); }} />
          <div className="fixed inset-0 flex items-center justify-center z-[201] p-4 pointer-events-none">
            <div
              className="w-full max-w-md bg-dark-bg-elevated border border-dark-border rounded-2xl shadow-2xl overflow-hidden pointer-events-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-dark-border">
                <div className="flex items-center gap-2">
                  <Flag size={18} className="text-orange-400" />
                  <h2 className="text-base font-semibold">{t('chat.reportRoomTitle')}</h2>
                </div>
                <button
                  onClick={() => { setShowRoomReport(false); setRoomReportReason(''); }}
                  className="p-1 rounded-lg hover:bg-dark-bg-tertiary transition-colors"
                >
                  <X size={18} className="text-dark-text-tertiary" />
                </button>
              </div>
              <div className="px-5 pt-4 pb-2">
                <p className="text-xs text-dark-text-tertiary">
                  {t('chat.reportTarget')} <span className="text-dark-text-secondary font-medium">{currentRoom?.title}</span>
                </p>
              </div>
              <div className="px-5 pb-3">
                <label className="block text-xs text-dark-text-secondary mb-1.5">{t('chat.reportReason')}</label>
                <textarea
                  value={roomReportReason}
                  onChange={(e) => setRoomReportReason(e.target.value.slice(0, 500))}
                  placeholder={t('chat.reportRoom')}
                  rows={4}
                  className="w-full px-3 py-2.5 bg-dark-bg-tertiary border border-dark-border rounded-xl text-sm text-dark-text placeholder-gray-600 focus:outline-none focus:border-gray-500 resize-none"
                />
                <p className="text-[10px] text-dark-text-tertiary text-right mt-1">
                  {roomReportReason.length}/500
                </p>
              </div>
              <div className="flex gap-2 px-5 pb-4">
                <button
                  onClick={() => { setShowRoomReport(false); setRoomReportReason(''); }}
                  className="flex-1 py-2.5 text-sm border border-dark-border rounded-xl hover:bg-dark-bg-tertiary transition-colors text-dark-text-secondary"
                >
                  {t('common.cancel')}
                </button>
                <button
                  onClick={async () => {
                    if (!roomReportReason.trim()) return;
                    setIsSubmittingRoomReport(true);
                    try {
                      await createReport('room', roomId, roomReportReason.trim());
                      setShowRoomReport(false);
                      setRoomReportReason('');
                      alert(t('chat.reportSuccess'));
                    } catch {
                      alert(t('chat.reportFailed'));
                    } finally {
                      setIsSubmittingRoomReport(false);
                    }
                  }}
                  disabled={!roomReportReason.trim() || isSubmittingRoomReport}
                  className="flex-1 py-2.5 text-sm bg-red-500 text-white rounded-xl hover:bg-red-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed font-medium"
                >
                  {isSubmittingRoomReport ? t('chat.reportSubmitting') : t('chat.reportSubmit')}
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Location sharing overlay (browser mode) */}
      {activeLocationSession && (
        <>
          <div className="fixed inset-0 bg-black/70 z-[200]" onClick={() => setActiveLocationSession(null)} />
          <div className="fixed inset-4 md:inset-12 lg:inset-20 z-[201] rounded-2xl overflow-hidden border border-dark-border shadow-2xl">
            <LocationMap
              sessionId={activeLocationSession.sessionId}
              roomId={activeLocationSession.roomId}
              onClose={() => setActiveLocationSession(null)}
            />
          </div>
        </>
      )}

      {/* Voice channels — portaled OUTSIDE <main> so it doesn't shrink message area */}
      {roomId && voicePortalTarget && ReactDOM.createPortal(
        <div className="flex-shrink-0 h-full flex">
          {/* Toggle handle — always visible */}
          <button
            onClick={toggleVoicePanel}
            className="flex-shrink-0 w-8 h-full flex flex-col items-center justify-center gap-1 bg-dark-bg hover:bg-dark-bg-tertiary transition-colors cursor-pointer group"
            title={showVoicePanel ? '음성 채널 접기' : '음성 채널 펼치기'}
          >
            <Volume2 size={14} className="text-dark-text-tertiary group-hover:text-dark-text transition-colors" />
            {showVoicePanel ? (
              <ChevronLeft size={12} className="text-dark-text-tertiary group-hover:text-dark-text transition-colors" />
            ) : (
              <ChevronRight size={12} className="text-dark-text-tertiary group-hover:text-dark-text transition-colors" />
            )}
          </button>
          {/* Collapsible panel content */}
          <div
            className="flex bg-dark-bg"
            style={{
              width: showVoicePanel ? 296 : 0,
              overflow: showVoicePanel ? 'visible' : 'hidden',
              transition: 'width 250ms cubic-bezier(0.4, 0, 0.2, 1)',
            }}
          >
            <div style={{ width: 248 }}>
              <VoiceChannelList
                roomId={roomId}
                nickname={(() => {
                  const me = panelMembers.find((m) => m.userId === user?.id);
                  return me?.nickname || user?.nickname || '사용자';
                })()}
                isAdmin={(() => {
                  const me = panelMembers.find((m) => m.userId === user?.id);
                  return me?.role === 'owner' || me?.role === 'admin';
                })()}
                panelMode
              />
            </div>
            <VoiceControlBar roomId={roomId} />
          </div>
        </div>,
        voicePortalTarget,
      )}

      {/* Meeting panel — slides open/closed */}
      {roomId && currentChannelId && (
        <div
          className="flex-shrink-0 h-full overflow-hidden"
          style={{
            width: (showMediaPanel || showMeetingPanel) ? MEDIA_PANEL_WIDTH : 0,
            transition: 'width 250ms cubic-bezier(0.4, 0, 0.2, 1)',
          }}
        >
          {showMeetingPanel ? (
            <div style={{ width: MEDIA_PANEL_WIDTH }} className="h-full">
              <MeetingPanel roomId={roomId} channelId={currentChannelId} participants={mediaParticipants} />
            </div>
          ) : showMediaPanel ? (
            <div style={{ width: MEDIA_PANEL_WIDTH }} className="h-full">
              <MediaPanel roomId={roomId} channelId={currentChannelId} participants={mediaParticipants} />
            </div>
          ) : null}
        </div>
      )}

      {/* Electron screen source picker modal */}
      {showScreenPicker && (
        <ScreenSourcePicker
          onSelect={(sourceId) => {
            const eApi = (window as any).electronAPI;
            eApi?.selectScreenSource(sourceId);
            useVoiceStore.getState().setShowScreenPicker(false);
          }}
          onCancel={() => {
            const eApi = (window as any).electronAPI;
            eApi?.cancelScreenSource();
            useVoiceStore.getState().setShowScreenPicker(false);
          }}
        />
      )}
    </div>
  );
}

/* ---------- Invite Friends Modal (Group Rooms) ---------- */

function InviteFriendsModal({
  roomId,
  existingMemberIds,
  onClose,
  onSuccess,
}: {
  roomId: string;
  existingMemberIds: string[];
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [friends, setFriends] = useState<FriendUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const currentUser = useAuthStore.getState().user;

  // Load friends list on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await getFriends();
        if (cancelled) return;
        const myId = currentUser?.id;
        const friendUsers: FriendUser[] = [];
        for (const f of result.data) {
          if (f.status !== 'accepted') continue;
          const friend = f.requesterId === myId ? f.addressee : f.requester;
          if (friend) friendUsers.push(friend);
        }
        // Filter out users already in the room
        const existingSet = new Set(existingMemberIds);
        setFriends(friendUsers.filter((f) => !existingSet.has(f.id)));
      } catch {
        // silent
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [currentUser?.id, existingMemberIds]);

  const filteredFriends = query.trim()
    ? friends.filter((f) => {
        const q = query.trim().toLowerCase();
        return (
          f.nickname.toLowerCase().includes(q) ||
          f.uniqueTag.toLowerCase().includes(q)
        );
      })
    : friends;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleInvite = async () => {
    if (selectedIds.size === 0 || submitting) return;

    setSubmitting(true);
    setError('');
    try {
      await inviteToGroupRoom(roomId, Array.from(selectedIds));
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.response?.data?.error?.message || t('chat.inviteFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 bg-black/60 z-[200]" onClick={onClose} />
      <div className="fixed inset-0 flex items-center justify-center z-[201] p-4 pointer-events-none">
        <div
          className="w-full max-w-md max-h-[85vh] bg-dark-bg-elevated border border-dark-border rounded-2xl shadow-2xl flex flex-col pointer-events-auto"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between p-4 border-b border-dark-border">
            <div className="flex items-center gap-2">
              <UserPlus size={16} className="text-dark-text-secondary" />
              <h3 className="text-base font-semibold">{t('chat.inviteTitle')}</h3>
            </div>
            <button onClick={onClose} className="p-1 hover:bg-dark-bg-tertiary rounded-lg">
              <X size={18} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* Search */}
            <div className="relative">
              <Search
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-dark-text-tertiary"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('friends.searchByNicknameOrTag')}
                className="w-full pl-9 pr-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text"
                autoFocus
              />
            </div>

            {/* Selected count */}
            {selectedIds.size > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-dark-text-secondary">{t('common.selected')}:</span>
                <span className="px-2 py-0.5 bg-dark-text text-dark-bg text-xs font-medium rounded-full">
                  {t('common.personCount', { count: selectedIds.size })}
                </span>
              </div>
            )}

            {/* Friends list */}
            <div className="space-y-1">
              {isLoading && (
                <div className="flex items-center justify-center py-6">
                  <div className="animate-spin w-5 h-5 border-2 border-dark-text border-t-transparent rounded-full" />
                </div>
              )}
              {!isLoading && friends.length === 0 && (
                <p className="text-xs text-dark-text-tertiary text-center py-6">
                  {t('chat.noMembersToAdd')}
                </p>
              )}
              {!isLoading && friends.length > 0 && query.trim() && filteredFriends.length === 0 && (
                <p className="text-xs text-dark-text-tertiary text-center py-6">
                  {t('common.noSearchResults')}
                </p>
              )}
              {!isLoading && filteredFriends.map((user) => {
                const isSelected = selectedIds.has(user.id);
                return (
                  <button
                    key={user.id}
                    onClick={() => toggleSelect(user.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors text-left ${
                      isSelected ? 'bg-dark-bg-tertiary' : 'hover:bg-dark-bg-tertiary'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0 transition-colors ${
                      isSelected
                        ? 'bg-dark-text border-dark-text'
                        : 'border-dark-border'
                    }`}>
                      {isSelected && <Check size={12} className="text-dark-bg" />}
                    </div>
                    <div className="w-9 h-9 rounded-full bg-dark-bg-tertiary border border-dark-border flex items-center justify-center flex-shrink-0 overflow-hidden">
                      {user.avatarUrl ? (
                        <img src={user.avatarUrl} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-sm font-bold text-dark-text-secondary">
                          {user.nickname[0]}
                        </span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-medium truncate">{user.nickname}</span>
                        <span className="text-xs text-dark-text-tertiary flex-shrink-0">#{user.uniqueTag}</span>
                      </div>
                      {user.statusText && (
                        <p className="text-xs text-dark-text-tertiary truncate">{user.statusText}</p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {error && (
              <p className="text-xs text-red-400">{error}</p>
            )}

            {/* Invite button */}
            <button
              onClick={handleInvite}
              disabled={selectedIds.size === 0 || submitting}
              className="w-full py-2.5 bg-dark-text text-dark-bg rounded-lg text-sm font-medium hover:bg-dark-text/90 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              {submitting ? t('chat.inviting') : t('chat.inviteWithCount', { count: selectedIds.size })}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

function JoinNicknameModal({
  roomTitle,
  hasPassword,
  mainNickname,
  mainAvatarUrl,
  anonNickname,
  anonAvatarUrl,
  onJoin,
  onCancel,
}: {
  roomTitle: string;
  hasPassword?: boolean;
  mainNickname: string;
  mainAvatarUrl: string | null;
  anonNickname: string;
  anonAvatarUrl: string | null;
  onJoin: (nickname: string, password?: string, profileType?: 'anonymous' | 'main') => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [password, setPassword] = useState('');
  const [isJoining, setIsJoining] = useState(false);
  const [selectedType, setSelectedType] = useState<'anonymous' | 'main'>('anonymous');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nickname = selectedType === 'main' ? mainNickname : (anonNickname || mainNickname);
    if (!nickname || nickname.length < 2) return;
    setIsJoining(true);
    try {
      await onJoin(nickname, hasPassword ? password : undefined, selectedType);
    } finally {
      setIsJoining(false);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center h-full p-4">
      <div className="w-full max-w-sm bg-dark-bg-elevated border border-dark-border rounded-2xl overflow-hidden">
        <div className="p-5 text-center border-b border-dark-border">
          <h2 className="text-base font-semibold mb-1">{roomTitle}</h2>
          <p className="text-xs text-dark-text-tertiary">참여할 프로필을 선택하세요</p>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3">
          {/* Anonymous Profile Card */}
          <button
            type="button"
            onClick={() => setSelectedType('anonymous')}
            className={`w-full flex items-center gap-3 p-3 rounded-xl border-2 transition-colors text-left ${
              selectedType === 'anonymous'
                ? 'border-dark-text bg-dark-bg-tertiary'
                : 'border-dark-border bg-dark-bg-secondary hover:border-gray-600'
            }`}
          >
            <div className="w-10 h-10 rounded-full bg-dark-bg-elevated border border-dark-border flex items-center justify-center flex-shrink-0 overflow-hidden">
              {anonAvatarUrl ? (
                <img src={anonAvatarUrl} alt="anon" className="w-10 h-10 rounded-full object-cover" />
              ) : (
                <span className="text-sm font-bold text-dark-text-tertiary">?</span>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-medium truncate">{anonNickname || t('chat.anonymous')}</span>
                <span className="text-[9px] bg-dark-bg-elevated text-dark-text-tertiary px-1.5 py-0.5 rounded">{t('chat.anonymousBadge')}</span>
              </div>
              <p className="text-[10px] text-dark-text-tertiary mt-0.5">{t('chat.joinAsAnonymous')}</p>
            </div>
            {selectedType === 'anonymous' && (
              <div className="w-5 h-5 rounded-full bg-white flex items-center justify-center flex-shrink-0">
                <div className="w-2.5 h-2.5 rounded-full bg-black" />
              </div>
            )}
          </button>

          {/* Main Profile Card */}
          <button
            type="button"
            onClick={() => setSelectedType('main')}
            className={`w-full flex items-center gap-3 p-3 rounded-xl border-2 transition-colors text-left ${
              selectedType === 'main'
                ? 'border-dark-text bg-dark-bg-tertiary'
                : 'border-dark-border bg-dark-bg-secondary hover:border-gray-600'
            }`}
          >
            <div className="w-10 h-10 rounded-full bg-dark-bg-elevated border border-dark-border flex items-center justify-center flex-shrink-0 overflow-hidden">
              {mainAvatarUrl ? (
                <img src={mainAvatarUrl} alt="main" className="w-10 h-10 rounded-full object-cover" />
              ) : (
                <span className="text-sm font-bold text-dark-text-secondary">{mainNickname[0]}</span>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-medium truncate">{mainNickname}</span>
                <span className="text-[9px] bg-blue-500/20 text-blue-400 px-1.5 py-0.5 rounded">{t('chat.main')}</span>
              </div>
              <p className="text-[10px] text-dark-text-tertiary mt-0.5">{t('chat.joinAsMain')}</p>
            </div>
            {selectedType === 'main' && (
              <div className="w-5 h-5 rounded-full bg-white flex items-center justify-center flex-shrink-0">
                <div className="w-2.5 h-2.5 rounded-full bg-black" />
              </div>
            )}
          </button>

          {/* No anonymous nickname warning */}
          {selectedType === 'anonymous' && !anonNickname && (
            <p className="text-[10px] text-orange-400 text-center">
              {t('chat.anonNicknameNotSet')}
            </p>
          )}

          {hasPassword && (
            <div>
              <label className="block text-xs text-gray-400 mb-1.5">{t('auth.password')}</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t('rooms.passwordInput')}
                className="w-full px-3 py-2.5 bg-dark-bg-tertiary border border-dark-border rounded-xl text-sm text-dark-text placeholder-gray-600 focus:outline-none focus:border-gray-500 text-center"
              />
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 py-2.5 bg-dark-bg-tertiary border border-dark-border text-dark-text-secondary rounded-xl text-sm font-medium hover:text-dark-text transition-colors"
            >
              {t('chat.goBack')}
            </button>
            <button
              type="submit"
              disabled={isJoining || (selectedType === 'anonymous' && (!anonNickname || anonNickname.length < 2))}
              className="flex-1 py-2.5 bg-white text-black rounded-xl text-sm font-medium disabled:opacity-30 hover:bg-gray-200 transition-colors"
            >
              {isJoining ? t('chat.enteringRoom') : t('chat.enterRoom')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function EmojiPickerPopover({
  onSelect,
}: {
  roomId?: string;
  onSelect: (emoji: Emoji) => void;
}) {
  const { t } = useTranslation();
  const allEmojiPacks = useEmojiStore((s: EmojiState) => s.myEmojiPacks);
  const fetchMyEmojiPacks = useEmojiStore((s: EmojiState) => s.fetchMyEmojiPacks);
  const [activePackIdx, setActivePackIdx] = useState(0);

  // Filter out reaction-only packs (they should only appear in the reaction picker)
  const myEmojiPacks = useMemo(() => allEmojiPacks.filter(p => p.category !== 'reaction'), [allEmojiPacks]);

  useEffect(() => {
    fetchMyEmojiPacks();
  }, [fetchMyEmojiPacks]);

  const activePack = myEmojiPacks[activePackIdx];
  const activeEmojis = activePack?.emojis ?? [];

  return (
    <div className="absolute bottom-full left-0 right-0 mb-2 mx-0 bg-dark-bg-elevated border border-dark-border rounded-2xl shadow-lg z-40 max-h-72 overflow-hidden flex flex-col">
      {myEmojiPacks.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-8 text-dark-text-tertiary text-sm">
          <p>{t('chat.noEmojiPacks')}</p>
          <p className="text-xs mt-1">{t('chat.addFromEmojiMarket')}</p>
        </div>
      ) : (
        <>
          {/* Pack tabs */}
          <div className="flex border-b border-dark-border overflow-x-auto flex-shrink-0">
            {myEmojiPacks.map((pack, idx) => (
              <button
                key={pack.id}
                onClick={() => setActivePackIdx(idx)}
                className={`flex-shrink-0 px-3 py-2 text-xs font-medium transition-colors ${
                  activePackIdx === idx
                    ? 'border-b-2 border-dark-text text-dark-text'
                    : 'text-dark-text-tertiary hover:text-dark-text-secondary'
                }`}
                title={pack.name}
              >
                {pack.thumbnailUrl ? (
                  <img src={pack.thumbnailUrl} alt={pack.name} className="w-5 h-5 rounded object-cover" />
                ) : (
                  <span className="truncate max-w-[60px] block">{pack.name}</span>
                )}
              </button>
            ))}
          </div>
          {/* Emoji grid */}
          <div className="flex-1 overflow-y-auto p-3">
            {activeEmojis.length === 0 ? (
              <div className="flex items-center justify-center py-4 text-dark-text-tertiary text-xs">
                이모지가 없습니다
              </div>
            ) : (
              <div className="grid grid-cols-6 gap-1">
                {activeEmojis.map((emoji) => (
                  <button
                    key={`${emoji.packId}-${emoji.id}`}
                    onClick={() => onSelect(emoji)}
                    className="p-1.5 hover:bg-dark-bg-tertiary rounded-lg transition-colors"
                  >
                    <img
                      src={emoji.imageUrl}
                      alt={emoji.name}
                      className="w-10 h-10 object-contain"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function ReactionEmojiPicker({ onSelect }: { onSelect: (emoji: Emoji) => void }) {
  const myEmojiPacks = useEmojiStore((s: EmojiState) => s.myEmojiPacks);
  const fetchMyEmojiPacks = useEmojiStore((s: EmojiState) => s.fetchMyEmojiPacks);
  const [activePackIdx, setActivePackIdx] = useState(0);

  useEffect(() => {
    fetchMyEmojiPacks();
  }, [fetchMyEmojiPacks]);

  const activePack = myEmojiPacks[activePackIdx];
  const activeEmojis = activePack?.emojis ?? [];

  return (
    <>
      {myEmojiPacks.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-4 text-dark-text-tertiary text-xs">
          <p>이모지 팩이 없습니다</p>
          <p className="text-[10px] mt-0.5">이모지 마켓에서 추가하세요</p>
        </div>
      ) : (
        <>
          <div className="flex border-b border-dark-border overflow-x-auto flex-shrink-0">
            {myEmojiPacks.map((pack, idx) => (
              <button
                key={pack.id}
                onClick={() => setActivePackIdx(idx)}
                className={`flex-shrink-0 px-2 py-1.5 text-xs font-medium transition-colors ${
                  activePackIdx === idx
                    ? 'border-b-2 border-dark-text text-dark-text'
                    : 'text-dark-text-tertiary hover:text-dark-text-secondary'
                }`}
                title={pack.name}
              >
                {pack.thumbnailUrl ? (
                  <img src={pack.thumbnailUrl} alt={pack.name} className="w-4 h-4 rounded object-cover" />
                ) : (
                  <span className="truncate max-w-[40px] block text-[10px]">{pack.name}</span>
                )}
              </button>
            ))}
          </div>
          <div className="flex-1 overflow-y-auto p-2">
            {activeEmojis.length === 0 ? (
              <div className="flex items-center justify-center py-3 text-dark-text-tertiary text-xs">
                이모지가 없습니다
              </div>
            ) : (
              <div className="grid grid-cols-5 gap-0.5">
                {activeEmojis.map((emoji) => (
                  <button
                    key={`${emoji.packId}-${emoji.id}`}
                    onClick={() => onSelect(emoji)}
                    className="p-1 hover:bg-dark-bg-tertiary rounded-lg transition-colors"
                  >
                    <img
                      src={emoji.imageUrl}
                      alt={emoji.name}
                      className="w-8 h-8 object-contain"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </>
  );
}

export function RoomSettingsModal({
  roomId,
  room,
  onClose,
  onThemeChange,
}: {
  roomId: string;
  room: Room;
  onClose: () => void;
  onThemeChange?: (theme: PersonalRoomTheme | null) => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const members = useRoomStore((s) => s.members) ?? EMPTY_MEMBERS;
  const isLoadingMembers = useRoomStore((s) => s.isLoadingMembers);
  const fetchMembers = useRoomStore((s) => s.fetchMembers);
  const fetchRoom = useRoomStore((s) => s.fetchRoom);
  const leaveRoom = useRoomStore((s) => s.leaveRoom);
  const updateRoom = useRoomStore((s) => s.updateRoom);
  const kickMember = useRoomStore((s) => s.kickMember);
  const updateMember = useRoomStore((s) => s.updateMember);

  const rolesMap = useRoleStore((s: RoleState) => s.roles);
  const fetchRoles = useRoleStore((s: RoleState) => s.fetchRoles);
  const roles = rolesMap[roomId] ?? [];

  const [activeTab, setActiveTab] = useState<SettingsTab>('info');
  const [editTitle, setEditTitle] = useState(room.title);
  const [editDescription, setEditDescription] = useState(room.description);
  const [editHashtags, setEditHashtags] = useState<string[]>(room.hashtags || []);
  const [hashtagInput, setHashtagInput] = useState('');
  const [editIsPublic, setEditIsPublic] = useState(room.isPublic);
  const [editWelcomeMessage, setEditWelcomeMessage] = useState(room.welcomeMessage || '');
  const [editThreadAutoDeleteDays, setEditThreadAutoDeleteDays] = useState<string>(room.threadAutoDeleteDays?.toString() || '');
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [logoCropFile, setLogoCropFile] = useState<File | null>(null);
  const [editMemberApproval, setEditMemberApproval] = useState<boolean>(room.memberApproval || false);
  const [editMaxMembers, setEditMaxMembers] = useState<number>(room.maxMembers || 500);
  // Load personal theme from localStorage, fallback to room defaults
  const _savedPersonalTheme = getPersonalRoomTheme(roomId);
  const [editChatTheme, setEditChatTheme] = useState<string>(_savedPersonalTheme?.chatTheme || room.chatTheme || 'default');
  const [editChatBgColor, setEditChatBgColor] = useState<string>(_savedPersonalTheme?.chatBgColor || room.chatBgColor || '#000000');
  const [editChatMsgBoxColor, setEditChatMsgBoxColor] = useState<string>(_savedPersonalTheme?.chatMsgBoxColor || room.chatMsgBoxColor || '');
  const [editChatTextColor, setEditChatTextColor] = useState<string>(_savedPersonalTheme?.chatTextColor || room.chatTextColor || '');
  const [editChatNicknameColor, setEditChatNicknameColor] = useState<string>(_savedPersonalTheme?.chatNicknameColor || room.chatNicknameColor || '');
  const [editChatTimestampColor, setEditChatTimestampColor] = useState<string>(_savedPersonalTheme?.chatTimestampColor || room.chatTimestampColor || '');
  const [editChatDateDividerColor, setEditChatDateDividerColor] = useState<string>(_savedPersonalTheme?.chatDateDividerColor || room.chatDateDividerColor || '');
  const [editChatSystemMsgColor, setEditChatSystemMsgColor] = useState<string>(_savedPersonalTheme?.chatSystemMsgColor || (room as any).chatSystemMsgColor || '');
  const [editCategoryActiveColor, setEditCategoryActiveColor] = useState<string>(_savedPersonalTheme?.categoryActiveColor || '');
  const [editCategoryActiveTextColor, setEditCategoryActiveTextColor] = useState<string>(_savedPersonalTheme?.categoryActiveTextColor || '');
  const [editCategoryInactiveColor, setEditCategoryInactiveColor] = useState<string>(_savedPersonalTheme?.categoryInactiveColor || '');
  const [editCategoryInactiveTextColor, setEditCategoryInactiveTextColor] = useState<string>(_savedPersonalTheme?.categoryInactiveTextColor || '');
  const logoInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  const myMember = members.find((m) => m.userId === user?.id);
  const myRole = myMember?.role;
  const isAdmin = myRole === 'owner' || myRole === 'admin';

  useEffect(() => {
    fetchMembers(roomId);
    fetchRoles(roomId);
  }, [roomId, fetchMembers, fetchRoles]);

  const handleLeave = async () => {
    const confirmMsg = myRole === 'owner'
      ? '방장이 나가면 채팅방이 삭제됩니다. 나가시겠습니까?\n(방장 위임 후 나가려면 아래 "방장 위임" 기능을 사용하세요)'
      : '채팅방을 나가시겠습니까?';
    if (!window.confirm(confirmMsg)) return;
    try {
      await leaveRoom(roomId);
      if (isElectron) {
        (window as any).electronAPI?.closeWindowsByPrefix?.(`/room/${roomId}`);
      }
      if (isElectron && (window as any).electronAPI?.isChildWindow) {
        (window as any).electronAPI.closeWindow();
      } else {
        navigate('/chat');
      }
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || t('chat.leaveFailed');
      alert(msg);
    }
  };

  const handleSaveInfo = async () => {
    setIsSaving(true);
    try {
      await updateRoom(roomId, {
        title: editTitle,
        description: editDescription,
        hashtags: editHashtags,
        isPublic: editIsPublic,
        welcomeMessage: editWelcomeMessage || null,
        threadAutoDeleteDays: editThreadAutoDeleteDays ? parseInt(editThreadAutoDeleteDays) : null,
      });
      await fetchRoom(roomId);
      alert(t('chat.savedSuccess'));
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || t('chat.saveFailed');
      alert(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveManage = async () => {
    setIsSaving(true);
    try {
      await updateRoom(roomId, {
        memberApproval: editMemberApproval,
        maxMembers: editMaxMembers,
      });
      await fetchRoom(roomId);
      alert(t('chat.savedSuccess'));
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || t('chat.saveFailed');
      alert(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveTheme = () => {
    const isDisabled = editChatTheme === 'default';
    if (isDisabled) {
      // Clear personal theme from localStorage
      clearPersonalRoomTheme(roomId);
      onThemeChange?.(null);
    } else {
      // Save personal theme to localStorage only (not server)
      const theme: PersonalRoomTheme = {
        chatTheme: editChatTheme,
        chatBgColor: editChatBgColor || '',
        chatMsgBoxColor: editChatMsgBoxColor || '',
        chatTextColor: editChatTextColor || '',
        chatNicknameColor: editChatNicknameColor || '',
        chatTimestampColor: editChatTimestampColor || '',
        chatDateDividerColor: editChatDateDividerColor || '',
        chatSystemMsgColor: editChatSystemMsgColor || '',
        categoryActiveColor: editCategoryActiveColor || '',
        categoryActiveTextColor: editCategoryActiveTextColor || '',
        categoryInactiveColor: editCategoryInactiveColor || '',
        categoryInactiveTextColor: editCategoryInactiveTextColor || '',
      };
      savePersonalRoomTheme(roomId, theme);
      onThemeChange?.(theme);
    }
    alert(t('chat.savedSuccess'));
  };

  const handleHashtagKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      const tag = hashtagInput.trim().replace(/^#/, '');
      if (tag && !editHashtags.includes(tag)) {
        setEditHashtags([...editHashtags, tag]);
      }
      setHashtagInput('');
    }
  };

  const removeHashtag = (tag: string) => {
    setEditHashtags(editHashtags.filter((t) => t !== tag));
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoCropFile(file);
    if (logoInputRef.current) logoInputRef.current.value = '';
  };

  const handleLogoCropComplete = async (croppedBlob: Blob) => {
    setLogoCropFile(null);
    setIsUploadingLogo(true);
    try {
      const croppedFile = new File([croppedBlob], 'logo.webp', { type: croppedBlob.type || 'image/webp' });
      const result = await getPresignedUrl({
        fileName: croppedFile.name,
        fileType: croppedFile.type,
        fileSize: croppedFile.size,
        purpose: 'room-logo',
      });
      await fetch(result.data.uploadUrl, { method: 'PUT', body: croppedFile, headers: { 'Content-Type': croppedFile.type } });
      await updateRoom(roomId, { logoImageUrl: result.data.fileUrl });
      await fetchRoom(roomId);
      alert(t('chat.logoUploaded'));
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || t('chat.logoUploadFailed');
      alert(msg);
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingCover(true);
    try {
      const result = await getPresignedUrl({
        fileName: file.name,
        fileType: file.type,
        fileSize: file.size,
        purpose: 'room-cover',
      });
      await fetch(result.data.uploadUrl, { method: 'PUT', body: file, headers: { 'Content-Type': file.type } });
      await updateRoom(roomId, { coverImageUrl: result.data.fileUrl });
      await fetchRoom(roomId);
      alert(t('chat.coverUploaded'));
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || t('chat.coverUploadFailed');
      alert(msg);
    } finally {
      setIsUploadingCover(false);
      if (coverInputRef.current) coverInputRef.current.value = '';
    }
  };

  const handleKick = async (userId: string) => {
    if (!window.confirm(t('chat.confirmKick'))) return;
    try {
      await kickMember(roomId, userId);
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || t('chat.kickFailed');
      alert(msg);
    }
  };

  const handleToggleBan = async (userId: string, isBanned: boolean) => {
    const action = isBanned ? '차단 해제' : '차단';
    if (!window.confirm(`이 멤버를 ${action}하시겠습니까?${!isBanned ? ' 차단된 멤버는 재입장할 수 없습니다.' : ''}`)) return;
    try {
      await updateMember(roomId, userId, { isBanned: !isBanned });
      await fetchMembers(roomId);
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || `${action}에 실패했습니다`;
      alert(msg);
    }
  };

  const handleToggleRole = async (userId: string, currentRole: string) => {
    const newRole = currentRole === 'admin' ? 'member' : 'admin';
    try {
      await updateMember(roomId, userId, { role: newRole as any });
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || t('chat.roleChangeFailed');
      alert(msg);
    }
  };

  const handleToggleMute = async (userId: string, isMuted: boolean) => {
    try {
      if (isMuted) {
        await updateMember(roomId, userId, { isMuted: false, mutedUntil: null });
      } else {
        const until = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
        await updateMember(roomId, userId, { isMuted: true, mutedUntil: until });
      }
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || t('chat.muteFailed');
      alert(msg);
    }
  };

  const canManageMember = (target: RoomMember) => {
    if (!myRole) return false;
    if (myRole === 'owner') return true;
    if (myRole === 'admin' && target.role !== 'owner') return true;
    return false;
  };

  const tabs: { key: SettingsTab; label: string }[] = [
    { key: 'info', label: t('chat.tabInfo') },
    { key: 'members', label: t('chat.tabMembers') },
    { key: 'roles', label: t('chat.tabRoles') },
    { key: 'media', label: t('chat.tabMedia') },
    { key: 'manage', label: t('chat.tabManage') },
    { key: 'theme', label: t('chat.tabTheme') },
  ];

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        className="bg-dark-bg-elevated border border-dark-border rounded-2xl w-full max-w-lg max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 border-b border-dark-border">
          <h3 className="text-base font-semibold">{t('chat.roomSettings')}</h3>
          <div className="flex items-center gap-1">
            <button onClick={onClose} className="p-1 hover:bg-dark-bg-tertiary rounded-lg">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex border-b border-dark-border">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex-1 px-4 py-2 text-sm font-medium transition-colors ${
                activeTab === tab.key
                  ? 'border-b-2 border-dark-text text-dark-text'
                  : 'text-dark-text-tertiary hover:text-dark-text-secondary'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {activeTab === 'info' && (
            <InfoTab
              room={room}
              roomId={roomId}
              isAdmin={isAdmin}
              myRole={myRole}
              members={members}
              editTitle={editTitle}
              setEditTitle={setEditTitle}
              editDescription={editDescription}
              setEditDescription={setEditDescription}
              editHashtags={editHashtags}
              hashtagInput={hashtagInput}
              setHashtagInput={setHashtagInput}
              handleHashtagKeyDown={handleHashtagKeyDown}
              removeHashtag={removeHashtag}
              editIsPublic={editIsPublic}
              setEditIsPublic={setEditIsPublic}
              editWelcomeMessage={editWelcomeMessage}
              setEditWelcomeMessage={setEditWelcomeMessage}
              editThreadAutoDeleteDays={editThreadAutoDeleteDays}
              setEditThreadAutoDeleteDays={setEditThreadAutoDeleteDays}
              isSaving={isSaving}
              handleSaveInfo={handleSaveInfo}
              isUploadingLogo={isUploadingLogo}
              isUploadingCover={isUploadingCover}
              logoInputRef={logoInputRef}
              coverInputRef={coverInputRef}
              handleLogoUpload={handleLogoUpload}
              handleCoverUpload={handleCoverUpload}
              handleLeave={handleLeave}
            />
          )}
          {activeTab === 'members' && (
            <MembersTab
              roomId={roomId}
              members={members}
              isLoadingMembers={isLoadingMembers}
              isAdmin={isAdmin}
              myRole={myRole}
              roles={roles}
              myUserId={user?.id}
              canManageMember={canManageMember}
              handleToggleRole={handleToggleRole}
              handleToggleMute={handleToggleMute}
              handleKick={handleKick}
              handleToggleBan={handleToggleBan}
            />
          )}
          {activeTab === 'roles' && (
            <RolesTab
              roomId={roomId}
              roles={roles}
              members={members}
              isAdmin={isAdmin}
              myRole={myRole}
            />
          )}
          {activeTab === 'media' && (
            <MediaTab roomId={roomId} />
          )}
          {activeTab === 'manage' && (
            <ManageTab
              roomId={roomId}
              isOwner={myRole === 'owner'}
              editMemberApproval={editMemberApproval}
              setEditMemberApproval={setEditMemberApproval}
              editMaxMembers={editMaxMembers}
              setEditMaxMembers={setEditMaxMembers}
              currentMemberCount={room.memberCount}
              onSave={handleSaveManage}
              isSaving={isSaving}
            />
          )}
          {activeTab === 'theme' && (
            <ThemeTab
              editChatTheme={editChatTheme}
              setEditChatTheme={setEditChatTheme}
              editChatBgColor={editChatBgColor}
              setEditChatBgColor={setEditChatBgColor}
              editChatMsgBoxColor={editChatMsgBoxColor}
              setEditChatMsgBoxColor={setEditChatMsgBoxColor}
              editChatTextColor={editChatTextColor}
              setEditChatTextColor={setEditChatTextColor}
              editChatNicknameColor={editChatNicknameColor}
              setEditChatNicknameColor={setEditChatNicknameColor}
              editChatTimestampColor={editChatTimestampColor}
              setEditChatTimestampColor={setEditChatTimestampColor}
              editChatDateDividerColor={editChatDateDividerColor}
              setEditChatDateDividerColor={setEditChatDateDividerColor}
              editChatSystemMsgColor={editChatSystemMsgColor}
              setEditChatSystemMsgColor={setEditChatSystemMsgColor}
              editCategoryActiveColor={editCategoryActiveColor}
              setEditCategoryActiveColor={setEditCategoryActiveColor}
              editCategoryActiveTextColor={editCategoryActiveTextColor}
              setEditCategoryActiveTextColor={setEditCategoryActiveTextColor}
              editCategoryInactiveColor={editCategoryInactiveColor}
              setEditCategoryInactiveColor={setEditCategoryInactiveColor}
              editCategoryInactiveTextColor={editCategoryInactiveTextColor}
              setEditCategoryInactiveTextColor={setEditCategoryInactiveTextColor}
              onSave={handleSaveTheme}
              isSaving={isSaving}
            />
          )}
        </div>
      </div>

      {logoCropFile && (
        <BannerCropModal
          file={logoCropFile}
          onComplete={handleLogoCropComplete}
          onClose={() => setLogoCropFile(null)}
          aspectRatio={1}
          title={t('chat.logoAreaSelect', '로고 영역 선택')}
          outputWidth={512}
        />
      )}

    </div>
  );
}

function InfoTab({
  room,
  roomId,
  isAdmin,
  myRole,
  members,
  editTitle,
  setEditTitle,
  editDescription,
  setEditDescription,
  editHashtags,
  hashtagInput,
  setHashtagInput,
  handleHashtagKeyDown,
  removeHashtag,
  editIsPublic,
  setEditIsPublic,
  editWelcomeMessage,
  setEditWelcomeMessage,
  editThreadAutoDeleteDays,
  setEditThreadAutoDeleteDays,
  isSaving,
  handleSaveInfo,
  isUploadingLogo,
  isUploadingCover,
  logoInputRef,
  coverInputRef,
  handleLogoUpload,
  handleCoverUpload,
  handleLeave,
}: {
  room: {
    title: string;
    description: string;
    memberCount: number;
    maxMembers: number;
    hashtags: string[];
    isPublic: boolean;
    logoImageUrl: string | null;
    coverImageUrl: string | null;
  };
  roomId: string;
  isAdmin: boolean;
  myRole: string | undefined;
  members: RoomMember[];
  editTitle: string;
  setEditTitle: (v: string) => void;
  editDescription: string;
  setEditDescription: (v: string) => void;
  editHashtags: string[];
  hashtagInput: string;
  setHashtagInput: (v: string) => void;
  handleHashtagKeyDown: (e: React.KeyboardEvent) => void;
  removeHashtag: (tag: string) => void;
  editIsPublic: boolean;
  setEditIsPublic: (v: boolean) => void;
  editWelcomeMessage: string;
  setEditWelcomeMessage: (v: string) => void;
  editThreadAutoDeleteDays: string;
  setEditThreadAutoDeleteDays: (v: string) => void;
  isSaving: boolean;
  handleSaveInfo: () => void;
  isUploadingLogo: boolean;
  isUploadingCover: boolean;
  logoInputRef: React.RefObject<HTMLInputElement | null>;
  coverInputRef: React.RefObject<HTMLInputElement | null>;
  handleLogoUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleCoverUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleLeave: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [transferTarget, setTransferTarget] = useState<string>('');
  const [isTransferring, setIsTransferring] = useState(false);
  const handleTransferOwnership = async () => {
    if (!transferTarget) return;
    const targetMember = members.find((m) => m.userId === transferTarget);
    if (!window.confirm(`${targetMember?.nickname || '선택한 멤버'}에게 방장을 위임하시겠습니까?`)) return;
    setIsTransferring(true);
    try {
      await transferOwnership(roomId, transferTarget);
      alert('방장이 위임되었습니다. 이제 방을 나가도 삭제되지 않습니다.');
      window.location.reload();
    } catch (err: any) {
      const msg = err?.response?.data?.error?.message || '방장 위임에 실패했습니다';
      alert(msg);
    } finally {
      setIsTransferring(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="space-y-4">
        <div>
          <h4 className="text-sm font-semibold">{room.title}</h4>
          {room.description && (
            <p className="text-xs text-dark-text-secondary mt-1">{room.description}</p>
          )}
        </div>
        {room.hashtags && room.hashtags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {room.hashtags.map((tag) => (
              <span key={tag} className="text-xs px-2 py-0.5 bg-dark-bg-tertiary rounded-full text-dark-text-secondary">
                #{tag}
              </span>
            ))}
          </div>
        )}
        <div className="flex items-center gap-4 text-xs text-dark-text-secondary">
          <span><Users size={12} className="inline mr-1" />{t('chat.maxMembersCurrent', { current: room.memberCount, max: room.maxMembers })}</span>
          <span>{room.isPublic ? t('chat.public') : t('chat.private')}</span>
        </div>
        {room.logoImageUrl && (
          <img src={room.logoImageUrl} alt="Logo" className="w-16 h-16 rounded-lg object-cover" />
        )}
        {room.coverImageUrl && (
          <img src={room.coverImageUrl} alt="Cover" className="w-full h-32 rounded-lg object-cover" />
        )}
        <button
          onClick={handleLeave}
          className="w-full flex items-center justify-center gap-2 py-2.5 bg-red-500/10 text-red-400 rounded-lg text-sm font-medium hover:bg-red-500/20 transition-colors"
        >
          <LogOut size={16} />
          {t('chat.leaveRoom')}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-xs text-dark-text-secondary mb-1">{t('chat.title')}</label>
        <input
          value={editTitle}
          onChange={(e) => setEditTitle(e.target.value)}
          className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-dark-text focus:outline-none focus:border-dark-text transition-colors"
        />
      </div>

      <div>
        <label className="block text-xs text-dark-text-secondary mb-1">{t('chat.description')}</label>
        <textarea
          value={editDescription}
          onChange={(e) => setEditDescription(e.target.value)}
          rows={3}
          className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-dark-text focus:outline-none focus:border-dark-text resize-none transition-colors"
        />
      </div>

      <div>
        <label className="block text-xs text-dark-text-secondary mb-1">{t('chat.hashtags')}</label>
        <div className="flex flex-wrap gap-1.5 mb-2">
          {editHashtags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 text-xs px-2 py-0.5 bg-dark-bg-tertiary rounded-full text-dark-text-secondary"
            >
              #{tag}
              <button onClick={() => removeHashtag(tag)} className="hover:text-dark-text">
                <X size={10} />
              </button>
            </span>
          ))}
        </div>
        <input
          value={hashtagInput}
          onChange={(e) => setHashtagInput(e.target.value)}
          onKeyDown={handleHashtagKeyDown}
          placeholder={t('chat.hashtagPlaceholder')}
          className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text transition-colors"
        />
      </div>

      <div className="flex gap-3">
        <div className="flex-1">
          <label className="block text-xs text-dark-text-secondary mb-1">{t('chat.logo')}</label>
          <button
            onClick={() => logoInputRef.current?.click()}
            disabled={isUploadingLogo}
            className="w-full py-2 text-xs bg-dark-bg-tertiary border border-dark-border rounded-lg text-dark-text-secondary hover:text-dark-text hover:border-dark-text transition-colors disabled:opacity-30"
          >
            {isUploadingLogo ? t('chat.uploading') : t('chat.logoUpload')}
          </button>
          <input ref={logoInputRef} type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
        </div>
        <div className="flex-1">
          <label className="block text-xs text-dark-text-secondary mb-1">{t('chat.cover')}</label>
          <button
            onClick={() => coverInputRef.current?.click()}
            disabled={isUploadingCover}
            className="w-full py-2 text-xs bg-dark-bg-tertiary border border-dark-border rounded-lg text-dark-text-secondary hover:text-dark-text hover:border-dark-text transition-colors disabled:opacity-30"
          >
            {isUploadingCover ? t('chat.uploading') : t('chat.coverUpload')}
          </button>
          <input ref={coverInputRef} type="file" accept="image/*" onChange={handleCoverUpload} className="hidden" />
        </div>
      </div>

      <div className="flex items-center justify-between">
        <span className="text-sm text-dark-text-secondary">{t('chat.publicToggle')}</span>
        <button
          onClick={() => setEditIsPublic(!editIsPublic)}
          className={`relative w-10 h-5 rounded-full transition-colors ${
            editIsPublic ? 'bg-green-500' : 'bg-dark-bg-tertiary'
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
              editIsPublic ? 'translate-x-5' : ''
            }`}
          />
        </button>
      </div>

      {/* Welcome message */}
      <div>
        <label className="block text-xs text-dark-text-secondary mb-1">{t('chat.welcomeMessage')}</label>
        <textarea
          value={editWelcomeMessage}
          onChange={(e) => setEditWelcomeMessage(e.target.value)}
          rows={2}
          placeholder={t('chat.welcomeMessagePlaceholder')}
          className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text resize-none transition-colors"
        />
        <span className="text-[10px] text-dark-text-tertiary mt-0.5 block">{t('chat.welcomeMessageHint')}</span>
      </div>

      {/* Thread auto-delete days */}
      <div>
        <label className="block text-xs text-dark-text-secondary mb-1">{t('chat.sessionAutoDelete')}</label>
        <input
          type="number"
          min="1"
          max="365"
          value={editThreadAutoDeleteDays}
          onChange={(e) => setEditThreadAutoDeleteDays(e.target.value)}
          placeholder={t('chat.sessionAutoDeletePlaceholder')}
          className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text transition-colors"
        />
        <span className="text-[10px] text-dark-text-tertiary mt-0.5 block">{t('chat.sessionAutoDeleteHint')}</span>
      </div>

      <button
        onClick={handleSaveInfo}
        disabled={isSaving}
        className="w-full py-2.5 bg-white text-black rounded-lg text-sm font-medium hover:bg-gray-200 transition-colors disabled:opacity-50"
      >
        {isSaving ? t('chat.saving') : t('common.save')}
      </button>

      {/* Owner transfer */}
      {myRole === 'owner' && (
        <div className="border border-dark-border rounded-lg p-3 space-y-2">
          <h4 className="text-xs font-semibold text-dark-text-secondary">{t('chat.transferOwnership')}</h4>
          <p className="text-[10px] text-dark-text-tertiary">{t('chat.transferOwnershipHint')}</p>
          <select
            value={transferTarget}
            onChange={(e) => setTransferTarget(e.target.value)}
            className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-dark-text focus:outline-none focus:border-dark-text transition-colors"
          >
            <option value="">{t('chat.selectMember')}</option>
            {members.filter((m) => m.role !== 'owner').map((m) => (
              <option key={m.userId} value={m.userId}>{m.nickname} ({roleLabel(m.role)})</option>
            ))}
          </select>
          <button
            onClick={handleTransferOwnership}
            disabled={!transferTarget || isTransferring}
            className="w-full py-2 bg-yellow-500/20 text-yellow-400 rounded-lg text-xs font-medium hover:bg-yellow-500/30 transition-colors disabled:opacity-30"
          >
            {isTransferring ? t('chat.transferring') : t('chat.transferOwnership')}
          </button>
        </div>
      )}

      <button
        onClick={handleLeave}
        className="w-full flex items-center justify-center gap-2 py-2.5 bg-red-500/10 text-red-400 rounded-lg text-sm font-medium hover:bg-red-500/20 transition-colors"
      >
        <LogOut size={16} />
        {myRole === 'owner' ? t('chat.deleteAndLeave') : t('chat.leaveRoom')}
      </button>
    </div>
  );
}

function MembersTab({
  roomId,
  members,
  isLoadingMembers,
  isAdmin,
  myRole,
  roles,
  myUserId,
  canManageMember,
  handleToggleRole,
  handleToggleMute,
  handleKick,
  handleToggleBan,
}: {
  roomId: string;
  members: RoomMember[];
  isLoadingMembers: boolean;
  isAdmin: boolean;
  myRole: string | undefined;
  roles: Role[];
  myUserId: string | undefined;
  canManageMember: (m: RoomMember) => boolean;
  handleToggleRole: (userId: string, currentRole: string) => void;
  handleToggleMute: (userId: string, isMuted: boolean) => void;
  handleKick: (userId: string) => void;
  handleToggleBan: (userId: string, isBanned: boolean) => void;
}) {
  const { t } = useTranslation();
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [assigningRole, setAssigningRole] = useState(false);
  const [nicknameHistory, setNicknameHistory] = useState<{ id: string; newName: string; changedAt: Date }[]>([]);
  const [nicknameHistoryLoading, setNicknameHistoryLoading] = useState(false);
  const [settingsMemberSearch, setSettingsMemberSearch] = useState('');
  const assignRole = useRoleStore((s: RoleState) => s.assignRole);
  const removeRole = useRoleStore((s: RoleState) => s.removeRole);
  const fetchMembers = useRoomStore((s: RoomState) => s.fetchMembers);

  const handleAssignRole = async (userId: string, roleId: string) => {
    setAssigningRole(true);
    try {
      await assignRole(roomId, roleId, userId);
      await fetchMembers(roomId);
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || t('chat.roleAssignFailed');
      alert(msg);
    } finally {
      setAssigningRole(false);
    }
  };

  const handleRemoveRole = async (userId: string) => {
    setAssigningRole(true);
    try {
      await removeRole(roomId, userId);
      await fetchMembers(roomId);
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || t('chat.roleRemoveFailed');
      alert(msg);
    } finally {
      setAssigningRole(false);
    }
  };

  if (isLoadingMembers) {
    return (
      <div className="flex items-center justify-center py-8">
        <div className="animate-spin w-5 h-5 border-2 border-white border-t-transparent rounded-full" />
      </div>
    );
  }

  const customRoles = roles.filter((r) => !r.isDefault);

  const filteredSettingsMembers = settingsMemberSearch
    ? members.filter((m) => m.nickname.toLowerCase().includes(settingsMemberSearch.toLowerCase()))
    : members;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 mb-2">
        <Users size={16} className="text-dark-text-secondary" />
        <span className="text-sm text-dark-text-secondary">{t('chat.memberCountLabel', { count: members.length })}</span>
      </div>
      {/* Search */}
      <div className="relative mb-2">
        <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-dark-text-tertiary" />
        <input
          type="text"
          value={settingsMemberSearch}
          onChange={(e) => setSettingsMemberSearch(e.target.value)}
          placeholder="닉네임으로 검색..."
          className="w-full pl-8 pr-3 py-1.5 bg-dark-bg-tertiary border border-dark-border rounded-lg text-xs text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text/30 transition-colors"
        />
        {settingsMemberSearch && (
          <button onClick={() => setSettingsMemberSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-dark-text-tertiary hover:text-dark-text">
            <X size={12} />
          </button>
        )}
      </div>
      {filteredSettingsMembers.map((member) => {
        const isExpanded = expandedUserId === member.userId;
        const manageable = canManageMember(member);
        const isSelf = member.userId === myUserId;
        const memberCustomRole = customRoles.find((r) => r.id === (member as any).customRoleId);

        return (
          <div key={member.userId} className="bg-dark-bg-tertiary rounded-lg overflow-hidden">
            <div
              onClick={() => {
                const nextId = isExpanded ? null : member.userId;
                setExpandedUserId(nextId);
                // Load nickname history when expanding
                if (nextId) {
                  setNicknameHistoryLoading(true);
                  setNicknameHistory([]);
                  getNicknameHistory(member.userId)
                    .then((r) => setNicknameHistory(r.data.map((h: any) => ({ id: h.id, newName: h.newName, changedAt: h.changedAt }))))
                    .catch(() => {})
                    .finally(() => setNicknameHistoryLoading(false));
                }
              }}
              className="flex items-center justify-between px-3 py-2.5 cursor-pointer hover:bg-dark-bg-elevated/50 transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className="text-sm truncate">
                  {member.nickname || member.userId.slice(0, 8)}
                  {isSelf && <span className="text-dark-text-tertiary ml-1">(나)</span>}
                </span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded flex-shrink-0 ${
                  member.role === 'owner'
                    ? 'bg-yellow-500/20 text-yellow-400'
                    : member.role === 'admin'
                      ? 'bg-blue-500/20 text-blue-400'
                      : 'bg-dark-bg-elevated text-dark-text-tertiary'
                }`}>
                  {roleLabel(member.role)}
                </span>
                {memberCustomRole && (
                  <span
                    className="text-[10px] px-1.5 py-0.5 rounded flex-shrink-0"
                    style={{ backgroundColor: memberCustomRole.color + '20', color: memberCustomRole.color }}
                  >
                    {memberCustomRole.name}
                  </span>
                )}
                {member.isMuted && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded flex-shrink-0 bg-orange-500/20 text-orange-400 flex items-center gap-0.5">
                    <VolumeX size={10} />
                    뮤트
                  </span>
                )}
                {member.isBanned && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded flex-shrink-0 bg-red-500/20 text-red-400">
                    차단됨
                  </span>
                )}
              </div>
              <div className="flex-shrink-0 ml-2 text-dark-text-tertiary">
                {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </div>
            </div>

            {isExpanded && (
              <div className="px-3 pb-3 pt-1 border-t border-dark-border/50 space-y-2">
                {/* Nickname History - shown for all members */}
                <div className="space-y-1">
                  <span className="text-[10px] text-dark-text-tertiary flex items-center gap-1">
                    <Clock size={10} />
                    닉네임 변경 기록
                  </span>
                  {nicknameHistoryLoading ? (
                    <div className="text-[10px] text-dark-text-tertiary py-1">로딩 중...</div>
                  ) : nicknameHistory.length === 0 ? (
                    <div className="text-[10px] text-dark-text-tertiary py-1">변경 기록 없음</div>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {nicknameHistory.map((h) => (
                        <span key={h.id} className="text-[10px] px-2 py-1 rounded-full bg-dark-bg-elevated text-dark-text-secondary">
                          {h.newName}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {manageable && (
                <>
                {member.isBanned ? (
                  !isSelf && (
                    <button
                      onClick={() => handleToggleBan(member.userId, true)}
                      className="w-full text-xs px-3 py-2 rounded-lg text-green-400 bg-green-500/10 hover:bg-green-500/20 transition-colors text-left"
                    >
                      차단 해제
                    </button>
                  )
                ) : (
                  <>
                    {/* Role change (owner only, not self) */}
                    {myRole === 'owner' && !isSelf && (
                      <button
                        onClick={() => handleToggleRole(member.userId, member.role)}
                        className="w-full text-xs px-3 py-2 rounded-lg text-blue-400 bg-blue-500/10 hover:bg-blue-500/20 transition-colors text-left flex items-center gap-2"
                      >
                        <Crown size={12} />
                        {member.role === 'admin' ? '관리자 → 일반 멤버로 변경' : '관리자로 승격'}
                      </button>
                    )}

                    {/* Custom role assignment */}
                    {isAdmin && customRoles.length > 0 && (
                      <div className="space-y-1">
                        <span className="text-[10px] text-dark-text-tertiary px-1">커스텀 역할</span>
                        <div className="flex flex-wrap gap-1">
                          {memberCustomRole && (
                            <button
                              onClick={() => handleRemoveRole(member.userId)}
                              disabled={assigningRole}
                              className="text-[10px] px-2 py-1 rounded-full bg-dark-bg-elevated text-dark-text-secondary hover:text-dark-text transition-colors flex items-center gap-1 disabled:opacity-50"
                            >
                              <X size={10} />
                              역할 해제
                            </button>
                          )}
                          {customRoles.map((role) => {
                            const isCurrentRole = memberCustomRole?.id === role.id;
                            return (
                              <button
                                key={role.id}
                                onClick={() => !isCurrentRole && handleAssignRole(member.userId, role.id)}
                                disabled={assigningRole || isCurrentRole}
                                className={`text-[10px] px-2 py-1 rounded-full transition-colors flex items-center gap-1 disabled:opacity-50 ${
                                  isCurrentRole
                                    ? 'ring-1 ring-white/30'
                                    : 'hover:brightness-125'
                                }`}
                                style={{ backgroundColor: role.color + '20', color: role.color }}
                              >
                                {isCurrentRole && <Check size={10} />}
                                {role.name}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Mute (not self) */}
                    {!isSelf && (
                      <button
                        onClick={() => handleToggleMute(member.userId, member.isMuted)}
                        className={`w-full text-xs px-3 py-2 rounded-lg transition-colors text-left flex items-center gap-2 ${
                          member.isMuted
                            ? 'text-green-400 bg-green-500/10 hover:bg-green-500/20'
                            : 'text-orange-400 bg-orange-500/10 hover:bg-orange-500/20'
                        }`}
                      >
                        {member.isMuted ? <Volume2 size={12} /> : <VolumeX size={12} />}
                        {member.isMuted ? '뮤트 해제' : '24시간 뮤트'}
                      </button>
                    )}

                    {/* Kick (not self) */}
                    {!isSelf && (
                      <button
                        onClick={() => handleKick(member.userId)}
                        className="w-full text-xs px-3 py-2 rounded-lg text-red-400 bg-red-500/10 hover:bg-red-500/20 transition-colors text-left flex items-center gap-2"
                      >
                        <LogOut size={12} />
                        추방
                      </button>
                    )}

                    {/* Ban (not self) */}
                    {!isSelf && (
                      <button
                        onClick={() => handleToggleBan(member.userId, false)}
                        className="w-full text-xs px-3 py-2 rounded-lg text-red-400 bg-red-500/10 hover:bg-red-500/20 transition-colors text-left flex items-center gap-2"
                      >
                        <Shield size={12} />
                        차단 (재입장 불가)
                      </button>
                    )}

                    {isSelf && customRoles.length === 0 && (
                      <div className="text-xs text-dark-text-tertiary text-center py-1">
                        커스텀 역할이 없습니다. 역할 탭에서 만들어보세요.
                      </div>
                    )}
                  </>
                )}
                </>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function RolesTab({
  roomId,
  roles,
  members,
  isAdmin,
  myRole,
}: {
  roomId: string;
  roles: Role[];
  members: RoomMember[];
  isAdmin: boolean;
  myRole: string | undefined;
}) {
  const { t } = useTranslation();
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [expandedRoleId, setExpandedRoleId] = useState<string | null>(null);
  const [showMemberPicker, setShowMemberPicker] = useState<string | null>(null);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleColor, setNewRoleColor] = useState('#5865f2');
  const [newRolePermissions, setNewRolePermissions] = useState<Record<string, boolean>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [assigningMember, setAssigningMember] = useState(false);

  const createRole = useRoleStore((s: RoleState) => s.createRole);
  const updateRole = useRoleStore((s: RoleState) => s.updateRole);
  const deleteRole = useRoleStore((s: RoleState) => s.deleteRole);
  const fetchRoles = useRoleStore((s: RoleState) => s.fetchRoles);
  const assignRoleAction = useRoleStore((s: RoleState) => s.assignRole);
  const removeRoleAction = useRoleStore((s: RoleState) => s.removeRole);
  const fetchMembers = useRoomStore((s: RoomState) => s.fetchMembers);

  const permissionKeys = Object.values(PERMISSIONS);
  const colorPresets = ['#5865f2', '#57f287', '#fee75c', '#eb459e', '#ed4245', '#f47b67', '#e67e22', '#1abc9c', '#3498db', '#9b59b6'];

  const defaultRoles = roles.filter((r) => r.isDefault).sort((a, b) => a.position - b.position);
  const customRoles = roles.filter((r) => !r.isDefault).sort((a, b) => a.position - b.position);

  const handleCreate = async () => {
    if (!newRoleName.trim()) return;
    setIsSaving(true);
    try {
      await createRole(roomId, {
        name: newRoleName.trim(),
        color: newRoleColor,
        permissions: newRolePermissions,
      });
      setNewRoleName('');
      setNewRoleColor('#5865f2');
      setNewRolePermissions({});
      setShowCreateForm(false);
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || t('chat.roleCreateFailed');
      alert(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleEdit = (role: Role) => {
    setEditingRoleId(role.id);
    setNewRoleName(role.name);
    setNewRoleColor(role.color);
    setNewRolePermissions({ ...role.permissions });
    setShowCreateForm(false);
  };

  const handleUpdate = async () => {
    if (!editingRoleId || !newRoleName.trim()) return;
    setIsSaving(true);
    try {
      await updateRole(roomId, editingRoleId, {
        name: newRoleName.trim(),
        color: newRoleColor,
        permissions: newRolePermissions,
      });
      setEditingRoleId(null);
      setNewRoleName('');
      setNewRoleColor('#5865f2');
      setNewRolePermissions({});
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || t('chat.roleUpdateFailed');
      alert(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (roleId: string) => {
    if (!window.confirm(t('chat.confirmDeleteRole'))) return;
    try {
      await deleteRole(roomId, roleId);
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || t('chat.roleDeleteFailed');
      alert(msg);
    }
  };

  const cancelEdit = () => {
    setEditingRoleId(null);
    setShowCreateForm(false);
    setNewRoleName('');
    setNewRoleColor('#5865f2');
    setNewRolePermissions({});
  };

  const togglePermission = (key: string) => {
    setNewRolePermissions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleAssignMember = async (roleId: string, userId: string) => {
    setAssigningMember(true);
    try {
      await assignRoleAction(roomId, roleId, userId);
      await fetchMembers(roomId);
      await fetchRoles(roomId);
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || '멤버 추가에 실패했습니다';
      alert(msg);
    } finally {
      setAssigningMember(false);
      setShowMemberPicker(null);
    }
  };

  const handleRemoveMember = async (userId: string) => {
    setAssigningMember(true);
    try {
      await removeRoleAction(roomId, userId);
      await fetchMembers(roomId);
      await fetchRoles(roomId);
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || '멤버 제거에 실패했습니다';
      alert(msg);
    } finally {
      setAssigningMember(false);
    }
  };

  const isEditing = editingRoleId !== null || showCreateForm;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <Shield size={16} className="text-dark-text-secondary" />
          <span className="text-sm text-dark-text-secondary">역할 관리</span>
        </div>
        {isAdmin && !isEditing && (
          <button
            onClick={() => { setShowCreateForm(true); setEditingRoleId(null); }}
            className="flex items-center gap-1 text-xs px-2 py-1 rounded text-green-400 bg-green-500/10 hover:bg-green-500/20 transition-colors"
          >
            <Plus size={12} />
            역할 추가
          </button>
        )}
      </div>

      {/* Create / Edit Form */}
      {isEditing && (
        <div className="border border-dark-border rounded-xl p-3 space-y-3 bg-dark-bg-tertiary/50">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-dark-text-secondary">
              {editingRoleId ? t('chat.editRole') : t('chat.newRole')}
            </span>
            <button onClick={cancelEdit} className="p-0.5 hover:bg-dark-bg-elevated rounded">
              <X size={14} className="text-dark-text-tertiary" />
            </button>
          </div>

          <div>
            <label className="block text-[10px] text-dark-text-tertiary mb-1">이름</label>
            <input
              value={newRoleName}
              onChange={(e) => setNewRoleName(e.target.value)}
              placeholder={t('chat.roleNamePlaceholder')}
              className="w-full px-2.5 py-1.5 bg-dark-bg-tertiary border border-dark-border rounded-lg text-xs text-dark-text focus:outline-none focus:border-dark-text transition-colors"
            />
          </div>

          <div>
            <label className="block text-[10px] text-dark-text-tertiary mb-1">색상</label>
            <div className="flex items-center gap-1.5">
              {colorPresets.map((c) => (
                <button
                  key={c}
                  onClick={() => setNewRoleColor(c)}
                  className={`w-5 h-5 rounded-full transition-all ${
                    newRoleColor === c ? 'ring-2 ring-white ring-offset-1 ring-offset-dark-bg-tertiary scale-110' : 'hover:scale-110'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[10px] text-dark-text-tertiary mb-1.5">권한</label>
            <div className="space-y-1">
              {permissionKeys.map((key) => (
                <label
                  key={key}
                  className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-dark-bg-tertiary cursor-pointer transition-colors"
                >
                  <div
                    onClick={() => togglePermission(key)}
                    className={`w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 transition-colors cursor-pointer ${
                      newRolePermissions[key]
                        ? 'bg-[#5865f2] border-[#5865f2]'
                        : 'border-dark-border bg-dark-bg-tertiary'
                    }`}
                  >
                    {newRolePermissions[key] && <Check size={10} className="text-white" />}
                  </div>
                  <span className="text-xs text-dark-text-secondary">{PERMISSION_LABELS[key] || key}</span>
                </label>
              ))}
            </div>
          </div>

          <button
            onClick={editingRoleId ? handleUpdate : handleCreate}
            disabled={isSaving || !newRoleName.trim()}
            className="w-full py-2 bg-[#5865f2] text-white rounded-lg text-xs font-medium hover:bg-[#4752c4] transition-colors disabled:opacity-50"
          >
            {isSaving ? t('chat.saving') : editingRoleId ? t('common.edit') : t('common.create')}
          </button>
        </div>
      )}

      {/* Custom Roles */}
      {customRoles.length > 0 && (
        <div className="space-y-1.5">
          <span className="text-[10px] text-dark-text-tertiary px-1">커스텀 역할</span>
          {customRoles.map((role) => {
            const isRoleExpanded = expandedRoleId === role.id;
            const roleMembers = members.filter((m) => (m as any).customRoleId === role.id);
            const unassignedMembers = members.filter((m) => (m as any).customRoleId !== role.id);
            const isPickerOpen = showMemberPicker === role.id;

            return (
              <div key={role.id} className="bg-dark-bg-tertiary rounded-lg overflow-hidden">
                <div
                  className="flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-dark-bg-elevated/50 transition-colors"
                  onClick={() => setExpandedRoleId(isRoleExpanded ? null : role.id)}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: role.color }} />
                    <span className="text-sm truncate" style={{ color: role.color }}>{role.name}</span>
                    <span className="text-[10px] text-dark-text-tertiary">{roleMembers.length}명</span>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0 ml-2">
                    {isAdmin && (
                      <>
                        <button
                          onClick={(e) => { e.stopPropagation(); handleEdit(role); }}
                          className="p-1 rounded text-dark-text-tertiary hover:text-dark-text hover:bg-dark-bg-elevated transition-colors"
                        >
                          <Edit2 size={12} />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); handleDelete(role.id); }}
                          className="p-1 rounded text-dark-text-tertiary hover:text-red-400 hover:bg-red-500/10 transition-colors"
                        >
                          <Trash2 size={12} />
                        </button>
                      </>
                    )}
                    <div className="text-dark-text-tertiary">
                      {isRoleExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </div>
                  </div>
                </div>

                {isRoleExpanded && (
                  <div className="px-3 pb-3 pt-1 border-t border-dark-border/50 space-y-2">
                    {/* Members with this role */}
                    {roleMembers.length > 0 ? (
                      <div className="space-y-1">
                        {roleMembers.map((m) => (
                          <div key={m.userId} className="flex items-center justify-between px-2 py-1.5 bg-dark-bg-elevated rounded-lg">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-xs truncate">{m.nickname || m.userId.slice(0, 8)}</span>
                              <span className={`text-[9px] px-1 py-0.5 rounded ${
                                m.role === 'owner' ? 'bg-yellow-500/20 text-yellow-400'
                                  : m.role === 'admin' ? 'bg-blue-500/20 text-blue-400'
                                    : 'bg-dark-bg-tertiary text-dark-text-tertiary'
                              }`}>{roleLabel(m.role)}</span>
                            </div>
                            {isAdmin && (
                              <button
                                onClick={() => handleRemoveMember(m.userId)}
                                disabled={assigningMember}
                                className="p-1 rounded text-dark-text-tertiary hover:text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-50"
                              >
                                <X size={12} />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[10px] text-dark-text-tertiary text-center py-2">
                        이 역할에 멤버가 없습니다
                      </div>
                    )}

                    {/* Add member button / picker */}
                    {isAdmin && (
                      <>
                        {isPickerOpen ? (
                          <div className="border border-dark-border rounded-lg overflow-hidden">
                            <div className="flex items-center justify-between px-2 py-1.5 bg-dark-bg-tertiary border-b border-dark-border">
                              <span className="text-[10px] text-dark-text-secondary">멤버 선택</span>
                              <button onClick={() => setShowMemberPicker(null)} className="p-0.5 hover:bg-dark-bg-elevated rounded">
                                <X size={12} className="text-dark-text-tertiary" />
                              </button>
                            </div>
                            <div className="max-h-32 overflow-y-auto">
                              {unassignedMembers.length === 0 ? (
                                <div className="text-[10px] text-dark-text-tertiary text-center py-3">
                                  추가할 수 있는 멤버가 없습니다
                                </div>
                              ) : (
                                unassignedMembers.map((m) => (
                                  <button
                                    key={m.userId}
                                    onClick={() => handleAssignMember(role.id, m.userId)}
                                    disabled={assigningMember}
                                    className="w-full flex items-center gap-2 px-2 py-1.5 text-left hover:bg-dark-bg-tertiary transition-colors disabled:opacity-50"
                                  >
                                    <span className="text-xs truncate">{m.nickname || m.userId.slice(0, 8)}</span>
                                    <span className={`text-[9px] px-1 py-0.5 rounded ${
                                      m.role === 'owner' ? 'bg-yellow-500/20 text-yellow-400'
                                        : m.role === 'admin' ? 'bg-blue-500/20 text-blue-400'
                                          : 'bg-dark-bg-elevated text-dark-text-tertiary'
                                    }`}>{roleLabel(m.role)}</span>
                                  </button>
                                ))
                              )}
                            </div>
                          </div>
                        ) : (
                          <button
                            onClick={() => setShowMemberPicker(role.id)}
                            className="w-full flex items-center justify-center gap-1 text-[10px] px-2 py-1.5 rounded-lg text-dark-text-secondary bg-dark-bg-elevated hover:text-dark-text hover:bg-dark-bg-elevated/80 transition-colors"
                          >
                            <Plus size={10} />
                            멤버 추가
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Default Roles (read-only) */}
      {defaultRoles.length > 0 && (
        <div className="space-y-1.5">
          <span className="text-[10px] text-dark-text-tertiary px-1">기본 역할</span>
          {defaultRoles.map((role) => (
            <div
              key={role.id}
              className="px-3 py-2 bg-dark-bg-tertiary rounded-lg"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: role.color }} />
                  <span className="text-sm" style={{ color: role.color }}>{role.name}</span>
                </div>
                <span className="text-[10px] text-dark-text-tertiary">기본</span>
              </div>
              <div className="flex flex-wrap gap-1 mt-1.5">
                {permissionKeys.filter((k) => role.permissions[k]).map((k) => (
                  <span key={k} className="text-[9px] px-1.5 py-0.5 rounded bg-dark-bg-elevated text-dark-text-tertiary">
                    {PERMISSION_LABELS[k] || k}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {roles.length === 0 && !isEditing && (
        <div className="text-center py-6 text-dark-text-tertiary text-sm">
          역할이 없습니다
        </div>
      )}
    </div>
  );
}

function MediaTab({ roomId }: { roomId: string }) {
  const { t } = useTranslation();
  const user = useAuthStore((s) => s.user);
  const [mediaItems, setMediaItems] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'image' | 'video' | 'file'>('all');
  const [showMyFiles, setShowMyFiles] = useState(false);
  const [myFiles, setMyFiles] = useState<any[]>([]);
  const [myFilesLoading, setMyFilesLoading] = useState(false);

  useEffect(() => {
    setIsLoading(true);
    const params = filter === 'all' ? {} : { type: filter as any };
    getRoomMedia(roomId, params)
      .then((res: any) => setMediaItems(res.data ?? []))
      .catch(() => setMediaItems([]))
      .finally(() => setIsLoading(false));
  }, [roomId, filter]);

  useEffect(() => {
    if (!showMyFiles || !user?.id) return;
    setMyFilesLoading(true);
    getUserFilesInRoom(roomId, user.id)
      .then((res: any) => setMyFiles(res.data?.files ?? []))
      .catch(() => setMyFiles([]))
      .finally(() => setMyFilesLoading(false));
  }, [showMyFiles, roomId, user?.id]);

  const filters: { key: typeof filter; label: string }[] = [
    { key: 'all', label: t('chat.mediaAll') },
    { key: 'image', label: t('chat.mediaImages') },
    { key: 'video', label: t('chat.mediaFiles') },
    { key: 'file', label: t('chat.file') },
  ];

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 mb-3">
        <Image size={16} className="text-dark-text-secondary" />
        <span className="text-sm text-dark-text-secondary">미디어 갤러리</span>
      </div>

      <div className="flex gap-1.5 flex-wrap">
        {filters.map((f) => (
          <button
            key={f.key}
            onClick={() => { setFilter(f.key); setShowMyFiles(false); }}
            className={`text-xs px-2.5 py-1 rounded-full transition-colors ${
              filter === f.key && !showMyFiles
                ? 'bg-white text-black'
                : 'bg-dark-bg-tertiary text-dark-text-secondary hover:text-dark-text'
            }`}
          >
            {f.label}
          </button>
        ))}
        <button
          onClick={() => setShowMyFiles(!showMyFiles)}
          className={`text-xs px-2.5 py-1 rounded-full transition-colors ${
            showMyFiles
              ? 'bg-yellow-500 text-black'
              : 'bg-dark-bg-tertiary text-dark-text-secondary hover:text-dark-text'
          }`}
        >
          내 파일
        </button>
      </div>

      {/* My Files view */}
      {showMyFiles ? (
        myFilesLoading ? (
          <div className="flex items-center justify-center py-8">
            <div className="animate-spin w-5 h-5 border-2 border-white border-t-transparent rounded-full" />
          </div>
        ) : myFiles.length === 0 ? (
          <div className="text-center py-8 text-dark-text-tertiary text-sm">
            내가 올린 파일이 없습니다
          </div>
        ) : (
          <div className="space-y-1">
            {myFiles.map((file: any) => {
              const meta = file.metadata as any;
              const url = meta?.imageUrl || meta?.videoUrl || meta?.fileUrl;
              return (
                <a
                  key={file.id}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2.5 px-3 py-2 bg-dark-bg-tertiary rounded-lg hover:bg-dark-bg-secondary transition-colors"
                >
                  {file.type === 'image' ? (
                    <img src={url} alt="" className="w-10 h-10 rounded object-cover flex-shrink-0" />
                  ) : (
                    <div className="w-10 h-10 rounded bg-dark-bg-elevated flex items-center justify-center flex-shrink-0">
                      <FileText size={16} className="text-dark-text-tertiary" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <span className="text-xs truncate block">{meta?.fileName || file.content || file.type}</span>
                    <span className="text-[10px] text-dark-text-tertiary">
                      {new Date(file.createdAt).toLocaleDateString('ko-KR')}
                      {meta?.fileSize ? ` · ${formatFileSize(meta.fileSize)}` : ''}
                    </span>
                  </div>
                </a>
              );
            })}
          </div>
        )
      ) : isLoading ? (
        <div className="flex items-center justify-center py-8">
          <div className="animate-spin w-5 h-5 border-2 border-white border-t-transparent rounded-full" />
        </div>
      ) : mediaItems.length === 0 ? (
        <div className="text-center py-8 text-dark-text-tertiary text-sm">
          미디어가 없습니다
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-1.5">
          {mediaItems.map((item: any) => {
            const meta = item.metadata as any;
            const type = item.type;
            const url = meta?.imageUrl || meta?.videoUrl || meta?.fileUrl;

            if (type === 'image') {
              return (
                <a
                  key={item.id}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="aspect-square rounded-lg overflow-hidden bg-dark-bg-tertiary hover:opacity-80 transition-opacity"
                >
                  <img src={url} alt="" className="w-full h-full object-cover" />
                </a>
              );
            }
            if (type === 'video') {
              return (
                <a
                  key={item.id}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="aspect-square rounded-lg overflow-hidden bg-dark-bg-tertiary flex items-center justify-center hover:opacity-80 transition-opacity relative"
                >
                  <video src={url} className="w-full h-full object-cover" />
                  <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                    <span className="text-white text-2xl">▶</span>
                  </div>
                </a>
              );
            }
            return (
              <a
                key={item.id}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="aspect-square rounded-lg overflow-hidden bg-dark-bg-tertiary flex flex-col items-center justify-center p-2 hover:opacity-80 transition-opacity"
              >
                <FileText size={24} className="text-dark-text-tertiary mb-1" />
                <span className="text-[10px] text-dark-text-secondary truncate w-full text-center">
                  {meta?.fileName || item.content}
                </span>
                {meta?.fileSize && (
                  <span className="text-[9px] text-dark-text-tertiary">
                    {formatFileSize(meta.fileSize)}
                  </span>
                )}
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ManageTab({
  roomId,
  isOwner,
  editMemberApproval,
  setEditMemberApproval,
  editMaxMembers,
  setEditMaxMembers,
  currentMemberCount,
  onSave,
  isSaving,
}: {
  roomId: string;
  isOwner: boolean;
  editMemberApproval: boolean;
  setEditMemberApproval: (v: boolean) => void;
  editMaxMembers: number;
  setEditMaxMembers: (v: number) => void;
  currentMemberCount: number;
  onSave: () => void;
  isSaving: boolean;
}) {
  const { t } = useTranslation();
  const [showCustomInput, setShowCustomInput] = useState(false);
  const [customValue, setCustomValue] = useState('');

  const MAX_MEMBERS_PRESETS = [
    { label: '10', value: 10 },
    { label: '20', value: 20 },
    { label: '50', value: 50 },
    { label: '100', value: 100 },
    { label: '200', value: 200 },
    { label: '500', value: 500 },
    { label: '1000', value: 1000 },
  ];

  const isPresetValue = MAX_MEMBERS_PRESETS.some((p) => p.value === editMaxMembers);

  if (!isOwner) {
    return (
      <div className="text-center py-8 text-dark-text-tertiary text-sm">
        {t('chat.tabManage')}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h4 className="text-sm font-semibold text-dark-text">{t('chat.tabManage')}</h4>

      {/* Member approval */}
      <div className="flex items-center justify-between">
        <div>
          <span className="text-sm text-dark-text-secondary">{t('chat.memberApproval')}</span>
          <span className="text-[10px] text-dark-text-tertiary block mt-0.5">{t('chat.memberApprovalHint')}</span>
        </div>
        <button
          onClick={() => setEditMemberApproval(!editMemberApproval)}
          className={`relative w-10 h-5 rounded-full transition-colors ${
            editMemberApproval ? 'bg-green-500' : 'bg-dark-bg-tertiary'
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
              editMemberApproval ? 'translate-x-5' : ''
            }`}
          />
        </button>
      </div>

      {/* Max members */}
      <div className="space-y-2">
        <div>
          <span className="text-sm text-dark-text-secondary">{t('chat.maxMembers')}</span>
          <span className="text-[10px] text-dark-text-tertiary block mt-0.5">{t('chat.maxMembersHint')}</span>
          <span className="text-[10px] text-dark-text-tertiary block mt-0.5">
            {t('chat.maxMembersCurrent', { current: currentMemberCount, max: editMaxMembers })}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {MAX_MEMBERS_PRESETS.map((preset) => (
            <button
              key={preset.value}
              onClick={() => {
                if (preset.value < currentMemberCount) {
                  alert(`현재 멤버 수(${currentMemberCount}명)보다 작은 값으로 설정할 수 없습니다.`);
                  return;
                }
                setEditMaxMembers(preset.value);
                setShowCustomInput(false);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                editMaxMembers === preset.value && !showCustomInput
                  ? 'bg-white text-black'
                  : 'bg-dark-bg-tertiary text-dark-text-secondary hover:bg-dark-bg-elevated'
              }`}
            >
              {preset.label}
            </button>
          ))}
          <button
            onClick={() => {
              setShowCustomInput(true);
              setCustomValue(isPresetValue ? '' : editMaxMembers.toString());
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              showCustomInput || (!isPresetValue)
                ? 'bg-white text-black'
                : 'bg-dark-bg-tertiary text-dark-text-secondary hover:bg-dark-bg-elevated'
            }`}
          >
            {t('chat.maxMembersCustom')}
          </button>
        </div>
        {(showCustomInput || !isPresetValue) && (
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={Math.max(2, currentMemberCount)}
              max={10000}
              value={showCustomInput ? customValue : editMaxMembers}
              onChange={(e) => {
                const val = e.target.value;
                if (showCustomInput) {
                  setCustomValue(val);
                }
                const num = parseInt(val, 10);
                if (!isNaN(num) && num >= 2 && num <= 10000) {
                  setEditMaxMembers(num);
                }
              }}
              onBlur={() => {
                if (showCustomInput && customValue) {
                  const num = parseInt(customValue, 10);
                  if (!isNaN(num) && num >= 2 && num <= 10000) {
                    if (num < currentMemberCount) {
                      alert(`현재 멤버 수(${currentMemberCount}명)보다 작은 값으로 설정할 수 없습니다.`);
                      setCustomValue(currentMemberCount.toString());
                      setEditMaxMembers(currentMemberCount);
                    } else {
                      setEditMaxMembers(num);
                    }
                  }
                }
              }}
              placeholder={`${Math.max(2, currentMemberCount)} ~ 10000`}
              className="flex-1 px-3 py-1.5 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-dark-text focus:outline-none focus:border-dark-text-secondary transition-colors"
            />
            <span className="text-xs text-dark-text-tertiary">
              (min: {Math.max(2, currentMemberCount)})
            </span>
          </div>
        )}
      </div>

      <button
        onClick={onSave}
        disabled={isSaving}
        className="w-full py-2.5 bg-white text-black rounded-lg text-sm font-medium hover:bg-gray-200 transition-colors disabled:opacity-50"
      >
        {isSaving ? t('chat.saving') : t('common.save')}
      </button>
    </div>
  );
}

function ThemeTab({
  editChatTheme,
  setEditChatTheme,
  editChatBgColor,
  setEditChatBgColor,
  editChatMsgBoxColor,
  setEditChatMsgBoxColor,
  editChatTextColor,
  setEditChatTextColor,
  editChatNicknameColor,
  setEditChatNicknameColor,
  editChatTimestampColor,
  setEditChatTimestampColor,
  editChatDateDividerColor,
  setEditChatDateDividerColor,
  editChatSystemMsgColor,
  setEditChatSystemMsgColor,
  editCategoryActiveColor,
  setEditCategoryActiveColor,
  editCategoryActiveTextColor,
  setEditCategoryActiveTextColor,
  editCategoryInactiveColor,
  setEditCategoryInactiveColor,
  editCategoryInactiveTextColor,
  setEditCategoryInactiveTextColor,
  onSave,
  isSaving,
}: {
  editChatTheme: string;
  setEditChatTheme: (v: string) => void;
  editChatBgColor: string;
  setEditChatBgColor: (v: string) => void;
  editChatMsgBoxColor: string;
  setEditChatMsgBoxColor: (v: string) => void;
  editChatTextColor: string;
  setEditChatTextColor: (v: string) => void;
  editChatNicknameColor: string;
  setEditChatNicknameColor: (v: string) => void;
  editChatTimestampColor: string;
  setEditChatTimestampColor: (v: string) => void;
  editChatDateDividerColor: string;
  setEditChatDateDividerColor: (v: string) => void;
  editChatSystemMsgColor: string;
  setEditChatSystemMsgColor: (v: string) => void;
  editCategoryActiveColor: string;
  setEditCategoryActiveColor: (v: string) => void;
  editCategoryActiveTextColor: string;
  setEditCategoryActiveTextColor: (v: string) => void;
  editCategoryInactiveColor: string;
  setEditCategoryInactiveColor: (v: string) => void;
  editCategoryInactiveTextColor: string;
  setEditCategoryInactiveTextColor: (v: string) => void;
  onSave: () => void;
  isSaving: boolean;
}) {
  // Room theme enabled = chatTheme is not 'default' (default means disabled/user theme)
  const isRoomThemeEnabled = editChatTheme !== 'default' && editChatTheme !== '';
  const [showCustomColors, setShowCustomColors] = useState(false);

  // Helper: apply a THEME_PRESET's colors to the edit fields
  const applyPresetToFields = (presetId: string) => {
    const preset = getThemeById(presetId);
    if (!preset) return;
    setEditChatTheme(presetId);
    setEditChatBgColor(preset.colors.bg);
    setEditChatMsgBoxColor(preset.colors.bubbleOther);
    setEditChatTextColor(preset.colors.text);
    setEditChatNicknameColor(preset.colors.textSecondary);
    setEditChatTimestampColor(preset.colors.textTertiary);
    setEditChatDateDividerColor(preset.colors.textTertiary);
    setEditChatSystemMsgColor(preset.colors.textTertiary);
    setEditCategoryActiveColor(preset.colors.categoryActiveColor);
    setEditCategoryActiveTextColor(preset.colors.categoryActiveTextColor);
    setEditCategoryInactiveColor(preset.colors.categoryInactiveColor);
    setEditCategoryInactiveTextColor(preset.colors.categoryInactiveTextColor);
  };

  // Helper: toggle room theme on/off
  const handleToggleRoomTheme = () => {
    if (isRoomThemeEnabled) {
      // Disable: reset to default (no room theme)
      setEditChatTheme('default');
      setEditChatBgColor('#000000');
      setEditChatMsgBoxColor('');
      setEditChatTextColor('');
      setEditChatNicknameColor('');
      setEditChatTimestampColor('');
      setEditChatDateDividerColor('');
      setEditChatSystemMsgColor('');
    } else {
      // Enable: apply dark theme as default starting point
      applyPresetToFields('dark');
    }
  };

  // Get effective colors for preview (resolve from preset or custom values)
  const previewBg = editChatBgColor || '#000000';
  const previewMsgBox = editChatMsgBoxColor || '#2a2a2e';
  const previewText = editChatTextColor || '#ffffff';
  const previewNickname = editChatNicknameColor || '#9ca3af';
  const previewTimestamp = editChatTimestampColor || '#6b7280';
  const previewDateDivider = editChatDateDividerColor || '#4b5563';
  const previewSystemMsg = editChatSystemMsgColor || '#6b7280';

  return (
    <div className="space-y-4">
      <h4 className="text-sm font-semibold text-[var(--color-text)]">내 채팅 테마</h4>

      {/* Toggle: Enable/Disable room theme */}
      <div className="flex items-center justify-between p-3 rounded-lg bg-[var(--color-bg-tertiary)] border border-[var(--color-border)]">
        <div>
          <p className="text-sm font-medium text-[var(--color-text)]">내 테마 사용</p>
          <p className="text-[11px] text-[var(--color-text-tertiary)] mt-0.5">
            {isRoomThemeEnabled ? '개인 테마가 활성화되어 있습니다. 나에게만 적용됩니다.' : '비활성화 시 기본 테마가 사용됩니다.'}
          </p>
        </div>
        <button
          onClick={handleToggleRoomTheme}
          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
            isRoomThemeEnabled ? 'bg-[var(--color-text)]' : 'bg-[var(--color-border)]'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
              isRoomThemeEnabled ? 'translate-x-6 bg-[var(--color-bg)]' : 'translate-x-1 bg-[var(--color-text-tertiary)]'
            }`}
          />
        </button>
      </div>

      {isRoomThemeEnabled && (
        <>
          {/* Preset theme grid using THEME_PRESETS from shared */}
          <div>
            <label className="block text-xs text-[var(--color-text-secondary)] mb-2">프리셋 테마</label>
            <div className="grid grid-cols-2 gap-2">
              {THEME_PRESETS.map((preset) => {
                const isSelected = editChatTheme === preset.id;
                return (
                  <button
                    key={preset.id}
                    onClick={() => applyPresetToFields(preset.id)}
                    className={`flex items-center gap-3 p-2.5 rounded-xl border transition-all ${
                      isSelected
                        ? 'border-[var(--color-text)] ring-1 ring-[var(--color-text)]/30'
                        : 'border-[var(--color-border)] hover:border-[var(--color-text-tertiary)]'
                    }`}
                  >
                    {/* Color swatch preview */}
                    <div
                      className="w-10 h-10 rounded-lg border border-[var(--color-border-secondary)] flex-shrink-0 overflow-hidden relative"
                      style={{ backgroundColor: preset.colors.bg }}
                    >
                      {/* Mini chat bubble preview */}
                      <div
                        className="absolute bottom-1 left-1 w-5 h-2 rounded-sm"
                        style={{ backgroundColor: preset.colors.bubbleOther }}
                      />
                      <div
                        className="absolute top-1 right-1 w-4 h-2 rounded-sm"
                        style={{ backgroundColor: preset.colors.bubbleMine }}
                      />
                    </div>
                    <div className="flex-1 min-w-0 text-left">
                      <p className={`text-xs font-medium truncate ${isSelected ? 'text-[var(--color-text)]' : 'text-[var(--color-text-secondary)]'}`}>
                        {preset.nameKo}
                      </p>
                      <p className="text-[10px] text-[var(--color-text-tertiary)] truncate">{preset.name}</p>
                    </div>
                    {isSelected && (
                      <div className="w-4 h-4 rounded-full bg-[var(--color-text)] flex items-center justify-center flex-shrink-0">
                        <Check size={10} className="text-[var(--color-bg)]" />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom color editing toggle */}
          <button
            onClick={() => setShowCustomColors(!showCustomColors)}
            className="flex items-center gap-2 text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-text)] transition-colors w-full py-2"
          >
            {showCustomColors ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            <span>커스텀 색상 편집</span>
            {editChatTheme === 'custom' && (
              <span className="text-[10px] px-1.5 py-0.5 bg-[var(--color-bg-tertiary)] rounded-full text-[var(--color-text-tertiary)]">커스텀 적용중</span>
            )}
          </button>

          {showCustomColors && (
            <div className="space-y-3 pl-1">
              {/* Background color */}
              <div>
                <label className="block text-[11px] text-[var(--color-text-tertiary)] mb-1">배경색</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={editChatBgColor || '#000000'}
                    onChange={(e) => { setEditChatBgColor(e.target.value); setEditChatTheme('custom'); }}
                    className="w-8 h-8 rounded-md border border-[var(--color-border)] cursor-pointer bg-transparent"
                  />
                  <input
                    type="text"
                    value={editChatBgColor}
                    onChange={(e) => {
                      if (/^#[0-9a-fA-F]{0,6}$/.test(e.target.value)) {
                        setEditChatBgColor(e.target.value);
                        setEditChatTheme('custom');
                      }
                    }}
                    className="flex-1 px-2.5 py-1.5 bg-[var(--color-bg-tertiary)] border border-[var(--color-border)] rounded-lg text-xs text-[var(--color-text)] focus:outline-none focus:border-[var(--color-text)] transition-colors"
                    placeholder="#000000"
                  />
                </div>
              </div>

              {/* Message box color */}
              <div>
                <label className="block text-[11px] text-[var(--color-text-tertiary)] mb-1">메시지 박스 색상</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={editChatMsgBoxColor || '#2a2a2e'}
                    onChange={(e) => { setEditChatMsgBoxColor(e.target.value); setEditChatTheme('custom'); }}
                    className="w-8 h-8 rounded-md border border-[var(--color-border)] cursor-pointer bg-transparent"
                  />
                  <input
                    type="text"
                    value={editChatMsgBoxColor}
                    onChange={(e) => {
                      if (/^#[0-9a-fA-F]{0,6}$/.test(e.target.value) || e.target.value === '') {
                        setEditChatMsgBoxColor(e.target.value);
                        setEditChatTheme('custom');
                      }
                    }}
                    className="flex-1 px-2.5 py-1.5 bg-[var(--color-bg-tertiary)] border border-[var(--color-border)] rounded-lg text-xs text-[var(--color-text)] focus:outline-none focus:border-[var(--color-text)] transition-colors"
                    placeholder="기본값 사용"
                  />
                </div>
              </div>

              {/* Text color */}
              <div>
                <label className="block text-[11px] text-[var(--color-text-tertiary)] mb-1">채팅 텍스트 색상</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={editChatTextColor || '#ffffff'}
                    onChange={(e) => { setEditChatTextColor(e.target.value); setEditChatTheme('custom'); }}
                    className="w-8 h-8 rounded-md border border-[var(--color-border)] cursor-pointer bg-transparent"
                  />
                  <input
                    type="text"
                    value={editChatTextColor}
                    onChange={(e) => {
                      if (/^#[0-9a-fA-F]{0,6}$/.test(e.target.value) || e.target.value === '') {
                        setEditChatTextColor(e.target.value);
                        setEditChatTheme('custom');
                      }
                    }}
                    className="flex-1 px-2.5 py-1.5 bg-[var(--color-bg-tertiary)] border border-[var(--color-border)] rounded-lg text-xs text-[var(--color-text)] focus:outline-none focus:border-[var(--color-text)] transition-colors"
                    placeholder="기본값 사용"
                  />
                </div>
              </div>

              {/* Nickname color */}
              <div>
                <label className="block text-[11px] text-[var(--color-text-tertiary)] mb-1">닉네임 표기 색상</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={editChatNicknameColor || '#9ca3af'}
                    onChange={(e) => { setEditChatNicknameColor(e.target.value); setEditChatTheme('custom'); }}
                    className="w-8 h-8 rounded-md border border-[var(--color-border)] cursor-pointer bg-transparent"
                  />
                  <input
                    type="text"
                    value={editChatNicknameColor}
                    onChange={(e) => {
                      if (/^#[0-9a-fA-F]{0,6}$/.test(e.target.value) || e.target.value === '') {
                        setEditChatNicknameColor(e.target.value);
                        setEditChatTheme('custom');
                      }
                    }}
                    className="flex-1 px-2.5 py-1.5 bg-[var(--color-bg-tertiary)] border border-[var(--color-border)] rounded-lg text-xs text-[var(--color-text)] focus:outline-none focus:border-[var(--color-text)] transition-colors"
                    placeholder="기본값 사용"
                  />
                </div>
              </div>

              {/* Timestamp color */}
              <div>
                <label className="block text-[11px] text-[var(--color-text-tertiary)] mb-1">시간 표기 색상</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={editChatTimestampColor || '#6b7280'}
                    onChange={(e) => { setEditChatTimestampColor(e.target.value); setEditChatTheme('custom'); }}
                    className="w-8 h-8 rounded-md border border-[var(--color-border)] cursor-pointer bg-transparent"
                  />
                  <input
                    type="text"
                    value={editChatTimestampColor}
                    onChange={(e) => {
                      if (/^#[0-9a-fA-F]{0,6}$/.test(e.target.value) || e.target.value === '') {
                        setEditChatTimestampColor(e.target.value);
                        setEditChatTheme('custom');
                      }
                    }}
                    className="flex-1 px-2.5 py-1.5 bg-[var(--color-bg-tertiary)] border border-[var(--color-border)] rounded-lg text-xs text-[var(--color-text)] focus:outline-none focus:border-[var(--color-text)] transition-colors"
                    placeholder="기본값 사용"
                  />
                </div>
              </div>

              {/* Date divider color */}
              <div>
                <label className="block text-[11px] text-[var(--color-text-tertiary)] mb-1">날짜 구분선 색상</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={editChatDateDividerColor || '#4b5563'}
                    onChange={(e) => { setEditChatDateDividerColor(e.target.value); setEditChatTheme('custom'); }}
                    className="w-8 h-8 rounded-md border border-[var(--color-border)] cursor-pointer bg-transparent"
                  />
                  <input
                    type="text"
                    value={editChatDateDividerColor}
                    onChange={(e) => {
                      if (/^#[0-9a-fA-F]{0,6}$/.test(e.target.value) || e.target.value === '') {
                        setEditChatDateDividerColor(e.target.value);
                        setEditChatTheme('custom');
                      }
                    }}
                    className="flex-1 px-2.5 py-1.5 bg-[var(--color-bg-tertiary)] border border-[var(--color-border)] rounded-lg text-xs text-[var(--color-text)] focus:outline-none focus:border-[var(--color-text)] transition-colors"
                    placeholder="기본값 사용"
                  />
                </div>
              </div>

              {/* System message color */}
              <div>
                <label className="block text-[11px] text-[var(--color-text-tertiary)] mb-1">시스템 메시지 색상</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={editChatSystemMsgColor || '#6b7280'}
                    onChange={(e) => { setEditChatSystemMsgColor(e.target.value); setEditChatTheme('custom'); }}
                    className="w-8 h-8 rounded-md border border-[var(--color-border)] cursor-pointer bg-transparent"
                  />
                  <input
                    type="text"
                    value={editChatSystemMsgColor}
                    onChange={(e) => {
                      if (/^#[0-9a-fA-F]{0,6}$/.test(e.target.value) || e.target.value === '') {
                        setEditChatSystemMsgColor(e.target.value);
                        setEditChatTheme('custom');
                      }
                    }}
                    className="flex-1 px-2.5 py-1.5 bg-[var(--color-bg-tertiary)] border border-[var(--color-border)] rounded-lg text-xs text-[var(--color-text)] focus:outline-none focus:border-[var(--color-text)] transition-colors"
                    placeholder="기본값 사용"
                  />
                </div>
              </div>

              {/* Category active button color */}
              <div>
                <label className="block text-[11px] text-[var(--color-text-tertiary)] mb-1">카테고리 버튼 (선택됨) 배경색</label>
                <div className="flex items-center gap-2">
                  <input type="color" value={editCategoryActiveColor || '#5865f2'} onChange={(e) => { setEditCategoryActiveColor(e.target.value); setEditChatTheme('custom'); }} className="w-8 h-8 rounded-md border border-[var(--color-border)] cursor-pointer bg-transparent" />
                  <input type="text" value={editCategoryActiveColor} onChange={(e) => { if (/^#[0-9a-fA-F]{0,6}$/.test(e.target.value) || e.target.value === '') { setEditCategoryActiveColor(e.target.value); setEditChatTheme('custom'); } }} className="flex-1 px-2.5 py-1.5 bg-[var(--color-bg-tertiary)] border border-[var(--color-border)] rounded-lg text-xs text-[var(--color-text)] focus:outline-none focus:border-[var(--color-text)] transition-colors" placeholder="기본값 사용" />
                </div>
              </div>

              {/* Category active button text color */}
              <div>
                <label className="block text-[11px] text-[var(--color-text-tertiary)] mb-1">카테고리 버튼 (선택됨) 텍스트 색상</label>
                <div className="flex items-center gap-2">
                  <input type="color" value={editCategoryActiveTextColor || '#ffffff'} onChange={(e) => { setEditCategoryActiveTextColor(e.target.value); setEditChatTheme('custom'); }} className="w-8 h-8 rounded-md border border-[var(--color-border)] cursor-pointer bg-transparent" />
                  <input type="text" value={editCategoryActiveTextColor} onChange={(e) => { if (/^#[0-9a-fA-F]{0,6}$/.test(e.target.value) || e.target.value === '') { setEditCategoryActiveTextColor(e.target.value); setEditChatTheme('custom'); } }} className="flex-1 px-2.5 py-1.5 bg-[var(--color-bg-tertiary)] border border-[var(--color-border)] rounded-lg text-xs text-[var(--color-text)] focus:outline-none focus:border-[var(--color-text)] transition-colors" placeholder="기본값 사용" />
                </div>
              </div>

              {/* Category inactive button color */}
              <div>
                <label className="block text-[11px] text-[var(--color-text-tertiary)] mb-1">카테고리 버튼 (미선택) 배경색</label>
                <div className="flex items-center gap-2">
                  <input type="color" value={editCategoryInactiveColor || '#2b2d31'} onChange={(e) => { setEditCategoryInactiveColor(e.target.value); setEditChatTheme('custom'); }} className="w-8 h-8 rounded-md border border-[var(--color-border)] cursor-pointer bg-transparent" />
                  <input type="text" value={editCategoryInactiveColor} onChange={(e) => { if (/^#[0-9a-fA-F]{0,6}$/.test(e.target.value) || e.target.value === '') { setEditCategoryInactiveColor(e.target.value); setEditChatTheme('custom'); } }} className="flex-1 px-2.5 py-1.5 bg-[var(--color-bg-tertiary)] border border-[var(--color-border)] rounded-lg text-xs text-[var(--color-text)] focus:outline-none focus:border-[var(--color-text)] transition-colors" placeholder="기본값 사용" />
                </div>
              </div>

              {/* Category inactive button text color */}
              <div>
                <label className="block text-[11px] text-[var(--color-text-tertiary)] mb-1">카테고리 버튼 (미선택) 텍스트 색상</label>
                <div className="flex items-center gap-2">
                  <input type="color" value={editCategoryInactiveTextColor || '#b5bac1'} onChange={(e) => { setEditCategoryInactiveTextColor(e.target.value); setEditChatTheme('custom'); }} className="w-8 h-8 rounded-md border border-[var(--color-border)] cursor-pointer bg-transparent" />
                  <input type="text" value={editCategoryInactiveTextColor} onChange={(e) => { if (/^#[0-9a-fA-F]{0,6}$/.test(e.target.value) || e.target.value === '') { setEditCategoryInactiveTextColor(e.target.value); setEditChatTheme('custom'); } }} className="flex-1 px-2.5 py-1.5 bg-[var(--color-bg-tertiary)] border border-[var(--color-border)] rounded-lg text-xs text-[var(--color-text)] focus:outline-none focus:border-[var(--color-text)] transition-colors" placeholder="기본값 사용" />
                </div>
              </div>
            </div>
          )}

          {/* Live Preview */}
          <div>
            <label className="block text-xs text-[var(--color-text-secondary)] mb-1">미리보기</label>
            <div
              className="rounded-lg p-3 border border-[var(--color-border)]"
              style={{ backgroundColor: previewBg }}
            >
              {/* Date divider preview */}
              <div className="flex items-center gap-3 py-1 mb-2">
                <div className="flex-1 h-px" style={{ backgroundColor: previewDateDivider }} />
                <span className="text-[11px] font-medium px-2" style={{ color: previewDateDivider }}>2026년 2월 12일 수요일</span>
                <div className="flex-1 h-px" style={{ backgroundColor: previewDateDivider }} />
              </div>
              {/* Other user message */}
              <div className="flex items-start gap-2 mb-2">
                <div className="w-6 h-6 rounded-full bg-blue-500 flex-shrink-0" />
                <div className="flex-1">
                  <span className="text-xs font-medium" style={{ color: previewNickname }}>사용자</span>
                  <div className="flex items-end gap-1.5">
                    <div className="rounded-2xl rounded-tl-sm px-3 py-1.5 mt-0.5" style={{ backgroundColor: previewMsgBox }}>
                      <p className="text-sm" style={{ color: previewText }}>안녕하세요! 테마 미리보기입니다.</p>
                    </div>
                    <span className="text-[10px] flex-shrink-0" style={{ color: previewTimestamp }}>오후 3:42</span>
                  </div>
                </div>
              </div>
              {/* My message */}
              <div className="flex items-start gap-2 justify-end">
                <div className="flex items-end gap-1.5">
                  <span className="text-[10px] flex-shrink-0" style={{ color: previewTimestamp }}>오후 3:43</span>
                  <div className="rounded-2xl rounded-tr-sm px-3 py-1.5" style={{ backgroundColor: previewMsgBox, color: previewText }}>
                    <p className="text-sm">반갑습니다!</p>
                  </div>
                </div>
              </div>
              {/* System message preview */}
              <div className="flex justify-center mt-2">
                <span className="text-[10px] italic" style={{ color: previewSystemMsg }}>시스템 메시지 미리보기</span>
              </div>
            </div>
          </div>

          <button
            onClick={onSave}
            disabled={isSaving}
            className="w-full py-2.5 bg-[var(--color-text)] text-[var(--color-bg)] rounded-lg text-sm font-medium hover:opacity-80 transition-colors disabled:opacity-50"
          >
            {isSaving ? '저장 중...' : '테마 저장'}
          </button>
        </>
      )}

      {/* Save button when disabling theme (to clear server-side values) */}
      {!isRoomThemeEnabled && editChatTheme === 'default' && (
        <button
          onClick={onSave}
          disabled={isSaving}
          className="w-full py-2.5 bg-[var(--color-bg-tertiary)] text-[var(--color-text-secondary)] rounded-lg text-sm font-medium hover:bg-[var(--color-border)] transition-colors disabled:opacity-50"
        >
          {isSaving ? '저장 중...' : '변경사항 저장'}
        </button>
      )}
    </div>
  );
}

function MediaGroupViewer({ attachments, initialIndex, onClose }: {
  attachments: AttachmentItem[];
  initialIndex: number;
  onClose: () => void;
}) {
  const mediaAttachments = attachments.filter(a => a.type === 'image' || a.type === 'video');

  // Map initialIndex to media-only index
  const [mediaIdx, setMediaIdx] = useState(() => {
    const att = attachments[initialIndex];
    if (att.type !== 'image' && att.type !== 'video') return 0;
    return mediaAttachments.findIndex(m => m.url === att.url);
  });

  useEffect(() => {
    if (mediaAttachments.length === 0) onClose();
  }, []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') setMediaIdx(i => Math.max(0, i - 1));
      if (e.key === 'ArrowRight') setMediaIdx(i => Math.min(mediaAttachments.length - 1, i + 1));
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [mediaAttachments.length, onClose]);

  // Zoom/pan state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef({ x: 0, y: 0 });
  const panOffsetRef = useRef({ x: 0, y: 0 });
  const imgContainerRef = useRef<HTMLDivElement>(null);

  // Reset zoom/pan when switching images
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [mediaIdx]);

  // Wheel zoom handler
  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setZoom(prev => {
      const delta = e.deltaY > 0 ? 0.9 : 1.1;
      const newZoom = Math.min(Math.max(prev * delta, 0.5), 5);
      if (newZoom <= 1) {
        setPan({ x: 0, y: 0 });
      }
      return newZoom;
    });
  }, []);

  // Pointer drag handlers for panning
  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    if (zoom <= 1) return;
    e.preventDefault();
    setIsPanning(true);
    panStartRef.current = { x: e.clientX, y: e.clientY };
    panOffsetRef.current = { ...pan };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }, [zoom, pan]);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (!isPanning) return;
    const dx = e.clientX - panStartRef.current.x;
    const dy = e.clientY - panStartRef.current.y;
    setPan({
      x: panOffsetRef.current.x + dx,
      y: panOffsetRef.current.y + dy,
    });
  }, [isPanning]);

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    setIsPanning(false);
    (e.target as HTMLElement).releasePointerCapture(e.pointerId);
  }, []);

  // Double-click to toggle zoom
  const handleDoubleClick = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    if (zoom > 1) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    } else {
      setZoom(2.5);
    }
  }, [zoom]);

  if (mediaAttachments.length === 0) return null;
  const current = mediaAttachments[mediaIdx];

  return ReactDOM.createPortal(
    <div className="fixed inset-0 z-[9999] bg-black/90 flex flex-col" onClick={onClose}>
      {/* Header */}
      <div className="flex items-center justify-between p-3 text-white" onClick={e => e.stopPropagation()}>
        <span className="text-sm font-medium">
          {mediaIdx + 1} / {mediaAttachments.length}
          {zoom > 1 && <span className="ml-2 text-xs text-white/60">{Math.round(zoom * 100)}%</span>}
        </span>
        <div className="flex items-center gap-2">
          <a href={current.url} download={current.fileName} target="_blank" rel="noopener noreferrer" className="p-2 hover:bg-white/10 rounded-lg transition-colors">
            <Download size={18} />
          </a>
          <button onClick={onClose} className="p-2 hover:bg-white/10 rounded-lg transition-colors">
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 flex items-center justify-center relative" onClick={e => e.stopPropagation()}>
        {/* Left arrow */}
        {mediaIdx > 0 && (
          <button onClick={() => setMediaIdx(i => i - 1)} className="absolute left-4 p-3 bg-black/50 hover:bg-black/70 rounded-full text-white transition-colors z-10">
            <ChevronDown size={24} className="rotate-90" />
          </button>
        )}

        {/* Media */}
        {current.type === 'image' ? (
          <div
            ref={imgContainerRef}
            className="overflow-hidden max-w-[90vw] max-h-[80vh] select-none"
            onWheel={handleWheel}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onDoubleClick={handleDoubleClick}
            style={{ cursor: zoom > 1 ? (isPanning ? 'grabbing' : 'grab') : 'zoom-in', touchAction: 'none' }}
          >
            <img
              src={current.url}
              alt={current.fileName}
              className="max-w-[90vw] max-h-[80vh] object-contain pointer-events-none"
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                willChange: 'transform',
              }}
              draggable={false}
            />
          </div>
        ) : (
          <video src={current.url} controls autoPlay className="max-w-[90vw] max-h-[80vh]" />
        )}

        {/* Right arrow */}
        {mediaIdx < mediaAttachments.length - 1 && (
          <button onClick={() => setMediaIdx(i => i + 1)} className="absolute right-4 p-3 bg-black/50 hover:bg-black/70 rounded-full text-white transition-colors z-10">
            <ChevronDown size={24} className="-rotate-90" />
          </button>
        )}
      </div>

      {/* Thumbnail strip */}
      {mediaAttachments.length > 1 && (
        <div className="flex items-center justify-center gap-2 p-3" onClick={e => e.stopPropagation()}>
          {mediaAttachments.map((att, i) => (
            <button
              key={i}
              onClick={() => setMediaIdx(i)}
              className={`w-12 h-12 rounded-lg overflow-hidden border-2 transition-colors ${i === mediaIdx ? 'border-white' : 'border-transparent opacity-50 hover:opacity-80'}`}
            >
              {att.type === 'image' ? (
                <img src={att.url} alt="" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full bg-dark-bg-tertiary flex items-center justify-center">
                  <span className="text-white text-xs">&#9654;</span>
                </div>
              )}
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body,
  );
}

function GroupedAttachments({ attachments }: { attachments: AttachmentItem[] }) {
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  // Grid layout based on count
  const gridClass = attachments.length === 1 ? ''
    : attachments.length === 2 ? 'grid grid-cols-2 gap-1'
    : 'grid grid-cols-2 gap-1';

  return (
    <>
      <div className={gridClass} style={{ maxWidth: '320px' }}>
        {attachments.map((att, i) => {
          if (att.type === 'image') {
            return (
              <div
                key={i}
                className={`rounded-lg overflow-hidden cursor-pointer hover:opacity-90 transition-opacity bg-dark-bg-tertiary ${attachments.length === 3 && i === 0 ? 'col-span-2' : ''}`}
                onClick={(e) => { e.stopPropagation(); setViewerIndex(i); }}
              >
                <img src={att.url} alt={att.fileName} className="w-full h-full object-cover" style={{ maxHeight: attachments.length === 1 ? '300px' : '160px', minHeight: '80px' }} />
              </div>
            );
          }
          if (att.type === 'video') {
            return (
              <div
                key={i}
                className={`rounded-lg overflow-hidden cursor-pointer hover:opacity-90 transition-opacity bg-dark-bg-tertiary relative ${attachments.length === 3 && i === 0 ? 'col-span-2' : ''}`}
                onClick={(e) => { e.stopPropagation(); setViewerIndex(i); }}
              >
                <video src={att.url} className="w-full object-cover" style={{ maxHeight: attachments.length === 1 ? '300px' : '160px', minHeight: '80px' }} />
                <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                  <span className="text-white text-xl bg-black/50 rounded-full w-10 h-10 flex items-center justify-center">&#9654;</span>
                </div>
              </div>
            );
          }
          // file
          return (
            <a
              key={i}
              href={att.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="flex items-center gap-2 p-2.5 bg-dark-bg-tertiary rounded-lg hover:bg-dark-bg-secondary transition-colors"
            >
              <FileText size={18} className="flex-shrink-0 text-dark-text-tertiary" />
              <div className="flex-1 min-w-0">
                <p className="text-xs truncate">{att.fileName}</p>
                <p className="text-[10px] text-dark-text-tertiary">{formatFileSize(att.fileSize)}</p>
              </div>
              <Download size={14} className="flex-shrink-0 text-dark-text-tertiary" />
            </a>
          );
        })}
      </div>

      {/* Media Viewer Overlay */}
      {viewerIndex !== null && (
        <MediaGroupViewer
          attachments={attachments}
          initialIndex={viewerIndex}
          onClose={() => setViewerIndex(null)}
        />
      )}
    </>
  );
}

function MessageBubble({
  message,
  isMine,
  isBlocked,
  memberProfileType,
  displayName,
  onContextMenu,
  onNicknameClick,
  onReply,
  onReaction,
  onRemoveReaction,
  reactions,
  currentUserId,
  onScrollToMessage,
  msgBoxColor,
  textColor,
  nicknameColor,
  timestampColor,
  systemMsgColor,
  fontSize = 'medium',
  compact = false,
  onThreadClick,
  onLocationClick,
  memberCount = 0,
  showReadReceipt = false,
}: {
  message: Message;
  isMine: boolean;
  isBlocked?: boolean;
  memberProfileType?: string;
  displayName?: string;
  onContextMenu?: (e: React.MouseEvent) => void;
  onNicknameClick?: (e: React.MouseEvent) => void;
  onReply?: () => void;
  onReaction?: (emoji: string) => void;
  onRemoveReaction?: (emoji: string) => void;
  reactions?: ReactionGroup[];
  currentUserId?: string;
  onScrollToMessage?: (messageId: string) => void;
  msgBoxColor?: string;
  textColor?: string;
  nicknameColor?: string;
  timestampColor?: string;
  systemMsgColor?: string;
  fontSize?: 'small' | 'medium' | 'large';
  compact?: boolean;
  onThreadClick?: (threadId: string) => void;
  onLocationClick?: (sessionId: string) => void;
  memberCount?: number;
  showReadReceipt?: boolean;
}) {
  // Use displayName prop (current member nickname) or fall back to stored senderNickname
  const senderName = displayName || message.senderNickname || '?';
  const fontSizeClass = fontSize === 'small' ? 'text-xs' : fontSize === 'large' ? 'text-base' : 'text-sm';
  const compactPadding = compact ? 'px-2 py-1' : 'px-3 py-2';
  const compactGap = compact ? 'pb-1' : 'pb-3';
  const [showQuickReaction, setShowQuickReaction] = useState(false);
  const [showCustomEmojiPanel, setShowCustomEmojiPanel] = useState(false);
  const reactionBtnRef = useRef<HTMLButtonElement>(null);
  const [reactionPickerPos, setReactionPickerPos] = useState<{ top: number; left: number; right: number } | null>(null);

  // Determine avatar URL based on profile type (prefer message-level, fallback to panel member)
  const effectiveProfileType = message.senderProfileType || memberProfileType || 'anonymous';
  const avatarUrl = effectiveProfileType === 'main'
    ? (message.senderAvatarUrl || message.senderAnonAvatarUrl)
    : (message.senderAnonAvatarUrl || message.senderAvatarUrl);

  const time = new Date(message.createdAt).toLocaleTimeString('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
  });

  if (message.deletedAt) {
    return (
      <div className="flex justify-center">
        <span className="text-xs text-dark-text-tertiary italic">삭제된 메시지입니다</span>
      </div>
    );
  }

  if (message.recalledAt) {
    return (
      <div className="flex justify-center">
        <span className="text-xs text-dark-text-tertiary italic">회수된 메시지입니다</span>
      </div>
    );
  }

  if (message.hiddenAt) {
    return (
      <div className="flex justify-center">
        <span className="text-xs text-dark-text-tertiary italic">관리자에 의해 숨겨진 메시지입니다</span>
      </div>
    );
  }

  if (message.type === 'system') {
    const threadId = (message.metadata as any)?.threadId;
    const locationSessionId = (message.metadata as any)?.locationSessionId;
    const sysStyle = systemMsgColor ? { color: systemMsgColor } : undefined;
    const sysClass = systemMsgColor ? 'italic' : 'text-dark-text-tertiary italic';

    // Detect welcome/join messages
    const isWelcomeMessage = message.userId === 'system' && (
      message.id?.startsWith('welcome-') ||
      /입장했습니다|입장하셨습니다|환영합니다|들어왔습니다/.test(message.content) ||
      /\bjoined\b|\bwelcome\b|\bentered\b/i.test(message.content)
    );

    if (isWelcomeMessage && !locationSessionId && !threadId) {
      // Extract nickname from common patterns like "XXX님이 입장했습니다" or "XXX has joined"
      const nicknameMatch = message.content.match(/^(.+?)(?:님이\s|님\s|이\(가\)\s|\shas\s|\sjoined|\sentered)/);
      const nickname = nicknameMatch?.[1]?.trim();

      return (
        <div className="flex justify-center my-1.5">
          <div
            className="flex items-center gap-2.5 px-4 py-2.5 rounded-xl max-w-[380px]"
            style={{
              background: 'linear-gradient(135deg, rgba(67, 181, 129, 0.08) 0%, rgba(67, 181, 129, 0.03) 100%)',
              border: '1px solid rgba(67, 181, 129, 0.15)',
              boxShadow: '0 1px 4px rgba(0, 0, 0, 0.06)',
            }}
          >
            {/* Join icon - arrow entering a door */}
            <div
              className="flex-shrink-0 flex items-center justify-center w-7 h-7 rounded-full"
              style={{
                background: 'rgba(67, 181, 129, 0.15)',
              }}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="rgb(67, 181, 129)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                <polyline points="10 17 15 12 10 7" />
                <line x1="15" y1="12" x2="3" y2="12" />
              </svg>
            </div>

            {/* Message content */}
            <div className="flex flex-col gap-0.5 min-w-0">
              {nickname ? (
                <span className="text-xs leading-relaxed">
                  <span style={{ color: 'rgb(67, 181, 129)', fontWeight: 600 }}>{nickname}</span>
                  <span
                    className="ml-1"
                    style={{ color: 'var(--color-text-secondary, #999)' }}
                  >
                    {message.content.slice(nickname.length)}
                  </span>
                </span>
              ) : (
                <span
                  className="text-xs leading-relaxed"
                  style={{ color: 'var(--color-text-secondary, #999)' }}
                >
                  {message.content}
                </span>
              )}
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="flex justify-center">
        {locationSessionId ? (
          <button
            onClick={() => onLocationClick?.(locationSessionId)}
            className="flex items-center gap-1.5 text-xs text-orange-400 hover:text-orange-300 hover:underline cursor-pointer transition-colors"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
            위치 공유가 시작되었습니다 - 참여하기
          </button>
        ) : threadId ? (
          <button
            onClick={() => onThreadClick?.(threadId)}
            className={`text-xs ${sysClass} hover:underline cursor-pointer`}
            style={sysStyle}
          >
            {message.content}
          </button>
        ) : (
          <span className={`text-xs ${sysClass}`} style={sysStyle}>{message.content}</span>
        )}
      </div>
    );
  }

  const isEmojiMsg = message.type === 'emoji';

  const renderContent = () => {
    // Grouped attachments
    if (message.metadata?.attachments && message.metadata.attachments.length > 0) {
      return <GroupedAttachments attachments={message.metadata.attachments} />;
    }

    switch (message.type) {
      case 'emoji':
        return (
          <img
            src={message.metadata?.emojiImageUrl}
            alt={message.content}
            className="w-[100px] h-[100px] object-contain select-none"
            draggable={false}
          />
        );
      case 'image':
        return (
          <img
            src={message.metadata?.imageUrl}
            alt={message.content}
            className="max-w-xs rounded-lg cursor-pointer"
            onClick={(e) => {
              e.stopPropagation();
              const imgUrl = message.metadata?.imageUrl;
              if (!imgUrl) return;
              if (isElectron && (window as any).electronAPI?.openMediaViewer) {
                (window as any).electronAPI.openMediaViewer(imgUrl, 'image');
              } else {
                window.open(imgUrl, '_blank');
              }
            }}
          />
        );
      case 'video':
        return (
          <div className="relative max-w-xs group">
            <video
              src={message.metadata?.videoUrl}
              controls
              className="w-full rounded-lg"
              onClick={(e) => e.stopPropagation()}
            />
            <button
              className="absolute top-2 right-2 p-1.5 bg-black/60 hover:bg-black/80 rounded-full text-white opacity-0 group-hover:opacity-100 transition-opacity z-10"
              title="새 창에서 열기"
              onClick={(e) => {
                e.stopPropagation();
                const vidUrl = message.metadata?.videoUrl;
                if (!vidUrl) return;
                if (isElectron && (window as any).electronAPI?.openMediaViewer) {
                  (window as any).electronAPI.openMediaViewer(vidUrl, 'video');
                } else {
                  window.open(vidUrl, '_blank');
                }
              }}
            >
              <ExternalLink size={14} />
            </button>
          </div>
        );
      case 'file':
        return (
          <a
            href={message.metadata?.fileUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="flex items-center gap-2 min-w-[160px]"
          >
            <FileText size={20} className="flex-shrink-0 opacity-60" />
            <div className="flex-1 min-w-0">
              <p className="text-sm truncate">{message.metadata?.fileName || message.content}</p>
              {message.metadata?.fileSize && (
                <p className="text-[10px] opacity-60">{formatFileSize(message.metadata.fileSize)}</p>
              )}
            </div>
            <Download size={16} className="flex-shrink-0 opacity-60" />
          </a>
        );
      case 'poll':
        return <InlinePollCard messageId={message.id} />;
      default: {
        // Highlight @mentions in text
        const mentionRegex = /@(\S+)/g;
        const parts: React.ReactNode[] = [];
        let lastIdx = 0;
        let m: RegExpExecArray | null;
        const text = message.content;
        while ((m = mentionRegex.exec(text)) !== null) {
          if (m.index > lastIdx) parts.push(text.slice(lastIdx, m.index));
          parts.push(
            <span key={m.index} className="text-blue-400 font-medium cursor-pointer hover:underline">
              @{m[1]}
            </span>
          );
          lastIdx = m.index + m[0].length;
        }
        if (lastIdx < text.length) parts.push(text.slice(lastIdx));
        return parts.length > 0 ? <>{parts}</> : <>{text}</>;
      }
    }
  };

  const renderReactions = () => {
    if (!reactions || reactions.length === 0) return null;
    return (
      <div className={`flex flex-wrap gap-1 mt-1 ${isMine ? 'justify-end' : 'justify-start'}`}>
        {reactions.map((rg) => {
          const iReacted = currentUserId ? rg.userIds.includes(currentUserId) : false;
          const isCustomEmoji = rg.emoji.startsWith('custom:');
          const customEmojiUrl = isCustomEmoji ? rg.emoji.slice(7) : null;
          return (
            <button
              key={rg.emoji}
              onClick={(e) => {
                e.stopPropagation();
                if (iReacted) {
                  onRemoveReaction?.(rg.emoji);
                } else {
                  onReaction?.(rg.emoji);
                }
              }}
              className={`flex items-center gap-1 px-1.5 py-0.5 rounded-full text-xs border transition-colors ${
                iReacted
                  ? 'bg-blue-500/20 border-blue-500/50 text-blue-300'
                  : 'bg-dark-bg-tertiary/50 border-dark-border/50 text-dark-text-secondary hover:bg-dark-bg-tertiary'
              }`}
            >
              {isCustomEmoji && customEmojiUrl ? (
                <img src={customEmojiUrl} alt="" className="w-4 h-4 object-contain" />
              ) : (
                <span>{rg.emoji}</span>
              )}
              <span>{rg.count}</span>
            </button>
          );
        })}
      </div>
    );
  };

  // Unread count (KakaoTalk-style) — system messages already returned early above
  // Subtract 1 for the message sender (they don't need to "read" their own message)
  // and subtract readCount (number of other users who have read it)
  const unreadCount = showReadReceipt && memberCount > 0
    ? Math.max(0, memberCount - 1 - (message.readCount || 0))
    : 0;

  // KakaoTalk-style action box that overlays the timestamp area
  const actionBox = (
    <div className={`flex flex-col items-${isMine ? 'start' : 'end'} justify-end flex-shrink-0 min-w-[40px] relative`}>
      {/* Show action buttons on hover, timestamp otherwise */}
      <div className="group-hover:hidden">
        {unreadCount > 0 && (
          <span className="text-[10px] font-bold text-yellow-400 leading-none block">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
        <span className={`text-[10px] ${timestampColor ? '' : 'text-dark-text-tertiary'}`} style={timestampColor ? { color: timestampColor } : undefined}>
          {time}
        </span>
      </div>
      <div className="hidden group-hover:flex items-center gap-0.5 bg-dark-bg-elevated border border-dark-border/50 rounded-lg px-1 py-0.5 shadow-md">
        {onReply && (
          <button
            onClick={(e) => { e.stopPropagation(); onReply(); }}
            className="w-6 h-6 flex items-center justify-center rounded-md text-dark-text-tertiary hover:text-dark-text hover:bg-dark-bg-tertiary transition-colors"
            title="답글"
          >
            <Reply size={12} />
          </button>
        )}
        <button
          ref={reactionBtnRef}
          onClick={(e) => {
            e.stopPropagation();
            if (!showQuickReaction && reactionBtnRef.current) {
              const rect = reactionBtnRef.current.getBoundingClientRect();
              setReactionPickerPos({ top: rect.top, left: rect.left, right: rect.right });
            }
            setShowQuickReaction(!showQuickReaction);
          }}
          className="w-6 h-6 flex items-center justify-center rounded-md text-dark-text-tertiary hover:text-dark-text hover:bg-dark-bg-tertiary transition-colors"
          title="반응"
        >
          <SmilePlus size={12} />
        </button>
      </div>
    </div>
  );

  // KakaoTalk-style floating reaction picker (fixed position to avoid overflow clipping from parent containers)
  // This is a separate OS-level-like floating window rendered via portal at document.body
  const reactionPicker = (() => {
    if (!showQuickReaction || !reactionPickerPos) return null;

    const pickerWidth = showCustomEmojiPanel ? 240 : 320;
    const pickerHeight = showCustomEmojiPanel ? 292 : 52;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Viewport-aware positioning: clamp so the picker stays fully within viewport
    let pickerTop = showCustomEmojiPanel
      ? reactionPickerPos.top - pickerHeight - 8
      : reactionPickerPos.top - pickerHeight - 4;
    // If not enough space above, position below the button
    if (pickerTop < 8) {
      pickerTop = reactionPickerPos.top + 36;
    }
    // Clamp bottom edge to viewport
    if (pickerTop + pickerHeight > vh - 8) {
      pickerTop = vh - pickerHeight - 8;
    }
    pickerTop = Math.max(8, pickerTop);

    let pickerLeft: number;
    if (isMine) {
      // Align right edge to button right, clamp within viewport
      pickerLeft = reactionPickerPos.right - pickerWidth;
    } else {
      pickerLeft = reactionPickerPos.left;
    }
    // Clamp horizontal bounds
    pickerLeft = Math.max(8, Math.min(pickerLeft, vw - pickerWidth - 8));

    return ReactDOM.createPortal(
    <>
      {/* Transparent backdrop to catch outside clicks */}
      <div
        className="fixed inset-0 z-[200]"
        onClick={(e) => { e.stopPropagation(); setShowQuickReaction(false); setShowCustomEmojiPanel(false); }}
      />
      {/* Floating reaction picker - compact KakaoTalk-style window */}
      <div
        className="fixed z-[201] bg-dark-bg-elevated/95 backdrop-blur-sm shadow-2xl border border-dark-border/30 overflow-hidden"
        style={{
          top: `${pickerTop}px`,
          left: `${pickerLeft}px`,
          borderRadius: showCustomEmojiPanel ? '12px' : '9999px',
          width: showCustomEmojiPanel ? '240px' : 'auto',
          maxWidth: `${vw - 16}px`,
          animation: 'reactionPickerIn 0.15s ease-out',
        }}
      >
        {/* Quick reactions row */}
        <div className={`flex items-center gap-1 px-2 py-1.5 ${showCustomEmojiPanel ? 'border-b border-dark-border/30' : ''}`}>
          {QUICK_REACTIONS.map((emoji) => (
            <button
              key={emoji}
              onClick={(e) => { e.stopPropagation(); onReaction?.(emoji); setShowQuickReaction(false); setShowCustomEmojiPanel(false); }}
              className="w-9 h-9 flex items-center justify-center rounded-full hover:bg-white/10 transition-all duration-150 hover:scale-110 text-xl"
            >
              {emoji}
            </button>
          ))}
          {/* Custom emoji toggle button */}
          <button
            onClick={(e) => { e.stopPropagation(); setShowCustomEmojiPanel(!showCustomEmojiPanel); }}
            className={`w-9 h-9 flex items-center justify-center rounded-full transition-all duration-150 ${
              showCustomEmojiPanel ? 'bg-white/15 text-dark-text' : 'hover:bg-white/10 text-dark-text-tertiary'
            }`}
            title="커스텀 이모지"
          >
            <SmilePlus size={16} />
          </button>
        </div>
        {/* Custom emoji panel (expandable) */}
        {showCustomEmojiPanel && (
          <div className="max-h-[240px] overflow-hidden flex flex-col">
            <ReactionEmojiPicker onSelect={(emoji) => {
              const reactionKey = emoji.imageUrl ? `custom:${emoji.imageUrl}` : emoji.name;
              onReaction?.(reactionKey);
              setShowQuickReaction(false);
              setShowCustomEmojiPanel(false);
            }} />
          </div>
        )}
      </div>
    </>,
    document.body
  );
  })();

  const isPending = message._status === 'pending';
  const isFailed = message._status === 'failed';

  if (isMine) {
    return (
      <div className={`flex justify-end gap-2 ${isPending ? 'opacity-60' : ''} ${isFailed ? 'opacity-70' : ''}`}>
        <div className="flex flex-col items-end gap-0.5 min-w-0">
          <div className="flex items-end gap-1.5 group relative">
            {actionBox}
            <div
              onClick={onContextMenu}
              className={`max-w-[65vw] sm:max-w-xs lg:max-w-md ${fontSizeClass} select-text ${
                isEmojiMsg
                  ? 'bg-transparent p-0'
                  : `${compactPadding} bg-white text-black rounded-2xl rounded-tr-sm`
              } ${
                onContextMenu ? 'cursor-pointer hover:opacity-90 transition-opacity' : ''
              } ${isFailed ? 'ring-1 ring-red-500/50' : ''}`}
              style={isEmojiMsg ? undefined : {
                backgroundColor: msgBoxColor || undefined,
                color: textColor || undefined,
              }}
            >
              {message.replyTo && (
                <div
                  className="mb-1.5 flex items-center gap-1.5 px-2.5 py-1.5 bg-black/8 rounded-lg cursor-pointer hover:bg-black/15 transition-colors"
                  onClick={(e) => { e.stopPropagation(); onScrollToMessage?.(message.replyToId!); }}
                >
                  <div className="w-0.5 h-6 bg-blue-400/70 rounded-full flex-shrink-0" />
                  <div className="min-w-0">
                    <span className="text-[10px] text-blue-500 font-semibold block">{message.replyTo.senderNickname}</span>
                    <p className="text-[10px] text-black/50 truncate">{message.replyTo.content}</p>
                  </div>
                </div>
              )}
              {renderContent()}
              {message.editedAt && !isEmojiMsg && (
                <span className="text-[9px] opacity-50 italic ml-1">(수정됨)</span>
              )}
            </div>
            {reactionPicker}
          </div>
          {/* Pending / Failed message status indicators */}
          {isPending && (
            <span className="text-[10px] text-dark-text-tertiary italic mt-0.5">Sending...</span>
          )}
          {isFailed && (
            <span className="text-[10px] text-red-400 mt-0.5">Failed to send</span>
          )}
          {renderReactions()}
        </div>
      </div>
    );
  }

  return (
    <div className={`flex gap-2 ${isBlocked ? 'opacity-40' : ''}`}>
      <div
        className={`w-8 h-8 rounded-full bg-dark-bg-tertiary border border-dark-border flex items-center justify-center flex-shrink-0 mt-1 overflow-hidden ${onNicknameClick ? 'cursor-pointer' : ''}`}
        onClick={(e) => {
          if (onNicknameClick) {
            e.stopPropagation();
            onNicknameClick(e);
          }
        }}
      >
        {avatarUrl ? (
          <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
        ) : (
          <span className="text-xs font-bold text-dark-text-secondary">
            {senderName[0]}
          </span>
        )}
      </div>
      <div className="flex flex-col gap-0.5 min-w-0">
        <span
          className="text-xs text-dark-text-secondary font-medium"
          onClick={(e) => {
            if (onNicknameClick) {
              e.stopPropagation();
              onNicknameClick(e);
            }
          }}
          style={{ cursor: onNicknameClick ? 'pointer' : 'default', color: nicknameColor || undefined }}
        >
          {!isBlocked && message.senderCountry && <CountryFlag code={message.senderCountry} size={16} title={message.senderCountry} className="mr-1" />}
          {isBlocked ? '차단된 유저' : senderName}
        </span>
        <div className="flex items-end gap-1.5 group relative">
          <div
            onClick={onContextMenu}
            className={`max-w-[65vw] sm:max-w-xs lg:max-w-md ${fontSizeClass} select-text ${
              isEmojiMsg
                ? 'bg-transparent p-0'
                : `${compactPadding} bg-dark-bg-tertiary text-dark-text rounded-2xl rounded-tl-sm`
            } ${
              onContextMenu ? 'cursor-pointer' : ''
            }`}
            style={isEmojiMsg ? undefined : {
              backgroundColor: msgBoxColor || undefined,
              color: textColor || undefined,
            }}
          >
            {message.replyTo && (
              <div
                className="mb-1.5 flex items-center gap-1.5 px-2.5 py-1.5 bg-white/8 rounded-lg cursor-pointer hover:bg-white/15 transition-colors"
                onClick={(e) => { e.stopPropagation(); onScrollToMessage?.(message.replyToId!); }}
              >
                <div className="w-0.5 h-6 bg-blue-400/70 rounded-full flex-shrink-0" />
                <div className="min-w-0">
                  <span className="text-[10px] text-blue-400 font-semibold block">{message.replyTo.senderNickname}</span>
                  <p className="text-[10px] text-dark-text-tertiary truncate">{message.replyTo.content}</p>
                </div>
              </div>
            )}
            {renderContent()}
            {message.editedAt && !isEmojiMsg && (
              <span className="text-[9px] opacity-50 italic ml-1">(수정됨)</span>
            )}
          </div>
          {actionBox}
          {reactionPicker}
        </div>
        {renderReactions()}
      </div>
    </div>
  );
}

// Module-level profile cache for fast repeated lookups (TTL: 60s)
const _profileCache = new Map<string, { data: any; timestamp: number }>();
const PROFILE_CACHE_TTL = 60_000;

function ProfilePopupCard({ userId, nickname, profileType, x, y, onClose, navigate, onReport }: {
  userId: string; nickname: string; profileType?: string; x: number; y: number; onClose: () => void; navigate: (path: string) => void; onReport?: () => void;
}) {
  const cached = profileType !== 'anonymous' ? _profileCache.get(userId) : undefined;
  const isCacheFresh = !!(cached && (Date.now() - cached.timestamp < PROFILE_CACHE_TTL));
  const [profile, setProfile] = useState<any>(isCacheFresh ? cached!.data : null);
  const [loading, setLoading] = useState(profileType !== 'anonymous' && !isCacheFresh);

  useEffect(() => {
    if (profileType === 'anonymous') {
      setLoading(false);
      return;
    }
    // If cache is fresh, skip network fetch
    if (isCacheFresh) return;
    getProfile(userId).then((r) => {
      setProfile(r.data);
      _profileCache.set(userId, { data: r.data, timestamp: Date.now() });
    }).catch(() => {}).finally(() => setLoading(false));
  }, [userId, profileType]);

  const popupStyle: React.CSSProperties = {
    position: 'fixed', left: Math.min(x, window.innerWidth - 260), top: Math.min(y, window.innerHeight - 350), zIndex: 100,
  };

  return (
    <>
      <div className="fixed inset-0 z-[99]" onClick={onClose} />
      <div style={popupStyle} className="w-60 bg-dark-bg-elevated border border-dark-border rounded-xl shadow-xl overflow-hidden z-[100]">
        {loading ? (
          /* Skeleton placeholder instead of text spinner */
          <div className="p-3">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-10 h-10 rounded-full bg-dark-bg-tertiary animate-pulse flex-shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3.5 w-20 bg-dark-bg-tertiary rounded animate-pulse" />
                <div className="h-2.5 w-14 bg-dark-bg-tertiary rounded animate-pulse" />
              </div>
            </div>
            <div className="space-y-1 mt-3">
              <div className="h-7 bg-dark-bg-tertiary rounded-lg animate-pulse" />
              <div className="h-7 bg-dark-bg-tertiary rounded-lg animate-pulse" />
            </div>
          </div>
        ) : (
          <>
            {profileType !== 'anonymous' && profile?.bannerUrl && (
              <div className="h-16 bg-dark-bg-tertiary overflow-hidden">
                <img src={profile.bannerUrl} alt="" className="w-full h-full object-cover" />
              </div>
            )}
            <div className="p-3">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-10 h-10 rounded-full bg-dark-bg-tertiary border border-dark-border flex items-center justify-center overflow-hidden flex-shrink-0">
                  {profileType !== 'anonymous' && profile?.avatarUrl ? (
                    <img src={profile.avatarUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-sm font-bold text-dark-text-secondary">{nickname[0]}</span>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{nickname}</p>
                  {profileType === 'anonymous' ? (
                    <p className="text-xs text-dark-text-tertiary">익명 프로필</p>
                  ) : (
                    <p className="text-xs text-dark-text-tertiary">{profile?.uniqueTag || ''}</p>
                  )}
                </div>
              </div>
              {profileType !== 'anonymous' && profile?.statusText && <p className="text-xs text-dark-text-secondary mb-2 truncate">{profile.statusText}</p>}
              {profileType !== 'anonymous' && profile?.bio && <p className="text-xs text-dark-text-tertiary mb-3 line-clamp-2">{profile.bio}</p>}
              <div className="space-y-1">
                <button onClick={() => { navigate(`/user/${userId}${profileType === 'anonymous' ? '?profileType=anonymous' : ''}`); onClose(); }} className="w-full py-1.5 text-xs bg-white text-black rounded-lg font-medium hover:bg-gray-200 transition-colors">프로필 보기</button>
                <button onClick={async () => { try { await sendFriendRequest(userId); alert('친구 요청을 보냈습니다'); } catch { alert('친구 요청에 실패했습니다'); } }} className="w-full py-1.5 text-xs border border-dark-border rounded-lg hover:bg-dark-bg-tertiary transition-colors">친구 추가</button>
                <button onClick={async () => { if (!confirm('이 사용자를 차단하시겠습니까?')) return; try { await blockUserGlobal(userId as any); alert('차단되었습니다'); onClose(); } catch { alert('차단에 실패했습니다'); } }} className="w-full py-1.5 text-xs text-red-400 border border-dark-border rounded-lg hover:bg-red-500/10 transition-colors">차단</button>
                {onReport && (
                  <button onClick={() => { onReport(); onClose(); }} className="w-full py-1.5 text-xs text-orange-400 border border-dark-border rounded-lg hover:bg-orange-500/10 transition-colors">신고</button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}

function InlinePollCard({ messageId }: { messageId: string }) {
  const [poll, setPoll] = useState<Poll | null>(null);
  const [selectedOptions, setSelectedOptions] = useState<Set<string>>(new Set());
  const [hasVoted, setHasVoted] = useState(false);
  const [isVoting, setIsVoting] = useState(false);
  const [isChangingVote, setIsChangingVote] = useState(false);
  const user = useAuthStore((s: any) => s.user);

  // Helper to sync vote state from poll data
  const syncVoteState = useCallback((pollData: Poll) => {
    const hasUserVoted = pollData.options.some(
      (opt: PollOption) => opt.votes?.some((v: { userId: string }) => v.userId === user?.id)
    );
    setHasVoted(hasUserVoted);
    if (hasUserVoted) {
      const votedIds = new Set<string>();
      pollData.options.forEach((opt: PollOption) => {
        if (opt.votes?.some((v: { userId: string }) => v.userId === user?.id)) {
          votedIds.add(opt.id);
        }
      });
      setSelectedOptions(votedIds);
    }
    setIsChangingVote(false);
  }, [user?.id]);

  // Initial fetch
  useEffect(() => {
    getPollByMessageId(messageId).then((r) => {
      setPoll(r.data);
      syncVoteState(r.data);
    }).catch(() => {});
  }, [messageId, syncVoteState]);

  // Listen for real-time vote updates via Socket.IO
  useEffect(() => {
    const socket = getSocket();
    const handleVoteUpdate = (data: { pollId: string; messageId: string; options: any[] }) => {
      if (data.messageId !== messageId) return;
      setPoll((prev) => {
        if (!prev) return prev;
        return { ...prev, options: data.options };
      });
      // Re-check if user has voted with new options
      const hasUserVoted = data.options.some(
        (opt: any) => opt.votes?.some((v: { userId: string }) => v.userId === user?.id)
      );
      setHasVoted(hasUserVoted && !isChangingVote);
    };
    socket.on(SERVER_EVENTS.POLL_VOTE_UPDATED, handleVoteUpdate);
    return () => { socket.off(SERVER_EVENTS.POLL_VOTE_UPDATED, handleVoteUpdate); };
  }, [messageId, user?.id, isChangingVote]);

  if (!poll) {
    return <span className="text-xs text-dark-text-tertiary">투표 로딩 중...</span>;
  }

  const totalVotes = poll.options.reduce((sum, opt) => sum + (opt._count?.votes ?? 0), 0);
  const showResults = hasVoted && !isChangingVote;

  const handleToggleOption = (optionId: string) => {
    if (showResults) return;
    setSelectedOptions((prev) => {
      const next = new Set(prev);
      if (poll.isMultiple) {
        if (next.has(optionId)) next.delete(optionId);
        else next.add(optionId);
      } else {
        next.clear();
        next.add(optionId);
      }
      return next;
    });
  };

  const handleVote = async () => {
    if (selectedOptions.size === 0 || isVoting) return;
    setIsVoting(true);
    try {
      const result = await votePoll(poll.id, Array.from(selectedOptions));
      setPoll(result.data);
      syncVoteState(result.data);
    } catch {
      alert('투표에 실패했습니다.');
    }
    setIsVoting(false);
  };

  const handleChangeVote = () => {
    setIsChangingVote(true);
    // Keep current selections so user can modify them
  };

  return (
    <div className="min-w-[200px] max-w-[280px]" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-1.5 mb-2">
        <BarChart3 size={14} className="text-blue-400" />
        <span className="text-xs font-semibold">{poll.question}</span>
      </div>
      {poll.isMultiple && !showResults && (
        <span className="text-[10px] text-dark-text-tertiary mb-1 block">복수 선택 가능</span>
      )}
      <div className="space-y-1.5">
        {poll.options.map((opt) => {
          const voteCount = opt._count?.votes ?? 0;
          const pct = totalVotes > 0 ? Math.round((voteCount / totalVotes) * 100) : 0;
          const isSelected = selectedOptions.has(opt.id);
          return (
            <div key={opt.id}>
              {showResults ? (
                <div className="relative overflow-hidden rounded-lg bg-dark-bg-tertiary">
                  <div
                    className="absolute inset-y-0 left-0 bg-blue-500/20 transition-all"
                    style={{ width: `${pct}%` }}
                  />
                  <div className="relative flex items-center justify-between px-2.5 py-1.5">
                    <span className={`text-[11px] ${isSelected ? 'font-semibold text-blue-400' : ''}`}>
                      {opt.text}
                    </span>
                    <span className="text-[10px] text-dark-text-tertiary ml-2 flex-shrink-0">
                      {pct}% ({voteCount})
                    </span>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => handleToggleOption(opt.id)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] border transition-colors ${
                    isSelected
                      ? 'border-blue-500 bg-blue-500/10 text-blue-400'
                      : 'border-dark-border bg-dark-bg-tertiary hover:bg-dark-bg-secondary text-dark-text'
                  }`}
                >
                  {opt.text}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {!showResults && (
        <button
          onClick={handleVote}
          disabled={selectedOptions.size === 0 || isVoting}
          className="mt-2 w-full py-1.5 text-[11px] bg-blue-500 text-white rounded-lg hover:bg-blue-400 disabled:opacity-30 disabled:cursor-not-allowed transition-colors font-medium"
        >
          {isVoting ? '투표 중...' : isChangingVote ? '투표 변경' : '투표하기'}
        </button>
      )}
      <div className="flex items-center justify-between mt-1">
        <span className="text-[9px] text-dark-text-tertiary">총 {totalVotes}표</span>
        {showResults && (
          <button
            onClick={handleChangeVote}
            className="text-[9px] text-blue-400 hover:text-blue-300 transition-colors"
          >
            투표 변경
          </button>
        )}
      </div>
    </div>
  );
}

// Parse announcement content into pages: split by ===PAGE: Title===
export function parseAnnouncementPages(content: string): { title: string; content: string }[] {
  if (!content) return [];
  const pageRegex = /^===PAGE:\s*(.+?)\s*===$/gm;
  const parts: { title: string; content: string }[] = [];
  let lastIndex = 0;
  let match;
  const matches: { title: string; index: number }[] = [];

  while ((match = pageRegex.exec(content)) !== null) {
    matches.push({ title: match[1], index: match.index });
  }

  if (matches.length === 0) {
    return [{ title: '메인', content: content.trim() }];
  }

  // Content before first page marker
  const before = content.slice(0, matches[0].index).trim();
  if (before) {
    parts.push({ title: '메인', content: before });
  }

  for (let i = 0; i < matches.length; i++) {
    const lineEnd = content.indexOf('\n', matches[i].index);
    const start = lineEnd === -1 ? content.length : lineEnd + 1;
    const end = i + 1 < matches.length ? matches[i + 1].index : content.length;
    parts.push({ title: matches[i].title, content: content.slice(start, end).trim() });
  }

  return parts.length > 0 ? parts : [{ title: '메인', content }];
}

// Generate section ID from heading text
export function toSectionId(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9가-힣ㄱ-ㅎㅏ-ㅣ\-]/g, '');
}

// Render markdown-like content with anchor support
export function renderAnnouncementContent(
  text: string,
  onNavigate?: (target: string) => void
): React.ReactNode[] {
  return text.split('\n').map((line, i) => {
    if (line.startsWith('# ')) {
      const heading = line.slice(2);
      return <h1 key={i} id={toSectionId(heading)} className="text-lg font-bold text-dark-text mt-4 mb-2 first:mt-0 scroll-mt-4">{heading}</h1>;
    }
    if (line.startsWith('## ')) {
      const heading = line.slice(3);
      return <h2 key={i} id={toSectionId(heading)} className="text-base font-semibold text-dark-text mt-3 mb-1.5 scroll-mt-4">{heading}</h2>;
    }
    if (line.startsWith('### ')) {
      const heading = line.slice(4);
      return <h3 key={i} id={toSectionId(heading)} className="text-sm font-semibold text-dark-text mt-2 mb-1 scroll-mt-4">{heading}</h3>;
    }
    if (line.startsWith('> ')) return <blockquote key={i} className="border-l-2 border-blue-400/50 pl-3 my-2 text-sm text-dark-text-secondary italic">{line.slice(2)}</blockquote>;
    if (line.startsWith('---')) return <hr key={i} className="border-dark-border my-3" />;
    if (line.startsWith('- ')) return <li key={i} className="text-sm text-dark-text ml-4 list-disc">{renderInlineLinks(line.slice(2), i, onNavigate)}</li>;
    if (line.match(/^\d+\.\s/)) {
      const content = line.replace(/^\d+\.\s/, '');
      return <li key={i} className="text-sm text-dark-text ml-4 list-decimal">{renderInlineLinks(content, i, onNavigate)}</li>;
    }
    if (line.trim() === '') return <div key={i} className="h-2" />;
    return <p key={i} className="text-sm text-dark-text my-1">{renderInlineLinks(line, i, onNavigate)}</p>;
  });
}

// Render inline links: [text](url) and [text](#anchor) and **bold**
export function renderInlineLinks(
  line: string,
  lineIdx: number,
  onNavigate?: (target: string) => void
): React.ReactNode {
  const tokenRegex = /\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match;

  while ((match = tokenRegex.exec(line)) !== null) {
    if (match.index > lastIndex) parts.push(line.slice(lastIndex, match.index));
    if (match[3]) {
      // Bold
      parts.push(<strong key={`${lineIdx}-b-${match.index}`} className="font-semibold text-dark-text">{match[3]}</strong>);
    } else if (match[2].startsWith('#')) {
      // Internal anchor link
      const anchor = match[2].slice(1);
      parts.push(
        <button
          key={`${lineIdx}-a-${match.index}`}
          onClick={() => onNavigate?.(anchor)}
          className="text-blue-400 hover:underline hover:text-blue-300 transition-colors inline"
        >
          {match[1]}
        </button>
      );
    } else if (match[2].startsWith('page:')) {
      // Page navigation link: [text](page:PageTitle)
      const pageTitle = match[2].slice(5);
      parts.push(
        <button
          key={`${lineIdx}-p-${match.index}`}
          onClick={() => onNavigate?.(`page:${pageTitle}`)}
          className="text-purple-400 hover:underline hover:text-purple-300 transition-colors inline"
        >
          📄 {match[1]}
        </button>
      );
    } else {
      // External link
      parts.push(
        <a
          key={`${lineIdx}-${match.index}`}
          href={match[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-400 hover:underline"
        >
          {match[1]}
        </a>
      );
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < line.length) parts.push(line.slice(lastIndex));
  return parts.length > 0 ? <>{parts}</> : line;
}

export function AnnouncementDetailModal({
  content,
  isOwner,
  onEdit,
  onClose,
  roomId,
}: {
  content: string;
  isOwner?: boolean;
  onEdit: () => void;
  onClose: () => void;
  roomId?: string;
}) {
  const { t } = useTranslation();
  const pages = parseAnnouncementPages(content);
  const [activePage, setActivePage] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  const handleNavigate = (target: string) => {
    if (target.startsWith('page:')) {
      const pageName = target.slice(5);
      const idx = pages.findIndex((p) => p.title === pageName);
      if (idx >= 0) setActivePage(idx);
      scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      // Scroll to anchor
      const el = scrollRef.current?.querySelector(`#${CSS.escape(target)}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const currentPage = pages[activePage];

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50" onClick={onClose}>
      <div className="bg-dark-bg-elevated border border-dark-border rounded-xl shadow-lg w-[520px] max-h-[80vh] overflow-hidden flex flex-col" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center gap-2 px-4 py-3 border-b border-[var(--color-border)] bg-[var(--color-bg-elevated)]">
          <Megaphone size={16} className="text-[var(--color-text-secondary)]" />
          <h3 className="text-sm font-semibold text-[var(--color-text)] flex-1">{t('chat.announcement')}</h3>
          {isOwner && (
            <button onClick={onEdit} className="text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-text)] px-2 py-1 rounded hover:bg-[var(--color-bg-tertiary)] transition-colors">
              <Edit2 size={14} />
            </button>
          )}
          <button onClick={onClose} className="text-dark-text-tertiary hover:text-dark-text">
            <X size={16} />
          </button>
        </div>

        {/* Page tabs (only if multiple pages) */}
        {pages.length > 1 && (
          <div className="flex border-b border-dark-border bg-dark-bg-secondary overflow-x-auto scrollbar-hide">
            {pages.map((page, idx) => (
              <button
                key={idx}
                onClick={() => { setActivePage(idx); scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' }); }}
                className={`px-4 py-2 text-xs font-medium whitespace-nowrap border-b-2 transition-colors ${
                  idx === activePage
                    ? 'border-[var(--color-text-secondary)] text-[var(--color-text)] bg-[var(--color-bg-tertiary)]'
                    : 'border-transparent text-dark-text-tertiary hover:text-dark-text-secondary hover:bg-dark-bg-tertiary'
                }`}
              >
                {page.title}
              </button>
            ))}
          </div>
        )}

        {/* Content */}
        <div ref={scrollRef} className="overflow-y-auto flex-1 p-4">
          {currentPage ? (
            <div className="prose prose-invert prose-sm max-w-none">
              {renderAnnouncementContent(currentPage.content, handleNavigate)}
            </div>
          ) : (
            <p className="text-sm text-dark-text-tertiary text-center py-8">{t('chat.noAnnouncement')}</p>
          )}
        </div>
      </div>
    </div>
  );
}

export function AnnouncementEditorModal({
  value,
  onChange,
  isSaving,
  onSave,
  onClose,
  roomId,
}: {
  value: string;
  onChange: (v: string) => void;
  isSaving: boolean;
  onSave: () => void;
  onClose: () => void;
  roomId?: string;
}) {
  const { t } = useTranslation();
  const [showPreview, setShowPreview] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const previewScrollRef = useRef<HTMLDivElement>(null);

  const pages = parseAnnouncementPages(value);
  const [previewPage, setPreviewPage] = useState(0);

  const insertAtCursor = (text: string) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const newValue = value.slice(0, start) + text + value.slice(end);
    onChange(newValue);
    setTimeout(() => {
      ta.focus();
      ta.selectionStart = ta.selectionEnd = start + text.length;
    }, 0);
  };

  const handlePreviewNavigate = (target: string) => {
    if (target.startsWith('page:')) {
      const pageName = target.slice(5);
      const idx = pages.findIndex((p) => p.title === pageName);
      if (idx >= 0) setPreviewPage(idx);
      previewScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      const el = previewScrollRef.current?.querySelector(`#${CSS.escape(target)}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50">
      <div className="bg-dark-bg-elevated border border-dark-border rounded-xl shadow-lg w-[640px] max-h-[85vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center gap-2 px-4 py-3 border-b border-dark-border">
          <Megaphone size={16} className="text-blue-400" />
          <h3 className="text-sm font-semibold flex-1">공지사항 편집</h3>
          <div className="flex items-center bg-dark-bg-tertiary rounded-lg p-0.5">
            <button
              onClick={() => setShowPreview(false)}
              className={`px-2.5 py-1 text-[10px] font-medium rounded-md transition-colors ${!showPreview ? 'bg-dark-bg-elevated text-dark-text shadow-sm' : 'text-dark-text-tertiary'}`}
            >
              편집
            </button>
            <button
              onClick={() => { setShowPreview(true); setPreviewPage(0); }}
              className={`px-2.5 py-1 text-[10px] font-medium rounded-md transition-colors ${showPreview ? 'bg-dark-bg-elevated text-dark-text shadow-sm' : 'text-dark-text-tertiary'}`}
            >
              미리보기
            </button>
          </div>
          <button onClick={onClose} className="text-dark-text-tertiary hover:text-dark-text ml-1">
            <X size={16} />
          </button>
        </div>

        {/* Toolbar */}
        <div className="px-4 py-2 border-b border-dark-border/50 flex items-center gap-1.5 flex-wrap">
          <button onClick={() => insertAtCursor('# ')} className="px-2 py-1 text-[10px] bg-dark-bg-tertiary hover:bg-dark-border rounded transition-colors text-dark-text-secondary" title="제목">H1</button>
          <button onClick={() => insertAtCursor('## ')} className="px-2 py-1 text-[10px] bg-dark-bg-tertiary hover:bg-dark-border rounded transition-colors text-dark-text-secondary" title="소제목">H2</button>
          <button onClick={() => insertAtCursor('### ')} className="px-2 py-1 text-[10px] bg-dark-bg-tertiary hover:bg-dark-border rounded transition-colors text-dark-text-secondary" title="소소제목">H3</button>
          <div className="w-px h-4 bg-dark-border mx-0.5" />
          <button onClick={() => insertAtCursor('**텍스트**')} className="px-2 py-1 text-[10px] bg-dark-bg-tertiary hover:bg-dark-border rounded transition-colors text-dark-text-secondary font-bold" title="굵게">B</button>
          <button onClick={() => insertAtCursor('- ')} className="px-2 py-1 text-[10px] bg-dark-bg-tertiary hover:bg-dark-border rounded transition-colors text-dark-text-secondary" title="목록">• 목록</button>
          <button onClick={() => insertAtCursor('> ')} className="px-2 py-1 text-[10px] bg-dark-bg-tertiary hover:bg-dark-border rounded transition-colors text-dark-text-secondary" title="인용">❝ 인용</button>
          <button onClick={() => insertAtCursor('---\n')} className="px-2 py-1 text-[10px] bg-dark-bg-tertiary hover:bg-dark-border rounded transition-colors text-dark-text-secondary" title="구분선">─ 구분</button>
          <div className="w-px h-4 bg-dark-border mx-0.5" />
          <button onClick={() => insertAtCursor('[링크 텍스트](https://example.com)')} className="px-2 py-1 text-[10px] bg-dark-bg-tertiary hover:bg-dark-border rounded transition-colors text-blue-400" title="외부 링크">🔗 링크</button>
          <button onClick={() => insertAtCursor('[섹션으로 이동](#섹션-이름)')} className="px-2 py-1 text-[10px] bg-dark-bg-tertiary hover:bg-dark-border rounded transition-colors text-green-400" title="내부 앵커 링크">⚓ 앵커</button>
          <button onClick={() => insertAtCursor('[다른 페이지로 이동](page:페이지 이름)')} className="px-2 py-1 text-[10px] bg-dark-bg-tertiary hover:bg-dark-border rounded transition-colors text-purple-400" title="페이지 링크">📄 페이지링크</button>
          <button onClick={() => insertAtCursor('\n\n===PAGE: 새 페이지===\n\n')} className="px-2 py-1 text-[10px] bg-blue-500/20 hover:bg-blue-500/30 rounded transition-colors text-blue-400 font-medium" title="새 페이지 추가">+ 페이지</button>
        </div>

        {/* Editor / Preview */}
        {!showPreview ? (
          <textarea
            ref={textareaRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="flex-1 min-h-[300px] p-4 bg-dark-bg text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none resize-none font-mono leading-relaxed"
            placeholder={"# 공지사항 제목\n\n내용을 입력하세요...\n\n===PAGE: 규칙===\n\n## 채팅방 규칙\n- 규칙 1\n- 규칙 2\n\n[메인으로 돌아가기](page:메인)"}
          />
        ) : (
          <div className="flex-1 flex flex-col min-h-[300px]">
            {pages.length > 1 && (
              <div className="flex border-b border-dark-border bg-dark-bg-secondary overflow-x-auto scrollbar-hide">
                {pages.map((page, idx) => (
                  <button
                    key={idx}
                    onClick={() => { setPreviewPage(idx); previewScrollRef.current?.scrollTo({ top: 0 }); }}
                    className={`px-4 py-2 text-xs font-medium whitespace-nowrap border-b-2 transition-colors ${
                      idx === previewPage
                        ? 'border-blue-400 text-blue-400 bg-blue-500/5'
                        : 'border-transparent text-dark-text-tertiary hover:text-dark-text-secondary'
                    }`}
                  >
                    {page.title}
                  </button>
                ))}
              </div>
            )}
            <div ref={previewScrollRef} className="overflow-y-auto flex-1 p-4">
              <div className="prose prose-invert prose-sm max-w-none">
                {pages[previewPage] ? renderAnnouncementContent(pages[previewPage].content, handlePreviewNavigate) : <p className="text-dark-text-tertiary text-center">내용 없음</p>}
              </div>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-dark-border">
          <span className="text-[10px] text-dark-text-tertiary">
            페이지 구분: ===PAGE: 이름=== | 앵커: [텍스트](#id) | 페이지링크: [텍스트](page:이름)
          </span>
          <div className="flex gap-2">
            <button onClick={onClose} className="px-3 py-1.5 text-xs text-dark-text-secondary hover:bg-dark-bg-tertiary rounded-lg transition-colors">
              취소
            </button>
            <button
              onClick={onSave}
              disabled={isSaving}
              className="px-4 py-1.5 text-xs bg-blue-500 text-white rounded-lg hover:bg-blue-400 disabled:opacity-30 transition-colors font-medium"
            >
              {isSaving ? t('chat.saving') : t('common.save')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
