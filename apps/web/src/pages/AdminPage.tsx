import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  User,
  MessageCircle,
  BarChart3,
  AlertTriangle,
  Search,
  Shield,
  Ban,
  Trash2,
  ChevronLeft,
  ChevronRight,
  CheckCircle,
  XCircle,
  Image,
  Smile,
  Plus,
  ExternalLink,
  Eye,
  EyeOff,
  Upload,
  Download,
  X,
  Monitor,
  Clock,
  FileText,
  Gavel,
  VolumeX,
  DoorClosed,
  ShieldBan,
  MessageSquare,
  ChevronDown,
  ChevronUp,
  Megaphone,
  Pin,
  Edit2,
} from 'lucide-react';
import { useAuthStore, getPendingBoards, approveBoard, rejectBoard } from '@anon-chat/shared';
import BannerCropModal from '../components/BannerCropModal';
import type { AdminStats, AdminUser, AdminRoom, Report, AppBanner, AdminEmojiPack, MonitorMessage, RoomSessionInfo, UserReportHistory, UserWarning, UserBanRecord, BanDuration, AdminThreadItem, AdminThreadMessageItem, AppNotice, AppNoticeType, Board } from '@anon-chat/shared';
import {
  getAdminStats,
  getAdminUsers,
  suspendUser,
  unsuspendUser,
  getAdminRooms,
  forceDeleteRoom,
  getReports,
  resolveReport,
  getAppBanners,
  createAppBanner,
  updateAppBanner,
  deleteAppBanner,
  getAdminEmojiPacks,
  toggleEmojiPackApproval,
  adminDeleteEmojiPack,
  getPresignedUrl,
  toggleAdminStatus,
  getRoomMonitorMessages,
  getRoomSessions,
  exportRoomChatLog,
  getRoomThreads,
  getAdminThreadMessages,
  getUserReportHistory,
  issueWarning,
  getUserWarnings,
  banUser as banUserApi,
  getUserBans,
  liftBan,
  getAdminNotices,
  createNotice,
  updateNoticeApi,
  deleteNoticeApi,
  toggleNoticePin,
  getAppConfig,
  updateAppConfig,
} from '@anon-chat/shared';

type Tab = 'overview' | 'users' | 'rooms' | 'reports' | 'banners' | 'emojis' | 'notices' | 'boards';
type ReportFilter = 'all' | 'pending' | 'resolved' | 'dismissed';

const TABS: { key: Tab; label: string }[] = [
  { key: 'overview', label: '개요' },
  { key: 'users', label: '사용자' },
  { key: 'rooms', label: '채팅방' },
  { key: 'reports', label: '신고' },
  { key: 'banners', label: '배너' },
  { key: 'emojis', label: '이모지' },
  { key: 'notices', label: '공지' },
  { key: 'boards', label: '커뮤니티' },
];

const REPORT_FILTERS: { key: ReportFilter; label: string }[] = [
  { key: 'all', label: '전체' },
  { key: 'pending', label: '대기중' },
  { key: 'resolved', label: '처리완료' },
  { key: 'dismissed', label: '기각' },
];

const PAGE_SIZE = 10;

interface BannerFormData {
  title: string;
  imageUrl: string;
  linkUrl: string;
  order: number;
}

const EMPTY_BANNER_FORM: BannerFormData = {
  title: '',
  imageUrl: '',
  linkUrl: '',
  order: 0,
};

function formatDate(dateStr: string | Date): string {
  const d = dateStr instanceof Date ? dateStr : new Date(dateStr);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

function getInitials(nickname: string): string {
  return nickname.slice(0, 2).toUpperCase();
}

export default function AdminPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);

  const [activeTab, setActiveTab] = useState<Tab>('overview');

  // Overview
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);

  // Users
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersPage, setUsersPage] = useState(1);
  const [usersSearch, setUsersSearch] = useState('');
  const [usersSearchInput, setUsersSearchInput] = useState('');

  // Rooms
  const [rooms, setRooms] = useState<AdminRoom[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [roomsPage, setRoomsPage] = useState(1);
  const [roomsSearch, setRoomsSearch] = useState('');
  const [roomsSearchInput, setRoomsSearchInput] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  // Reports
  const [reports, setReports] = useState<Report[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportsPage, setReportsPage] = useState(1);
  const [reportFilter, setReportFilter] = useState<ReportFilter>('all');

  // Inline Report Punishment (Task #75)
  const [reportWarningOpen, setReportWarningOpen] = useState<string | null>(null);
  const [reportWarningReason, setReportWarningReason] = useState('');
  const [reportWarningSubmitting, setReportWarningSubmitting] = useState(false);
  const [reportBanOpen, setReportBanOpen] = useState<string | null>(null);
  const [reportBanType, setReportBanType] = useState<'mute' | 'room_ban' | 'full_ban'>('mute');
  const [reportBanPreset, setReportBanPreset] = useState<string>('1d');
  const [reportBanReason, setReportBanReason] = useState('');
  const [reportBanSubmitting, setReportBanSubmitting] = useState(false);

  // Banners
  const [bannersList, setBannersList] = useState<AppBanner[]>([]);
  const [bannersLoading, setBannersLoading] = useState(false);
  const [showBannerForm, setShowBannerForm] = useState(false);
  const [editingBannerId, setEditingBannerId] = useState<string | null>(null);
  const [bannerForm, setBannerForm] = useState<BannerFormData>(EMPTY_BANNER_FORM);
  const [bannerUploading, setBannerUploading] = useState(false);
  const [bannerDeleteConfirm, setBannerDeleteConfirm] = useState<string | null>(null);
  const [bannerCropFile, setBannerCropFile] = useState<File | null>(null);
  const bannerFileInputRef = useRef<HTMLInputElement>(null);
  const [bannerRotationInterval, setBannerRotationInterval] = useState(10);
  const [bannerRotationSaving, setBannerRotationSaving] = useState(false);

  // Emojis
  const [emojiPacks, setEmojiPacks] = useState<AdminEmojiPack[]>([]);
  const [emojisLoading, setEmojisLoading] = useState(false);
  const [emojisPage, setEmojisPage] = useState(1);
  const [emojisSearch, setEmojisSearch] = useState('');
  const [emojisSearchInput, setEmojisSearchInput] = useState('');
  const [emojiDeleteConfirm, setEmojiDeleteConfirm] = useState<string | null>(null);

  // Notices
  const [notices, setNotices] = useState<AppNotice[]>([]);
  const [noticesPagination, setNoticesPagination] = useState<any>(null);
  const [isCreatingNotice, setIsCreatingNotice] = useState(false);
  const [editingNotice, setEditingNotice] = useState<AppNotice | null>(null);
  const [noticeForm, setNoticeForm] = useState({ title: '', content: '', type: 'announcement' as AppNoticeType, isPinned: false, priority: 0 });

  // Boards (pending approval)
  const [pendingBoards, setPendingBoards] = useState<Board[]>([]);
  const [boardsLoading, setBoardsLoading] = useState(false);

  // Room Monitoring
  const [monitorRoomId, setMonitorRoomId] = useState<string | null>(null);
  const [monitorTab, setMonitorTab] = useState<'messages' | 'sessions'>('messages');
  const [monitorMessages, setMonitorMessages] = useState<MonitorMessage[]>([]);
  const [monitorMessagesLoading, setMonitorMessagesLoading] = useState(false);
  const [monitorMessagesPage, setMonitorMessagesPage] = useState(1);
  const [monitorMessagesTotalPages, setMonitorMessagesTotalPages] = useState(1);
  const [monitorSession, setMonitorSession] = useState<RoomSessionInfo | null>(null);
  const [monitorSessionLoading, setMonitorSessionLoading] = useState(false);
  const [exportingChatLog, setExportingChatLog] = useState(false);
  const [monitorMessagesTotal, setMonitorMessagesTotal] = useState(0);

  // Thread Monitoring
  const [monitorThreads, setMonitorThreads] = useState<AdminThreadItem[]>([]);
  const [monitorThreadsLoading, setMonitorThreadsLoading] = useState(false);
  const [expandedThreadId, setExpandedThreadId] = useState<string | null>(null);
  const [threadMessages, setThreadMessages] = useState<Record<string, AdminThreadMessageItem[]>>({});
  const [threadMessagesLoading, setThreadMessagesLoading] = useState<string | null>(null);

  // Report History Modal
  const [reportHistoryUserId, setReportHistoryUserId] = useState<string | null>(null);
  const [reportHistoryUserName, setReportHistoryUserName] = useState('');
  const [reportHistoryData, setReportHistoryData] = useState<UserReportHistory | null>(null);
  const [reportHistoryLoading, setReportHistoryLoading] = useState(false);

  // Warning Modal
  const [warningUserId, setWarningUserId] = useState<string | null>(null);
  const [warningUserName, setWarningUserName] = useState('');
  const [warningList, setWarningList] = useState<UserWarning[]>([]);
  const [warningCount, setWarningCount] = useState(0);
  const [warningLoading, setWarningLoading] = useState(false);
  const [warningReason, setWarningReason] = useState('');
  const [warningSubmitting, setWarningSubmitting] = useState(false);
  const [warningSuccess, setWarningSuccess] = useState(false);
  // Track warning counts per user for badge display
  const [userWarningCounts, setUserWarningCounts] = useState<Record<string, number>>({});

  // Ban Modal
  const [banModalUserId, setBanModalUserId] = useState<string | null>(null);
  const [banModalUserName, setBanModalUserName] = useState('');
  const [banModalBans, setBanModalBans] = useState<UserBanRecord[]>([]);
  const [banModalLoading, setBanModalLoading] = useState(false);
  const [banModalSubmitting, setBanModalSubmitting] = useState(false);
  const [banFormType, setBanFormType] = useState<'mute' | 'room_ban' | 'full_ban'>('mute');
  const [banFormDurationType, setBanFormDurationType] = useState<'timed' | 'permanent'>('timed');
  const [banFormDurationAmount, setBanFormDurationAmount] = useState(1);
  const [banFormDurationUnit, setBanFormDurationUnit] = useState<BanDuration['unit']>('days');
  const [banFormReason, setBanFormReason] = useState('');
  // Track active bans per user for badge display
  const [userActiveBans, setUserActiveBans] = useState<Record<string, UserBanRecord[]>>({});

  // Fetch stats on mount
  useEffect(() => {
    fetchStats();
  }, []);

  // Fetch data when tab changes
  useEffect(() => {
    if (activeTab === 'overview') fetchStats();
    if (activeTab === 'users') fetchUsers();
    if (activeTab === 'rooms') fetchRooms();
    if (activeTab === 'reports') fetchReports();
    if (activeTab === 'banners') fetchBanners();
    if (activeTab === 'emojis') fetchEmojiPacks();
    if (activeTab === 'notices') fetchNotices();
    if (activeTab === 'boards') fetchPendingBoardsList();
  }, [activeTab]);

  // Refetch users when page or search changes
  useEffect(() => {
    if (activeTab === 'users') fetchUsers();
  }, [usersPage, usersSearch]);

  // Refetch rooms when page or search changes
  useEffect(() => {
    if (activeTab === 'rooms') fetchRooms();
  }, [roomsPage, roomsSearch]);

  // Refetch reports when page or filter changes
  useEffect(() => {
    if (activeTab === 'reports') fetchReports();
  }, [reportsPage, reportFilter]);

  // Refetch emoji packs when page or search changes
  useEffect(() => {
    if (activeTab === 'emojis') fetchEmojiPacks();
  }, [emojisPage, emojisSearch]);

  async function fetchStats() {
    setStatsLoading(true);
    try {
      const res = await getAdminStats();
      setStats(res.data);
    } catch {
      // ignore
    } finally {
      setStatsLoading(false);
    }
  }

  async function fetchUsers() {
    setUsersLoading(true);
    try {
      const res = await getAdminUsers({ page: usersPage, limit: PAGE_SIZE, search: usersSearch || undefined });
      setUsers(res.data);
    } catch {
      // ignore
    } finally {
      setUsersLoading(false);
    }
  }

  async function fetchRooms() {
    setRoomsLoading(true);
    try {
      const res = await getAdminRooms({ page: roomsPage, limit: PAGE_SIZE, search: roomsSearch || undefined });
      setRooms(res.data);
    } catch {
      // ignore
    } finally {
      setRoomsLoading(false);
    }
  }

  async function fetchReports() {
    setReportsLoading(true);
    try {
      const statusParam = reportFilter === 'all' ? undefined : reportFilter;
      const res = await getReports({ page: reportsPage, limit: PAGE_SIZE, status: statusParam });
      setReports(res.data);
    } catch {
      // ignore
    } finally {
      setReportsLoading(false);
    }
  }

  async function fetchBanners() {
    setBannersLoading(true);
    try {
      const [bannersRes, configRes] = await Promise.all([
        getAppBanners(),
        getAppConfig().catch(() => ({ data: {} as Record<string, string> })),
      ]);
      setBannersList(bannersRes.data);
      if (configRes.data?.banner_rotation_interval) {
        setBannerRotationInterval(parseInt(configRes.data.banner_rotation_interval, 10) || 10);
      }
    } catch {
      // ignore
    } finally {
      setBannersLoading(false);
    }
  }

  async function fetchEmojiPacks() {
    setEmojisLoading(true);
    try {
      const res = await getAdminEmojiPacks({ page: emojisPage, limit: PAGE_SIZE, search: emojisSearch || undefined });
      setEmojiPacks(res.data);
    } catch {
      // ignore
    } finally {
      setEmojisLoading(false);
    }
  }

  const fetchNotices = async (page = 1) => {
    try {
      const res: any = await getAdminNotices(page, 20);
      setNotices(res.data || []);
      setNoticesPagination(res.pagination || null);
    } catch {}
  };

  const fetchPendingBoardsList = async () => {
    setBoardsLoading(true);
    try {
      const res: any = await getPendingBoards({ page: 1, limit: 50 });
      setPendingBoards(res.data || []);
    } catch {} finally {
      setBoardsLoading(false);
    }
  };

  const handleApproveBoard = async (boardId: string) => {
    try {
      await approveBoard(boardId);
      setPendingBoards((prev) => prev.filter((b) => b.id !== boardId));
    } catch {}
  };

  const handleRejectBoard = async (boardId: string) => {
    try {
      await rejectBoard(boardId);
      setPendingBoards((prev) => prev.filter((b) => b.id !== boardId));
    } catch {}
  };

  async function handleSuspendUser(userId: string, isSuspended: boolean) {
    try {
      if (isSuspended) {
        await unsuspendUser(userId);
      } else {
        await suspendUser(userId);
      }
      fetchUsers();
    } catch {
      // ignore
    }
  }

  async function handleDeleteRoom(roomId: string) {
    try {
      await forceDeleteRoom(roomId);
      setDeleteConfirm(null);
      fetchRooms();
    } catch {
      // ignore
    }
  }

  async function handleResolveReport(reportId: string, status: 'resolved' | 'dismissed') {
    try {
      await resolveReport(reportId, status);
      fetchReports();
    } catch {
      // ignore
    }
  }

  // ─── Inline Report Punishment handlers (Task #75) ──────

  function getReportBanDuration(): BanDuration | undefined {
    switch (reportBanPreset) {
      case '1h': return { amount: 1, unit: 'hours' };
      case '1d': return { amount: 1, unit: 'days' };
      case '7d': return { amount: 7, unit: 'days' };
      case '30d': return { amount: 30, unit: 'days' };
      case 'permanent': return undefined;
      default: return { amount: 1, unit: 'days' };
    }
  }

  async function handleReportWarningSubmit(reportId: string, targetId: string) {
    if (!reportWarningReason.trim()) return;
    setReportWarningSubmitting(true);
    try {
      await issueWarning(targetId, reportWarningReason.trim());
      // Auto-resolve the report
      await resolveReport(reportId, 'resolved');
      setReportWarningOpen(null);
      setReportWarningReason('');
      fetchReports();
    } catch {
      alert('경고 발송에 실패했습니다');
    } finally {
      setReportWarningSubmitting(false);
    }
  }

  async function handleReportBanSubmit(reportId: string, targetId: string) {
    if (!reportBanReason.trim()) return;
    setReportBanSubmitting(true);
    try {
      const duration = getReportBanDuration();
      await banUserApi(targetId, reportBanType, reportBanReason.trim(), duration);
      // Auto-resolve the report
      await resolveReport(reportId, 'resolved');
      setReportBanOpen(null);
      setReportBanReason('');
      fetchReports();
    } catch {
      alert('제재 적용에 실패했습니다');
    } finally {
      setReportBanSubmitting(false);
    }
  }

  function getTargetTypeLabel(targetType: string): string {
    switch (targetType) {
      case 'user': return '사용자';
      case 'room': return '채팅방';
      case 'message': return '메시지';
      case 'emoji': return '이모지';
      case 'profile': return '프로필';
      default: return targetType;
    }
  }

  function getTargetTypeIcon(targetType: string) {
    switch (targetType) {
      case 'user': return <User className="w-3.5 h-3.5" />;
      case 'room': return <MessageCircle className="w-3.5 h-3.5" />;
      case 'message': return <MessageSquare className="w-3.5 h-3.5" />;
      case 'emoji': return <Smile className="w-3.5 h-3.5" />;
      case 'profile': return <User className="w-3.5 h-3.5" />;
      default: return <AlertTriangle className="w-3.5 h-3.5" />;
    }
  }

  function handleUsersSearch(e: React.FormEvent) {
    e.preventDefault();
    setUsersPage(1);
    setUsersSearch(usersSearchInput);
  }

  function handleRoomsSearch(e: React.FormEvent) {
    e.preventDefault();
    setRoomsPage(1);
    setRoomsSearch(roomsSearchInput);
  }

  function handleEmojisSearch(e: React.FormEvent) {
    e.preventDefault();
    setEmojisPage(1);
    setEmojisSearch(emojisSearchInput);
  }

  // ─── Room Monitoring handlers ────────────────────────

  async function openMonitorPanel(roomId: string) {
    setMonitorRoomId(roomId);
    setMonitorTab('messages');
    setMonitorMessagesPage(1);
    setMonitorMessages([]);
    setMonitorSession(null);
    setMonitorMessagesTotal(0);
    setMonitorThreads([]);
    setExpandedThreadId(null);
    setThreadMessages({});
    fetchMonitorMessages(roomId, 1, true);
    fetchMonitorSession(roomId);
  }

  function closeMonitorPanel() {
    setMonitorRoomId(null);
    setMonitorMessages([]);
    setMonitorSession(null);
    setMonitorMessagesPage(1);
    setMonitorMessagesTotal(0);
    setMonitorThreads([]);
    setExpandedThreadId(null);
    setThreadMessages({});
  }

  async function fetchMonitorMessages(roomId: string, page: number, replace = false) {
    setMonitorMessagesLoading(true);
    try {
      const res = await getRoomMonitorMessages(roomId, page, 30);
      const newMessages = res.data || [];
      if (replace) {
        setMonitorMessages(newMessages);
      } else {
        setMonitorMessages((prev) => [...prev, ...newMessages]);
      }
      if ((res as any).pagination) {
        setMonitorMessagesTotalPages((res as any).pagination.totalPages || 1);
        setMonitorMessagesTotal((res as any).pagination.total || 0);
      }
    } catch {
      if (replace) setMonitorMessages([]);
    } finally {
      setMonitorMessagesLoading(false);
    }
  }

  async function handleLoadMoreMessages() {
    if (!monitorRoomId) return;
    const nextPage = monitorMessagesPage + 1;
    setMonitorMessagesPage(nextPage);
    fetchMonitorMessages(monitorRoomId, nextPage, false);
  }

  async function fetchMonitorThreads(roomId: string) {
    setMonitorThreadsLoading(true);
    try {
      const res = await getRoomThreads(roomId);
      setMonitorThreads(res.data || []);
    } catch {
      setMonitorThreads([]);
    } finally {
      setMonitorThreadsLoading(false);
    }
  }

  async function handleToggleThread(threadId: string) {
    if (expandedThreadId === threadId) {
      setExpandedThreadId(null);
      return;
    }
    setExpandedThreadId(threadId);
    if (!threadMessages[threadId]) {
      setThreadMessagesLoading(threadId);
      try {
        const res = await getAdminThreadMessages(threadId);
        setThreadMessages((prev) => ({ ...prev, [threadId]: res.data || [] }));
      } catch {
        setThreadMessages((prev) => ({ ...prev, [threadId]: [] }));
      } finally {
        setThreadMessagesLoading(null);
      }
    }
  }

  async function fetchMonitorSession(roomId: string) {
    setMonitorSessionLoading(true);
    try {
      const res = await getRoomSessions(roomId);
      setMonitorSession(res.data);
    } catch {
      setMonitorSession(null);
    } finally {
      setMonitorSessionLoading(false);
    }
  }

  async function handleExportChatLog() {
    if (!monitorRoomId) return;
    setExportingChatLog(true);
    try {
      const blob = await exportRoomChatLog(monitorRoomId);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `chat-log-${monitorRoomId.slice(0, 8)}-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch {
      alert('채팅 로그 내보내기에 실패했습니다.');
    } finally {
      setExportingChatLog(false);
    }
  }

  // ─── Banner handlers ──────────────────────────────────

  function openBannerCreateForm() {
    setEditingBannerId(null);
    setBannerForm(EMPTY_BANNER_FORM);
    setShowBannerForm(true);
  }

  function openBannerEditForm(banner: AppBanner) {
    setEditingBannerId(banner.id);
    setBannerForm({
      title: banner.title,
      imageUrl: banner.imageUrl,
      linkUrl: banner.linkUrl || '',
      order: banner.order,
    });
    setShowBannerForm(true);
  }

  function closeBannerForm() {
    setShowBannerForm(false);
    setEditingBannerId(null);
    setBannerForm(EMPTY_BANNER_FORM);
  }

  function handleBannerImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    // Open crop modal instead of directly uploading
    setBannerCropFile(file);

    // Reset file input so the same file can be re-selected
    if (bannerFileInputRef.current) {
      bannerFileInputRef.current.value = '';
    }
  }

  async function handleBannerCropComplete(croppedBlob: Blob) {
    setBannerCropFile(null);
    setBannerUploading(true);

    try {
      const fileName = `banner-${Date.now()}.jpg`;
      const presigned = await getPresignedUrl({
        fileName,
        fileType: 'image/jpeg',
        fileSize: croppedBlob.size,
        purpose: 'chat-image',
      });
      const { uploadUrl, fileUrl } = presigned.data;

      await fetch(uploadUrl, {
        method: 'PUT',
        body: croppedBlob,
        headers: { 'Content-Type': 'image/jpeg' },
      });

      setBannerForm((prev) => ({ ...prev, imageUrl: fileUrl }));
    } catch {
      // ignore
    } finally {
      setBannerUploading(false);
    }
  }

  async function handleBannerSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!bannerForm.title.trim() || !bannerForm.imageUrl.trim()) return;

    try {
      if (editingBannerId) {
        await updateAppBanner(editingBannerId, {
          title: bannerForm.title.trim(),
          imageUrl: bannerForm.imageUrl.trim(),
          linkUrl: bannerForm.linkUrl.trim() || null,
          order: bannerForm.order,
        });
      } else {
        await createAppBanner({
          title: bannerForm.title.trim(),
          imageUrl: bannerForm.imageUrl.trim(),
          linkUrl: bannerForm.linkUrl.trim() || undefined,
          order: bannerForm.order,
        });
      }
      closeBannerForm();
      fetchBanners();
    } catch {
      // ignore
    }
  }

  async function handleToggleBannerActive(banner: AppBanner) {
    try {
      await updateAppBanner(banner.id, { isActive: !banner.isActive });
      fetchBanners();
    } catch {
      // ignore
    }
  }

  async function handleBannerRotationChange(seconds: number) {
    setBannerRotationInterval(seconds);
    setBannerRotationSaving(true);
    try {
      await updateAppConfig('banner_rotation_interval', String(seconds));
    } catch {
      // ignore
    } finally {
      setBannerRotationSaving(false);
    }
  }

  async function handleDeleteBanner(bannerId: string) {
    try {
      await deleteAppBanner(bannerId);
      setBannerDeleteConfirm(null);
      fetchBanners();
    } catch {
      // ignore
    }
  }

  // ─── Emoji pack handlers ──────────────────────────────

  async function handleToggleEmojiApproval(pack: AdminEmojiPack) {
    try {
      await toggleEmojiPackApproval(pack.id, !pack.isApproved);
      fetchEmojiPacks();
    } catch {
      // ignore
    }
  }

  async function handleDeleteEmojiPack(packId: string) {
    try {
      await adminDeleteEmojiPack(packId);
      setEmojiDeleteConfirm(null);
      fetchEmojiPacks();
    } catch {
      // ignore
    }
  }

  // ─── Report History handlers ──────────────────────────

  async function openReportHistoryModal(userId: string, nickname: string) {
    setReportHistoryUserId(userId);
    setReportHistoryUserName(nickname);
    setReportHistoryData(null);
    setReportHistoryLoading(true);
    try {
      const res = await getUserReportHistory(userId);
      setReportHistoryData(res.data);
    } catch {
      // ignore
    } finally {
      setReportHistoryLoading(false);
    }
  }

  function closeReportHistoryModal() {
    setReportHistoryUserId(null);
    setReportHistoryData(null);
  }

  // ─── Warning handlers ──────────────────────────────────

  async function openWarningModal(userId: string, nickname: string) {
    setWarningUserId(userId);
    setWarningUserName(nickname);
    setWarningList([]);
    setWarningCount(0);
    setWarningReason('');
    setWarningSuccess(false);
    setWarningLoading(true);
    try {
      const res = await getUserWarnings(userId);
      setWarningList(res.data.warnings);
      setWarningCount(res.data.warningCount);
    } catch {
      // ignore
    } finally {
      setWarningLoading(false);
    }
  }

  function closeWarningModal() {
    setWarningUserId(null);
    setWarningList([]);
    setWarningCount(0);
    setWarningReason('');
    setWarningSuccess(false);
  }

  async function handleIssueWarning() {
    if (!warningUserId || !warningReason.trim()) return;
    setWarningSubmitting(true);
    try {
      await issueWarning(warningUserId, warningReason.trim());
      setWarningReason('');
      setWarningSuccess(true);
      setTimeout(() => setWarningSuccess(false), 3000);
      // Refresh warning list
      const res = await getUserWarnings(warningUserId);
      setWarningList(res.data.warnings);
      setWarningCount(res.data.warningCount);
      // Update the badge count in the user list
      setUserWarningCounts((prev) => ({ ...prev, [warningUserId!]: res.data.warningCount }));
    } catch {
      // ignore
    } finally {
      setWarningSubmitting(false);
    }
  }

  // Fetch warning counts for displayed users
  useEffect(() => {
    if (activeTab === 'users' && users.length > 0) {
      const fetchCounts = async () => {
        const counts: Record<string, number> = {};
        await Promise.all(
          users.map(async (u) => {
            try {
              const res = await getUserWarnings(u.id, 1, 1);
              counts[u.id] = res.data.warningCount;
            } catch {
              counts[u.id] = 0;
            }
          })
        );
        setUserWarningCounts((prev) => ({ ...prev, ...counts }));
      };
      fetchCounts();
    }
  }, [users, activeTab]);

  // ─── Ban Modal handlers ──────────────────────────────

  async function openBanModal(userId: string, nickname: string) {
    setBanModalUserId(userId);
    setBanModalUserName(nickname);
    setBanModalBans([]);
    setBanFormType('mute');
    setBanFormDurationType('timed');
    setBanFormDurationAmount(1);
    setBanFormDurationUnit('days');
    setBanFormReason('');
    setBanModalLoading(true);
    try {
      const res = await getUserBans(userId);
      setBanModalBans(res.data || []);
    } catch {
      setBanModalBans([]);
    } finally {
      setBanModalLoading(false);
    }
  }

  function closeBanModal() {
    setBanModalUserId(null);
    setBanModalUserName('');
    setBanModalBans([]);
    setBanFormReason('');
  }

  async function handleBanSubmit() {
    if (!banModalUserId || !banFormReason.trim()) return;
    setBanModalSubmitting(true);
    try {
      const duration: BanDuration | undefined = banFormDurationType === 'timed'
        ? { amount: banFormDurationAmount, unit: banFormDurationUnit }
        : undefined;
      await banUserApi(banModalUserId, banFormType, banFormReason.trim(), duration);
      // Refresh bans
      const res = await getUserBans(banModalUserId);
      setBanModalBans(res.data || []);
      setBanFormReason('');
      // Update active bans cache
      fetchUserActiveBans(banModalUserId);
    } catch {
      // ignore
    } finally {
      setBanModalSubmitting(false);
    }
  }

  async function handleLiftBan(banId: string) {
    try {
      await liftBan(banId);
      if (banModalUserId) {
        const res = await getUserBans(banModalUserId);
        setBanModalBans(res.data || []);
        fetchUserActiveBans(banModalUserId);
      }
    } catch {
      // ignore
    }
  }

  async function fetchUserActiveBans(userId: string) {
    try {
      const res = await getUserBans(userId, true);
      setUserActiveBans((prev) => ({ ...prev, [userId]: res.data || [] }));
    } catch {
      // ignore
    }
  }

  // Fetch active bans when users list loads
  useEffect(() => {
    if (activeTab === 'users' && users.length > 0) {
      const fetchBans = async () => {
        const banMap: Record<string, UserBanRecord[]> = {};
        await Promise.all(
          users.map(async (u) => {
            try {
              const res = await getUserBans(u.id, true);
              if (res.data && res.data.length > 0) {
                banMap[u.id] = res.data;
              }
            } catch {
              // ignore
            }
          })
        );
        setUserActiveBans((prev) => ({ ...prev, ...banMap }));
      };
      fetchBans();
    }
  }, [users, activeTab]);

  function getBanTypeLabel(banType: string) {
    switch (banType) {
      case 'mute': return '채팅 금지';
      case 'room_ban': return '방 참가 금지';
      case 'full_ban': return '전체 이용 금지';
      default: return banType;
    }
  }

  function getBanTypeColor(banType: string) {
    switch (banType) {
      case 'mute': return 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30';
      case 'room_ban': return 'bg-orange-500/20 text-orange-400 border-orange-500/30';
      case 'full_ban': return 'bg-red-500/20 text-red-400 border-red-500/30';
      default: return 'bg-dark-bg-tertiary text-dark-text-secondary';
    }
  }

  function getBanTypeIcon(banType: string) {
    switch (banType) {
      case 'mute': return <VolumeX className="w-3.5 h-3.5" />;
      case 'room_ban': return <DoorClosed className="w-3.5 h-3.5" />;
      case 'full_ban': return <ShieldBan className="w-3.5 h-3.5" />;
      default: return <Ban className="w-3.5 h-3.5" />;
    }
  }

  function formatBanExpiry(ban: UserBanRecord) {
    if (ban.isPermanent) return '영구';
    if (!ban.expiresAt) return '영구';
    const d = new Date(ban.expiresAt);
    return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function getBanStatus(ban: UserBanRecord) {
    if (ban.isActive) return { label: '활성', className: 'bg-red-500/20 text-red-400' };
    if (ban.liftedBy) return { label: '해제됨', className: 'bg-green-500/20 text-green-400' };
    return { label: '만료', className: 'bg-dark-bg-tertiary text-dark-text-tertiary' };
  }

  // Access check
  if (!user?.isAdmin) {
    return (
      <div className="flex items-center justify-center h-full bg-dark-bg-secondary text-dark-text-secondary">
        <div className="text-center">
          <Shield className="w-12 h-12 mx-auto mb-3 text-dark-text-tertiary" />
          <p className="text-lg font-medium">접근 권한이 없습니다</p>
        </div>
      </div>
    );
  }

  function getRoomTypeBadge(roomType: string) {
    const labels: Record<string, string> = { dm: 'DM', private: '비공개', group: '그룹' };
    const colors: Record<string, string> = {
      dm: 'bg-blue-500/20 text-blue-400',
      private: 'bg-yellow-500/20 text-yellow-400',
      group: 'bg-green-500/20 text-green-400',
    };
    return (
      <span className={`text-xs px-2 py-0.5 rounded-full ${colors[roomType] || 'bg-dark-bg-tertiary text-dark-text-secondary'}`}>
        {labels[roomType] || roomType}
      </span>
    );
  }

  function getStatusBadge(status: string) {
    const map: Record<string, { label: string; className: string }> = {
      pending: { label: '대기중', className: 'bg-yellow-500/20 text-yellow-400' },
      resolved: { label: '처리완료', className: 'bg-green-500/20 text-green-400' },
      dismissed: { label: '기각', className: 'bg-dark-bg-tertiary text-dark-text-tertiary' },
    };
    const entry = map[status] || { label: status, className: 'bg-dark-bg-tertiary text-dark-text-secondary' };
    return (
      <span className={`text-xs px-2 py-0.5 rounded-full ${entry.className}`}>
        {entry.label}
      </span>
    );
  }

  function renderPagination(page: number, items: unknown[], setPage: (p: number) => void) {
    return (
      <div className="flex items-center justify-center gap-4 mt-4">
        <button
          onClick={() => setPage(page - 1)}
          disabled={page <= 1}
          className="p-2 rounded-lg bg-dark-bg-tertiary text-dark-text-secondary disabled:opacity-30 hover:bg-dark-bg-elevated transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="text-sm text-dark-text-secondary">{page} 페이지</span>
        <button
          onClick={() => setPage(page + 1)}
          disabled={items.length < PAGE_SIZE}
          className="p-2 rounded-lg bg-dark-bg-tertiary text-dark-text-secondary disabled:opacity-30 hover:bg-dark-bg-elevated transition-colors"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  // ─── Report reason parser (Task #73) ──────────────────

  function parseReportReason(reason: string): { text: string; attachedMessages: { time: string; content: string }[]; messageIds: string[] } {
    const separator = '--- 첨부된 메시지';
    const sepIdx = reason.indexOf(separator);
    if (sepIdx === -1) {
      return { text: reason, attachedMessages: [], messageIds: [] };
    }

    const text = reason.substring(0, sepIdx).trim();
    const rest = reason.substring(sepIdx);

    // Extract message IDs
    const messageIds: string[] = [];
    const idsMatch = rest.match(/\[message_ids:([^\]]+)\]/);
    if (idsMatch) {
      messageIds.push(...idsMatch[1].split(',').filter(Boolean));
    }

    // Extract messages: each line after the separator line is "[timestamp] content"
    const lines = rest.split('\n');
    const attachedMessages: { time: string; content: string }[] = [];
    for (const line of lines) {
      const msgMatch = line.match(/^\[(.+?)\]\s(.+)$/);
      if (msgMatch) {
        attachedMessages.push({ time: msgMatch[1], content: msgMatch[2] });
      }
    }

    return { text, attachedMessages, messageIds };
  }

  function renderReportReason(reason: string) {
    const { text, attachedMessages } = parseReportReason(reason);

    return (
      <div className="mt-1.5">
        <p className="text-sm text-dark-text-secondary leading-relaxed">{text}</p>
        {attachedMessages.length > 0 && (
          <div className="mt-2 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[10px] text-dark-text-tertiary font-medium uppercase tracking-wider">
              <MessageCircle className="w-3 h-3" />
              첨부 메시지 ({attachedMessages.length}개)
            </div>
            <div className="space-y-1">
              {attachedMessages.map((msg, idx) => (
                <div
                  key={idx}
                  className="px-3 py-2 bg-dark-bg-elevated rounded-lg border border-dark-border/50"
                >
                  <p className="text-xs text-dark-text leading-relaxed break-words">{msg.content}</p>
                  <span className="text-[10px] text-dark-text-tertiary mt-0.5 block">{msg.time}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  function renderOverview() {
    if (statsLoading) {
      return (
        <div className="flex items-center justify-center py-20">
          <div className="w-6 h-6 border-2 border-dark-text/20 border-t-dark-text rounded-full animate-spin" />
        </div>
      );
    }

    if (!stats) {
      return (
        <div className="text-center py-20 text-dark-text-tertiary">
          통계를 불러올 수 없습니다
        </div>
      );
    }

    const cards = [
      { icon: Users, value: stats.totalUsers, label: '총 사용자', color: 'text-blue-400' },
      { icon: MessageCircle, value: stats.totalRooms, label: '총 채팅방', color: 'text-green-400' },
      { icon: BarChart3, value: stats.totalMessages, label: '총 메시지', color: 'text-purple-400' },
      { icon: AlertTriangle, value: stats.pendingReports, label: '대기 신고', color: 'text-yellow-400' },
      { icon: Shield, value: stats.activeToday, label: '오늘 활성', color: 'text-emerald-400' },
    ];

    return (
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        {cards.map((card) => (
          <div
            key={card.label}
            className="bg-dark-bg-tertiary rounded-xl p-4 border border-dark-border"
          >
            <card.icon className={`w-5 h-5 mb-2 ${card.color}`} />
            <div className="text-2xl font-bold text-dark-text">{card.value.toLocaleString()}</div>
            <div className="text-xs text-dark-text-tertiary mt-1">{card.label}</div>
          </div>
        ))}
      </div>
    );
  }

  function renderUsers() {
    return (
      <div className="space-y-3">
        <form onSubmit={handleUsersSearch} className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-text-tertiary" />
          <input
            type="text"
            value={usersSearchInput}
            onChange={(e) => setUsersSearchInput(e.target.value)}
            placeholder="닉네임 또는 태그로 검색..."
            className="w-full pl-10 pr-4 py-2.5 bg-dark-bg-tertiary border border-dark-border rounded-lg text-dark-text text-sm placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text/30"
          />
        </form>

        {usersLoading ? (
          <div className="flex items-center justify-center py-16">
            <div className="w-6 h-6 border-2 border-dark-text/20 border-t-dark-text rounded-full animate-spin" />
          </div>
        ) : users.length === 0 ? (
          <div className="text-center py-16 text-dark-text-tertiary">
            사용자가 없습니다
          </div>
        ) : (
          <>
            <div className="space-y-2">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center gap-3 p-3 bg-dark-bg-tertiary rounded-xl border border-dark-border"
                >
                  <div className="w-10 h-10 rounded-full bg-dark-bg-elevated flex items-center justify-center text-sm font-medium text-dark-text-secondary shrink-0 overflow-hidden">
                    {u.avatarUrl ? (
                      <img src={u.avatarUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      getInitials(u.nickname)
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-dark-text truncate">{u.nickname}</span>
                      <span className="text-xs text-dark-text-tertiary">#{u.uniqueTag}</span>
                      {u.isAdmin && (
                        <span className="text-xs px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-400">관리자</span>
                      )}
                      {u.isSuspended && (
                        <span className="text-xs px-1.5 py-0.5 rounded bg-red-500/20 text-red-400">정지됨</span>
                      )}
                      {(userWarningCounts[u.id] || 0) > 0 && (
                        <span className="text-xs px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-400">
                          경고 {userWarningCounts[u.id]}회
                        </span>
                      )}
                      {userActiveBans[u.id]?.map((ban) => (
                        <span
                          key={ban.id}
                          className={`text-xs px-1.5 py-0.5 rounded flex items-center gap-1 ${getBanTypeColor(ban.banType)}`}
                        >
                          {getBanTypeIcon(ban.banType)}
                          {getBanTypeLabel(ban.banType)}
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center gap-3 mt-0.5">
                      <span className="text-xs text-dark-text-tertiary">{u.phone ? `${u.phone.slice(0, 3)}****${u.phone.slice(-4)}` : ''}</span>
                      <span className="text-xs text-dark-text-tertiary">가입: {formatDate(u.createdAt)}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                    <button
                      onClick={() => openReportHistoryModal(u.id, u.nickname)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 transition-colors flex items-center gap-1"
                      title="신고 내역"
                    >
                      <FileText className="w-3 h-3" /> 신고 내역
                    </button>
                    <button
                      onClick={() => openWarningModal(u.id, u.nickname)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-orange-500/20 text-orange-400 hover:bg-orange-500/30 transition-colors flex items-center gap-1"
                      title="경고"
                    >
                      <AlertTriangle className="w-3 h-3" /> 경고
                    </button>
                    {u.id !== user?.id && (
                      <>
                        <button
                          onClick={async () => {
                            try { await toggleAdminStatus(u.id, !u.isAdmin); fetchUsers(); } catch {}
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                            u.isAdmin
                              ? 'bg-purple-500/20 text-purple-400 hover:bg-purple-500/30'
                              : 'bg-dark-bg-elevated text-dark-text-secondary hover:text-dark-text'
                          }`}
                          title={u.isAdmin ? '관리자 해제' : '관리자 지정'}
                        >
                          <span className="flex items-center gap-1">
                            <Shield className="w-3 h-3" />
                            {u.isAdmin ? '관리자 해제' : '관리자'}
                          </span>
                        </button>
                        {!u.isAdmin && (
                          <>
                            <button
                              onClick={() => openBanModal(u.id, u.nickname)}
                              className="px-3 py-1.5 rounded-lg text-xs font-medium transition-colors bg-amber-500/20 text-amber-400 hover:bg-amber-500/30"
                              title="제재 관리"
                            >
                              <span className="flex items-center gap-1">
                                <Gavel className="w-3 h-3" /> 제재
                              </span>
                            </button>
                            <button
                              onClick={() => handleSuspendUser(u.id, u.isSuspended)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                                u.isSuspended
                                  ? 'bg-green-500/20 text-green-400 hover:bg-green-500/30'
                                  : 'bg-red-500/20 text-red-400 hover:bg-red-500/30'
                              }`}
                            >
                              {u.isSuspended ? (
                                <span className="flex items-center gap-1"><CheckCircle className="w-3 h-3" /> 해제</span>
                              ) : (
                                <span className="flex items-center gap-1"><Ban className="w-3 h-3" /> 정지</span>
                              )}
                            </button>
                          </>
                        )}
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
            {renderPagination(usersPage, users, setUsersPage)}
          </>
        )}
      </div>
    );
  }

  function renderRooms() {
    return (
      <div className="space-y-3">
        <form onSubmit={handleRoomsSearch} className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-text-tertiary" />
          <input
            type="text"
            value={roomsSearchInput}
            onChange={(e) => setRoomsSearchInput(e.target.value)}
            placeholder="채팅방 이름으로 검색..."
            className="w-full pl-10 pr-4 py-2.5 bg-dark-bg-tertiary border border-dark-border rounded-lg text-dark-text text-sm placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text/30"
          />
        </form>

        {roomsLoading ? (
          <div className="flex items-center justify-center py-16">
            <div className="w-6 h-6 border-2 border-dark-text/20 border-t-dark-text rounded-full animate-spin" />
          </div>
        ) : rooms.length === 0 ? (
          <div className="text-center py-16 text-dark-text-tertiary">
            채팅방이 없습니다
          </div>
        ) : (
          <>
            <div className="space-y-2">
              {rooms.map((room) => (
                <div
                  key={room.id}
                  className="flex items-center gap-3 p-3 bg-dark-bg-tertiary rounded-xl border border-dark-border"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-dark-text truncate">{room.title}</span>
                      {getRoomTypeBadge(room.roomType)}
                      {room.isPublic && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400">공개</span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 mt-1">
                      <span className="text-xs text-dark-text-tertiary flex items-center gap-1">
                        <Users className="w-3 h-3" /> {room.memberCount}명
                      </span>
                      <span className="text-xs text-dark-text-tertiary">생성: {formatDate(room.createdAt)}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => openMonitorPanel(room.id)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 transition-colors flex items-center gap-1"
                      title="모니터링"
                    >
                      <Monitor className="w-3 h-3" /> 모니터링
                    </button>
                    {deleteConfirm === room.id ? (
                      <>
                        <button
                          onClick={() => handleDeleteRoom(room.id)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-red-500 text-white hover:bg-red-600 transition-colors"
                        >
                          확인
                        </button>
                        <button
                          onClick={() => setDeleteConfirm(null)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-dark-bg-elevated text-dark-text-secondary hover:text-dark-text transition-colors"
                        >
                          취소
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => setDeleteConfirm(room.id)}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-red-500/20 text-red-400 hover:bg-red-500/30 transition-colors flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" /> 삭제
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            {renderPagination(roomsPage, rooms, setRoomsPage)}
          </>
        )}
      </div>
    );
  }

  function renderReports() {
    const BAN_PRESETS = [
      { key: '1h', label: '1시간' },
      { key: '1d', label: '1일' },
      { key: '7d', label: '7일' },
      { key: '30d', label: '30일' },
      { key: 'permanent', label: '영구' },
    ];

    return (
      <div className="space-y-3">
        <div className="flex gap-1 p-1 bg-dark-bg-tertiary rounded-lg">
          {REPORT_FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => {
                setReportFilter(f.key);
                setReportsPage(1);
              }}
              className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                reportFilter === f.key
                  ? 'bg-dark-text text-dark-bg'
                  : 'text-dark-text-secondary hover:text-dark-text'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {reportsLoading ? (
          <div className="flex items-center justify-center py-16">
            <div className="w-6 h-6 border-2 border-dark-text/20 border-t-dark-text rounded-full animate-spin" />
          </div>
        ) : reports.length === 0 ? (
          <div className="text-center py-16 text-dark-text-tertiary">
            신고 내역이 없습니다
          </div>
        ) : (
          <>
            <div className="space-y-2">
              {reports.map((report) => (
                <div
                  key={report.id}
                  className="p-3 bg-dark-bg-tertiary rounded-xl border border-dark-border"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium text-dark-text">
                          {report.reporter?.nickname || '알 수 없음'}
                        </span>
                        {report.reporter?.uniqueTag && (
                          <span className="text-xs text-dark-text-tertiary">#{report.reporter.uniqueTag}</span>
                        )}
                        {getStatusBadge(report.status)}
                      </div>
                      <div className="mt-1 flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 text-xs text-dark-text-tertiary">
                          {getTargetTypeIcon(report.targetType)}
                          {getTargetTypeLabel(report.targetType)} ({report.targetId.slice(0, 8)}...)
                        </span>
                      </div>
                      {renderReportReason(report.reason)}
                      <span className="text-xs text-dark-text-tertiary mt-1 block">
                        {formatDate(report.createdAt)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                      {/* Profile/User view button */}
                      {(report.targetType === 'profile' || report.targetType === 'user') && (
                        <button
                          onClick={() => navigate(`/user/${report.targetId}`)}
                          className="p-2 rounded-lg bg-indigo-500/20 text-indigo-400 hover:bg-indigo-500/30 transition-colors"
                          title="프로필 보기"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      )}
                      {/* Room monitor button */}
                      {report.targetType === 'room' && (
                        <button
                          onClick={() => openMonitorPanel(report.targetId)}
                          className="p-2 rounded-lg bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 transition-colors"
                          title="모니터링"
                        >
                          <Monitor className="w-4 h-4" />
                        </button>
                      )}
                      {report.status === 'pending' && (
                        <>
                          {/* Warning button */}
                          <button
                            onClick={() => {
                              setReportWarningOpen(reportWarningOpen === report.id ? null : report.id);
                              setReportBanOpen(null);
                              setReportWarningReason('');
                            }}
                            className={`p-2 rounded-lg transition-colors ${
                              reportWarningOpen === report.id
                                ? 'bg-orange-500/30 text-orange-300'
                                : 'bg-orange-500/20 text-orange-400 hover:bg-orange-500/30'
                            }`}
                            title="경고"
                          >
                            <AlertTriangle className="w-4 h-4" />
                          </button>
                          {/* Ban button */}
                          <button
                            onClick={() => {
                              setReportBanOpen(reportBanOpen === report.id ? null : report.id);
                              setReportWarningOpen(null);
                              setReportBanReason('');
                              setReportBanType('mute');
                              setReportBanPreset('1d');
                            }}
                            className={`p-2 rounded-lg transition-colors ${
                              reportBanOpen === report.id
                                ? 'bg-red-500/30 text-red-300'
                                : 'bg-red-500/20 text-red-400 hover:bg-red-500/30'
                            }`}
                            title="제재"
                          >
                            <Gavel className="w-4 h-4" />
                          </button>
                          {/* Resolve/Dismiss */}
                          <button
                            onClick={() => handleResolveReport(report.id, 'resolved')}
                            className="p-2 rounded-lg bg-green-500/20 text-green-400 hover:bg-green-500/30 transition-colors"
                            title="처리"
                          >
                            <CheckCircle className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleResolveReport(report.id, 'dismissed')}
                            className="p-2 rounded-lg bg-dark-bg-elevated text-dark-text-tertiary hover:text-dark-text transition-colors"
                            title="기각"
                          >
                            <XCircle className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Inline Warning Form */}
                  {reportWarningOpen === report.id && report.status === 'pending' && (
                    <div className="mt-3 p-3 bg-dark-bg-elevated rounded-lg border border-orange-500/30">
                      <div className="flex items-center gap-2 mb-2">
                        <AlertTriangle className="w-3.5 h-3.5 text-orange-400" />
                        <span className="text-xs font-medium text-orange-400">경고 발송</span>
                        <span className="text-[10px] text-dark-text-tertiary">- 대상: {report.targetId.slice(0, 8)}...</span>
                      </div>
                      <textarea
                        value={reportWarningReason}
                        onChange={(e) => setReportWarningReason(e.target.value)}
                        placeholder="경고 사유를 입력하세요..."
                        maxLength={500}
                        rows={2}
                        className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-orange-500/40 resize-none"
                      />
                      <div className="flex items-center justify-between mt-2">
                        <span className="text-[10px] text-dark-text-tertiary">{reportWarningReason.length}/500</span>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => { setReportWarningOpen(null); setReportWarningReason(''); }}
                            className="px-3 py-1.5 text-xs text-dark-text-tertiary hover:text-dark-text transition-colors"
                          >
                            취소
                          </button>
                          <button
                            onClick={() => handleReportWarningSubmit(report.id, report.targetId)}
                            disabled={!reportWarningReason.trim() || reportWarningSubmitting}
                            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-orange-500 text-white hover:bg-orange-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1"
                          >
                            {reportWarningSubmitting ? (
                              <div className="w-3 h-3 border border-white/30 border-t-white rounded-full animate-spin" />
                            ) : (
                              <AlertTriangle className="w-3 h-3" />
                            )}
                            경고 + 처리
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Inline Ban Form */}
                  {reportBanOpen === report.id && report.status === 'pending' && (
                    <div className="mt-3 p-3 bg-dark-bg-elevated rounded-lg border border-red-500/30">
                      <div className="flex items-center gap-2 mb-2">
                        <Gavel className="w-3.5 h-3.5 text-red-400" />
                        <span className="text-xs font-medium text-red-400">제재 적용</span>
                        <span className="text-[10px] text-dark-text-tertiary">- 대상: {report.targetId.slice(0, 8)}...</span>
                      </div>
                      {/* Ban type selector */}
                      <div className="flex gap-1.5 mb-2">
                        {([
                          { type: 'mute' as const, label: '뮤트', icon: <VolumeX className="w-3 h-3" /> },
                          { type: 'room_ban' as const, label: '방 금지', icon: <DoorClosed className="w-3 h-3" /> },
                          { type: 'full_ban' as const, label: '전체 금지', icon: <ShieldBan className="w-3 h-3" /> },
                        ]).map((opt) => (
                          <button
                            key={opt.type}
                            onClick={() => setReportBanType(opt.type)}
                            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors ${
                              reportBanType === opt.type
                                ? opt.type === 'mute' ? 'bg-yellow-500/20 text-yellow-400 border border-yellow-500/40'
                                : opt.type === 'room_ban' ? 'bg-orange-500/20 text-orange-400 border border-orange-500/40'
                                : 'bg-red-500/20 text-red-400 border border-red-500/40'
                                : 'bg-dark-bg-tertiary text-dark-text-secondary border border-dark-border'
                            }`}
                          >
                            {opt.icon}
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      {/* Duration presets */}
                      <div className="flex gap-1.5 mb-2">
                        {BAN_PRESETS.map((p) => (
                          <button
                            key={p.key}
                            onClick={() => setReportBanPreset(p.key)}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                              reportBanPreset === p.key
                                ? p.key === 'permanent' ? 'bg-red-500 text-white' : 'bg-dark-text text-dark-bg'
                                : 'bg-dark-bg-tertiary text-dark-text-secondary hover:text-dark-text'
                            }`}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                      {/* Reason */}
                      <textarea
                        value={reportBanReason}
                        onChange={(e) => setReportBanReason(e.target.value)}
                        placeholder="제재 사유를 입력하세요..."
                        maxLength={500}
                        rows={2}
                        className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-red-500/40 resize-none"
                      />
                      <div className="flex items-center justify-between mt-2">
                        <span className="text-[10px] text-dark-text-tertiary">{reportBanReason.length}/500</span>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => { setReportBanOpen(null); setReportBanReason(''); }}
                            className="px-3 py-1.5 text-xs text-dark-text-tertiary hover:text-dark-text transition-colors"
                          >
                            취소
                          </button>
                          <button
                            onClick={() => handleReportBanSubmit(report.id, report.targetId)}
                            disabled={!reportBanReason.trim() || reportBanSubmitting}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 ${
                              reportBanType === 'mute' ? 'bg-yellow-500 text-black hover:bg-yellow-400'
                              : reportBanType === 'room_ban' ? 'bg-orange-500 text-white hover:bg-orange-400'
                              : 'bg-red-500 text-white hover:bg-red-400'
                            }`}
                          >
                            {reportBanSubmitting ? (
                              <div className="w-3 h-3 border border-white/30 border-t-white rounded-full animate-spin" />
                            ) : (
                              <Gavel className="w-3 h-3" />
                            )}
                            제재 + 처리
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
            {renderPagination(reportsPage, reports, setReportsPage)}
          </>
        )}
      </div>
    );
  }

  function renderBanners() {
    return (
      <>
      <div className="space-y-3">
        {/* Header with create button */}
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-dark-text-secondary flex items-center gap-2">
            <Image className="w-4 h-4" />
            배너 관리
          </h2>
          {!showBannerForm && (
            <button
              onClick={openBannerCreateForm}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-dark-text text-dark-bg hover:bg-dark-text/90 transition-colors flex items-center gap-1"
            >
              <Plus className="w-3 h-3" /> 새 배너
            </button>
          )}
        </div>

        {/* Banner rotation interval setting */}
        <div className="flex items-center gap-3 p-3 bg-dark-bg-tertiary rounded-xl border border-dark-border">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-dark-text">배너 전환 주기</p>
            <p className="text-xs text-dark-text-tertiary mt-0.5">배너가 자동으로 전환되는 간격을 설정합니다</p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <select
              value={bannerRotationInterval}
              onChange={(e) => handleBannerRotationChange(parseInt(e.target.value, 10))}
              className="px-3 py-1.5 bg-dark-bg-elevated border border-dark-border rounded-lg text-dark-text text-sm focus:outline-none focus:border-dark-text/30 cursor-pointer"
              disabled={bannerRotationSaving}
            >
              <option value={5}>5초</option>
              <option value={10}>10초</option>
              <option value={15}>15초</option>
              <option value={20}>20초</option>
              <option value={30}>30초</option>
              <option value={60}>60초</option>
            </select>
            {bannerRotationSaving && (
              <div className="w-4 h-4 border-2 border-dark-text/20 border-t-dark-text rounded-full animate-spin" />
            )}
          </div>
        </div>

        {/* Banner create/edit form */}
        {showBannerForm && (
          <form onSubmit={handleBannerSubmit} className="p-4 bg-dark-bg-tertiary rounded-xl border border-dark-border space-y-3">
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-sm font-medium text-dark-text">
                {editingBannerId ? '배너 수정' : '새 배너 만들기'}
              </h3>
              <button
                type="button"
                onClick={closeBannerForm}
                className="p-1 rounded text-dark-text-tertiary hover:text-dark-text transition-colors"
              >
                <XCircle className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs text-dark-text-secondary mb-1">제목 *</label>
              <input
                type="text"
                value={bannerForm.title}
                onChange={(e) => setBannerForm((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="배너 제목"
                className="w-full px-3 py-2 bg-dark-bg-elevated border border-dark-border rounded-lg text-dark-text text-sm placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text/30"
                required
              />
            </div>

            <div>
              <label className="block text-xs text-dark-text-secondary mb-1">이미지 *</label>
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={bannerForm.imageUrl}
                    onChange={(e) => setBannerForm((prev) => ({ ...prev, imageUrl: e.target.value }))}
                    placeholder="이미지 URL을 입력하거나 파일을 업로드하세요"
                    className="flex-1 px-3 py-2 bg-dark-bg-elevated border border-dark-border rounded-lg text-dark-text text-sm placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text/30"
                    required
                  />
                  <input
                    ref={bannerFileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleBannerImageUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => bannerFileInputRef.current?.click()}
                    disabled={bannerUploading}
                    className="shrink-0 px-3 py-2 rounded-lg text-xs font-medium bg-dark-bg-elevated border border-dark-border text-dark-text-secondary hover:text-dark-text hover:border-dark-text/30 transition-colors flex items-center gap-1 disabled:opacity-50"
                  >
                    {bannerUploading ? (
                      <div className="w-3 h-3 border border-dark-text/20 border-t-dark-text rounded-full animate-spin" />
                    ) : (
                      <Upload className="w-3 h-3" />
                    )}
                    업로드
                  </button>
                </div>
                {bannerForm.imageUrl && (
                  <div className="space-y-1">
                    <p className="text-[10px] text-dark-text-tertiary">미리보기 (3:1 비율)</p>
                    <div className="relative w-full rounded-lg overflow-hidden bg-dark-bg-elevated border border-dark-border" style={{ aspectRatio: '3 / 1' }}>
                      <img
                        src={bannerForm.imageUrl}
                        alt="배너 미리보기"
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = 'none';
                        }}
                      />
                      {/* Title overlay preview */}
                      {bannerForm.title && (
                        <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 via-black/30 to-transparent px-3 py-2">
                          <p className="text-[11px] font-medium text-white truncate">{bannerForm.title}</p>
                        </div>
                      )}
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 text-[9px] font-semibold rounded bg-black/60 text-white/70">AD</span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs text-dark-text-secondary mb-1">링크 URL</label>
              <input
                type="text"
                value={bannerForm.linkUrl}
                onChange={(e) => setBannerForm((prev) => ({ ...prev, linkUrl: e.target.value }))}
                placeholder="클릭 시 이동할 URL (선택)"
                className="w-full px-3 py-2 bg-dark-bg-elevated border border-dark-border rounded-lg text-dark-text text-sm placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text/30"
              />
            </div>

            <div>
              <label className="block text-xs text-dark-text-secondary mb-1">정렬 순서</label>
              <input
                type="number"
                value={bannerForm.order}
                onChange={(e) => setBannerForm((prev) => ({ ...prev, order: parseInt(e.target.value) || 0 }))}
                className="w-24 px-3 py-2 bg-dark-bg-elevated border border-dark-border rounded-lg text-dark-text text-sm focus:outline-none focus:border-dark-text/30"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={!bannerForm.title.trim() || !bannerForm.imageUrl.trim()}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-dark-text text-dark-bg hover:bg-dark-text/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {editingBannerId ? '수정' : '만들기'}
              </button>
              <button
                type="button"
                onClick={closeBannerForm}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-dark-bg-elevated text-dark-text-secondary hover:text-dark-text transition-colors"
              >
                취소
              </button>
            </div>
          </form>
        )}

        {/* Banners list */}
        {bannersLoading ? (
          <div className="flex items-center justify-center py-16">
            <div className="w-6 h-6 border-2 border-dark-text/20 border-t-dark-text rounded-full animate-spin" />
          </div>
        ) : bannersList.length === 0 ? (
          <div className="text-center py-16 text-dark-text-tertiary">
            등록된 배너가 없습니다
          </div>
        ) : (
          <div className="space-y-2">
            {bannersList.map((banner) => (
              <div
                key={banner.id}
                className="flex items-center gap-3 p-3 bg-dark-bg-tertiary rounded-xl border border-dark-border"
              >
                {/* Thumbnail */}
                <div className="w-16 h-10 rounded-lg overflow-hidden bg-dark-bg-elevated shrink-0 border border-dark-border">
                  {banner.imageUrl ? (
                    <img
                      src={banner.imageUrl}
                      alt={banner.title}
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = 'none';
                      }}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <Image className="w-4 h-4 text-dark-text-tertiary" />
                    </div>
                  )}
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-dark-text truncate">{banner.title}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full ${
                      banner.isActive
                        ? 'bg-green-500/20 text-green-400'
                        : 'bg-dark-bg-elevated text-dark-text-tertiary'
                    }`}>
                      {banner.isActive ? '활성' : '비활성'}
                    </span>
                    <span className="text-xs text-dark-text-tertiary">순서: {banner.order}</span>
                  </div>
                  <div className="flex items-center gap-3 mt-0.5">
                    {banner.linkUrl && (
                      <a
                        href={banner.linkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1 truncate max-w-[200px]"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        {banner.linkUrl}
                      </a>
                    )}
                    {banner.expiresAt && (
                      <span className="text-xs text-dark-text-tertiary">
                        만료: {formatDate(banner.expiresAt)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => handleToggleBannerActive(banner)}
                    className={`p-2 rounded-lg transition-colors ${
                      banner.isActive
                        ? 'bg-green-500/20 text-green-400 hover:bg-green-500/30'
                        : 'bg-dark-bg-elevated text-dark-text-tertiary hover:text-dark-text'
                    }`}
                    title={banner.isActive ? '비활성화' : '활성화'}
                  >
                    {banner.isActive ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                  <button
                    onClick={() => openBannerEditForm(banner)}
                    className="p-2 rounded-lg bg-dark-bg-elevated text-dark-text-secondary hover:text-dark-text transition-colors"
                    title="수정"
                  >
                    <Image className="w-4 h-4" />
                  </button>
                  {bannerDeleteConfirm === banner.id ? (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleDeleteBanner(banner.id)}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-red-500 text-white hover:bg-red-600 transition-colors"
                      >
                        확인
                      </button>
                      <button
                        onClick={() => setBannerDeleteConfirm(null)}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-dark-bg-elevated text-dark-text-secondary hover:text-dark-text transition-colors"
                      >
                        취소
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setBannerDeleteConfirm(banner.id)}
                      className="p-2 rounded-lg bg-red-500/20 text-red-400 hover:bg-red-500/30 transition-colors"
                      title="삭제"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Banner Crop Modal */}
      {bannerCropFile && (
        <BannerCropModal
          file={bannerCropFile}
          onComplete={handleBannerCropComplete}
          onClose={() => setBannerCropFile(null)}
        />
      )}
      </>
    );
  }

  function renderEmojis() {
    return (
      <div className="space-y-3">
        {/* Header */}
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-dark-text-secondary flex items-center gap-2">
            <Smile className="w-4 h-4" />
            이모지 팩 관리
          </h2>
        </div>

        {/* Search */}
        <form onSubmit={handleEmojisSearch} className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-text-tertiary" />
          <input
            type="text"
            value={emojisSearchInput}
            onChange={(e) => setEmojisSearchInput(e.target.value)}
            placeholder="이모지 팩 이름으로 검색..."
            className="w-full pl-10 pr-4 py-2.5 bg-dark-bg-tertiary border border-dark-border rounded-lg text-dark-text text-sm placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text/30"
          />
        </form>

        {/* List */}
        {emojisLoading ? (
          <div className="flex items-center justify-center py-16">
            <div className="w-6 h-6 border-2 border-dark-text/20 border-t-dark-text rounded-full animate-spin" />
          </div>
        ) : emojiPacks.length === 0 ? (
          <div className="text-center py-16 text-dark-text-tertiary">
            이모지 팩이 없습니다
          </div>
        ) : (
          <>
            <div className="space-y-2">
              {emojiPacks.map((pack) => (
                <div
                  key={pack.id}
                  className="flex items-center gap-3 p-3 bg-dark-bg-tertiary rounded-xl border border-dark-border"
                >
                  {/* Thumbnail */}
                  <div className="w-10 h-10 rounded-lg overflow-hidden bg-dark-bg-elevated shrink-0 border border-dark-border">
                    {pack.thumbnailUrl ? (
                      <img
                        src={pack.thumbnailUrl}
                        alt={pack.name}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Smile className="w-4 h-4 text-dark-text-tertiary" />
                      </div>
                    )}
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-dark-text truncate">{pack.name}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full ${
                        pack.isApproved
                          ? 'bg-green-500/20 text-green-400'
                          : 'bg-yellow-500/20 text-yellow-400'
                      }`}>
                        {pack.isApproved ? '승인됨' : '미승인'}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                      {pack.creator && (
                        <span className="text-xs text-dark-text-tertiary">
                          제작: {pack.creator.nickname}#{pack.creator.uniqueTag}
                        </span>
                      )}
                      <span className="text-xs text-dark-text-tertiary">
                        이모지 {pack.emojiCount}개
                      </span>
                      <span className="text-xs text-dark-text-tertiary">
                        다운로드 {pack.downloadCount}회
                      </span>
                      <span className="text-xs text-dark-text-tertiary">
                        {formatDate(pack.createdAt)}
                      </span>
                    </div>
                    {pack.description && (
                      <p className="text-xs text-dark-text-tertiary mt-0.5 truncate">
                        {pack.description}
                      </p>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => handleToggleEmojiApproval(pack)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1 ${
                        pack.isApproved
                          ? 'bg-yellow-500/20 text-yellow-400 hover:bg-yellow-500/30'
                          : 'bg-green-500/20 text-green-400 hover:bg-green-500/30'
                      }`}
                    >
                      {pack.isApproved ? (
                        <><XCircle className="w-3 h-3" /> 승인취소</>
                      ) : (
                        <><CheckCircle className="w-3 h-3" /> 승인</>
                      )}
                    </button>
                    {emojiDeleteConfirm === pack.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => handleDeleteEmojiPack(pack.id)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-red-500 text-white hover:bg-red-600 transition-colors"
                        >
                          확인
                        </button>
                        <button
                          onClick={() => setEmojiDeleteConfirm(null)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-dark-bg-elevated text-dark-text-secondary hover:text-dark-text transition-colors"
                        >
                          취소
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setEmojiDeleteConfirm(pack.id)}
                        className="p-2 rounded-lg bg-red-500/20 text-red-400 hover:bg-red-500/30 transition-colors"
                        title="삭제"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            {renderPagination(emojisPage, emojiPacks, setEmojisPage)}
          </>
        )}
      </div>
    );
  }

  function renderNotices() {
    const noticeTypeLabels: Record<AppNoticeType, string> = {
      announcement: '공지',
      update: '업데이트',
      event: '이벤트',
      maintenance: '점검',
    };
    const noticeTypeBadge: Record<AppNoticeType, string> = {
      announcement: 'bg-blue-500/20 text-blue-400',
      update: 'bg-green-500/20 text-green-400',
      event: 'bg-purple-500/20 text-purple-400',
      maintenance: 'bg-orange-500/20 text-orange-400',
    };

    const resetForm = () => {
      setNoticeForm({ title: '', content: '', type: 'announcement', isPinned: false, priority: 0 });
      setIsCreatingNotice(false);
      setEditingNotice(null);
    };

    const openEditForm = (notice: AppNotice) => {
      setEditingNotice(notice);
      setIsCreatingNotice(false);
      setNoticeForm({
        title: notice.title,
        content: notice.content,
        type: notice.type,
        isPinned: notice.isPinned,
        priority: notice.priority,
      });
    };

    const handleSubmitNotice = async () => {
      try {
        if (editingNotice) {
          await updateNoticeApi(editingNotice.id, {
            title: noticeForm.title,
            content: noticeForm.content,
            type: noticeForm.type,
            isPinned: noticeForm.isPinned,
            priority: noticeForm.priority,
          });
        } else {
          await createNotice({
            title: noticeForm.title,
            content: noticeForm.content,
            type: noticeForm.type,
            isPinned: noticeForm.isPinned,
            priority: noticeForm.priority,
          });
        }
        resetForm();
        fetchNotices();
      } catch {}
    };

    const handleDeleteNotice = async (noticeId: string) => {
      if (!window.confirm('이 공지를 삭제하시겠습니까?')) return;
      try {
        await deleteNoticeApi(noticeId);
        fetchNotices();
      } catch {}
    };

    const handleTogglePin = async (noticeId: string) => {
      try {
        await toggleNoticePin(noticeId);
        fetchNotices();
      } catch {}
    };

    const handleToggleActive = async (notice: AppNotice) => {
      try {
        await updateNoticeApi(notice.id, { isActive: !notice.isActive });
        fetchNotices();
      } catch {}
    };

    return (
      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-blue-400" />
            <h2 className="text-lg font-bold text-dark-text">앱 공지사항</h2>
          </div>
          <button
            onClick={() => {
              resetForm();
              setIsCreatingNotice(true);
            }}
            className="flex items-center gap-1.5 px-3 py-2 bg-blue-500 text-white rounded-lg text-sm font-medium hover:bg-blue-600 transition-colors"
          >
            <Plus className="w-4 h-4" />
            공지 작성
          </button>
        </div>

        {/* Create / Edit Form */}
        {(isCreatingNotice || editingNotice) && (
          <div className="p-4 bg-dark-bg-tertiary rounded-xl border border-dark-border space-y-3">
            <h3 className="text-sm font-semibold text-dark-text">
              {editingNotice ? '공지 수정' : '새 공지 작성'}
            </h3>

            {/* Title */}
            <div>
              <label className="block text-xs text-dark-text-secondary mb-1">제목</label>
              <input
                type="text"
                maxLength={200}
                value={noticeForm.title}
                onChange={(e) => setNoticeForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="공지 제목을 입력하세요"
                className="w-full px-3 py-2 bg-dark-bg-elevated border border-dark-border rounded-lg text-dark-text text-sm placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text/30"
              />
            </div>

            {/* Type */}
            <div>
              <label className="block text-xs text-dark-text-secondary mb-1">유형</label>
              <select
                value={noticeForm.type}
                onChange={(e) => setNoticeForm((f) => ({ ...f, type: e.target.value as AppNoticeType }))}
                className="w-full px-3 py-2 bg-dark-bg-elevated border border-dark-border rounded-lg text-dark-text text-sm focus:outline-none focus:border-dark-text/30"
              >
                <option value="announcement">공지</option>
                <option value="update">업데이트</option>
                <option value="event">이벤트</option>
                <option value="maintenance">점검</option>
              </select>
            </div>

            {/* Content */}
            <div>
              <label className="block text-xs text-dark-text-secondary mb-1">내용 (HTML 지원)</label>
              <textarea
                value={noticeForm.content}
                onChange={(e) => setNoticeForm((f) => ({ ...f, content: e.target.value }))}
                placeholder="공지 내용을 입력하세요 (HTML 태그 사용 가능)"
                rows={8}
                className="w-full px-3 py-2 bg-dark-bg-elevated border border-dark-border rounded-lg text-dark-text text-sm placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text/30 resize-y"
              />
            </div>

            {/* Priority */}
            <div>
              <label className="block text-xs text-dark-text-secondary mb-1">우선순위</label>
              <input
                type="number"
                value={noticeForm.priority}
                onChange={(e) => setNoticeForm((f) => ({ ...f, priority: parseInt(e.target.value) || 0 }))}
                className="w-32 px-3 py-2 bg-dark-bg-elevated border border-dark-border rounded-lg text-dark-text text-sm focus:outline-none focus:border-dark-text/30"
              />
            </div>

            {/* isPinned */}
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="notice-pinned"
                checked={noticeForm.isPinned}
                onChange={(e) => setNoticeForm((f) => ({ ...f, isPinned: e.target.checked }))}
                className="w-4 h-4 rounded border-dark-border bg-dark-bg-elevated"
              />
              <label htmlFor="notice-pinned" className="text-sm text-dark-text-secondary">배너에 고정</label>
            </div>

            {/* Buttons */}
            <div className="flex items-center gap-2 pt-1">
              <button
                onClick={handleSubmitNotice}
                disabled={!noticeForm.title.trim() || !noticeForm.content.trim()}
                className="px-4 py-2 bg-blue-500 text-white rounded-lg text-sm font-medium hover:bg-blue-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {editingNotice ? '수정' : '저장'}
              </button>
              <button
                onClick={resetForm}
                className="px-4 py-2 bg-dark-bg-elevated text-dark-text-secondary rounded-lg text-sm font-medium hover:text-dark-text transition-colors"
              >
                취소
              </button>
            </div>
          </div>
        )}

        {/* Notices List */}
        {notices.length === 0 ? (
          <div className="text-center py-16 text-dark-text-tertiary">
            공지사항이 없습니다
          </div>
        ) : (
          <div className="space-y-2">
            {notices.map((notice) => (
              <div
                key={notice.id}
                className="p-3 bg-dark-bg-tertiary rounded-xl border border-dark-border"
              >
                <div className="flex items-start gap-3">
                  {/* Content area */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      {/* Type badge */}
                      <span className={`text-xs px-2 py-0.5 rounded-full ${noticeTypeBadge[notice.type]}`}>
                        {noticeTypeLabels[notice.type]}
                      </span>
                      {/* Pin status */}
                      {notice.isPinned && (
                        <Pin className="w-3.5 h-3.5 text-blue-400" />
                      )}
                      {/* Active status */}
                      {notice.isActive ? (
                        <Eye className="w-3.5 h-3.5 text-green-400" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5 text-dark-text-tertiary" />
                      )}
                    </div>
                    <h4 className="text-sm font-bold text-dark-text mt-1">{notice.title}</h4>
                    <p className="text-xs text-dark-text-secondary mt-0.5 line-clamp-2">
                      {notice.content.length > 100
                        ? notice.content.replace(/<[^>]*>/g, '').slice(0, 100) + '...'
                        : notice.content.replace(/<[^>]*>/g, '')}
                    </p>
                    <div className="flex items-center gap-3 mt-1.5 text-xs text-dark-text-tertiary">
                      {notice.author && <span>작성자: {notice.author.nickname}</span>}
                      <span>{formatDate(notice.createdAt)}</span>
                      <span>우선순위: {notice.priority}</span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => openEditForm(notice)}
                      className="p-2 rounded-lg bg-dark-bg-elevated text-dark-text-secondary hover:text-dark-text transition-colors"
                      title="수정"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleTogglePin(notice.id)}
                      className={`p-2 rounded-lg transition-colors ${
                        notice.isPinned
                          ? 'bg-blue-500/20 text-blue-400 hover:bg-blue-500/30'
                          : 'bg-dark-bg-elevated text-dark-text-secondary hover:text-dark-text'
                      }`}
                      title={notice.isPinned ? '고정 해제' : '고정'}
                    >
                      <Pin className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleToggleActive(notice)}
                      className={`p-2 rounded-lg transition-colors ${
                        notice.isActive
                          ? 'bg-green-500/20 text-green-400 hover:bg-green-500/30'
                          : 'bg-dark-bg-elevated text-dark-text-secondary hover:text-dark-text'
                      }`}
                      title={notice.isActive ? '비활성화' : '활성화'}
                    >
                      {notice.isActive ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                    </button>
                    <button
                      onClick={() => handleDeleteNotice(notice.id)}
                      className="p-2 rounded-lg bg-red-500/20 text-red-400 hover:bg-red-500/30 transition-colors"
                      title="삭제"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Pagination */}
        {noticesPagination && noticesPagination.totalPages > 1 && (
          <div className="flex items-center justify-center gap-4 mt-4">
            <button
              onClick={() => fetchNotices(noticesPagination.page - 1)}
              disabled={noticesPagination.page <= 1}
              className="p-2 rounded-lg bg-dark-bg-tertiary text-dark-text-secondary disabled:opacity-30 hover:bg-dark-bg-elevated transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-sm text-dark-text-secondary">
              {noticesPagination.page} / {noticesPagination.totalPages} 페이지
            </span>
            <button
              onClick={() => fetchNotices(noticesPagination.page + 1)}
              disabled={noticesPagination.page >= noticesPagination.totalPages}
              className="p-2 rounded-lg bg-dark-bg-tertiary text-dark-text-secondary disabled:opacity-30 hover:bg-dark-bg-elevated transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    );
  }

  function renderBoards() {
    return (
      <div className="space-y-4">
        <h3 className="text-lg font-bold">커뮤니티 개설 요청</h3>
        {boardsLoading ? (
          <div className="flex justify-center py-8">
            <div className="w-6 h-6 border-2 border-dark-text-tertiary border-t-dark-text rounded-full animate-spin" />
          </div>
        ) : pendingBoards.length === 0 ? (
          <div className="text-center py-8 text-dark-text-tertiary text-sm">
            대기중인 커뮤니티 요청이 없습니다
          </div>
        ) : (
          <div className="space-y-2">
            {pendingBoards.map((board) => (
              <div
                key={board.id}
                className="flex items-center gap-4 p-4 bg-dark-bg border border-dark-border"
              >
                {board.iconUrl ? (
                  <img src={board.iconUrl} alt="" className="w-12 h-12 object-cover flex-shrink-0" />
                ) : (
                  <div className="w-12 h-12 bg-dark-bg-tertiary flex items-center justify-center text-lg font-bold text-dark-text-secondary flex-shrink-0">
                    {board.name.charAt(0)}
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-sm">{board.name}</p>
                  <p className="text-xs text-dark-text-tertiary truncate">{board.description || '설명 없음'}</p>
                  <p className="text-xs text-dark-text-tertiary mt-0.5">
                    요청일: {formatDate(board.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    onClick={() => handleApproveBoard(board.id)}
                    className="flex items-center gap-1 px-3 py-1.5 bg-green-500/20 text-green-400 text-xs font-medium hover:bg-green-500/30 transition-colors"
                  >
                    <CheckCircle size={14} />
                    승인
                  </button>
                  <button
                    onClick={() => handleRejectBoard(board.id)}
                    className="flex items-center gap-1 px-3 py-1.5 bg-red-500/20 text-red-400 text-xs font-medium hover:bg-red-500/30 transition-colors"
                  >
                    <XCircle size={14} />
                    거절
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-dark-bg-secondary">
      {/* Header */}
      <div className="px-4 py-3 border-b border-dark-border bg-dark-bg">
        <h1 className="text-lg font-bold text-dark-text">관리자 대시보드</h1>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 p-2 border-b border-dark-border bg-dark-bg overflow-x-auto">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex-1 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
              activeTab === tab.key
                ? 'bg-dark-text text-dark-bg'
                : 'text-dark-text-secondary hover:text-dark-text'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4">
        {activeTab === 'overview' && renderOverview()}
        {activeTab === 'users' && renderUsers()}
        {activeTab === 'rooms' && renderRooms()}
        {activeTab === 'reports' && renderReports()}
        {activeTab === 'banners' && renderBanners()}
        {activeTab === 'emojis' && renderEmojis()}
        {activeTab === 'notices' && renderNotices()}
        {activeTab === 'boards' && renderBoards()}
      </div>

      {/* Room Monitor Panel Modal */}
      {monitorRoomId && (
        <>
          <div className="fixed inset-0 bg-black/60 z-[100]" onClick={closeMonitorPanel} />
          <div className="fixed inset-0 flex items-center justify-center z-[101] p-4 pointer-events-none">
            <div
              className="w-full max-w-2xl max-h-[85vh] bg-dark-bg-elevated border border-dark-border rounded-2xl shadow-2xl overflow-hidden pointer-events-auto flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Monitor Header */}
              <div className="flex items-center justify-between px-5 py-4 border-b border-dark-border shrink-0">
                <div className="flex items-center gap-2">
                  <Monitor size={18} className="text-blue-400" />
                  <h2 className="text-base font-semibold">채팅방 모니터링</h2>
                  {monitorSession?.room && (
                    <span className="text-xs text-dark-text-tertiary ml-1">
                      - {monitorSession.room.title}
                    </span>
                  )}
                </div>
                <button
                  onClick={closeMonitorPanel}
                  className="p-1 rounded-lg hover:bg-dark-bg-tertiary transition-colors"
                >
                  <X size={18} className="text-dark-text-tertiary" />
                </button>
              </div>

              {/* Room Info Header */}
              {monitorSession?.room && (
                <div className="px-5 py-3 border-b border-dark-border bg-dark-bg-tertiary/50 shrink-0">
                  <div className="flex items-center gap-4 text-xs">
                    <div className="flex items-center gap-1.5 text-dark-text-secondary">
                      <Users className="w-3.5 h-3.5" />
                      <span>{monitorSession.room.memberCount}명</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-dark-text-secondary">
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>총 {monitorSession.totalMessages}건</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-dark-text-secondary">
                      <Clock className="w-3.5 h-3.5" />
                      <span>생성: {formatDate(monitorSession.room.createdAt)}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Monitor Tabs */}
              <div className="flex gap-1 px-5 pt-3 shrink-0">
                <button
                  onClick={() => setMonitorTab('messages')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    monitorTab === 'messages' ? 'bg-dark-text text-dark-bg' : 'text-dark-text-secondary hover:text-dark-text bg-dark-bg-tertiary'
                  }`}
                >
                  메시지 조회
                </button>
                <button
                  onClick={() => {
                    setMonitorTab('sessions');
                    if (monitorRoomId && monitorThreads.length === 0) {
                      fetchMonitorThreads(monitorRoomId);
                    }
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    monitorTab === 'sessions' ? 'bg-dark-text text-dark-bg' : 'text-dark-text-secondary hover:text-dark-text bg-dark-bg-tertiary'
                  }`}
                >
                  세션
                </button>
              </div>

              {/* Privacy Notice */}
              <div className="px-5 pt-2 shrink-0">
                <p className="text-[10px] text-yellow-400/80 bg-yellow-500/10 px-3 py-1.5 rounded-lg">
                  개인정보 보호를 위해 페이지당 최대 30개의 메시지만 조회 가능합니다. 더 보기로 추가 조회할 수 있습니다.
                </p>
              </div>

              {/* Monitor Content */}
              <div className="flex-1 overflow-y-auto px-5 py-3">
                {monitorTab === 'messages' && (
                  <div className="space-y-2">
                    {monitorMessagesLoading && monitorMessages.length === 0 ? (
                      <div className="flex items-center justify-center py-12">
                        <div className="w-6 h-6 border-2 border-dark-text/20 border-t-dark-text rounded-full animate-spin" />
                      </div>
                    ) : monitorMessages.length === 0 ? (
                      <div className="text-center py-12 text-dark-text-tertiary text-sm">
                        메시지가 없습니다
                      </div>
                    ) : (
                      <>
                        {monitorMessages.map((msg) => (
                          <div
                            key={msg.id}
                            className="p-2.5 bg-dark-bg-tertiary rounded-lg border border-dark-border/50"
                          >
                            <div className="flex items-center justify-between mb-1">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-medium text-dark-text">{msg.senderNickname}</span>
                                <span className="text-[10px] text-dark-text-tertiary">ID: {msg.senderUserId}</span>
                              </div>
                              <span className="text-[10px] text-dark-text-tertiary">
                                {formatDate(msg.createdAt)} {new Date(msg.createdAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>
                            <p className="text-sm text-dark-text-secondary break-words line-clamp-4">
                              {msg.type === 'image' ? '[이미지]' : msg.type === 'file' ? '[파일]' : msg.type === 'video' ? '[동영상]' : msg.content}
                            </p>
                            {msg.type !== 'text' && (
                              <span className="text-[10px] text-blue-400 mt-0.5 inline-block">{msg.type}</span>
                            )}
                          </div>
                        ))}

                        {/* Load More / Message Count */}
                        <div className="flex flex-col items-center gap-1 mt-3">
                          <span className="text-[10px] text-dark-text-tertiary">
                            {monitorMessages.length} / {monitorMessagesTotal}개 메시지
                          </span>
                          {monitorMessagesPage < monitorMessagesTotalPages && (
                            <button
                              onClick={handleLoadMoreMessages}
                              disabled={monitorMessagesLoading}
                              className="px-4 py-2 rounded-lg text-xs font-medium bg-dark-bg-tertiary text-dark-text-secondary hover:text-dark-text hover:bg-dark-bg-elevated border border-dark-border transition-colors disabled:opacity-40 flex items-center gap-1.5"
                            >
                              {monitorMessagesLoading ? (
                                <div className="w-3 h-3 border border-dark-text/20 border-t-dark-text rounded-full animate-spin" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                              더 보기
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )}

                {monitorTab === 'sessions' && (
                  <div className="space-y-3">
                    {monitorThreadsLoading ? (
                      <div className="flex items-center justify-center py-12">
                        <div className="w-6 h-6 border-2 border-dark-text/20 border-t-dark-text rounded-full animate-spin" />
                      </div>
                    ) : monitorThreads.length === 0 ? (
                      <div className="text-center py-12 text-dark-text-tertiary text-sm">
                        이 방에 세션이 없습니다
                      </div>
                    ) : (
                      <>
                        <h3 className="text-xs font-medium text-dark-text-secondary flex items-center gap-1.5">
                          <MessageSquare className="w-3.5 h-3.5" />
                          세션 목록 ({monitorThreads.length}개)
                        </h3>
                        <div className="space-y-2">
                          {monitorThreads.map((thread) => (
                            <div
                              key={thread.id}
                              className="bg-dark-bg-tertiary rounded-lg border border-dark-border/50 overflow-hidden"
                            >
                              {/* Thread Header */}
                              <button
                                onClick={() => handleToggleThread(thread.id)}
                                className="w-full p-3 flex items-center justify-between hover:bg-dark-bg-elevated/50 transition-colors text-left"
                              >
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-xs font-medium text-dark-text truncate">{thread.title}</span>
                                    {thread.isArchived && (
                                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-dark-bg-elevated text-dark-text-tertiary">보관됨</span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-3 mt-1">
                                    <span className="text-[10px] text-dark-text-tertiary flex items-center gap-1">
                                      <MessageCircle className="w-3 h-3" /> {thread.messageCount}개 메시지
                                    </span>
                                    <span className="text-[10px] text-dark-text-tertiary">
                                      마지막 활동: {formatDate(thread.lastActiveAt)}
                                    </span>
                                    <span className="text-[10px] text-dark-text-tertiary">
                                      생성: {formatDate(thread.createdAt)}
                                    </span>
                                  </div>
                                </div>
                                <div className="shrink-0 ml-2">
                                  {expandedThreadId === thread.id ? (
                                    <ChevronUp className="w-4 h-4 text-dark-text-tertiary" />
                                  ) : (
                                    <ChevronDown className="w-4 h-4 text-dark-text-tertiary" />
                                  )}
                                </div>
                              </button>

                              {/* Expanded Thread Messages */}
                              {expandedThreadId === thread.id && (
                                <div className="border-t border-dark-border/50 px-3 py-2 space-y-1.5 max-h-64 overflow-y-auto bg-dark-bg-secondary/30">
                                  {threadMessagesLoading === thread.id ? (
                                    <div className="flex items-center justify-center py-6">
                                      <div className="w-4 h-4 border-2 border-dark-text/20 border-t-dark-text rounded-full animate-spin" />
                                    </div>
                                  ) : (threadMessages[thread.id] || []).length === 0 ? (
                                    <div className="text-center py-4 text-dark-text-tertiary text-[11px]">
                                      메시지가 없습니다
                                    </div>
                                  ) : (
                                    (threadMessages[thread.id] || []).map((tmsg) => (
                                      <div key={tmsg.id} className="px-2.5 py-1.5 bg-dark-bg-tertiary rounded-md">
                                        <div className="flex items-center justify-between mb-0.5">
                                          <div className="flex items-center gap-1.5">
                                            <span className="text-[11px] font-medium text-dark-text">{tmsg.senderNickname}</span>
                                            <span className="text-[9px] text-dark-text-tertiary">ID: {tmsg.senderUserId}</span>
                                          </div>
                                          <span className="text-[9px] text-dark-text-tertiary">
                                            {formatDate(tmsg.createdAt)} {new Date(tmsg.createdAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}
                                          </span>
                                        </div>
                                        <p className="text-[11px] text-dark-text-secondary break-words line-clamp-3">
                                          {tmsg.type === 'image' ? '[이미지]' : tmsg.type === 'file' ? '[파일]' : tmsg.content}
                                        </p>
                                      </div>
                                    ))
                                  )}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Monitor Footer */}
              <div className="px-5 py-3 border-t border-dark-border shrink-0 flex items-center justify-between">
                <p className="text-[10px] text-dark-text-tertiary">
                  Room ID: {monitorRoomId?.slice(0, 12)}...
                </p>
                <button
                  onClick={handleExportChatLog}
                  disabled={exportingChatLog}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-orange-500/20 text-orange-400 hover:bg-orange-500/30 transition-colors disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" />
                  {exportingChatLog ? '내보내는 중...' : '채팅 로그 내보내기'}
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Report History Modal */}
      {reportHistoryUserId && (
        <>
          <div className="fixed inset-0 bg-black/60 z-[100]" onClick={closeReportHistoryModal} />
          <div className="fixed inset-0 flex items-center justify-center z-[101] p-4 pointer-events-none">
            <div
              className="w-full max-w-lg max-h-[80vh] bg-dark-bg-elevated border border-dark-border rounded-2xl shadow-2xl overflow-hidden pointer-events-auto flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center justify-between px-5 py-4 border-b border-dark-border shrink-0">
                <div className="flex items-center gap-2">
                  <FileText size={18} className="text-blue-400" />
                  <h2 className="text-base font-semibold text-dark-text">신고 내역</h2>
                  <span className="text-xs text-dark-text-tertiary ml-1">- {reportHistoryUserName}</span>
                </div>
                <button
                  onClick={closeReportHistoryModal}
                  className="p-1 rounded-lg hover:bg-dark-bg-tertiary transition-colors"
                >
                  <X size={18} className="text-dark-text-tertiary" />
                </button>
              </div>

              {/* Content */}
              <div className="flex-1 overflow-y-auto px-5 py-4">
                {reportHistoryLoading ? (
                  <div className="flex items-center justify-center py-12">
                    <div className="w-6 h-6 border-2 border-dark-text/20 border-t-dark-text rounded-full animate-spin" />
                  </div>
                ) : !reportHistoryData ? (
                  <div className="text-center py-12 text-dark-text-tertiary text-sm">
                    신고 내역을 불러올 수 없습니다
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Stats */}
                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-dark-bg-tertiary rounded-xl p-4 border border-dark-border">
                        <div className="text-2xl font-bold text-dark-text">{reportHistoryData.reportsMade}</div>
                        <div className="text-xs text-dark-text-tertiary mt-1">신고 접수 (본인이 신고한 건)</div>
                      </div>
                      <div className="bg-dark-bg-tertiary rounded-xl p-4 border border-dark-border">
                        <div className="text-2xl font-bold text-dark-text">{reportHistoryData.reportsReceived}</div>
                        <div className="text-xs text-dark-text-tertiary mt-1">피신고 (신고 당한 건)</div>
                      </div>
                    </div>

                    {/* Recent Reports */}
                    <div>
                      <h3 className="text-xs font-medium text-dark-text-secondary mb-2">최근 신고 내역</h3>
                      {reportHistoryData.recentReports.length === 0 ? (
                        <div className="text-center py-8 text-dark-text-tertiary text-sm">
                          신고 내역이 없습니다
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {reportHistoryData.recentReports.map((report) => (
                            <div
                              key={report.id}
                              className="p-3 bg-dark-bg-tertiary rounded-lg border border-dark-border/50"
                            >
                              <div className="flex items-center justify-between mb-1">
                                <div className="flex items-center gap-2">
                                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                                    report.reporterId === reportHistoryUserId
                                      ? 'bg-blue-500/20 text-blue-400'
                                      : 'bg-red-500/20 text-red-400'
                                  }`}>
                                    {report.reporterId === reportHistoryUserId ? '신고자' : '피신고'}
                                  </span>
                                  <span className="text-xs text-dark-text-tertiary">
                                    대상: {report.targetType}
                                  </span>
                                  {getStatusBadge(report.status)}
                                </div>
                                <span className="text-[10px] text-dark-text-tertiary">
                                  {formatDate(report.createdAt)}
                                </span>
                              </div>
                              {renderReportReason(report.reason)}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Warning Modal */}
      {warningUserId && (
        <>
          <div className="fixed inset-0 bg-black/60 z-[100]" onClick={closeWarningModal} />
          <div className="fixed inset-0 flex items-center justify-center z-[101] p-4 pointer-events-none">
            <div
              className="w-full max-w-lg max-h-[80vh] bg-dark-bg-elevated border border-dark-border rounded-2xl shadow-2xl overflow-hidden pointer-events-auto flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center justify-between px-5 py-4 border-b border-dark-border shrink-0">
                <div className="flex items-center gap-2">
                  <AlertTriangle size={18} className="text-orange-400" />
                  <h2 className="text-base font-semibold text-dark-text">경고 관리</h2>
                  <span className="text-xs text-dark-text-tertiary ml-1">- {warningUserName}</span>
                  {warningCount > 0 && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-orange-500/20 text-orange-400 font-medium">
                      {warningCount}회
                    </span>
                  )}
                </div>
                <button
                  onClick={closeWarningModal}
                  className="p-1 rounded-lg hover:bg-dark-bg-tertiary transition-colors"
                >
                  <X size={18} className="text-dark-text-tertiary" />
                </button>
              </div>

              {/* Content */}
              <div className="flex-1 overflow-y-auto px-5 py-4">
                {warningLoading ? (
                  <div className="flex items-center justify-center py-12">
                    <div className="w-6 h-6 border-2 border-dark-text/20 border-t-dark-text rounded-full animate-spin" />
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Issue New Warning */}
                    <div className="bg-dark-bg-tertiary rounded-xl p-4 border border-dark-border">
                      <h3 className="text-xs font-medium text-dark-text-secondary mb-2">새 경고 발송</h3>
                      <textarea
                        value={warningReason}
                        onChange={(e) => setWarningReason(e.target.value)}
                        placeholder="경고 사유를 입력하세요 (최대 500자)"
                        maxLength={500}
                        rows={3}
                        className="w-full px-3 py-2 bg-dark-bg-elevated border border-dark-border rounded-lg text-dark-text text-sm placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text/30 resize-none"
                      />
                      <div className="flex items-center justify-between mt-2">
                        <span className="text-[10px] text-dark-text-tertiary">
                          {warningReason.length}/500
                        </span>
                        <button
                          onClick={handleIssueWarning}
                          disabled={!warningReason.trim() || warningSubmitting}
                          className="px-4 py-1.5 rounded-lg text-xs font-medium bg-orange-500 text-white hover:bg-orange-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1"
                        >
                          {warningSubmitting ? (
                            <div className="w-3 h-3 border border-white/20 border-t-white rounded-full animate-spin" />
                          ) : (
                            <AlertTriangle className="w-3 h-3" />
                          )}
                          경고 발송
                        </button>
                      </div>
                      {warningSuccess && (
                        <div className="mt-2 text-xs text-green-400 bg-green-500/10 px-3 py-1.5 rounded-lg">
                          경고가 성공적으로 발송되었습니다.
                        </div>
                      )}
                    </div>

                    {/* Warning History */}
                    <div>
                      <h3 className="text-xs font-medium text-dark-text-secondary mb-2">
                        경고 이력 ({warningCount}건)
                      </h3>
                      {warningList.length === 0 ? (
                        <div className="text-center py-8 text-dark-text-tertiary text-sm">
                          경고 이력이 없습니다
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {warningList.map((w) => (
                            <div
                              key={w.id}
                              className="p-3 bg-dark-bg-tertiary rounded-lg border border-dark-border/50"
                            >
                              <div className="flex items-center justify-between mb-1">
                                <div className="flex items-center gap-2">
                                  <AlertTriangle className="w-3 h-3 text-orange-400" />
                                  <span className="text-xs font-medium text-dark-text">
                                    {w.admin?.nickname || '관리자'}
                                  </span>
                                  {!w.isRead && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-red-500/20 text-red-400">
                                      미읽음
                                    </span>
                                  )}
                                </div>
                                <span className="text-[10px] text-dark-text-tertiary">
                                  {formatDate(w.createdAt)}
                                </span>
                              </div>
                              <p className="text-sm text-dark-text-secondary leading-relaxed">
                                {w.reason}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Ban Modal */}
      {banModalUserId && (
        <>
          <div className="fixed inset-0 bg-black/60 z-[100]" onClick={closeBanModal} />
          <div className="fixed inset-0 flex items-center justify-center z-[101] p-4 pointer-events-none">
            <div
              className="w-full max-w-xl max-h-[85vh] bg-dark-bg-elevated border border-dark-border rounded-2xl shadow-2xl overflow-hidden pointer-events-auto flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Ban Modal Header */}
              <div className="flex items-center justify-between px-5 py-4 border-b border-dark-border shrink-0">
                <div className="flex items-center gap-2">
                  <Gavel size={18} className="text-amber-400" />
                  <h2 className="text-base font-semibold text-dark-text">제재 관리</h2>
                  <span className="text-xs text-dark-text-tertiary ml-1">- {banModalUserName}</span>
                </div>
                <button
                  onClick={closeBanModal}
                  className="p-1 rounded-lg hover:bg-dark-bg-tertiary transition-colors"
                >
                  <X size={18} className="text-dark-text-tertiary" />
                </button>
              </div>

              {/* Ban Modal Content */}
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
                {banModalLoading ? (
                  <div className="flex items-center justify-center py-12">
                    <div className="w-6 h-6 border-2 border-dark-text/20 border-t-dark-text rounded-full animate-spin" />
                  </div>
                ) : (
                  <>
                    {/* Active Bans Section */}
                    {(() => {
                      const activeBans = banModalBans.filter((b) => b.isActive);
                      if (activeBans.length === 0) return null;
                      return (
                        <div>
                          <h3 className="text-xs font-semibold text-red-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                            <ShieldBan className="w-3.5 h-3.5" />
                            활성 제재 ({activeBans.length}건)
                          </h3>
                          <div className="space-y-2">
                            {activeBans.map((ban) => (
                              <div
                                key={ban.id}
                                className={`p-3 rounded-lg border ${getBanTypeColor(ban.banType)}`}
                              >
                                <div className="flex items-center justify-between">
                                  <div className="flex items-center gap-2">
                                    {getBanTypeIcon(ban.banType)}
                                    <span className="text-sm font-medium">{getBanTypeLabel(ban.banType)}</span>
                                    <span className="text-[10px] opacity-70">
                                      {ban.isPermanent ? '영구' : `만료: ${formatBanExpiry(ban)}`}
                                    </span>
                                  </div>
                                  <button
                                    onClick={() => handleLiftBan(ban.id)}
                                    className="px-2.5 py-1 rounded-md text-xs font-medium bg-green-500/20 text-green-400 hover:bg-green-500/30 transition-colors"
                                  >
                                    해제
                                  </button>
                                </div>
                                <p className="text-xs mt-1.5 opacity-80">{ban.reason}</p>
                                <div className="flex items-center gap-2 mt-1">
                                  <span className="text-[10px] opacity-60">
                                    관리자: {ban.admin?.nickname || '알 수 없음'}
                                  </span>
                                  <span className="text-[10px] opacity-60">
                                    {formatDate(ban.createdAt)}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()}

                    {/* New Ban Section */}
                    <div>
                      <h3 className="text-xs font-semibold text-dark-text uppercase tracking-wider mb-3 flex items-center gap-1.5">
                        <Plus className="w-3.5 h-3.5" />
                        새 제재 적용
                      </h3>

                      {/* Ban Type Selector */}
                      <div className="mb-3">
                        <label className="block text-xs text-dark-text-secondary mb-2">제재 유형</label>
                        <div className="grid grid-cols-3 gap-2">
                          {([
                            { type: 'mute' as const, label: '채팅 금지 (뮤트)', icon: <VolumeX className="w-4 h-4" />, color: 'yellow' },
                            { type: 'room_ban' as const, label: '방 참가 금지', icon: <DoorClosed className="w-4 h-4" />, color: 'orange' },
                            { type: 'full_ban' as const, label: '전체 이용 금지', icon: <ShieldBan className="w-4 h-4" />, color: 'red' },
                          ]).map((opt) => (
                            <button
                              key={opt.type}
                              type="button"
                              onClick={() => setBanFormType(opt.type)}
                              className={`flex flex-col items-center gap-1.5 p-3 rounded-lg border text-xs font-medium transition-colors ${
                                banFormType === opt.type
                                  ? opt.color === 'yellow' ? 'bg-yellow-500/20 text-yellow-400 border-yellow-500/40'
                                  : opt.color === 'orange' ? 'bg-orange-500/20 text-orange-400 border-orange-500/40'
                                  : 'bg-red-500/20 text-red-400 border-red-500/40'
                                  : 'bg-dark-bg-tertiary text-dark-text-secondary border-dark-border hover:border-dark-text-tertiary'
                              }`}
                            >
                              {opt.icon}
                              <span className="text-center leading-tight">{opt.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Duration Selector */}
                      <div className="mb-3">
                        <label className="block text-xs text-dark-text-secondary mb-2">제재 기간</label>
                        <div className="flex gap-2 mb-2">
                          <button
                            type="button"
                            onClick={() => setBanFormDurationType('timed')}
                            className={`flex-1 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                              banFormDurationType === 'timed'
                                ? 'bg-dark-text text-dark-bg'
                                : 'bg-dark-bg-tertiary text-dark-text-secondary hover:text-dark-text'
                            }`}
                          >
                            기간 제한
                          </button>
                          <button
                            type="button"
                            onClick={() => setBanFormDurationType('permanent')}
                            className={`flex-1 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                              banFormDurationType === 'permanent'
                                ? 'bg-red-500 text-white'
                                : 'bg-dark-bg-tertiary text-dark-text-secondary hover:text-dark-text'
                            }`}
                          >
                            영구
                          </button>
                        </div>
                        {banFormDurationType === 'timed' && (
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min={1}
                              max={9999}
                              value={banFormDurationAmount}
                              onChange={(e) => setBanFormDurationAmount(Math.max(1, parseInt(e.target.value) || 1))}
                              className="w-20 px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-dark-text text-sm focus:outline-none focus:border-dark-text/30"
                            />
                            <select
                              value={banFormDurationUnit}
                              onChange={(e) => setBanFormDurationUnit(e.target.value as BanDuration['unit'])}
                              className="px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-dark-text text-sm focus:outline-none focus:border-dark-text/30"
                            >
                              <option value="hours">시간</option>
                              <option value="days">일</option>
                              <option value="months">월</option>
                              <option value="years">년</option>
                            </select>
                          </div>
                        )}
                      </div>

                      {/* Reason */}
                      <div className="mb-3">
                        <label className="block text-xs text-dark-text-secondary mb-2">제재 사유 (최대 500자)</label>
                        <textarea
                          value={banFormReason}
                          onChange={(e) => setBanFormReason(e.target.value.slice(0, 500))}
                          placeholder="제재 사유를 입력하세요..."
                          rows={3}
                          className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-dark-text text-sm placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text/30 resize-none"
                        />
                        <div className="text-right mt-1">
                          <span className="text-[10px] text-dark-text-tertiary">{banFormReason.length}/500</span>
                        </div>
                      </div>

                      {/* Submit */}
                      <button
                        onClick={handleBanSubmit}
                        disabled={banModalSubmitting || !banFormReason.trim()}
                        className={`w-full px-4 py-2.5 rounded-lg text-sm font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2 ${
                          banFormType === 'mute' ? 'bg-yellow-500 text-black hover:bg-yellow-400'
                          : banFormType === 'room_ban' ? 'bg-orange-500 text-white hover:bg-orange-400'
                          : 'bg-red-500 text-white hover:bg-red-400'
                        }`}
                      >
                        {banModalSubmitting ? (
                          <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        ) : (
                          <>
                            <Gavel className="w-4 h-4" />
                            제재 적용
                          </>
                        )}
                      </button>
                    </div>

                    {/* Ban History Section */}
                    {banModalBans.length > 0 && (
                      <div>
                        <h3 className="text-xs font-semibold text-dark-text-secondary uppercase tracking-wider mb-2 flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5" />
                          제재 이력 ({banModalBans.length}건)
                        </h3>
                        <div className="space-y-1.5">
                          {banModalBans.map((ban) => {
                            const status = getBanStatus(ban);
                            return (
                              <div
                                key={ban.id}
                                className="p-2.5 bg-dark-bg-tertiary rounded-lg border border-dark-border/50"
                              >
                                <div className="flex items-center justify-between">
                                  <div className="flex items-center gap-2">
                                    {getBanTypeIcon(ban.banType)}
                                    <span className="text-xs font-medium text-dark-text">{getBanTypeLabel(ban.banType)}</span>
                                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${status.className}`}>
                                      {status.label}
                                    </span>
                                  </div>
                                  <span className="text-[10px] text-dark-text-tertiary">
                                    {formatDate(ban.createdAt)}
                                  </span>
                                </div>
                                <p className="text-xs text-dark-text-secondary mt-1">{ban.reason}</p>
                                <div className="flex items-center gap-3 mt-1">
                                  <span className="text-[10px] text-dark-text-tertiary">
                                    기간: {ban.isPermanent ? '영구' : formatBanExpiry(ban)}
                                  </span>
                                  <span className="text-[10px] text-dark-text-tertiary">
                                    관리자: {ban.admin?.nickname || '알 수 없음'}
                                  </span>
                                  {ban.liftedAt && (
                                    <span className="text-[10px] text-green-400">
                                      해제: {formatDate(ban.liftedAt)}
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
