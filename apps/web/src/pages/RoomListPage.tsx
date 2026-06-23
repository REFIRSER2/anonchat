import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Plus, Hash, Users, X, Upload, Lock, MessageCircle, ChevronDown, ChevronRight, ChevronUp, ChevronLeft, Compass, Heart, Star, LogOut, BellOff, Bell, Check, XCircle, Mail, UsersRound, FolderPlus, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { Virtuoso } from 'react-virtuoso';
import {
  useRoomStore,
  useAuthStore,
  getPresignedUrl,
  getMyRooms,
  getRooms,
  getFriends,
  createDMRoom,
  inviteToGroupRoom,
  getSocket,
  SERVER_EVENTS,
  markRoomAsRead,
  leaveRoom,
  getRoomCategories,
  createRoomCategoryApi,
  updateRoomCategoryApi,
  deleteRoomCategoryApi,
  assignRoomToCategory,
  removeRoomFromCategory,
  acceptInvitation as acceptInvitationApi,
  declineInvitation as declineInvitationApi,
  getPopularHashtags,
} from '@anon-chat/shared';
import type { Room, FriendUser, LastMessage, RoomCategory, RoomInvitation } from '@anon-chat/shared';
import { useTranslation } from 'react-i18next';

function formatRelativeTime(dateStr: string, t?: (key: string, opts?: any) => string): string {
  const now = new Date();
  const date = new Date(dateStr);
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  const diffHour = Math.floor(diffMs / 3600000);

  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  // Today: show relative time + AM/PM
  if (isToday) {
    if (diffMin < 1) return t ? t('common.justNow') : '방금';
    if (diffMin < 60) return t ? t('common.minutesAgo', { count: diffMin }) : `${diffMin}분 전`;
    const ampm = date.getHours() < 12 ? '오전' : '오후';
    const h = date.getHours() % 12 || 12;
    const m = String(date.getMinutes()).padStart(2, '0');
    return `${ampm} ${h}:${m}`;
  }

  // Check if yesterday
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate()
  ) {
    return t ? t('common.yesterday') : '어제';
  }

  // Non-today: YYYY-MM-DD format
  const y = date.getFullYear();
  const mo = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${mo}-${d}`;
}

function getLastMessagePreview(lastMessage: LastMessage, t?: (key: string) => string): string {
  switch (lastMessage.type) {
    case 'image':
      return t ? t('chat.photo') : '사진';
    case 'file':
      return t ? t('chat.file') : '파일';
    case 'emoji':
      return t ? t('chat.emoji') : '이모지';
    case 'system':
      return lastMessage.content;
    default:
      return lastMessage.content;
  }
}

type TabType = 'my' | 'open';
type CommunitySubTab = 'joined' | 'explore';
type CreateModalType = 'open' | 'private' | 'dm' | 'group' | null;

export default function RoomListPage() {
  const { t } = useTranslation();

  // Last room persistence removed — no cleanup needed

  const [activeTab, setActiveTab] = useState<TabType>('my');
  const [communitySubTab, setCommunitySubTab] = useState<CommunitySubTab>('joined');
  const [searchQuery, setSearchQuery] = useState('');
  const [createModalType, setCreateModalType] = useState<CreateModalType>(null);
  const [showDropdown, setShowDropdown] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Inline community explore state
  const [exploreSearchQuery, setExploreSearchQuery] = useState('');
  const [exploreHashtagQuery, setExploreHashtagQuery] = useState('');
  const [exploreRooms, setExploreRooms] = useState<Room[]>([]);
  const [exploreLoading, setExploreLoading] = useState(false);
  const [exploreSearching, setExploreSearching] = useState(false);
  const [exploreSearchMode, setExploreSearchMode] = useState<'name' | 'hashtag'>('name');
  const [exploreSelectedRoom, setExploreSelectedRoom] = useState<Room | null>(null);
  const [exploreJoinPassword, setExploreJoinPassword] = useState('');
  const [exploreJoinProfileType, setExploreJoinProfileType] = useState<'anonymous' | 'main'>('anonymous');
  const [exploreJoinError, setExploreJoinError] = useState('');
  const [exploreJoinSubmitting, setExploreJoinSubmitting] = useState(false);
  const exploreInitialLoad = useRef(false);
  const [popularHashtags, setPopularHashtags] = useState<string[]>([]);

  // My rooms state (managed locally, not from the store)
  const [myRooms, setMyRooms] = useState<Room[]>([]);
  const [myRoomsLoading, setMyRoomsLoading] = useState(false);
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});

  // Room categories state
  const [roomCategories, setRoomCategories] = useState<RoomCategory[]>([]);
  const [showCreateRoomCategory, setShowCreateRoomCategory] = useState(false);
  const [newRoomCategoryName, setNewRoomCategoryName] = useState('');

  // Drag-and-drop state
  const [draggedRoomId, setDraggedRoomId] = useState<string | null>(null);
  const [draggedCategoryId, setDraggedCategoryId] = useState<string | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);

  // Room order per container (persisted to localStorage)
  // Keys: categoryId, 'uncategorized', 'flat-my', 'flat-open'
  const [roomOrder, setRoomOrder] = useState<Record<string, string[]>>(() => {
    try {
      return JSON.parse(localStorage.getItem('anonchat_room_order') || '{}');
    } catch { return {}; }
  });

  // Category order (persisted to localStorage)
  const [categoryOrder, setCategoryOrder] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('anonchat_category_order') || '[]');
    } catch { return []; }
  });

  const navigate = useNavigate();
  const isElectron = !!(window as any).electronAPI?.isElectron;

  // Invitation state
  const [invitations, setInvitations] = useState<RoomInvitation[]>([]);
  const [invitationsCollapsed, setInvitationsCollapsed] = useState(false);
  const [invAcceptingId, setInvAcceptingId] = useState<string | null>(null);
  const [invNicknameInput, setInvNicknameInput] = useState('');
  const [invProcessingId, setInvProcessingId] = useState<string | null>(null);
  const [invError, setInvError] = useState('');

  // Invitations are now pushed via socket events (invitation:init on connect, invitation:new on new invite)
  // No polling needed

  const pendingInvitations = invitations.filter((inv) => inv.status === 'pending');

  // Unread counts are now pushed via socket event (unread:counts:init on connect)
  // No polling needed

  // Fetch room categories
  const fetchRoomCategories = useCallback(async () => {
    try {
      const result = await getRoomCategories();
      setRoomCategories(result.data);
    } catch {
      // silent
    }
  }, []);

  // Fetch my rooms once on mount (both tabs derive from this data)
  const fetchMyRooms = useCallback(async () => {
    setMyRoomsLoading(true);
    try {
      const result = await getMyRooms();
      setMyRooms(result.data);
    } catch {
      // silent
    } finally {
      setMyRoomsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMyRooms();
    fetchRoomCategories();
  }, [fetchMyRooms, fetchRoomCategories]);

  // Re-fetch rooms on window focus (Electron multi-window support)
  // Unread counts and invitations are maintained via socket events
  useEffect(() => {
    const handleFocus = () => { fetchMyRooms(); };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [fetchMyRooms]);

  // Socket-based unread counts + invitations (no polling)
  useEffect(() => {
    const socket = getSocket();
    const handleUnreadInit = (data: Record<string, number>) => {
      setUnreadCounts(data);
    };
    const handleInvitationInit = (data: RoomInvitation[]) => {
      setInvitations(data);
    };
    const handleInvitationNew = (data: RoomInvitation) => {
      setInvitations((prev) => [data, ...prev.filter((inv) => inv.id !== data.id)]);
    };
    socket.on(SERVER_EVENTS.UNREAD_COUNTS_INIT, handleUnreadInit);
    socket.on(SERVER_EVENTS.INVITATION_INIT, handleInvitationInit);
    socket.on(SERVER_EVENTS.INVITATION_NEW, handleInvitationNew);
    return () => {
      socket.off(SERVER_EVENTS.UNREAD_COUNTS_INIT, handleUnreadInit);
      socket.off(SERVER_EVENTS.INVITATION_INIT, handleInvitationInit);
      socket.off(SERVER_EVENTS.INVITATION_NEW, handleInvitationNew);
    };
  }, []);

  // Invitation action handlers
  const handleInvAcceptClick = (invitationId: string) => {
    setInvAcceptingId(invitationId);
    setInvNicknameInput('');
    setInvError('');
  };

  const handleInvConfirmAccept = async (invitationId: string) => {
    if (invNicknameInput.trim().length < 2 || invProcessingId) return;

    setInvProcessingId(invitationId);
    setInvError('');
    try {
      await acceptInvitationApi(invitationId, invNicknameInput.trim());
      setInvAcceptingId(null);
      // Remove accepted invitation from local state (no polling needed)
      setInvitations((prev) => prev.filter((inv) => inv.id !== invitationId));
      fetchMyRooms();
      const inv = invitations.find((i) => i.id === invitationId);
      if (inv) {
        if (isElectron) {
          (window as any).electronAPI.openWindow(`/room/${inv.roomId}?child=1`, {
            width: 480,
            height: 640,
            title: inv.room?.title || 'Chat',
          });
        } else {
          navigate(`/room/${inv.roomId}`);
        }
      }
    } catch (err: any) {
      setInvError(err.response?.data?.error?.message || '초대 수락에 실패했습니다');
    } finally {
      setInvProcessingId(null);
    }
  };

  const handleInvDecline = async (invitationId: string) => {
    if (invProcessingId) return;

    setInvProcessingId(invitationId);
    try {
      await declineInvitationApi(invitationId);
      // Remove declined invitation from local state (no polling needed)
      setInvitations((prev) => prev.filter((inv) => inv.id !== invitationId));
    } catch {
      // silent
    } finally {
      setInvProcessingId(null);
    }
  };

  // Listen for room deletion events to remove deleted rooms from the list
  useEffect(() => {
    const socket = getSocket();
    const handleRoomDeleted = ({ roomId }: { roomId: string }) => {
      setMyRooms((prev) => prev.filter((r) => r.id !== roomId));
    };
    socket.on(SERVER_EVENTS.ROOM_DELETED, handleRoomDeleted);
    return () => { socket.off(SERVER_EVENTS.ROOM_DELETED, handleRoomDeleted); };
  }, []);

  // Listen for member join/leave/kick events to update room member counts in real-time
  useEffect(() => {
    const socket = getSocket();
    const handleMemberJoined = ({ roomId }: { roomId: string }) => {
      setMyRooms((prev) => prev.map((r) =>
        r.id === roomId ? { ...r, memberCount: r.memberCount + 1 } : r,
      ));
    };
    const handleMemberLeft = ({ roomId }: { roomId: string }) => {
      setMyRooms((prev) => prev.map((r) =>
        r.id === roomId ? { ...r, memberCount: Math.max(0, r.memberCount - 1) } : r,
      ));
    };
    const handleMemberKicked = ({ roomId }: { roomId: string }) => {
      setMyRooms((prev) => prev.map((r) =>
        r.id === roomId ? { ...r, memberCount: Math.max(0, r.memberCount - 1) } : r,
      ));
    };
    socket.on(SERVER_EVENTS.ROOM_MEMBER_JOINED, handleMemberJoined);
    socket.on(SERVER_EVENTS.ROOM_MEMBER_LEFT, handleMemberLeft);
    socket.on(SERVER_EVENTS.ROOM_MEMBER_KICKED, handleMemberKicked);
    return () => {
      socket.off(SERVER_EVENTS.ROOM_MEMBER_JOINED, handleMemberJoined);
      socket.off(SERVER_EVENTS.ROOM_MEMBER_LEFT, handleMemberLeft);
      socket.off(SERVER_EVENTS.ROOM_MEMBER_KICKED, handleMemberKicked);
    };
  }, []);

  // Listen for new messages to update lastMessage in room list + increment unread counts
  useEffect(() => {
    const socket = getSocket();
    const handleNewMessage = (data: any) => {
      const newLastMessage: LastMessage = {
        content: data.content,
        type: data.type,
        senderNickname: data.senderNickname,
        createdAt: data.createdAt || new Date().toISOString(),
      };
      setMyRooms((prev) => {
        const updated = prev.map((r) =>
          r.id === data.roomId ? { ...r, lastMessage: newLastMessage } : r
        );
        // Re-sort by last activity
        updated.sort((a, b) => {
          const aTime = a.lastMessage ? new Date(a.lastMessage.createdAt).getTime() : new Date(a.createdAt).getTime();
          const bTime = b.lastMessage ? new Date(b.lastMessage.createdAt).getTime() : new Date(b.createdAt).getTime();
          return bTime - aTime;
        });
        return updated;
      });

      // Increment unread count for this room (skip own messages)
      const currentUserId = useAuthStore.getState().user?.id;
      if (data.userId !== currentUserId) {
        setUnreadCounts((prev) => ({
          ...prev,
          [data.roomId]: (prev[data.roomId] || 0) + 1,
        }));
      }
    };
    socket.on(SERVER_EVENTS.CHAT_MESSAGE_NEW, handleNewMessage);
    return () => { socket.off(SERVER_EVENTS.CHAT_MESSAGE_NEW, handleNewMessage); };
  }, []);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    }
    if (showDropdown) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [showDropdown]);

  const handleRoomClick = (roomId: string, title: string) => {
    // Clear unread badge immediately when opening a room
    setUnreadCounts((prev) => { const n = { ...prev }; delete n[roomId]; return n; });
    // Mark as read server-side
    markRoomAsRead(roomId).catch(() => {});

    if (isElectron) {
      (window as any).electronAPI.openWindow(`/room/${roomId}?child=1`, {
        width: 480,
        height: 640,
        title: title || 'Chat',
      });
    } else {
      navigate(`/room/${roomId}`);
    }
  };

  // Context menu state
  const [contextMenu, setContextMenu] = useState<{ room: Room; position: { x: number; y: number } } | null>(null);
  const [mutedRooms, setMutedRooms] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(localStorage.getItem('mutedRooms') || '{}'); } catch { return {}; }
  });
  const [favoriteRooms, setFavoriteRooms] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(localStorage.getItem('favoriteRooms') || '{}'); } catch { return {}; }
  });

  const handleContextMenu = (e: React.MouseEvent, room: Room) => {
    e.preventDefault();
    setContextMenu({ room, position: { x: e.clientX, y: e.clientY } });
  };

  const handleContextAction = async (action: string, room: Room) => {
    setContextMenu(null);
    switch (action) {
      case 'open':
        handleRoomClick(room.id, room.title);
        break;
      case 'markRead':
        try {
          await markRoomAsRead(room.id);
          setUnreadCounts(prev => { const n = { ...prev }; delete n[room.id]; return n; });
        } catch { /* silent */ }
        break;
      case 'mute': {
        const updated = { ...mutedRooms };
        if (updated[room.id]) { delete updated[room.id]; } else { updated[room.id] = true; }
        setMutedRooms(updated);
        localStorage.setItem('mutedRooms', JSON.stringify(updated));
        break;
      }
      case 'favorite': {
        const updated = { ...favoriteRooms };
        if (updated[room.id]) { delete updated[room.id]; } else { updated[room.id] = true; }
        setFavoriteRooms(updated);
        localStorage.setItem('favoriteRooms', JSON.stringify(updated));
        break;
      }
      case 'leave':
        if (window.confirm(t('rooms.leaveRoomConfirm', { title: room.title }))) {
          try {
            await leaveRoom(room.id);
            setMyRooms(prev => prev.filter(r => r.id !== room.id));
          } catch { /* silent */ }
        }
        break;
      default:
        // Handle category assignment: "assign-cat-{categoryId}"
        if (action.startsWith('assign-cat-')) {
          const catId = action.replace('assign-cat-', '');
          try {
            await assignRoomToCategory(catId, room.id);
            fetchRoomCategories();
          } catch { /* silent */ }
        }
        // Handle category removal: "remove-cat-{categoryId}"
        if (action.startsWith('remove-cat-')) {
          const catId = action.replace('remove-cat-', '');
          try {
            await removeRoomFromCategory(catId, room.id);
            fetchRoomCategories();
          } catch { /* silent */ }
        }
        break;
    }
  };

  // Room category handlers
  const handleCreateRoomCategory = async () => {
    if (!newRoomCategoryName.trim()) return;
    try {
      await createRoomCategoryApi(newRoomCategoryName.trim());
      setNewRoomCategoryName('');
      setShowCreateRoomCategory(false);
      fetchRoomCategories();
    } catch { /* silent */ }
  };

  const handleToggleRoomCategoryCollapse = async (categoryId: string, currentState: boolean) => {
    try {
      await updateRoomCategoryApi(categoryId, { isCollapsed: !currentState });
      setRoomCategories(prev =>
        prev.map(c => c.id === categoryId ? { ...c, isCollapsed: !currentState } : c)
      );
    } catch { /* silent */ }
  };

  const handleDeleteRoomCategory = async (categoryId: string) => {
    if (!confirm(t('rooms.confirmDeleteCategory'))) return;
    try {
      await deleteRoomCategoryApi(categoryId);
      fetchRoomCategories();
    } catch { /* silent */ }
  };

  const handleRenameRoomCategory = async (categoryId: string, newName: string) => {
    try {
      await updateRoomCategoryApi(categoryId, { name: newName });
      fetchRoomCategories();
    } catch { /* silent */ }
  };

  // --- Drag-and-drop helpers ---

  // Apply custom room order within a container
  const applyRoomOrder = useCallback((rooms: Room[], containerKey: string): Room[] => {
    const order = roomOrder[containerKey];
    if (!order || order.length === 0) return rooms;
    const orderIndex = new Map(order.map((id, idx) => [id, idx]));
    return [...rooms].sort((a, b) => {
      const idxA = orderIndex.get(a.id) ?? Infinity;
      const idxB = orderIndex.get(b.id) ?? Infinity;
      if (idxA === Infinity && idxB === Infinity) return 0;
      return idxA - idxB;
    });
  }, [roomOrder]);

  // Apply custom category order
  const applyCategoryOrder = useCallback((categories: RoomCategory[]): RoomCategory[] => {
    if (categoryOrder.length === 0) return categories;
    const orderIndex = new Map(categoryOrder.map((id, idx) => [id, idx]));
    return [...categories].sort((a, b) => {
      const idxA = orderIndex.get(a.id) ?? Infinity;
      const idxB = orderIndex.get(b.id) ?? Infinity;
      if (idxA === Infinity && idxB === Infinity) return 0;
      return idxA - idxB;
    });
  }, [categoryOrder]);

  // Room drag handlers
  const handleRoomDragStart = useCallback((roomId: string) => {
    setDraggedRoomId(roomId);
    setDraggedCategoryId(null);
  }, []);

  const handleRoomDragOver = useCallback((roomId: string) => {
    setDragOverTarget(roomId);
  }, []);

  const handleRoomDragEnd = useCallback(() => {
    setDraggedRoomId(null);
    setDragOverTarget(null);
  }, []);

  const handleRoomDrop = useCallback((targetRoomId: string, containerKey: string, containerRooms: Room[]) => {
    if (!draggedRoomId || draggedRoomId === targetRoomId) {
      setDraggedRoomId(null);
      setDragOverTarget(null);
      return;
    }

    const currentOrder = roomOrder[containerKey] || containerRooms.map(r => r.id);
    // Ensure both IDs exist in the order list
    const orderedIds = [...currentOrder];
    if (!orderedIds.includes(draggedRoomId)) orderedIds.push(draggedRoomId);
    if (!orderedIds.includes(targetRoomId)) orderedIds.push(targetRoomId);

    // Remove dragged from current position
    const filtered = orderedIds.filter(id => id !== draggedRoomId);
    // Find target index and insert before it
    const targetIdx = filtered.indexOf(targetRoomId);
    filtered.splice(targetIdx, 0, draggedRoomId);

    const newOrder = { ...roomOrder, [containerKey]: filtered };
    setRoomOrder(newOrder);
    localStorage.setItem('anonchat_room_order', JSON.stringify(newOrder));
    setDraggedRoomId(null);
    setDragOverTarget(null);
  }, [draggedRoomId, roomOrder]);

  // Category drag handlers
  const handleCategoryDragStart = useCallback((categoryId: string) => {
    setDraggedCategoryId(categoryId);
    setDraggedRoomId(null);
  }, []);

  const handleCategoryDrop = useCallback((targetCategoryId: string) => {
    if (!draggedCategoryId || draggedCategoryId === targetCategoryId) {
      setDraggedCategoryId(null);
      setDragOverTarget(null);
      return;
    }

    const orderedIds = categoryOrder.length > 0
      ? [...categoryOrder]
      : roomCategories.map(c => c.id);

    // Ensure both IDs exist
    if (!orderedIds.includes(draggedCategoryId)) orderedIds.push(draggedCategoryId);
    if (!orderedIds.includes(targetCategoryId)) orderedIds.push(targetCategoryId);

    const filtered = orderedIds.filter(id => id !== draggedCategoryId);
    const targetIdx = filtered.indexOf(targetCategoryId);
    filtered.splice(targetIdx, 0, draggedCategoryId);

    setCategoryOrder(filtered);
    localStorage.setItem('anonchat_category_order', JSON.stringify(filtered));
    setDraggedCategoryId(null);
    setDragOverTarget(null);
  }, [draggedCategoryId, categoryOrder, roomCategories]);

  const handleCategoryDragEnd = useCallback(() => {
    setDraggedCategoryId(null);
    setDragOverTarget(null);
  }, []);

  const handleCategoryDragOver = useCallback((categoryId: string) => {
    setDragOverTarget(`cat:${categoryId}`);
  }, []);

  const handleCategoryDragLeave = useCallback((categoryId: string) => {
    setDragOverTarget((prev) => prev === `cat:${categoryId}` ? null : prev);
  }, []);

  // Inline explore: load rooms when explore sub-tab is active
  const loadExploreRooms = useCallback(async (params?: { search?: string; hashtag?: string }, initial = false) => {
    if (initial) setExploreLoading(true);
    else setExploreSearching(true);
    try {
      const result = await getRooms(params);
      setExploreRooms(result.data);
    } catch {
      // silent
    } finally {
      setExploreLoading(false);
      setExploreSearching(false);
    }
  }, []);

  // Load explore rooms when community explore sub-tab is active
  useEffect(() => {
    if (activeTab !== 'open' || communitySubTab !== 'explore') return;
    if (!exploreInitialLoad.current) {
      exploreInitialLoad.current = true;
      loadExploreRooms(undefined, true);
      return;
    }
    const timer = setTimeout(() => {
      if (exploreSearchMode === 'name') {
        loadExploreRooms(exploreSearchQuery.trim() ? { search: exploreSearchQuery.trim() } : undefined);
      } else {
        const tag = exploreHashtagQuery.trim().replace('#', '');
        loadExploreRooms(tag ? { hashtag: tag } : undefined);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [activeTab, communitySubTab, exploreSearchQuery, exploreHashtagQuery, exploreSearchMode, loadExploreRooms]);

  // Reset explore initial load when switching away from community tab
  useEffect(() => {
    if (activeTab !== 'open') {
      exploreInitialLoad.current = false;
    }
  }, [activeTab]);

  // Fetch popular hashtags on mount
  useEffect(() => {
    getPopularHashtags().then((tags: string[]) => setPopularHashtags(tags)).catch(() => {});
  }, []);

  const authUser = useAuthStore((s) => s.user);
  const joinRoom = useRoomStore((s) => s.joinRoom);

  const handleExploreOpenDetail = (room: Room) => {
    setExploreSelectedRoom(room);
    setExploreJoinPassword('');
    setExploreJoinProfileType('anonymous');
    setExploreJoinError('');
    if (isElectron) {
      (window as any).electronAPI.openWindow(`/explore/room/${room.id}?child=1`, {
        width: 420, height: 640, title: room.title,
      });
      setExploreSelectedRoom(null);
    }
  };

  const handleExploreJoinSubmit = async () => {
    if (!exploreSelectedRoom || exploreJoinSubmitting) return;
    const nickname = exploreJoinProfileType === 'main'
      ? (authUser?.nickname || 'User')
      : (authUser?.anonNickname || 'Anonymous');
    setExploreJoinSubmitting(true);
    setExploreJoinError('');
    try {
      await joinRoom(exploreSelectedRoom.id, nickname, exploreJoinPassword || undefined, exploreJoinProfileType);
      (window as any).electronAPI?.broadcastDataUpdate?.({ type: 'room-joined', roomId: exploreSelectedRoom.id });
      setExploreSelectedRoom(null);
      fetchMyRooms();
      setCommunitySubTab('joined');
      handleRoomClick(exploreSelectedRoom.id, exploreSelectedRoom.title);
    } catch (err: any) {
      setExploreJoinError(err.response?.data?.error?.message || t('rooms.joinFailed'));
    } finally {
      setExploreJoinSubmitting(false);
    }
  };

  // "내 채팅방" = DM + private rooms only (friends/private chats)
  // "커뮤니티" = joined open rooms only
  const myPrivateRooms = myRooms.filter((r) => r.roomType !== 'open');
  const myOpenRooms = myRooms.filter((r) => r.roomType === 'open');

  // Total unread counts per section
  const myPrivateUnread = myPrivateRooms.reduce((sum, r) => sum + (unreadCounts[r.id] || 0), 0);
  const myOpenUnread = myOpenRooms.reduce((sum, r) => sum + (unreadCounts[r.id] || 0), 0);

  const displayRooms = activeTab === 'my' ? myPrivateRooms : myOpenRooms;

  // Filter by search query
  const filteredRooms = searchQuery.trim()
    ? displayRooms.filter((r) =>
        r.title.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
        r.description?.toLowerCase().includes(searchQuery.trim().toLowerCase())
      )
    : displayRooms;

  // Apply category ordering
  const orderedCategories = applyCategoryOrder(roomCategories);

  const searchInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="flex flex-col h-full bg-dark-bg">
      {/* Header */}
      <div className="px-5 pt-6 pb-4 bg-dark-bg border-b border-dark-border">
        <div className="flex items-center justify-between mb-4">
          <h1 className="text-lg font-bold text-dark-text">채팅</h1>
          <div className="flex items-center gap-1.5">
            {/* Create room dropdown button */}
            <div className="relative" ref={dropdownRef}>
              <button
                onClick={() => setShowDropdown(!showDropdown)}
                className="flex items-center gap-1.5 px-4 py-2 bg-dark-bg-tertiary text-dark-text-secondary text-sm font-semibold hover:bg-dark-bg-secondary transition-colors"
              >
                <Plus size={16} /> {t('rooms.newRoom')}
              </button>
              {showDropdown && (
                <div className="absolute right-0 top-full mt-1 w-48 bg-dark-bg-elevated border border-dark-border rounded-xl shadow-lg z-50 overflow-hidden">
                  <button
                    onClick={() => { setCreateModalType('open'); setShowDropdown(false); }}
                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-left hover:bg-dark-bg-tertiary transition-colors"
                  >
                    <MessageCircle size={16} className="text-dark-text-secondary" />
                    <span>{t('rooms.communityOpen')}</span>
                  </button>
                  <button
                    onClick={() => { setCreateModalType('private'); setShowDropdown(false); }}
                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-left hover:bg-dark-bg-tertiary transition-colors"
                  >
                    <Lock size={16} className="text-dark-text-secondary" />
                    <span>{t('rooms.privateRoom')}</span>
                  </button>
                  <button
                    onClick={() => { setCreateModalType('group'); setShowDropdown(false); }}
                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-left hover:bg-dark-bg-tertiary transition-colors"
                  >
                    <UsersRound size={16} className="text-dark-text-secondary" />
                    <span>{t('rooms.groupChatMenu')}</span>
                  </button>
                  <button
                    onClick={() => { setCreateModalType('dm'); setShowDropdown(false); }}
                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-left hover:bg-dark-bg-tertiary transition-colors"
                  >
                    <Users size={16} className="text-dark-text-secondary" />
                    <span>{t('rooms.dmMenu')}</span>
                  </button>
                </div>
              )}
            </div>
            <button
              onClick={() => setShowCreateRoomCategory(true)}
              className="flex items-center gap-1.5 px-4 py-2 bg-dark-bg-tertiary text-dark-text-secondary text-sm font-semibold hover:bg-dark-bg-secondary transition-colors"
            >
              <FolderPlus size={16} /> 그룹
            </button>
          </div>
        </div>

        {/* Search - always visible */}
        <div className="relative">
          {activeTab === 'open' && communitySubTab === 'explore' && exploreSearchMode === 'hashtag' ? (
            <Hash size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-dark-text-tertiary" />
          ) : (
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-dark-text-tertiary" />
          )}
          <input
            ref={searchInputRef}
            type="text"
            placeholder={
              activeTab === 'open' && communitySubTab === 'explore'
                ? (exploreSearchMode === 'hashtag' ? t('rooms.searchByHashtagPlaceholder') : t('rooms.searchByNamePlaceholder'))
                : (activeTab === 'my' ? t('rooms.searchMyRooms') : t('rooms.searchCommunity'))
            }
            value={
              activeTab === 'open' && communitySubTab === 'explore'
                ? (exploreSearchMode === 'hashtag' ? exploreHashtagQuery : exploreSearchQuery)
                : searchQuery
            }
            onChange={(e) => {
              if (activeTab === 'open' && communitySubTab === 'explore') {
                if (exploreSearchMode === 'hashtag') {
                  setExploreHashtagQuery(e.target.value);
                } else {
                  setExploreSearchQuery(e.target.value);
                }
              } else {
                setSearchQuery(e.target.value);
              }
            }}
            className="w-full pl-9 pr-8 py-2 bg-dark-bg-secondary border border-dark-border text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text-tertiary transition-colors"
          />
          {((activeTab === 'open' && communitySubTab === 'explore')
            ? (exploreSearchMode === 'hashtag' ? exploreHashtagQuery : exploreSearchQuery)
            : searchQuery
          ) && (
            <button
              onClick={() => {
                if (activeTab === 'open' && communitySubTab === 'explore') {
                  setExploreSearchQuery('');
                  setExploreHashtagQuery('');
                } else {
                  setSearchQuery('');
                }
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-dark-text-tertiary hover:text-dark-text"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {/* Main tabs styled as toggle buttons */}
        <div className="flex gap-2 mt-2">
          <button
            onClick={() => { setActiveTab('my'); setSearchQuery(''); }}
            className={`px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === 'my'
                ? 'bg-dark-text text-dark-bg'
                : 'bg-dark-bg-tertiary text-dark-text-secondary hover:bg-dark-bg-secondary'
            }`}
          >
            {t('rooms.myRooms')}{myPrivateUnread > 0 ? ` (${myPrivateUnread >= 100 ? '99+' : myPrivateUnread})` : ''}
          </button>
          <button
            onClick={() => { setActiveTab('open'); setSearchQuery(''); }}
            className={`px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === 'open'
                ? 'bg-dark-text text-dark-bg'
                : 'bg-dark-bg-tertiary text-dark-text-secondary hover:bg-dark-bg-secondary'
            }`}
          >
            {t('rooms.community')}{myOpenUnread > 0 ? ` (${myOpenUnread >= 100 ? '99+' : myOpenUnread})` : ''}
          </button>
        </div>
      </div>

      {/* Community sub-tab buttons (50% width each) */}
      {activeTab === 'open' && (
        <div className="border-b border-dark-border">
          <div className="flex relative">
            <button
              onClick={() => setCommunitySubTab('joined')}
              className={`w-1/2 py-3.5 text-base font-medium transition-colors relative ${
                communitySubTab === 'joined'
                  ? 'text-dark-text'
                  : 'text-dark-text-tertiary hover:text-dark-text-secondary'
              }`}
            >
              내 교류방
              {communitySubTab === 'joined' && (
                <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-16 h-0.5 bg-dark-border" />
              )}
            </button>
            <button
              onClick={() => setCommunitySubTab('explore')}
              className={`w-1/2 py-3.5 text-base font-medium transition-colors relative ${
                communitySubTab === 'explore'
                  ? 'text-dark-text'
                  : 'text-dark-text-tertiary hover:text-dark-text-secondary'
              }`}
            >
              교류방 탐색
              {communitySubTab === 'explore' && (
                <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-16 h-0.5 bg-dark-border" />
              )}
            </button>
          </div>
          {/* Explore search mode toggle: name vs hashtag */}
          {communitySubTab === 'explore' && (
            <div className="flex gap-2 px-5 py-2.5">
              <button
                onClick={() => { setExploreSearchMode('name'); setExploreHashtagQuery(''); }}
                className={`px-3.5 py-1.5 text-sm font-medium transition-colors ${
                  exploreSearchMode === 'name' ? 'bg-dark-text text-dark-bg' : 'bg-dark-bg-tertiary text-dark-text-secondary hover:bg-dark-bg-secondary'
                }`}
              >
                {t('rooms.searchByName')}
              </button>
              <button
                onClick={() => { setExploreSearchMode('hashtag'); setExploreSearchQuery(''); }}
                className={`px-3.5 py-1.5 text-sm font-medium transition-colors ${
                  exploreSearchMode === 'hashtag' ? 'bg-dark-text text-dark-bg' : 'bg-dark-bg-tertiary text-dark-text-secondary hover:bg-dark-bg-secondary'
                }`}
              >
                <span className="flex items-center gap-1"><Hash size={14} /> {t('rooms.searchByHashtag')}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Room List */}
      <div className="flex-1 overflow-y-auto">
        {/* Community: explore sub-tab */}
        {activeTab === 'open' && communitySubTab === 'explore' ? (
          <InlineCommunityExplore
            rooms={exploreRooms}
            isLoading={exploreLoading}
            isSearching={exploreSearching}
            selectedRoom={exploreSelectedRoom}
            joinPassword={exploreJoinPassword}
            joinProfileType={exploreJoinProfileType}
            joinError={exploreJoinError}
            joinSubmitting={exploreJoinSubmitting}
            authUser={authUser}
            onOpenDetail={handleExploreOpenDetail}
            onSelectedRoomClose={() => setExploreSelectedRoom(null)}
            onJoinPasswordChange={setExploreJoinPassword}
            onJoinProfileTypeChange={setExploreJoinProfileType}
            onJoinSubmit={handleExploreJoinSubmit}
            popularHashtags={popularHashtags}
            onHashtagClick={(tag) => {
              setExploreSearchMode('hashtag');
              setExploreSearchQuery('');
              setExploreHashtagQuery(tag);
            }}
            t={t}
          />
        ) : activeTab === 'open' && communitySubTab === 'joined' ? (
        <>
        {/* Pending Invitations Section */}
        {pendingInvitations.length > 0 && (
          <div className="mx-3 mt-2 mb-1 rounded-xl border border-[#5865f2]/30 bg-[#5865f2]/[0.06] overflow-hidden">
            <button
              onClick={() => setInvitationsCollapsed(!invitationsCollapsed)}
              className="w-full flex items-center justify-between px-3 py-2 hover:bg-[#5865f2]/[0.08] transition-colors"
            >
              <div className="flex items-center gap-2">
                <Mail size={14} className="text-[#5865f2]" />
                <span className="text-xs font-semibold text-[#5865f2]">
                  초대 ({pendingInvitations.length})
                </span>
              </div>
              {invitationsCollapsed ? (
                <ChevronRight size={14} className="text-[#5865f2]/60" />
              ) : (
                <ChevronDown size={14} className="text-[#5865f2]/60" />
              )}
            </button>
            {!invitationsCollapsed && (
              <div className="px-2 pb-2 space-y-1.5">
                {pendingInvitations.map((inv) => (
                  <InvitationCard
                    key={inv.id}
                    inv={inv}
                    invAcceptingId={invAcceptingId}
                    invNicknameInput={invNicknameInput}
                    invProcessingId={invProcessingId}
                    invError={invError}
                    onNicknameChange={setInvNicknameInput}
                    onAcceptClick={handleInvAcceptClick}
                    onConfirmAccept={handleInvConfirmAccept}
                    onDecline={handleInvDecline}
                    onCancelAccept={() => setInvAcceptingId(null)}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {myRoomsLoading && filteredRooms.length === 0 ? (
          <div className="flex items-center justify-center py-12">
            <div className="animate-spin w-6 h-6 border-2 border-dark-text border-t-transparent rounded-full" />
          </div>
        ) : filteredRooms.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-dark-text-tertiary">
            <p className="text-sm">
              {t('rooms.noCommunity')}
            </p>
            <p className="text-xs mt-1">
              {t('rooms.noCommunityHint')}
            </p>
            <button
              onClick={() => setCommunitySubTab('explore')}
              className="mt-3 px-6 py-2.5 text-sm font-medium bg-dark-bg-tertiary hover:bg-dark-bg-elevated text-dark-text transition-colors"
            >
              교류방 탐색하기
            </button>
          </div>
        ) : searchQuery.trim() ? (
          <Virtuoso
            data={filteredRooms}
            computeItemKey={(_index, room) => room.id}
            increaseViewportBy={200}
            itemContent={(_index, room) => (
              <RoomListItem
                room={room}
                showRoomType={false}
                unreadCount={unreadCounts[room.id] || 0}
                onClick={() => handleRoomClick(room.id, room.title)}
                onContextMenu={handleContextMenu}
              />
            )}
          />
        ) : (
          <CategorizedRoomList
            rooms={filteredRooms}
            categories={orderedCategories}
            showRoomType={false}
            unreadCounts={unreadCounts}
            onRoomClick={handleRoomClick}
            onContextMenu={handleContextMenu}
            onToggleCollapse={handleToggleRoomCategoryCollapse}
            onDeleteCategory={handleDeleteRoomCategory}
            onRenameCategory={handleRenameRoomCategory}
            activeTab={activeTab}
            draggedRoomId={draggedRoomId}
            draggedCategoryId={draggedCategoryId}
            dragOverTarget={dragOverTarget}
            onRoomDragStart={handleRoomDragStart}
            onRoomDragOver={handleRoomDragOver}
            onRoomDragEnd={handleRoomDragEnd}
            onRoomDrop={handleRoomDrop}
            onCategoryDragStart={handleCategoryDragStart}
            onCategoryDrop={handleCategoryDrop}
            onCategoryDragEnd={handleCategoryDragEnd}
            onCategoryDragOver={handleCategoryDragOver}
            onCategoryDragLeave={handleCategoryDragLeave}
            applyRoomOrder={applyRoomOrder}
            onAssignRoomToCategory={async (roomId, categoryId) => {
              try {
                await assignRoomToCategory(categoryId, roomId);
                fetchRoomCategories();
              } catch { /* silent */ }
            }}
          />
        )}
        </>
        ) : (
        <>
        {/* Pending Invitations (My Rooms tab) */}
        {pendingInvitations.length > 0 && (
          <div className="mx-3 mt-2 mb-1 rounded-xl border border-[#5865f2]/30 bg-[#5865f2]/[0.06] overflow-hidden">
            <button
              onClick={() => setInvitationsCollapsed(!invitationsCollapsed)}
              className="w-full flex items-center justify-between px-3 py-2 hover:bg-[#5865f2]/[0.08] transition-colors"
            >
              <div className="flex items-center gap-2">
                <Mail size={14} className="text-[#5865f2]" />
                <span className="text-xs font-semibold text-[#5865f2]">
                  초대 ({pendingInvitations.length})
                </span>
              </div>
              {invitationsCollapsed ? (
                <ChevronRight size={14} className="text-[#5865f2]/60" />
              ) : (
                <ChevronDown size={14} className="text-[#5865f2]/60" />
              )}
            </button>
            {!invitationsCollapsed && (
              <div className="px-2 pb-2 space-y-1.5">
                {pendingInvitations.map((inv) => (
                  <InvitationCard
                    key={inv.id}
                    inv={inv}
                    invAcceptingId={invAcceptingId}
                    invNicknameInput={invNicknameInput}
                    invProcessingId={invProcessingId}
                    invError={invError}
                    onNicknameChange={setInvNicknameInput}
                    onAcceptClick={handleInvAcceptClick}
                    onConfirmAccept={handleInvConfirmAccept}
                    onDecline={handleInvDecline}
                    onCancelAccept={() => setInvAcceptingId(null)}
                  />
                ))}
              </div>
            )}
          </div>
        )}
        {myRoomsLoading && myRooms.length === 0 ? (
          <div className="flex items-center justify-center py-12">
            <div className="animate-spin w-6 h-6 border-2 border-dark-text border-t-transparent rounded-full" />
          </div>
        ) : searchQuery.trim() ? (
          <Virtuoso
            data={filteredRooms}
            computeItemKey={(_index, room) => room.id}
            increaseViewportBy={200}
            itemContent={(_index, room) => (
              <RoomListItem
                room={room}
                showRoomType={activeTab === 'my'}
                unreadCount={unreadCounts[room.id] || 0}
                onClick={() => handleRoomClick(room.id, room.title)}
                onContextMenu={handleContextMenu}
              />
            )}
          />
        ) : (
          <CategorizedRoomList
            rooms={filteredRooms}
            categories={orderedCategories}
            showRoomType={activeTab === 'my'}
            unreadCounts={unreadCounts}
            onRoomClick={handleRoomClick}
            onContextMenu={handleContextMenu}
            onToggleCollapse={handleToggleRoomCategoryCollapse}
            onDeleteCategory={handleDeleteRoomCategory}
            onRenameCategory={handleRenameRoomCategory}
            activeTab={activeTab}
            draggedRoomId={draggedRoomId}
            draggedCategoryId={draggedCategoryId}
            dragOverTarget={dragOverTarget}
            onRoomDragStart={handleRoomDragStart}
            onRoomDragOver={handleRoomDragOver}
            onRoomDragEnd={handleRoomDragEnd}
            onRoomDrop={handleRoomDrop}
            onCategoryDragStart={handleCategoryDragStart}
            onCategoryDrop={handleCategoryDrop}
            onCategoryDragEnd={handleCategoryDragEnd}
            onCategoryDragOver={handleCategoryDragOver}
            onCategoryDragLeave={handleCategoryDragLeave}
            applyRoomOrder={applyRoomOrder}
            onAssignRoomToCategory={async (roomId, categoryId) => {
              try {
                await assignRoomToCategory(categoryId, roomId);
                fetchRoomCategories();
              } catch { /* silent */ }
            }}
          />
        )}
        </>
        )}
      </div>

      {/* Create Room Modals */}
      {createModalType === 'open' && (
        <CreateRoomModal
          roomType="open"
          onClose={() => setCreateModalType(null)}
        />
      )}
      {createModalType === 'private' && (
        <CreateRoomModal
          roomType="private"
          onClose={() => setCreateModalType(null)}
        />
      )}
      {createModalType === 'group' && (
        <CreateGroupChatModal
          onClose={() => setCreateModalType(null)}
          onSuccess={fetchMyRooms}
        />
      )}
      {createModalType === 'dm' && (
        <DMSearchModal onClose={() => setCreateModalType(null)} />
      )}

      {/* Context Menu */}
      {contextMenu && (
        <RoomContextMenu
          room={contextMenu.room}
          position={contextMenu.position}
          isMuted={!!mutedRooms[contextMenu.room.id]}
          isFavorite={!!favoriteRooms[contextMenu.room.id]}
          categories={roomCategories}
          onClose={() => setContextMenu(null)}
          onAction={handleContextAction}
        />
      )}

      {/* Create Room Category Modal */}
      {showCreateRoomCategory && (
        <div
          className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 anim-fade-in"
          onClick={() => setShowCreateRoomCategory(false)}
        >
          <div
            className="bg-dark-bg-elevated border border-dark-border rounded-2xl w-full max-w-sm anim-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b border-dark-border">
              <h3 className="text-base font-semibold flex items-center gap-2">
                <FolderPlus size={16} />
                {t('common.create')}
              </h3>
              <button onClick={() => setShowCreateRoomCategory(false)} className="p-1 hover:bg-dark-bg-tertiary rounded-lg">
                <X size={18} />
              </button>
            </div>
            <div className="p-4 space-y-4">
              <div>
                <label className="block text-xs text-dark-text-secondary mb-1">*</label>
                <input
                  type="text"
                  value={newRoomCategoryName}
                  onChange={(e) => setNewRoomCategoryName(e.target.value)}
                  maxLength={30}
                  placeholder={t('rooms.categoryPlaceholder')}
                  className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCreateRoomCategory();
                    if (e.key === 'Escape') setShowCreateRoomCategory(false);
                  }}
                />
              </div>
              <button
                onClick={handleCreateRoomCategory}
                disabled={!newRoomCategoryName.trim()}
                className="w-full py-2.5 bg-dark-text text-dark-bg text-sm font-medium hover:bg-dark-text/80 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                {t('common.create')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- Draggable Room Item Wrapper ---------- */

function DraggableRoomItem({
  room,
  showRoomType,
  unreadCount,
  onClick,
  onContextMenu,
  isDragged,
  isDragOver,
  onDragStart,
  onDragOver,
  onDragEnd,
  onDrop,
}: {
  room: Room;
  showRoomType: boolean;
  unreadCount: number;
  onClick: () => void;
  onContextMenu?: (e: React.MouseEvent, room: Room) => void;
  isDragged: boolean;
  isDragOver: boolean;
  onDragStart: () => void;
  onDragOver: () => void;
  onDragEnd: () => void;
  onDrop: () => void;
}) {
  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', `room:${room.id}`);
        e.dataTransfer.effectAllowed = 'move';
        onDragStart();
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        onDragOver();
      }}
      onDragEnd={onDragEnd}
      onDrop={(e) => {
        e.preventDefault();
        onDrop();
      }}
      className={`relative cursor-grab active:cursor-grabbing ${
        isDragged ? 'opacity-40' : ''
      } ${isDragOver ? 'before:absolute before:top-0 before:left-0 before:right-0 before:h-0.5 before:bg-blue-500 before:z-10' : ''}`}
    >
      <RoomListItem
        room={room}
        showRoomType={showRoomType}
        unreadCount={unreadCount}
        onClick={onClick}
        onContextMenu={onContextMenu}
      />
    </div>
  );
}

/* ---------- Room List Item ---------- */

function RoomListItem({
  room,
  showRoomType,
  unreadCount = 0,
  onClick,
  onContextMenu,
}: {
  room: Room;
  showRoomType: boolean;
  unreadCount?: number;
  onClick: () => void;
  onContextMenu?: (e: React.MouseEvent, room: Room) => void;
}) {
  const { t } = useTranslation();
  const isDM = room.roomType === 'dm';
  const isGroup = room.roomType === 'group';
  const isPrivate = room.roomType === 'private' || !room.isPublic;

  return (
    <button
      onClick={onClick}
      onContextMenu={(e) => onContextMenu?.(e, room)}
      className="w-full flex items-center gap-3 px-4 py-3 hover:bg-dark-bg-tertiary transition-colors text-left mb-1"
      style={{ background: 'linear-gradient(135deg, rgba(255,255,255,0.02) 0%, rgba(255,255,255,0.005) 100%)' }}
    >
      {/* Avatar */}
      <div className="w-12 h-12 bg-dark-bg-tertiary flex items-center justify-center flex-shrink-0 relative">
        {room.logoImageUrl ? (
          <img
            src={room.logoImageUrl}
            alt={room.title}
            className="w-full h-full object-cover"
          />
        ) : isDM && room.dmPartnerAvatarUrl ? (
          <img
            src={room.dmPartnerAvatarUrl}
            alt={room.dmPartnerNickname || room.title}
            className="w-full h-full object-cover"
          />
        ) : isDM ? (
          <MessageCircle size={20} className="text-dark-text-secondary" />
        ) : isGroup ? (
          <UsersRound size={20} className="text-dark-text-secondary" />
        ) : (
          <span className="text-lg font-bold text-dark-text-secondary">
            {room.title[0]}
          </span>
        )}
        {showRoomType && isPrivate && !isDM && !isGroup && (
          <div className="absolute -top-1 -right-1 w-4 h-4 bg-dark-bg-elevated border border-dark-border rounded-full flex items-center justify-center">
            <Lock size={8} className="text-dark-text-tertiary" />
          </div>
        )}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 min-w-0">
            {showRoomType && isPrivate && !isDM && !isGroup && (
              <Lock size={12} className="text-dark-text-tertiary flex-shrink-0" />
            )}
            {showRoomType && isDM && (
              <MessageCircle size={12} className="text-dark-text-tertiary flex-shrink-0" />
            )}
            {showRoomType && isGroup && (
              <UsersRound size={12} className="text-dark-text-tertiary flex-shrink-0" />
            )}
            <h3 className="text-sm font-semibold truncate">{isDM ? (room.dmPartnerNickname || room.title) : room.title}</h3>
            <div className="flex items-center gap-1 text-dark-text-tertiary flex-shrink-0">
              <Users size={12} />
              <span className="text-xs">{room.memberCount}</span>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0 ml-2">
            {room.lastMessage && (
              <span className="text-xs text-dark-text-tertiary whitespace-nowrap">
                {formatRelativeTime(room.lastMessage.createdAt, t)}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center justify-between mt-0.5">
          <p className="text-sm text-dark-text-secondary truncate">
            {room.lastMessage ? (
              <>
                <span className="text-dark-text-tertiary">{room.lastMessage.senderNickname}: </span>
                {(() => {
                  const preview = getLastMessagePreview(room.lastMessage!, t);
                  return preview.length > 30 ? preview.slice(0, 30) + '...' : preview;
                })()}
              </>
            ) : (
              room.description || (isDM ? t('chat.dmChat') : isGroup ? t('chat.groupChat') : t('rooms.noDescription'))
            )}
          </p>
          {unreadCount > 0 && (
            <span className="min-w-[20px] h-5 px-1.5 flex items-center justify-center bg-red-500 text-white text-[10px] font-bold rounded-full flex-shrink-0 ml-2">
              {unreadCount > 999 ? '999+' : unreadCount}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}

/* ---------- Room Context Menu ---------- */

function RoomContextMenu({
  room,
  position,
  isMuted,
  isFavorite,
  categories,
  onClose,
  onAction,
}: {
  room: Room;
  position: { x: number; y: number };
  isMuted: boolean;
  isFavorite: boolean;
  categories?: RoomCategory[];
  onClose: () => void;
  onAction: (action: string, room: Room) => void;
}) {
  const { t } = useTranslation();
  const menuRef = useRef<HTMLDivElement>(null);
  const [adjustedPos, setAdjustedPos] = useState(position);

  // Find which category this room is in (if any)
  const currentCategoryId = categories?.find((cat) =>
    cat.rooms?.some((a) => a.roomId === room.id)
  )?.id || null;

  // Close on escape
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  // Close on click outside
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [onClose]);

  // Ensure menu stays within viewport
  useEffect(() => {
    if (menuRef.current) {
      const rect = menuRef.current.getBoundingClientRect();
      let { x, y } = position;
      if (x + rect.width > window.innerWidth) x = window.innerWidth - rect.width - 8;
      if (y + rect.height > window.innerHeight) y = window.innerHeight - rect.height - 8;
      if (x < 0) x = 8;
      if (y < 0) y = 8;
      setAdjustedPos({ x, y });
    }
  }, [position]);

  return (
    <div
      ref={menuRef}
      className="fixed bg-dark-bg-elevated border border-dark-border rounded-xl shadow-xl z-[100] py-1 min-w-[180px] max-h-[80vh] overflow-y-auto"
      style={{ left: adjustedPos.x, top: adjustedPos.y }}
      onClick={(e) => e.stopPropagation()}
    >
      <ContextMenuItem icon={<MessageCircle size={14} />} label={t('rooms.contextOpen')} onClick={() => onAction('open', room)} />
      <ContextMenuItem icon={<Check size={14} />} label={t('rooms.contextMarkRead')} onClick={() => onAction('markRead', room)} />
      <div className="my-1 border-t border-dark-border" />
      <ContextMenuItem
        icon={isMuted ? <Bell size={14} /> : <BellOff size={14} />}
        label={isMuted ? t('rooms.contextUnmute') : t('rooms.contextMute')}
        onClick={() => onAction('mute', room)}
      />
      <ContextMenuItem
        icon={<Star size={14} className={isFavorite ? 'fill-yellow-400 text-yellow-400' : ''} />}
        label={isFavorite ? t('rooms.contextUnfavorite') : t('rooms.contextFavorite')}
        onClick={() => onAction('favorite', room)}
      />
      {/* Category assignment */}
      {categories && categories.length > 0 && (
        <>
          <div className="my-1 border-t border-dark-border" />
          <p className="px-4 py-1 text-[10px] text-dark-text-tertiary uppercase tracking-wider">{t('rooms.category')}</p>
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => onAction(`assign-cat-${cat.id}`, room)}
              className={`w-full flex items-center gap-2.5 px-4 py-2 text-sm text-left hover:bg-dark-bg-tertiary transition-colors ${
                cat.id === currentCategoryId ? 'text-dark-text font-medium' : 'text-dark-text-secondary'
              }`}
            >
              {cat.id === currentCategoryId ? (
                <span className="w-3.5 h-3.5 rounded-full bg-dark-text flex items-center justify-center flex-shrink-0">
                  <span className="w-2 h-2 rounded-full bg-dark-bg" />
                </span>
              ) : (
                <span className="w-3.5 h-3.5 rounded-full border border-dark-border flex-shrink-0" />
              )}
              {cat.name}
            </button>
          ))}
          {currentCategoryId && (
            <button
              onClick={() => onAction(`remove-cat-${currentCategoryId}`, room)}
              className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-left hover:bg-dark-bg-tertiary transition-colors text-dark-text-tertiary"
            >
              <X size={14} />
              {t('rooms.removeFromCategory')}
            </button>
          )}
        </>
      )}
      <div className="my-1 border-t border-dark-border" />
      <ContextMenuItem icon={<LogOut size={14} />} label={t('rooms.contextLeave')} className="text-red-400" onClick={() => onAction('leave', room)} />
    </div>
  );
}

function ContextMenuItem({ icon, label, className, onClick }: { icon: React.ReactNode; label: string; className?: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-2.5 px-4 py-2 text-sm text-left hover:bg-dark-bg-tertiary transition-colors ${className || ''}`}
    >
      <span className="text-dark-text-secondary">{icon}</span>
      {label}
    </button>
  );
}

/* ---------- Categorized Room List ---------- */

function CategorizedRoomList({
  rooms,
  categories,
  showRoomType,
  unreadCounts,
  onRoomClick,
  onContextMenu,
  onToggleCollapse,
  onDeleteCategory,
  onRenameCategory,
  activeTab,
  draggedRoomId,
  draggedCategoryId,
  dragOverTarget,
  onRoomDragStart,
  onRoomDragOver,
  onRoomDragEnd,
  onRoomDrop,
  onCategoryDragStart,
  onCategoryDrop,
  onCategoryDragEnd,
  onCategoryDragOver,
  onCategoryDragLeave,
  applyRoomOrder,
  onAssignRoomToCategory,
}: {
  rooms: Room[];
  categories: RoomCategory[];
  showRoomType: boolean;
  unreadCounts: Record<string, number>;
  onRoomClick: (roomId: string, title: string) => void;
  onContextMenu: (e: React.MouseEvent, room: Room) => void;
  onToggleCollapse: (categoryId: string, currentState: boolean) => void;
  onDeleteCategory: (categoryId: string) => void;
  onRenameCategory: (categoryId: string, newName: string) => Promise<void>;
  activeTab: string;
  draggedRoomId: string | null;
  draggedCategoryId: string | null;
  dragOverTarget: string | null;
  onRoomDragStart: (roomId: string) => void;
  onRoomDragOver: (roomId: string) => void;
  onRoomDragEnd: () => void;
  onRoomDrop: (targetRoomId: string, containerKey: string, containerRooms: Room[]) => void;
  onCategoryDragStart: (categoryId: string) => void;
  onCategoryDrop: (targetCategoryId: string) => void;
  onCategoryDragEnd: () => void;
  onCategoryDragOver: (categoryId: string) => void;
  onCategoryDragLeave: (categoryId: string) => void;
  applyRoomOrder: (rooms: Room[], containerKey: string) => Room[];
  onAssignRoomToCategory: (roomId: string, categoryId: string) => void;
}) {
  // Build categorized room IDs
  const categorizedRoomIds = new Set<string>();
  for (const cat of categories) {
    if (cat.rooms) {
      for (const a of cat.rooms) {
        categorizedRoomIds.add(a.roomId);
      }
    }
  }

  const uncategorizedRooms = rooms.filter((r) => !categorizedRoomIds.has(r.id));

  // If no categories exist, just render a flat list with drag support
  if (categories.length === 0) {
    const flatKey = `flat-${activeTab}`;
    const orderedRooms = applyRoomOrder(rooms, flatKey);
    return (
      <div className="p-1">
        {orderedRooms.map((room) => (
          <DraggableRoomItem
            key={room.id}
            room={room}
            showRoomType={showRoomType}
            unreadCount={unreadCounts[room.id] || 0}
            onClick={() => onRoomClick(room.id, room.title)}
            onContextMenu={onContextMenu}
            isDragged={draggedRoomId === room.id}
            isDragOver={dragOverTarget === room.id}
            onDragStart={() => onRoomDragStart(room.id)}
            onDragOver={() => onRoomDragOver(room.id)}
            onDragEnd={onRoomDragEnd}
            onDrop={() => onRoomDrop(room.id, flatKey, orderedRooms)}
          />
        ))}
      </div>
    );
  }

  return (
    <div>
      {categories.map((category) => {
        const categoryRoomIds = new Set(category.rooms?.map((a) => a.roomId) || []);
        const categoryRooms = rooms.filter((r) => categoryRoomIds.has(r.id));
        const orderedCategoryRooms = applyRoomOrder(categoryRooms, category.id);

        return (
          <RoomCategorySection
            key={category.id}
            category={category}
            rooms={orderedCategoryRooms}
            showRoomType={showRoomType}
            unreadCounts={unreadCounts}
            onRoomClick={onRoomClick}
            onContextMenu={onContextMenu}
            onToggleCollapse={() => onToggleCollapse(category.id, category.isCollapsed)}
            onDeleteCategory={() => onDeleteCategory(category.id)}
            onRenameCategory={(newName) => onRenameCategory(category.id, newName)}
            draggedRoomId={draggedRoomId}
            draggedCategoryId={draggedCategoryId}
            dragOverTarget={dragOverTarget}
            onRoomDragStart={onRoomDragStart}
            onRoomDragOver={onRoomDragOver}
            onRoomDragEnd={onRoomDragEnd}
            onRoomDrop={(targetRoomId) => onRoomDrop(targetRoomId, category.id, orderedCategoryRooms)}
            onCategoryDragStart={() => onCategoryDragStart(category.id)}
            onCategoryDrop={() => onCategoryDrop(category.id)}
            onCategoryDragEnd={onCategoryDragEnd}
            onCategoryDragOver={onCategoryDragOver}
            onCategoryDragLeave={onCategoryDragLeave}
            onAssignRoomToCategory={(roomId) => onAssignRoomToCategory(roomId, category.id)}
          />
        );
      })}

      {/* Uncategorized rooms shown directly (no fold wrapper) */}
      {applyRoomOrder(uncategorizedRooms, 'uncategorized').map((room) => (
        <DraggableRoomItem
          key={room.id}
          room={room}
          showRoomType={showRoomType}
          unreadCount={unreadCounts[room.id] || 0}
          onClick={() => onRoomClick(room.id, room.title)}
          onContextMenu={onContextMenu}
          isDragged={draggedRoomId === room.id}
          isDragOver={dragOverTarget === room.id}
          onDragStart={() => onRoomDragStart(room.id)}
          onDragOver={() => onRoomDragOver(room.id)}
          onDragEnd={onRoomDragEnd}
          onDrop={() => onRoomDrop(room.id, 'uncategorized', uncategorizedRooms)}
        />
      ))}
    </div>
  );
}

/* ---------- Room Category Section ---------- */

function RoomCategorySection({
  category,
  rooms,
  showRoomType,
  unreadCounts,
  onRoomClick,
  onContextMenu,
  onToggleCollapse,
  onDeleteCategory,
  onRenameCategory,
  draggedRoomId,
  draggedCategoryId,
  dragOverTarget,
  onRoomDragStart,
  onRoomDragOver,
  onRoomDragEnd,
  onRoomDrop,
  onCategoryDragStart,
  onCategoryDrop,
  onCategoryDragEnd,
  onCategoryDragOver,
  onCategoryDragLeave,
  onAssignRoomToCategory,
}: {
  category: RoomCategory;
  rooms: Room[];
  showRoomType: boolean;
  unreadCounts: Record<string, number>;
  onRoomClick: (roomId: string, title: string) => void;
  onContextMenu: (e: React.MouseEvent, room: Room) => void;
  onToggleCollapse: () => void;
  onDeleteCategory: () => void;
  onRenameCategory: (newName: string) => Promise<void>;
  draggedRoomId: string | null;
  draggedCategoryId: string | null;
  dragOverTarget: string | null;
  onRoomDragStart: (roomId: string) => void;
  onRoomDragOver: (roomId: string) => void;
  onRoomDragEnd: () => void;
  onRoomDrop: (targetRoomId: string) => void;
  onCategoryDragStart: () => void;
  onCategoryDrop: () => void;
  onCategoryDragEnd: () => void;
  onCategoryDragOver: (categoryId: string) => void;
  onCategoryDragLeave: (categoryId: string) => void;
  onAssignRoomToCategory: (roomId: string) => void;
}) {
  const { t } = useTranslation();
  const [showMenu, setShowMenu] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(category.name);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showMenu) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setShowMenu(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showMenu]);

  const handleRename = async () => {
    if (renameValue.trim() && renameValue.trim() !== category.name) {
      await onRenameCategory(renameValue.trim());
    }
    setIsRenaming(false);
  };

  // Count total unread in this category
  const totalUnread = rooms.reduce((acc, r) => acc + (unreadCounts[r.id] || 0), 0);

  const isCategoryDraggedOver = dragOverTarget === `cat:${category.id}` && draggedCategoryId && draggedCategoryId !== category.id;
  const isRoomDraggedOverCategory = dragOverTarget === `cat:${category.id}` && draggedRoomId;

  return (
    <div className={`${draggedCategoryId === category.id ? 'opacity-50' : ''}`}>
      {/* Category header - draggable */}
      <div
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', `cat:${category.id}`);
          e.dataTransfer.effectAllowed = 'move';
          onCategoryDragStart();
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          onCategoryDragOver(category.id);
        }}
        onDragEnd={onCategoryDragEnd}
        onDrop={(e) => {
          e.preventDefault();
          const data = e.dataTransfer.getData('text/plain');
          if (data.startsWith('cat:')) {
            onCategoryDrop();
          } else if (data.startsWith('room:')) {
            const roomId = data.replace('room:', '');
            onAssignRoomToCategory(roomId);
          }
        }}
        onDragLeave={() => {
          onCategoryDragLeave(category.id);
        }}
        className={`flex items-center gap-2 px-3 py-2.5 hover:bg-dark-bg-tertiary/50 transition-colors group cursor-grab active:cursor-grabbing ${
          isCategoryDraggedOver ? 'border-t-2 border-blue-500' : ''
        } ${isRoomDraggedOverCategory ? 'bg-blue-500/10 ring-1 ring-blue-500/40' : ''}`}
        onClick={(e) => {
          // Allow clicking the entire header row to toggle collapse (except menu/rename)
          if ((e.target as HTMLElement).closest('[data-no-toggle]')) return;
          onToggleCollapse();
        }}
      >
        <span className="text-dark-text-tertiary transition-colors">
          {category.isCollapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
        </span>

        {isRenaming ? (
          <input
            type="text"
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            onBlur={handleRename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleRename();
              if (e.key === 'Escape') { setIsRenaming(false); setRenameValue(category.name); }
            }}
            className="flex-1 px-1.5 py-0.5 bg-dark-bg-tertiary border border-dark-border rounded text-sm text-dark-text focus:outline-none focus:border-dark-text"
            autoFocus
            maxLength={30}
            draggable={false}
            data-no-toggle
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <span className="flex-1 text-sm font-semibold text-dark-text-secondary uppercase tracking-wider truncate">
            {category.name}
          </span>
        )}

        {category.isCollapsed && (
          <span className="text-xs text-dark-text-tertiary">
            {rooms.length}
          </span>
        )}

        {totalUnread > 0 && category.isCollapsed && (
          <span className="min-w-[18px] h-[18px] px-1 flex items-center justify-center bg-red-500 text-white text-[9px] font-bold rounded-full">
            {totalUnread > 99 ? '99+' : totalUnread}
          </span>
        )}

        <div className="relative" ref={menuRef} data-no-toggle>
          <button
            onClick={(e) => { e.stopPropagation(); setShowMenu(!showMenu); }}
            className="p-1 text-dark-text-tertiary hover:text-dark-text opacity-0 group-hover:opacity-100 transition-all rounded"
            draggable={false}
          >
            <MoreHorizontal size={14} />
          </button>
          {showMenu && (
            <div className="absolute right-0 top-full mt-1 w-36 bg-dark-bg-elevated border border-dark-border rounded-lg shadow-lg z-50 py-1">
              <button
                onClick={() => { setShowMenu(false); setIsRenaming(true); setRenameValue(category.name); }}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-left hover:bg-dark-bg-tertiary transition-colors"
              >
                <Pencil size={12} className="text-dark-text-secondary" />
                {t('rooms.rename')}
              </button>
              <button
                onClick={() => { setShowMenu(false); onDeleteCategory(); }}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-left hover:bg-dark-bg-tertiary transition-colors text-red-400"
              >
                <Trash2 size={12} />
                {t('common.delete')}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Category rooms */}
      {!category.isCollapsed && (
        <div className="ml-4">
          {rooms.length === 0 ? (
            <p className="text-[11px] text-dark-text-tertiary px-3 py-2">
              {t('rooms.noRoomsInCategory')}
            </p>
          ) : (
            rooms.map((room) => (
              <DraggableRoomItem
                key={room.id}
                room={room}
                showRoomType={showRoomType}
                unreadCount={unreadCounts[room.id] || 0}
                onClick={() => onRoomClick(room.id, room.title)}
                onContextMenu={onContextMenu}
                isDragged={draggedRoomId === room.id}
                isDragOver={dragOverTarget === room.id}
                onDragStart={() => onRoomDragStart(room.id)}
                onDragOver={() => onRoomDragOver(room.id)}
                onDragEnd={onRoomDragEnd}
                onDrop={() => onRoomDrop(room.id)}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}


/* ---------- Create Room Modal (Open / Private) ---------- */

function CreateRoomModal({
  roomType,
  onClose,
}: {
  roomType: 'open' | 'private';
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [title, setTitle] = useState('');
  const [profileType, setProfileType] = useState<'anonymous' | 'main'>('anonymous');
  const [description, setDescription] = useState('');
  const [hashtagInput, setHashtagInput] = useState('');
  const [hashtags, setHashtags] = useState<string[]>([]);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoPreview, setLogoPreview] = useState('');
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [coverPreview, setCoverPreview] = useState('');
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  const createRoom = useRoomStore((s) => s.createRoom);
  const authUser = useAuthStore((s: any) => s.user);

  const isPrivate = roomType === 'private';

  const handleAddHashtag = () => {
    const tag = hashtagInput.trim().replace('#', '');
    if (tag && !hashtags.includes(tag) && hashtags.length < 10) {
      setHashtags([...hashtags, tag]);
      setHashtagInput('');
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingLogo(true);
    setLogoPreview(URL.createObjectURL(file));
    try {
      const result = await getPresignedUrl({ fileName: file.name, fileType: file.type, fileSize: file.size, purpose: 'room-logo' });
      await fetch(result.data.uploadUrl, { method: 'PUT', body: file, headers: { 'Content-Type': file.type } });
      setLogoUrl(result.data.fileUrl);
    } catch {
      setError(t('rooms.logoUploadFailed'));
      setLogoPreview('');
    } finally {
      setIsUploadingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingCover(true);
    setCoverPreview(URL.createObjectURL(file));
    try {
      const result = await getPresignedUrl({ fileName: file.name, fileType: file.type, fileSize: file.size, purpose: 'room-cover' });
      await fetch(result.data.uploadUrl, { method: 'PUT', body: file, headers: { 'Content-Type': file.type } });
      setCoverUrl(result.data.fileUrl);
    } catch {
      setError(t('rooms.coverUploadFailed'));
      setCoverPreview('');
    } finally {
      setIsUploadingCover(false);
      if (coverInputRef.current) coverInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || submitting) return;

    const selectedNickname = profileType === 'main'
      ? (authUser?.nickname || 'User')
      : (authUser?.anonNickname || 'Anonymous');

    setSubmitting(true);
    setError('');
    try {
      const room = await createRoom({
        title: title.trim(),
        description: description.trim(),
        hashtags,
        nickname: selectedNickname,
        isPublic: !isPrivate,
        roomType,
        profileType,
        ...(logoUrl && { logoImageUrl: logoUrl }),
        ...(coverUrl && { coverImageUrl: coverUrl }),
        ...(password && { password }),
      });
      onClose();
      // Broadcast room creation to other windows (overlay, etc.)
      (window as any).electronAPI?.broadcastDataUpdate?.({ type: 'room-created', roomId: room.id });
      if (!!(window as any).electronAPI?.isElectron) {
        (window as any).electronAPI.openWindow(`/room/${room.id}?child=1`, {
          width: 480,
          height: 640,
          title: room.title || 'Chat',
        });
      } else {
        navigate(`/room/${room.id}`);
      }
    } catch (err: any) {
      setError(err.response?.data?.error?.message || t('rooms.createFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 anim-fade-in" onClick={onClose}>
      <div className="bg-dark-bg-elevated border border-dark-border rounded-2xl w-full max-w-md max-h-[85vh] flex flex-col anim-scale-in" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-4 border-b border-dark-border">
          <div className="flex items-center gap-2">
            {isPrivate && <Lock size={16} className="text-dark-text-secondary" />}
            <h3 className="text-base font-semibold">
              {isPrivate ? t('rooms.createPrivateRoom') : t('rooms.createCommunity')}
            </h3>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-dark-bg-tertiary rounded-lg">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 space-y-4">
          <div>
            <label className="block text-xs text-dark-text-secondary mb-1">{t('rooms.roomName')}</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={50}
              placeholder={t('rooms.roomNamePlaceholder')}
              className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text"
              autoFocus
            />
          </div>

          <div>
            <label className="block text-xs text-dark-text-secondary mb-1">{t('rooms.profileSelect')}</label>
            <div className="space-y-2">
              {/* Anonymous profile card */}
              <button
                type="button"
                onClick={() => setProfileType('anonymous')}
                className={`w-full flex items-center gap-3 p-2.5 rounded-xl border-2 transition-colors text-left ${
                  profileType === 'anonymous'
                    ? 'border-dark-text bg-dark-bg-tertiary'
                    : 'border-dark-border bg-dark-bg-secondary hover:border-gray-600'
                }`}
              >
                <div className="w-8 h-8 rounded-full bg-dark-bg-elevated border border-dark-border flex items-center justify-center flex-shrink-0 overflow-hidden">
                  {authUser?.anonAvatarUrl ? (
                    <img src={authUser.anonAvatarUrl} alt="" className="w-8 h-8 rounded-full object-cover" />
                  ) : (
                    <span className="text-xs font-bold text-dark-text-tertiary">?</span>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <span className="text-xs font-medium truncate block">{authUser?.anonNickname || t('chat.anonymous')}</span>
                  <span className="text-[9px] text-dark-text-tertiary">{t('rooms.anonProfile')}</span>
                </div>
                {profileType === 'anonymous' && <div className="w-4 h-4 rounded-full bg-dark-text flex items-center justify-center"><div className="w-2 h-2 rounded-full bg-dark-bg" /></div>}
              </button>

              {/* Main profile card */}
              <button
                type="button"
                onClick={() => setProfileType('main')}
                className={`w-full flex items-center gap-3 p-2.5 rounded-xl border-2 transition-colors text-left ${
                  profileType === 'main'
                    ? 'border-dark-text bg-dark-bg-tertiary'
                    : 'border-dark-border bg-dark-bg-secondary hover:border-gray-600'
                }`}
              >
                <div className="w-8 h-8 rounded-full bg-dark-bg-elevated border border-dark-border flex items-center justify-center flex-shrink-0 overflow-hidden">
                  {authUser?.avatarUrl ? (
                    <img src={authUser.avatarUrl} alt="" className="w-8 h-8 rounded-full object-cover" />
                  ) : (
                    <span className="text-xs font-bold text-dark-text-secondary">{authUser?.nickname?.[0] || '?'}</span>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <span className="text-xs font-medium truncate block">{authUser?.nickname || 'User'}</span>
                  <span className="text-[9px] text-dark-text-tertiary">{t('rooms.mainProfile')}</span>
                </div>
                {profileType === 'main' && <div className="w-4 h-4 rounded-full bg-dark-text flex items-center justify-center"><div className="w-2 h-2 rounded-full bg-dark-bg" /></div>}
              </button>
            </div>
            {profileType === 'anonymous' && !authUser?.anonNickname && (
              <p className="text-[10px] text-orange-400 mt-1">{t('rooms.anonNicknameNotSet')}</p>
            )}
          </div>

          <div>
            <label className="block text-xs text-dark-text-secondary mb-1">{t('rooms.description')}</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={500}
              rows={2}
              placeholder={t('rooms.descriptionPlaceholder')}
              className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text resize-none"
            />
          </div>

          <div className="flex gap-3">
            <div className="flex-1">
              <label className="block text-xs text-dark-text-secondary mb-1">{t('rooms.logo')}</label>
              <input ref={logoInputRef} type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
              <button
                type="button"
                onClick={() => logoInputRef.current?.click()}
                disabled={isUploadingLogo}
                className="w-full h-20 bg-dark-bg-tertiary border border-dark-border border-dashed rounded-lg flex flex-col items-center justify-center hover:border-dark-text-tertiary transition-colors overflow-hidden disabled:opacity-30"
              >
                {logoPreview ? (
                  <img src={logoPreview} alt={t('rooms.logo')} className="w-full h-full object-cover" />
                ) : isUploadingLogo ? (
                  <div className="animate-spin w-4 h-4 border-2 border-dark-text border-t-transparent rounded-full" />
                ) : (
                  <>
                    <Upload size={16} className="text-dark-text-tertiary mb-0.5" />
                    <span className="text-[10px] text-dark-text-tertiary">{t('rooms.logoUpload')}</span>
                  </>
                )}
              </button>
            </div>
            <div className="flex-1">
              <label className="block text-xs text-dark-text-secondary mb-1">{t('rooms.coverImage')}</label>
              <input ref={coverInputRef} type="file" accept="image/*" onChange={handleCoverUpload} className="hidden" />
              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                disabled={isUploadingCover}
                className="w-full h-20 bg-dark-bg-tertiary border border-dark-border border-dashed rounded-lg flex flex-col items-center justify-center hover:border-dark-text-tertiary transition-colors overflow-hidden disabled:opacity-30"
              >
                {coverPreview ? (
                  <img src={coverPreview} alt={t('rooms.coverImage')} className="w-full h-full object-cover" />
                ) : isUploadingCover ? (
                  <div className="animate-spin w-4 h-4 border-2 border-dark-text border-t-transparent rounded-full" />
                ) : (
                  <>
                    <Upload size={16} className="text-dark-text-tertiary mb-0.5" />
                    <span className="text-[10px] text-dark-text-tertiary">{t('rooms.coverUpload')}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs text-dark-text-secondary mb-1">{t('rooms.hashtags')} ({hashtags.length}/10)</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={hashtagInput}
                onChange={(e) => setHashtagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddHashtag();
                  }
                }}
                placeholder={t('rooms.hashtagPlaceholder')}
                className="flex-1 px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text"
              />
            </div>
            {hashtags.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-2">
                {hashtags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 px-2 py-1 bg-dark-bg-tertiary rounded text-xs"
                  >
                    #{tag}
                    <button
                      type="button"
                      onClick={() => setHashtags(hashtags.filter((t) => t !== tag))}
                      className="hover:text-red-400"
                    >
                      <X size={10} />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Password protection (community/open rooms only) */}
          {!isPrivate && (
            <div>
              <label className="block text-xs text-dark-text-secondary mb-1">비밀번호 (선택)</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                maxLength={32}
                placeholder="비밀번호를 설정하면 입장 시 필요합니다"
                className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text"
              />
            </div>
          )}

          {isPrivate && (
            <p className="text-xs text-dark-text-tertiary bg-dark-bg-tertiary rounded-lg px-3 py-2">
              {t('rooms.privateRoomHint')}
            </p>
          )}

          {error && (
            <p className="text-xs text-red-400">{error}</p>
          )}

          <button
            type="submit"
            disabled={!title.trim() || (profileType === 'anonymous' && (!authUser?.anonNickname || authUser.anonNickname.length < 2)) || submitting || isUploadingLogo || isUploadingCover}
            className="w-full py-2.5 bg-dark-text text-dark-bg text-sm font-medium hover:bg-dark-text/80 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            {submitting ? t('common.creating') : t('common.create')}
          </button>
        </form>
      </div>
    </div>
  );
}

/* ---------- DM Search Modal ---------- */

function DMSearchModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [friends, setFriends] = useState<FriendUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedUser, setSelectedUser] = useState<FriendUser | null>(null);
  const [myNickname, setMyNickname] = useState('');
  const [targetNickname, setTargetNickname] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();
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
        setFriends(friendUsers);
      } catch {
        // silent
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [currentUser?.id]);

  // Filter friends locally by query
  const filteredFriends = query.trim()
    ? friends.filter((f) => {
        const q = query.trim().toLowerCase();
        return (
          f.nickname.toLowerCase().includes(q) ||
          f.uniqueTag.toLowerCase().includes(q)
        );
      })
    : friends;

  const handleSelectUser = async (user: FriendUser) => {
    // Auto-create DM without nickname input
    setSelectedUser(user);
    setSubmitting(true);
    setError('');
    try {
      const result = await createDMRoom(user.id);
      onClose();
      if (!!(window as any).electronAPI?.isElectron) {
        (window as any).electronAPI.openWindow(`/room/${result.data.id}?child=1`, {
          width: 480, height: 640, title: `DM - ${user.nickname}`,
        });
      } else {
        navigate(`/room/${result.data.id}`);
      }
    } catch (err: any) {
      setError(err.response?.data?.error?.message || t('friends.dmCreateFailed'));
      setSubmitting(false);
    }
  };

  const handleCreateDM = async () => {
    if (!selectedUser || submitting) return;

    setSubmitting(true);
    setError('');
    try {
      const result = await createDMRoom(selectedUser.id);
      onClose();
      if (!!(window as any).electronAPI?.isElectron) {
        (window as any).electronAPI.openWindow(`/room/${result.data.id}?child=1`, {
          width: 480,
          height: 640,
          title: selectedUser?.nickname ? `DM - ${selectedUser.nickname}` : 'Chat',
        });
      } else {
        navigate(`/room/${result.data.id}`);
      }
    } catch (err: any) {
      setError(err.response?.data?.error?.message || t('friends.dmCreateFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 anim-fade-in" onClick={onClose}>
      <div className="bg-dark-bg-elevated border border-dark-border rounded-2xl w-full max-w-md max-h-[85vh] flex flex-col anim-scale-in" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-4 border-b border-dark-border">
          <div className="flex items-center gap-2">
            <MessageCircle size={16} className="text-dark-text-secondary" />
            <h3 className="text-base font-semibold">{t('friends.start1v1')}</h3>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-dark-bg-tertiary rounded-lg">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {!selectedUser ? (
            <>
              {/* Friend search/filter */}
              <div>
                <label className="block text-xs text-dark-text-secondary mb-1">{t('friends.searchFriend')}</label>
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
              </div>

              {/* Friends list heading */}
              {!isLoading && friends.length > 0 && (
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-dark-text-secondary">
                    {query.trim() ? t('common.searchResults') : t('friends.myFriendList')}
                  </p>
                  <span className="text-xs text-dark-text-tertiary">
                    {t('common.personCount', { count: query.trim() ? filteredFriends.length : friends.length })}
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
                    {t('friends.noFriendsForDM')}
                  </p>
                )}
                {!isLoading && friends.length > 0 && query.trim() && filteredFriends.length === 0 && (
                  <p className="text-xs text-dark-text-tertiary text-center py-6">
                    {t('common.noSearchResults')}
                  </p>
                )}
                {!isLoading && filteredFriends.map((user) => (
                  <button
                    key={user.id}
                    onClick={() => handleSelectUser(user)}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-dark-bg-tertiary transition-colors text-left"
                  >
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
                ))}
              </div>
            </>
          ) : (
            <>
              {/* Creating DM... */}
              <div className="flex items-center justify-center py-8 gap-3">
                <div className="animate-spin w-5 h-5 border-2 border-dark-text border-t-transparent rounded-full" />
                <span className="text-sm text-dark-text-secondary">{t('common.creating')}</span>
              </div>
              {error && (
                <p className="text-xs text-red-400 text-center">{error}</p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- Create Group Chat Modal ---------- */

function CreateGroupChatModal({
  onClose,
  onSuccess,
}: {
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [friends, setFriends] = useState<FriendUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [groupName, setGroupName] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [step, setStep] = useState<'select' | 'name'>('select');
  const navigate = useNavigate();
  const currentUser = useAuthStore.getState().user;
  const createRoom = useRoomStore((s) => s.createRoom);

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
        setFriends(friendUsers);
      } catch {
        // silent
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [currentUser?.id]);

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

  const handleNext = () => {
    if (selectedIds.size === 0) return;
    // Default group name: nicknames of selected friends
    const selectedFriends = friends.filter((f) => selectedIds.has(f.id));
    const defaultName = selectedFriends.map((f) => f.nickname).slice(0, 4).join(', ');
    setGroupName(defaultName);
    setStep('name');
  };

  const handleCreate = async () => {
    if (!groupName.trim() || submitting) return;

    setSubmitting(true);
    setError('');
    try {
      const nickname = currentUser?.nickname || 'User';
      const room = await createRoom({
        title: groupName.trim(),
        nickname,
        isPublic: false,
        roomType: 'group',
        profileType: 'main',
        maxMembers: 100,
      });

      // Invite selected friends
      if (selectedIds.size > 0) {
        try {
          await inviteToGroupRoom(room.id, Array.from(selectedIds));
        } catch {
          // Room was created but invite failed - user can invite later
        }
      }

      onClose();
      onSuccess();
      // Broadcast room creation to other windows (overlay, etc.)
      (window as any).electronAPI?.broadcastDataUpdate?.({ type: 'room-created', roomId: room.id });
      if (!!(window as any).electronAPI?.isElectron) {
        (window as any).electronAPI.openWindow(`/room/${room.id}?child=1`, {
          width: 480,
          height: 640,
          title: room.title || 'Group Chat',
        });
      } else {
        navigate(`/room/${room.id}`);
      }
    } catch (err: any) {
      setError(err.response?.data?.error?.message || t('rooms.groupCreateFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 anim-fade-in" onClick={onClose}>
      <div className="bg-dark-bg-elevated border border-dark-border rounded-2xl w-full max-w-md max-h-[85vh] flex flex-col anim-scale-in" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-4 border-b border-dark-border">
          <div className="flex items-center gap-2">
            <UsersRound size={16} className="text-dark-text-secondary" />
            <h3 className="text-base font-semibold">
              {step === 'select' ? t('rooms.groupChatTitle') : t('rooms.groupChatCreate')}
            </h3>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-dark-bg-tertiary rounded-lg">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {step === 'select' ? (
            <>
              {/* Friend search */}
              <div>
                <label className="block text-xs text-dark-text-secondary mb-1">{t('friends.searchFriend')}</label>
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
              </div>

              {/* Selected count badge */}
              {selectedIds.size > 0 && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-dark-text-secondary">{t('common.selected')}:</span>
                  <span className="px-2 py-0.5 bg-dark-text text-dark-bg text-xs font-medium rounded-full">
                    {t('common.personCount', { count: selectedIds.size })}
                  </span>
                </div>
              )}

              {/* Friends list heading */}
              {!isLoading && friends.length > 0 && (
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-dark-text-secondary">
                    {query.trim() ? t('common.searchResults') : t('friends.myFriendList')}
                  </p>
                  <span className="text-xs text-dark-text-tertiary">
                    {t('common.personCount', { count: query.trim() ? filteredFriends.length : friends.length })}
                  </span>
                </div>
              )}

              {/* Friends list with checkboxes */}
              <div className="space-y-1">
                {isLoading && (
                  <div className="flex items-center justify-center py-6">
                    <div className="animate-spin w-5 h-5 border-2 border-dark-text border-t-transparent rounded-full" />
                  </div>
                )}
                {!isLoading && friends.length === 0 && (
                  <p className="text-xs text-dark-text-tertiary text-center py-6">
                    {t('friends.noFriendsForDM')}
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
                      {/* Checkbox */}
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

              {/* Next button */}
              <button
                onClick={handleNext}
                disabled={selectedIds.size === 0}
                className="w-full py-2.5 bg-dark-text text-dark-bg rounded-lg text-sm font-medium hover:bg-dark-text/90 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                {t('rooms.nextWithCount', { count: selectedIds.size })}
              </button>
            </>
          ) : (
            <>
              {/* Selected friends summary */}
              <div className="flex flex-wrap gap-1.5">
                {friends
                  .filter((f) => selectedIds.has(f.id))
                  .map((f) => (
                    <span
                      key={f.id}
                      className="inline-flex items-center gap-1 px-2 py-1 bg-dark-bg-tertiary rounded-full text-xs"
                    >
                      {f.nickname}
                      <button
                        type="button"
                        onClick={() => {
                          const next = new Set(selectedIds);
                          next.delete(f.id);
                          if (next.size === 0) setStep('select');
                          setSelectedIds(next);
                        }}
                        className="hover:text-red-400"
                      >
                        <X size={10} />
                      </button>
                    </span>
                  ))}
              </div>

              {/* Group name input */}
              <div>
                <label className="block text-xs text-dark-text-secondary mb-1">{t('rooms.groupName')}</label>
                <input
                  type="text"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  maxLength={50}
                  placeholder={t('rooms.groupNamePlaceholder')}
                  className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text"
                  autoFocus
                />
              </div>

              {error && (
                <p className="text-xs text-red-400">{error}</p>
              )}

              <div className="flex gap-2">
                <button
                  onClick={() => setStep('select')}
                  className="flex-1 py-2.5 bg-dark-bg-tertiary text-dark-text rounded-lg text-sm font-medium hover:bg-dark-bg-secondary transition-colors"
                >
                  {t('common.prev')}
                </button>
                <button
                  onClick={handleCreate}
                  disabled={!groupName.trim() || submitting}
                  className="flex-1 py-2.5 bg-dark-text text-dark-bg rounded-lg text-sm font-medium hover:bg-dark-text/90 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                >
                  {submitting ? t('common.creating') : t('common.create')}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- Invitation Card ---------- */

function InvitationCard({
  inv,
  invAcceptingId,
  invNicknameInput,
  invProcessingId,
  invError,
  onNicknameChange,
  onAcceptClick,
  onConfirmAccept,
  onDecline,
  onCancelAccept,
}: {
  inv: RoomInvitation;
  invAcceptingId: string | null;
  invNicknameInput: string;
  invProcessingId: string | null;
  invError: string;
  onNicknameChange: (v: string) => void;
  onAcceptClick: (id: string) => void;
  onConfirmAccept: (id: string) => void;
  onDecline: (id: string) => void;
  onCancelAccept: () => void;
}) {
  return (
    <div className="p-2.5 rounded-lg bg-dark-bg-tertiary/80 border border-dark-border/50">
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 bg-dark-bg-secondary border border-dark-border flex items-center justify-center flex-shrink-0 overflow-hidden">
          {inv.room?.logoImageUrl ? (
            <img src={inv.room.logoImageUrl} alt="" className="w-full h-full object-cover" />
          ) : (
            <span className="text-xs font-bold text-dark-text-secondary">
              {inv.room?.title?.[0] || '?'}
            </span>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium truncate leading-tight">
            {inv.room?.title || '채팅방'}
          </p>
          <div className="flex items-center gap-1.5 mt-0.5">
            <span className="text-[10px] px-1.5 py-px rounded-full bg-dark-bg-secondary border border-dark-border text-dark-text-tertiary font-medium">
              {inv.room?.roomType === 'dm' ? '1:1' :
               inv.room?.roomType === 'private' ? '비공개' : '교류방'}
            </span>
            {inv.room?.memberCount && (
              <span className="text-[10px] text-dark-text-tertiary flex items-center gap-0.5">
                <Users size={9} />
                {inv.room.memberCount}
              </span>
            )}
          </div>
        </div>
      </div>

      {invAcceptingId === inv.id ? (
        <div className="mt-2 space-y-1.5">
          <input
            type="text"
            value={invNicknameInput}
            onChange={(e) => onNicknameChange(e.target.value)}
            maxLength={20}
            placeholder="이 방에서 사용할 닉네임 (2~20자)"
            className="w-full px-2.5 py-1.5 bg-dark-bg-secondary border border-dark-border rounded-lg text-xs text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-[#5865f2] transition-colors"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onConfirmAccept(inv.id);
              }
              if (e.key === 'Escape') {
                onCancelAccept();
              }
            }}
          />
          {invError && invAcceptingId === inv.id && (
            <p className="text-[10px] text-red-400">{invError}</p>
          )}
          <div className="flex gap-1.5">
            <button
              onClick={onCancelAccept}
              className="flex-1 py-1 text-[11px] rounded-md border border-dark-border hover:bg-dark-bg-secondary transition-colors"
            >
              취소
            </button>
            <button
              onClick={() => onConfirmAccept(inv.id)}
              disabled={invNicknameInput.trim().length < 2 || invProcessingId === inv.id}
              className="flex-1 py-1 text-[11px] bg-[#5865f2] text-white rounded-md font-medium hover:bg-[#4752c4] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              {invProcessingId === inv.id ? '...' : '참여하기'}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex gap-1.5 mt-2">
          <button
            onClick={() => onDecline(inv.id)}
            disabled={invProcessingId === inv.id}
            className="flex-1 flex items-center justify-center gap-1 py-1 text-[11px] rounded-md border border-dark-border hover:bg-dark-bg-secondary transition-colors disabled:opacity-30"
          >
            <XCircle size={12} />
            거절
          </button>
          <button
            onClick={() => onAcceptClick(inv.id)}
            disabled={invProcessingId === inv.id}
            className="flex-1 flex items-center justify-center gap-1 py-1 text-[11px] bg-[#5865f2] text-white rounded-md font-medium hover:bg-[#4752c4] disabled:opacity-30 transition-colors"
          >
            <Check size={12} />
            수락
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------- Inline Community Explore ---------- */

function InlineCommunityExplore({
  rooms,
  isLoading,
  isSearching,
  selectedRoom,
  joinPassword,
  joinProfileType,
  joinError,
  joinSubmitting,
  authUser,
  onOpenDetail,
  onSelectedRoomClose,
  onJoinPasswordChange,
  onJoinProfileTypeChange,
  onJoinSubmit,
  popularHashtags,
  onHashtagClick,
  t,
}: {
  rooms: Room[];
  isLoading: boolean;
  isSearching: boolean;
  selectedRoom: Room | null;
  joinPassword: string;
  joinProfileType: 'anonymous' | 'main';
  joinError: string;
  joinSubmitting: boolean;
  authUser: any;
  onOpenDetail: (room: Room) => void;
  onSelectedRoomClose: () => void;
  onJoinPasswordChange: (p: string) => void;
  onJoinProfileTypeChange: (t: 'anonymous' | 'main') => void;
  onJoinSubmit: () => void;
  popularHashtags?: string[];
  onHashtagClick?: (tag: string) => void;
  t: (key: string, opts?: any) => string;
}) {
  // Room detail / join overlay
  if (selectedRoom) {
    return (
      <div className="flex-1 flex flex-col">
        {/* Back button + room detail */}
        <div className="px-3 py-2 border-b border-dark-border/50">
          <button
            onClick={onSelectedRoomClose}
            className="text-xs text-dark-text-secondary hover:text-dark-text flex items-center gap-1"
          >
            <ChevronLeft size={14} /> 목록으로 돌아가기
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {/* Cover */}
          <div className="relative h-36 bg-dark-bg-tertiary">
            {selectedRoom.coverImageUrl ? (
              <img src={selectedRoom.coverImageUrl} alt="" className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-dark-bg-tertiary to-dark-bg-secondary" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
            <div className="absolute -bottom-8 left-4">
              <div className="w-16 h-16 bg-dark-bg-elevated border-2 border-dark-bg-elevated flex items-center justify-center overflow-hidden shadow-lg">
                {selectedRoom.logoImageUrl ? (
                  <img src={selectedRoom.logoImageUrl} alt="" className="w-full h-full object-cover" />
                ) : (
                  <span className="text-2xl font-bold text-dark-text-secondary">{selectedRoom.title[0]}</span>
                )}
              </div>
            </div>
          </div>

          <div className="px-4 pt-12 pb-4 space-y-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-dark-text truncate">{selectedRoom.title}</h2>
                {selectedRoom.hasPassword && <Lock size={14} className="text-dark-text-tertiary flex-shrink-0" />}
              </div>
              <div className="flex items-center gap-3 mt-1.5 text-dark-text-tertiary text-xs">
                <div className="flex items-center gap-1"><Users size={12} /><span>{selectedRoom.memberCount}/{selectedRoom.maxMembers}</span></div>
                <div className="flex items-center gap-1"><Heart size={12} /><span>{selectedRoom.likeCount || 0}</span></div>
              </div>
            </div>

            {selectedRoom.description && (
              <p className="text-xs text-dark-text-secondary leading-relaxed">{selectedRoom.description}</p>
            )}

            {selectedRoom.hashtags && selectedRoom.hashtags.length > 0 && (
              <div className="flex gap-1.5 flex-wrap">
                {selectedRoom.hashtags.map((tag: string) => (
                  <span key={tag} className="inline-flex items-center gap-0.5 px-2 py-1 bg-dark-bg-tertiary rounded-full text-[11px] text-dark-text-tertiary">
                    <Hash size={9} />{tag}
                  </span>
                ))}
              </div>
            )}

            {selectedRoom.owner && (
              <div className="flex items-center gap-3 p-3 bg-dark-bg-tertiary rounded-xl">
                <div className="w-9 h-9 rounded-full bg-dark-bg-secondary border border-dark-border flex items-center justify-center flex-shrink-0 overflow-hidden">
                  {selectedRoom.owner.avatarUrl ? (
                    <img src={selectedRoom.owner.avatarUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-xs font-bold text-dark-text-secondary">{selectedRoom.owner.nickname[0]}</span>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-dark-text truncate">{selectedRoom.owner.nickname}</span>
                    <span className="px-1.5 py-0.5 bg-dark-bg-secondary rounded text-[9px] text-dark-text-tertiary font-medium">{t('chat.owner')}</span>
                  </div>
                </div>
              </div>
            )}

            {/* Join section */}
            <div className="space-y-3 pt-2 border-t border-dark-border">
              <span className="text-xs font-medium text-dark-text-secondary">{t('rooms.profileSelect')}</span>
              <div className="flex gap-2">
                <button
                  onClick={() => onJoinProfileTypeChange('anonymous')}
                  className={`flex-1 flex items-center gap-2 p-2.5 rounded-xl border text-left text-xs transition-colors ${
                    joinProfileType === 'anonymous' ? 'border-dark-text bg-dark-bg-tertiary' : 'border-dark-border hover:border-dark-text-tertiary'
                  }`}
                >
                  <div className="w-7 h-7 rounded-full bg-dark-bg-elevated border border-dark-border flex items-center justify-center overflow-hidden flex-shrink-0">
                    {authUser?.anonAvatarUrl ? (
                      <img src={authUser.anonAvatarUrl} alt="" className="w-7 h-7 rounded-full object-cover" />
                    ) : (
                      <span className="text-[9px] font-bold text-dark-text-tertiary">?</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium truncate">{authUser?.anonNickname || t('chat.anonymous')}</p>
                    <p className="text-[10px] text-dark-text-tertiary">{t('rooms.anonProfile')}</p>
                  </div>
                </button>
                <button
                  onClick={() => onJoinProfileTypeChange('main')}
                  className={`flex-1 flex items-center gap-2 p-2.5 rounded-xl border text-left text-xs transition-colors ${
                    joinProfileType === 'main' ? 'border-dark-text bg-dark-bg-tertiary' : 'border-dark-border hover:border-dark-text-tertiary'
                  }`}
                >
                  <div className="w-7 h-7 rounded-full bg-dark-bg-elevated border border-dark-border flex items-center justify-center overflow-hidden flex-shrink-0">
                    {authUser?.avatarUrl ? (
                      <img src={authUser.avatarUrl} alt="" className="w-7 h-7 rounded-full object-cover" />
                    ) : (
                      <span className="text-[9px] font-bold text-dark-text-secondary">{authUser?.nickname?.[0] || '?'}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium truncate">{authUser?.nickname || 'User'}</p>
                    <p className="text-[10px] text-dark-text-tertiary">{t('rooms.defaultProfile')}</p>
                  </div>
                </button>
              </div>

              {selectedRoom.hasPassword && (
                <input
                  type="password"
                  value={joinPassword}
                  onChange={(e) => onJoinPasswordChange(e.target.value)}
                  placeholder={t('rooms.passwordInput')}
                  className="w-full px-3 py-2.5 bg-dark-bg-tertiary border border-dark-border rounded-xl text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text"
                />
              )}

              {joinError && <p className="text-xs text-red-400">{joinError}</p>}

              <button
                onClick={onJoinSubmit}
                disabled={joinSubmitting}
                className="w-full py-3 bg-dark-text text-dark-bg rounded-xl text-sm font-semibold hover:bg-dark-text/90 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                {joinSubmitting ? t('chat.joining') : t('chat.joinRoom')}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col">
      {/* Popular hashtags */}
      {popularHashtags && popularHashtags.length > 0 && (
        <div className="px-3 py-2 border-b border-dark-border/50 flex gap-1.5 flex-wrap">
          {popularHashtags.map((tag) => (
            <button
              key={tag}
              onClick={() => onHashtagClick?.(tag)}
              className="inline-flex items-center gap-0.5 px-2.5 py-1 bg-dark-bg-tertiary hover:bg-dark-bg-elevated border border-dark-border rounded-full text-[11px] text-dark-text-secondary hover:text-dark-text transition-colors"
            >
              <Hash size={10} className="text-dark-text-tertiary" />
              {tag}
            </button>
          ))}
        </div>
      )}

      {/* Results */}
      <div className="flex-1 overflow-y-auto">
        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <div className="animate-spin w-6 h-6 border-2 border-dark-text/30 border-t-dark-text rounded-full" />
          </div>
        ) : rooms.length === 0 && !isSearching ? (
          <div className="flex flex-col items-center justify-center py-12 text-dark-text-tertiary">
            <Compass size={32} className="mb-2 opacity-30" />
            <p className="text-sm">{t('common.noResults')}</p>
            <p className="text-xs mt-1">{t('common.noResultsHint')}</p>
          </div>
        ) : (
          <div className={`grid grid-cols-2 gap-2 p-2 transition-opacity ${isSearching ? 'opacity-50' : ''}`}>
            {rooms.map((room) => (
              <button
                key={room.id}
                onClick={() => onOpenDetail(room)}
                className="relative h-44 overflow-hidden bg-dark-bg-tertiary hover:brightness-110 transition-all text-left group"
              >
                {/* Room icon as card background */}
                <div className="absolute inset-1 overflow-hidden">
                  {room.logoImageUrl ? (
                    <img src={room.logoImageUrl} alt={room.title} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full bg-dark-bg-tertiary flex items-center justify-center">
                      <span className="text-3xl font-bold text-dark-text-secondary/50">{room.title[0]}</span>
                    </div>
                  )}
                </div>

                {/* Gradient overlay for text readability */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-black/10" />

                {/* Title + description at top */}
                <div className="absolute top-2 left-2.5 right-2.5 z-10">
                  <div className="flex items-center gap-1">
                    <h4 className="text-sm font-bold text-white truncate drop-shadow-sm">{room.title}</h4>
                    {room.hasPassword && <Lock size={12} className="text-white/70 flex-shrink-0" />}
                  </div>
                  <p className="text-[11px] text-white/70 truncate mt-0.5 drop-shadow-sm">
                    {room.description || t('rooms.noDescription')}
                  </p>
                </div>

                {/* Bottom section: hashtags left, stats right */}
                <div className="absolute bottom-2 left-2.5 right-2.5 flex items-end justify-between z-10">
                  {/* Hashtags bottom-left */}
                  <div className="flex gap-1 flex-wrap min-w-0 flex-1 mr-2">
                    {room.hashtags && room.hashtags.length > 0 && (
                      <>
                        {room.hashtags.slice(0, 2).map((tag: string) => (
                          <span key={tag} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-black/40 backdrop-blur-sm rounded-full text-[10px] text-white/80">
                            <Hash size={8} />{tag}
                          </span>
                        ))}
                        {room.hashtags.length > 2 && (
                          <span className="text-[10px] text-white/60">+{room.hashtags.length - 2}</span>
                        )}
                      </>
                    )}
                  </div>

                  {/* Member count + likes + level bottom-right */}
                  <div className="flex flex-col items-end gap-1 flex-shrink-0 text-white/80">
                    <div className="flex items-center gap-1">
                      <Users size={13} /><span className="text-xs font-medium">{room.memberCount}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Heart size={13} /><span className="text-xs font-medium">{room.likeCount || 0}</span>
                    </div>
                    {room.level > 0 && (
                      <span className="text-[9px] px-1 py-0.5 bg-blue-500/30 text-blue-300 font-bold rounded flex-shrink-0 drop-shadow-sm">
                        Lv.{room.level}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
