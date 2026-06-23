import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  PenLine,
  Settings as SettingsIcon,
  Pin,
  Eye,
  Megaphone,
  Trash2,
  X,
  Loader2,
  Shield,
  ArrowUp,
  MessageSquare,
  Ban,
  Image,
  ExternalLink,
  ToggleLeft,
  ToggleRight,
  BarChart3,
  MousePointerClick,
  Plus,
} from 'lucide-react';
import { useBoardStore, useAuthStore, getBoardStaff, getActiveBanners, trackBannerClick } from '@anon-chat/shared';
import type { BoardPostFilter, BoardState, BoardBan, BoardAd, AppBanner } from '@anon-chat/shared';

// ─── Helpers ─────────────────────────────────────────────

function formatRelativeTime(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return '방금';
  if (mins < 60) return `${mins}분 전`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}시간 전`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}일 전`;
  return new Date(dateStr).toLocaleDateString('ko-KR');
}

const FILTER_TABS: { key: BoardPostFilter; label: string }[] = [
  { key: 'all', label: '전체' },
  { key: 'hot', label: '개념글' },
  { key: 'pinned', label: '고정' },
];

// ─── Component ───────────────────────────────────────────

export default function BoardDetailPage() {
  const { boardId } = useParams<{ boardId: string }>();
  const navigate = useNavigate();

  // Auth
  const currentUser = useAuthStore((s) => s.user);

  // Board store
  const currentBoard = useBoardStore((s: BoardState) => s.currentBoard);
  const isOwner = useBoardStore((s: BoardState) => s.isOwner);
  const isAdmin = useBoardStore((s: BoardState) => s.isAdmin);
  const isAppAdmin = useBoardStore((s: BoardState) => s.isAppAdmin);
  const posts = useBoardStore((s: BoardState) => s.posts);
  const bannedUsers = useBoardStore((s: BoardState) => s.bannedUsers);
  const ads = useBoardStore((s: BoardState) => s.ads);
  const isLoading = useBoardStore((s: BoardState) => s.isLoading);
  const isLoadingPosts = useBoardStore((s: BoardState) => s.isLoadingPosts);
  const postPage = useBoardStore((s: BoardState) => s.postPage);
  const postTotalPages = useBoardStore((s: BoardState) => s.postTotalPages);
  const postFilter = useBoardStore((s: BoardState) => s.postFilter);

  const fetchBoard = useBoardStore((s: BoardState) => s.fetchBoard);
  const fetchBoardRole = useBoardStore((s: BoardState) => s.fetchBoardRole);
  const fetchPosts = useBoardStore((s: BoardState) => s.fetchPosts);
  const fetchBannedUsers = useBoardStore((s: BoardState) => s.fetchBannedUsers);
  const fetchAds = useBoardStore((s: BoardState) => s.fetchAds);
  const updateBoard = useBoardStore((s: BoardState) => s.updateBoard);
  const deleteBoard = useBoardStore((s: BoardState) => s.deleteBoard);
  const banUser = useBoardStore((s: BoardState) => s.banUser);
  const unbanUser = useBoardStore((s: BoardState) => s.unbanUser);
  const createAd = useBoardStore((s: BoardState) => s.createAd);
  const updateAd = useBoardStore((s: BoardState) => s.updateAd);
  const deleteAd = useBoardStore((s: BoardState) => s.deleteAd);
  const setPostFilter = useBoardStore((s: BoardState) => s.setPostFilter);

  // Board staff
  const [boardStaff, setBoardStaff] = useState<{ id: string; userId: string; role: string; user?: { id: string; nickname: string; avatarUrl: string | null; uniqueTag: string } }[]>([]);

  // Local UI state
  const [showManagement, setShowManagement] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Management form state - Info tab
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editAnnouncement, setEditAnnouncement] = useState('');
  const [editHotThreshold, setEditHotThreshold] = useState(10);
  const [editIcon, setEditIcon] = useState('');
  const [editBanner, setEditBanner] = useState('');
  const [saving, setSaving] = useState(false);

  // Management form state - Ban tab
  const [banUserId, setBanUserId] = useState('');
  const [banReason, setBanReason] = useState('');
  const [banLoading, setBanLoading] = useState(false);
  const [unbanLoadingId, setUnbanLoadingId] = useState<string | null>(null);

  // Management form state - Ad tab
  const [adImageUrl, setAdImageUrl] = useState('');
  const [adLinkUrl, setAdLinkUrl] = useState('');
  const [adTitle, setAdTitle] = useState('');
  const [adCreating, setAdCreating] = useState(false);
  const [adDeletingId, setAdDeletingId] = useState<string | null>(null);
  const [adTogglingId, setAdTogglingId] = useState<string | null>(null);

  // Management sub-tabs
  const [mgmtTab, setMgmtTab] = useState<'info' | 'bans' | 'ads'>('info');

  // Ad banners
  const [adBanners, setAdBanners] = useState<AppBanner[]>([]);
  const [adBannerIndex, setAdBannerIndex] = useState(0);

  // ─── Data fetching ─────────────────────────────────────

  useEffect(() => {
    if (!boardId) return;
    fetchBoard(boardId);
    fetchBoardRole(boardId);
    fetchPosts(boardId, { filter: 'all' });
  }, [boardId, fetchBoard, fetchBoardRole, fetchPosts]);

  // Fetch ad banners
  useEffect(() => {
    getActiveBanners().then((r) => setAdBanners(r.data)).catch(() => {});
  }, []);

  // Ad banner rotation
  useEffect(() => {
    if (adBanners.length <= 1) return;
    const timer = setInterval(() => {
      setAdBannerIndex((prev) => (prev + 1) % adBanners.length);
    }, 8000);
    return () => clearInterval(timer);
  }, [adBanners.length]);

  // Fetch board staff
  useEffect(() => {
    if (!boardId) return;
    getBoardStaff(boardId).then((res: { data: typeof boardStaff }) => setBoardStaff(res.data)).catch(() => {});
  }, [boardId]);

  // Sync management form when board data arrives
  useEffect(() => {
    if (currentBoard) {
      setEditName(currentBoard.name);
      setEditDescription(currentBoard.description || '');
      setEditAnnouncement(currentBoard.announcement || '');
      setEditHotThreshold(currentBoard.hotThreshold);
      setEditIcon(currentBoard.iconUrl || '');
      setEditBanner(currentBoard.bannerUrl || '');
    }
  }, [currentBoard]);

  // Fetch bans/ads when switching to those tabs
  useEffect(() => {
    if (showManagement && mgmtTab === 'bans' && boardId) {
      fetchBannedUsers(boardId);
    }
  }, [showManagement, mgmtTab, boardId, fetchBannedUsers]);

  useEffect(() => {
    if (showManagement && mgmtTab === 'ads' && boardId) {
      fetchAds(boardId);
    }
  }, [showManagement, mgmtTab, boardId, fetchAds]);

  // ─── Handlers ──────────────────────────────────────────

  const handleFilterChange = useCallback(
    (filter: BoardPostFilter) => {
      if (!boardId) return;
      setPostFilter(filter);
      fetchPosts(boardId, { filter, page: 1 });
    },
    [boardId, setPostFilter, fetchPosts],
  );

  const handlePageChange = useCallback(
    (page: number) => {
      if (!boardId) return;
      fetchPosts(boardId, { page, filter: postFilter });
    },
    [boardId, postFilter, fetchPosts],
  );

  const handleSaveBoard = useCallback(async () => {
    if (!boardId || saving) return;
    setSaving(true);
    try {
      await updateBoard(boardId, {
        name: editName,
        description: editDescription,
        announcement: editAnnouncement || null,
        hotThreshold: editHotThreshold,
        iconUrl: editIcon || null,
        bannerUrl: editBanner || null,
      });
    } catch {
      // error handled by store
    } finally {
      setSaving(false);
    }
  }, [boardId, saving, updateBoard, editName, editDescription, editAnnouncement, editHotThreshold, editIcon, editBanner]);

  const handleDeleteBoard = useCallback(async () => {
    if (!boardId || deleteLoading) return;
    setDeleteLoading(true);
    try {
      await deleteBoard(boardId);
      navigate('/boards');
    } catch {
      // error handled by store
    } finally {
      setDeleteLoading(false);
    }
  }, [boardId, deleteLoading, deleteBoard, navigate]);

  const handleBanUser = useCallback(async () => {
    if (!boardId || !banUserId.trim() || banLoading) return;
    setBanLoading(true);
    try {
      await banUser(boardId, banUserId.trim(), banReason.trim() || undefined);
      setBanUserId('');
      setBanReason('');
    } catch {
      // error handled by store
    } finally {
      setBanLoading(false);
    }
  }, [boardId, banUserId, banReason, banLoading, banUser]);

  const handleUnbanUser = useCallback(
    async (userId: string) => {
      if (!boardId) return;
      setUnbanLoadingId(userId);
      try {
        await unbanUser(boardId, userId);
      } catch {
        // error handled by store
      } finally {
        setUnbanLoadingId(null);
      }
    },
    [boardId, unbanUser],
  );

  const handleCreateAd = useCallback(async () => {
    if (!boardId || !adImageUrl.trim() || !adLinkUrl.trim() || adCreating) return;
    setAdCreating(true);
    try {
      await createAd(boardId, {
        imageUrl: adImageUrl.trim(),
        linkUrl: adLinkUrl.trim(),
        title: adTitle.trim() || undefined,
      });
      setAdImageUrl('');
      setAdLinkUrl('');
      setAdTitle('');
    } catch {
      // error handled by store
    } finally {
      setAdCreating(false);
    }
  }, [boardId, adImageUrl, adLinkUrl, adTitle, adCreating, createAd]);

  const handleToggleAd = useCallback(
    async (ad: BoardAd) => {
      if (!boardId) return;
      setAdTogglingId(ad.id);
      try {
        await updateAd(boardId, ad.id, { isActive: !ad.isActive });
      } catch {
        // error handled by store
      } finally {
        setAdTogglingId(null);
      }
    },
    [boardId, updateAd],
  );

  const handleDeleteAd = useCallback(
    async (adId: string) => {
      if (!boardId) return;
      setAdDeletingId(adId);
      try {
        await deleteAd(boardId, adId);
      } catch {
        // error handled by store
      } finally {
        setAdDeletingId(null);
      }
    },
    [boardId, deleteAd],
  );

  // ─── Pagination pages array ────────────────────────────

  const visiblePages = useMemo(() => {
    if (postTotalPages <= 7) return Array.from({ length: postTotalPages }, (_, i) => i + 1);

    const pages: (number | 'ellipsis-start' | 'ellipsis-end')[] = [];
    pages.push(1);

    if (postPage > 3) pages.push('ellipsis-start');

    const start = Math.max(2, postPage - 1);
    const end = Math.min(postTotalPages - 1, postPage + 1);
    for (let i = start; i <= end; i++) pages.push(i);

    if (postPage < postTotalPages - 2) pages.push('ellipsis-end');

    pages.push(postTotalPages);
    return pages;
  }, [postPage, postTotalPages]);

  const sortedPosts = useMemo(() => {
    const pinned = posts.filter(p => p.isPinned);
    const regular = posts.filter(p => !p.isPinned);
    // Sort regular posts by newest first (already should be from server, but ensure)
    regular.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return [...pinned, ...regular];
  }, [posts]);

  // ─── Loading state ─────────────────────────────────────

  if (isLoading && !currentBoard) {
    return (
      <div className="flex items-center justify-center h-full bg-dark-bg">
        <Loader2 size={24} className="animate-spin text-dark-text-tertiary" />
      </div>
    );
  }

  if (!currentBoard) {
    return (
      <div className="flex flex-col items-center justify-center h-full bg-dark-bg text-dark-text-tertiary gap-2">
        <p className="text-sm">커뮤니티를 찾을 수 없습니다</p>
        <button
          onClick={() => navigate('/boards')}
          className="text-xs text-dark-text-secondary hover:text-dark-text transition-colors"
        >
          목록으로 돌아가기
        </button>
      </div>
    );
  }

  const isTempBoard = currentBoard && !currentBoard.isApproved;

  // ─── Render ────────────────────────────────────────────

  return (
    <div className="flex flex-col h-full bg-dark-bg text-dark-text">
      {/* Temporary board banner */}
      {isTempBoard && (
        <div className="flex items-center gap-3 px-4 py-2.5 bg-yellow-500/10 border-b border-yellow-500/20 flex-shrink-0">
          <span className="text-yellow-400 text-xs font-medium">
            임시 게시판 — 투표 {currentBoard.approvalVotes ?? 0}/{currentBoard.approvalThreshold ?? 10}
          </span>
          <div className="flex-1 h-1 bg-dark-bg-tertiary rounded-full overflow-hidden">
            <div
              className="h-full bg-yellow-500 rounded-full transition-all"
              style={{ width: `${Math.min(100, ((currentBoard.approvalVotes ?? 0) / (currentBoard.approvalThreshold ?? 10)) * 100)}%` }}
            />
          </div>
          <span className="text-[10px] text-dark-text-tertiary">정식 승인 전까지 글 작성이 제한됩니다</span>
        </div>
      )}

      {/* Header */}
      <div
        className="flex items-center gap-3 px-4 py-3 border-b border-dark-border bg-dark-bg flex-shrink-0"
        style={{ background: 'linear-gradient(to bottom, rgba(255,255,255,0.03) 0%, transparent 100%)' }}
      >
        <button
          onClick={() => navigate('/boards')}
          className="p-1 hover:bg-dark-bg-tertiary transition-colors flex-shrink-0"
        >
          <ChevronLeft size={20} className="text-dark-text-secondary" />
        </button>

        <div className="flex-1" />

        {/* Settings gear (admin/owner only) */}
        {isAdmin && (
          <button
            onClick={() => setShowManagement(true)}
            className="p-1.5 hover:bg-dark-bg-tertiary transition-colors flex-shrink-0"
          >
            <SettingsIcon size={16} className="text-dark-text-secondary" />
          </button>
        )}
      </div>

      {/* Board Info Section - Horizontal layout */}
      <div
        className="px-5 py-4 border-b border-dark-border flex-shrink-0"
        style={{ background: 'linear-gradient(to bottom, rgba(255,255,255,0.02) 0%, transparent 100%)' }}
      >
        {/* Board name (enlarged) with separator */}
        <h2 className="text-base font-bold text-dark-text pb-2.5 mb-3 border-b border-dark-border/40">{currentBoard.name}</h2>

        {/* Horizontal: Thumbnail | Description | Staff */}
        <div className="flex gap-4">
          {/* Thumbnail */}
          <div className="flex-shrink-0">
            <div className="w-20 h-20 bg-dark-bg-tertiary flex items-center justify-center overflow-hidden">
              {currentBoard.iconUrl ? (
                <img src={currentBoard.iconUrl} alt="" className="w-full h-full object-cover" />
              ) : (
                <span className="text-2xl font-bold text-dark-text-tertiary">
                  {currentBoard.name[0]}
                </span>
              )}
            </div>
          </div>

          {/* Description */}
          <div className="flex-1 min-w-0">
            {currentBoard.description ? (
              <p className="text-sm text-dark-text-secondary leading-relaxed">
                {currentBoard.description}
              </p>
            ) : (
              <p className="text-sm text-dark-text-tertiary italic">설명이 없습니다</p>
            )}
          </div>

          {/* Staff list */}
          {boardStaff.length > 0 && (
            <div className="flex-shrink-0 space-y-1.5 min-w-[120px]">
              <p className="text-[11px] font-semibold text-dark-text-tertiary uppercase tracking-wider">운영진</p>
              {boardStaff.map((member) => (
                <div key={member.id} className="flex items-center gap-2">
                  <div className="w-6 h-6 bg-dark-bg-secondary flex items-center justify-center overflow-hidden flex-shrink-0">
                    {member.user?.avatarUrl ? (
                      <img src={member.user.avatarUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-[9px] font-bold text-dark-text-tertiary">
                        {member.user?.nickname?.[0] || '?'}
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-dark-text-secondary truncate">{member.user?.nickname || 'Unknown'}</span>
                  <span className={`text-[10px] font-semibold px-1.5 py-px flex-shrink-0 ${member.role === 'owner' ? 'text-yellow-400 bg-yellow-400/10' : 'text-blue-400 bg-blue-400/10'}`}>
                    {member.role === 'owner' ? '개설자' : '관리자'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Announcement */}
        {currentBoard.announcement && (
          <div
            className="flex items-start gap-2 px-3 py-2 mt-3 border border-yellow-500/20"
            style={{ backgroundColor: 'rgba(234,179,8,0.06)' }}
          >
            <Megaphone size={14} className="text-yellow-500 flex-shrink-0 mt-0.5" />
            <p className="text-xs text-yellow-200/90 leading-relaxed">{currentBoard.announcement}</p>
          </div>
        )}
      </div>

      {/* Filter Tabs */}
      <div className="flex border-b border-dark-border flex-shrink-0">
        {FILTER_TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => handleFilterChange(tab.key)}
            className={`flex-1 py-2.5 text-xs font-semibold transition-colors relative ${
              postFilter === tab.key
                ? 'text-dark-text'
                : 'text-dark-text-tertiary hover:text-dark-text-secondary'
            }`}
          >
            {tab.label}
            {postFilter === tab.key && (
              <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-8 h-0.5 bg-dark-text" />
            )}
          </button>
        ))}
      </div>

      {/* Posts List */}
      <div className="flex-1 overflow-y-auto">
        {isLoadingPosts ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 size={20} className="animate-spin text-dark-text-tertiary" />
          </div>
        ) : sortedPosts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-dark-text-tertiary">
            <MessageSquare size={36} className="mb-3 opacity-15" />
            <p className="text-sm">게시글이 없습니다</p>
            <button
              onClick={() => navigate(`/boards/${boardId}/write`)}
              className="mt-3 text-xs text-dark-text-secondary hover:text-dark-text transition-colors"
            >
              첫 글을 작성해 보세요
            </button>
          </div>
        ) : (
          <div className="divide-y divide-dark-border/40">
            {sortedPosts.map((post) => (
              <div
                key={post.id}
                onClick={() => navigate(`/boards/${boardId}/post/${post.id}`)}
                className="flex items-center gap-3 px-4 py-3 hover:bg-dark-bg-secondary cursor-pointer transition-colors group"
              >
                {/* Author avatar */}
                <div
                  className="w-9 h-9 rounded-full bg-dark-bg-tertiary flex-shrink-0 overflow-hidden flex items-center justify-center"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (post.authorId) navigate(`/profile/${post.authorId}?mode=anonymous`);
                  }}
                  title={post.authorName}
                >
                  {post.author?.avatarUrl ? (
                    <img src={post.author.avatarUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-sm font-bold text-dark-text-tertiary">
                      {post.authorName.charAt(0).toUpperCase()}
                    </span>
                  )}
                </div>

                {/* Title + badges */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    {post.isPinned && (
                      <Pin size={14} className="text-yellow-500 flex-shrink-0" />
                    )}
                    {post.isHot && (
                      <span className="text-xs font-bold text-green-400 flex-shrink-0">개념</span>
                    )}
                    {post.hasImage && (
                      <Image size={14} className="text-dark-text-tertiary flex-shrink-0" />
                    )}
                    <span className="text-[15px] font-semibold text-dark-text truncate group-hover:text-white transition-colors">
                      {post.title}
                    </span>
                    {post.commentCount > 0 && (
                      <span className="text-sm text-blue-400 font-bold flex-shrink-0 ml-0.5">
                        [{post.commentCount}]
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 mt-0.5">
                    <span
                      className="text-[13px] text-dark-text-secondary hover:text-dark-text hover:underline cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (post.authorId) navigate(`/profile/${post.authorId}?mode=anonymous`);
                      }}
                    >
                      {post.authorName}
                    </span>
                  </div>
                </div>

                {/* Stats: views, votes, time — spread to the right */}
                <div className="flex items-center gap-4 flex-shrink-0 text-[13px] text-dark-text-tertiary tabular-nums">
                  <div className="flex items-center gap-1" title="조회수">
                    <Eye size={14} />
                    <span>{post.viewCount}</span>
                  </div>
                  <div className="flex items-center gap-1" title="추천수">
                    <ArrowUp size={14} />
                    <span>{post.voteCount}</span>
                  </div>
                  <span className="text-[12px] w-16 text-right">{formatRelativeTime(post.createdAt)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Pagination */}
      {postTotalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-2.5 border-t border-dark-border bg-dark-bg flex-shrink-0">
          <span className="text-[11px] text-dark-text-tertiary tabular-nums">
            {postPage} / {postTotalPages}
          </span>
          <div className="flex items-center gap-0.5">
            <button
              onClick={() => handlePageChange(Math.max(1, postPage - 1))}
              disabled={postPage <= 1}
              className="p-1.5 hover:bg-dark-bg-tertiary disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronLeft size={14} className="text-dark-text-secondary" />
            </button>
            {visiblePages.map((page, idx) => {
              if (page === 'ellipsis-start' || page === 'ellipsis-end') {
                return (
                  <span
                    key={page}
                    className="w-7 h-7 flex items-center justify-center text-[11px] text-dark-text-tertiary"
                  >
                    ...
                  </span>
                );
              }
              return (
                <button
                  key={page}
                  onClick={() => handlePageChange(page)}
                  className={`min-w-[28px] h-7 text-[11px] font-semibold transition-all ${
                    postPage === page
                      ? 'bg-dark-text text-dark-bg'
                      : 'text-dark-text-secondary hover:bg-dark-bg-tertiary'
                  }`}
                >
                  {page}
                </button>
              );
            })}
            <button
              onClick={() => handlePageChange(Math.min(postTotalPages, postPage + 1))}
              disabled={postPage >= postTotalPages}
              className="p-1.5 hover:bg-dark-bg-tertiary disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronRight size={14} className="text-dark-text-secondary" />
            </button>
          </div>
        </div>
      )}

      {/* Ad banner strip at bottom */}
      {adBanners.length > 0 && (() => {
        const safeIdx = adBannerIndex % adBanners.length;
        const banner = adBanners[safeIdx];
        return banner ? (
          <a
            href={banner.linkUrl || '#'}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-shrink-0 flex justify-center items-center bg-dark-bg border-t border-dark-border cursor-pointer hover:brightness-110 transition-all"
            style={{ height: 60 }}
            onClick={(e) => {
              if (!banner.linkUrl) { e.preventDefault(); return; }
              trackBannerClick(banner.id).catch(() => {});
            }}
          >
            <div className="relative overflow-hidden mx-2 my-1 w-full" style={{ height: 52 }}>
              <span className="absolute top-1 left-1 z-10 px-1 py-px text-[7px] font-semibold rounded bg-black/50 text-white/60">AD</span>
              <img src={banner.imageUrl} alt={banner.title} className="w-full h-full object-cover" />
            </div>
          </a>
        ) : null;
      })()}

      {/* Write Button (fixed bottom-right, ALL users — disabled for temporary boards) */}
      {!isTempBoard && (
        <button
          onClick={() => navigate(`/boards/${boardId}/write`)}
          className="fixed bottom-20 right-6 flex items-center gap-2 px-4 py-2.5 bg-dark-text text-dark-bg text-sm font-semibold hover:bg-dark-text/90 shadow-lg transition-colors z-10"
        >
          <PenLine size={16} />
          글쓰기
        </button>
      )}

      {/* Management Panel (Side panel overlay) */}
      {showManagement && isAdmin && (
        <div className="fixed inset-0 z-50">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/60 anim-fade-in"
            onClick={() => setShowManagement(false)}
          />

          {/* Panel - absolutely positioned on right, on top of backdrop */}
          <div className="absolute right-0 top-0 bottom-0 w-full max-w-md bg-dark-bg border-l border-dark-border flex flex-col anim-slide-right">
            {/* Panel header */}
            <div className="flex items-center justify-between px-4 h-12 border-b border-dark-border flex-shrink-0">
              <div className="flex items-center gap-2">
                <Shield size={16} className="text-dark-text-secondary" />
                <h2 className="text-sm font-bold text-dark-text">커뮤니티 관리</h2>
              </div>
              <button
                onClick={() => setShowManagement(false)}
                className="p-1 hover:bg-dark-bg-tertiary transition-colors"
              >
                <X size={18} className="text-dark-text-tertiary" />
              </button>
            </div>

            {/* Panel tabs - 3 tabs */}
            <div className="flex flex-shrink-0">
              {([
                { key: 'info' as const, label: '정보 수정' },
                { key: 'bans' as const, label: '차단 관리' },
                ...(isAppAdmin ? [{ key: 'ads' as const, label: '광고 관리' }] : []),
              ] as { key: 'info' | 'bans' | 'ads'; label: string }[]).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setMgmtTab(tab.key)}
                  className={`flex-1 h-11 text-sm font-semibold transition-colors cursor-pointer select-none ${
                    mgmtTab === tab.key
                      ? 'text-dark-text bg-dark-bg-tertiary/50'
                      : 'text-dark-text-tertiary hover:text-dark-text-secondary hover:bg-dark-bg-tertiary/30'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="h-px bg-dark-border flex-shrink-0" />

            {/* Panel content */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* ─── Info Tab ─── */}
              {mgmtTab === 'info' && (
                <>
                  {/* Name */}
                  <div>
                    <label className="block text-[11px] font-medium text-dark-text-tertiary mb-1">
                      커뮤니티 이름
                    </label>
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text-tertiary transition-colors"
                    />
                  </div>

                  {/* Description */}
                  <div>
                    <label className="block text-[11px] font-medium text-dark-text-tertiary mb-1">
                      설명
                    </label>
                    <textarea
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                      rows={3}
                      className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text-tertiary resize-none transition-colors"
                    />
                  </div>

                  {/* Icon URL */}
                  <div>
                    <label className="block text-[11px] font-medium text-dark-text-tertiary mb-1">
                      아이콘 URL
                    </label>
                    <input
                      type="text"
                      value={editIcon}
                      onChange={(e) => setEditIcon(e.target.value)}
                      placeholder="https://..."
                      className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text-tertiary transition-colors"
                    />
                  </div>

                  {/* Banner URL */}
                  <div>
                    <label className="block text-[11px] font-medium text-dark-text-tertiary mb-1">
                      배너 URL
                    </label>
                    <input
                      type="text"
                      value={editBanner}
                      onChange={(e) => setEditBanner(e.target.value)}
                      placeholder="https://..."
                      className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text-tertiary transition-colors"
                    />
                  </div>

                  {/* Announcement */}
                  <div>
                    <label className="block text-[11px] font-medium text-dark-text-tertiary mb-1">
                      공지사항
                    </label>
                    <textarea
                      value={editAnnouncement}
                      onChange={(e) => setEditAnnouncement(e.target.value)}
                      rows={2}
                      placeholder="커뮤니티 상단에 표시될 공지"
                      className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text-tertiary resize-none transition-colors"
                    />
                  </div>

                  {/* Hot threshold */}
                  <div>
                    <label className="block text-[11px] font-medium text-dark-text-tertiary mb-1">
                      개념글 기준 (추천 수)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={editHotThreshold}
                      onChange={(e) => setEditHotThreshold(Number(e.target.value) || 1)}
                      className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text-tertiary transition-colors"
                    />
                  </div>

                  {/* Save button */}
                  <button
                    onClick={handleSaveBoard}
                    disabled={saving}
                    className="w-full py-2.5 text-sm font-semibold bg-dark-text text-dark-bg hover:bg-dark-text/90 disabled:opacity-40 transition-colors"
                  >
                    {saving ? '저장 중...' : '변경사항 저장'}
                  </button>

                  {/* Delete board (owner only) */}
                  {isOwner && (
                    <div className="pt-4 border-t border-dark-border">
                      {!deleteConfirm ? (
                        <button
                          onClick={() => setDeleteConfirm(true)}
                          className="flex items-center gap-2 w-full py-2.5 text-sm font-medium text-red-400 hover:bg-red-500/10 transition-colors justify-center"
                        >
                          <Trash2 size={14} />
                          커뮤니티 삭제
                        </button>
                      ) : (
                        <div className="space-y-2">
                          <p className="text-xs text-red-400 text-center">
                            삭제하면 모든 게시글과 댓글이 영구 삭제됩니다. 정말 삭제하시겠습니까?
                          </p>
                          <div className="flex gap-2">
                            <button
                              onClick={() => setDeleteConfirm(false)}
                              className="flex-1 py-2 text-xs font-medium text-dark-text-secondary border border-dark-border hover:bg-dark-bg-tertiary transition-colors"
                            >
                              취소
                            </button>
                            <button
                              onClick={handleDeleteBoard}
                              disabled={deleteLoading}
                              className="flex-1 py-2 text-xs font-medium bg-red-500/20 text-red-400 border border-red-500/20 hover:bg-red-500/30 disabled:opacity-40 transition-colors"
                            >
                              {deleteLoading ? '삭제 중...' : '영구 삭제'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {/* ─── Ban Management Tab ─── */}
              {mgmtTab === 'bans' && (
                <>
                  {/* Ban user form */}
                  <div className="space-y-2 pb-4 border-b border-dark-border">
                    <h3 className="text-xs font-semibold text-dark-text-secondary flex items-center gap-1.5">
                      <Ban size={13} />
                      사용자 차단
                    </h3>
                    <input
                      type="text"
                      value={banUserId}
                      onChange={(e) => setBanUserId(e.target.value)}
                      placeholder="사용자 ID 또는 고유 태그"
                      className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text-tertiary transition-colors"
                    />
                    <input
                      type="text"
                      value={banReason}
                      onChange={(e) => setBanReason(e.target.value)}
                      placeholder="차단 사유 (선택)"
                      className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text-tertiary transition-colors"
                    />
                    <button
                      onClick={handleBanUser}
                      disabled={banLoading || !banUserId.trim()}
                      className="w-full py-2 text-xs font-semibold bg-red-500/20 text-red-400 border border-red-500/20 hover:bg-red-500/30 disabled:opacity-40 transition-colors"
                    >
                      {banLoading ? '처리 중...' : '차단'}
                    </button>
                  </div>

                  {/* Banned users list */}
                  <div className="space-y-1">
                    <h3 className="text-xs font-semibold text-dark-text-secondary mb-2">
                      차단 목록 ({bannedUsers.length})
                    </h3>
                    {bannedUsers.length === 0 ? (
                      <p className="text-xs text-dark-text-tertiary text-center py-8">
                        차단된 사용자가 없습니다
                      </p>
                    ) : (
                      bannedUsers.map((ban) => (
                        <div
                          key={ban.id}
                          className="flex items-center gap-3 px-3 py-2.5 hover:bg-dark-bg-tertiary transition-colors"
                        >
                          {/* Avatar */}
                          <div className="w-8 h-8 bg-dark-bg-secondary border border-dark-border flex items-center justify-center flex-shrink-0 overflow-hidden">
                            {ban.user?.avatarUrl ? (
                              <img
                                src={ban.user.avatarUrl}
                                alt=""
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span className="text-[10px] font-bold text-dark-text-tertiary">
                                {ban.user?.nickname?.[0] || '?'}
                              </span>
                            )}
                          </div>

                          {/* Info */}
                          <div className="flex-1 min-w-0">
                            <span className="text-xs font-medium text-dark-text truncate block">
                              {ban.user?.nickname || ban.userId}
                            </span>
                            {ban.reason && (
                              <span className="text-[10px] text-dark-text-tertiary truncate block">
                                사유: {ban.reason}
                              </span>
                            )}
                            <span className="text-[10px] text-dark-text-tertiary">
                              {formatRelativeTime(ban.createdAt)}
                            </span>
                          </div>

                          {/* Unban button */}
                          <button
                            onClick={() => handleUnbanUser(ban.userId)}
                            disabled={unbanLoadingId === ban.userId}
                            className="px-2.5 py-1.5 text-[11px] font-medium text-dark-text-secondary border border-dark-border hover:bg-dark-bg-tertiary disabled:opacity-40 transition-colors flex-shrink-0"
                          >
                            {unbanLoadingId === ban.userId ? '...' : '해제'}
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}

              {/* ─── Ad Management Tab ─── */}
              {mgmtTab === 'ads' && (
                <>
                  {/* Create ad form */}
                  <div className="space-y-2 pb-4 border-b border-dark-border">
                    <h3 className="text-xs font-semibold text-dark-text-secondary flex items-center gap-1.5">
                      <Plus size={13} />
                      새 광고 추가
                    </h3>
                    <input
                      type="text"
                      value={adTitle}
                      onChange={(e) => setAdTitle(e.target.value)}
                      placeholder="광고 제목 (선택)"
                      className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text-tertiary transition-colors"
                    />
                    <div className="flex items-center gap-2">
                      <Image size={14} className="text-dark-text-tertiary flex-shrink-0" />
                      <input
                        type="text"
                        value={adImageUrl}
                        onChange={(e) => setAdImageUrl(e.target.value)}
                        placeholder="이미지 URL"
                        className="flex-1 px-3 py-2 bg-dark-bg-tertiary border border-dark-border text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text-tertiary transition-colors"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <ExternalLink size={14} className="text-dark-text-tertiary flex-shrink-0" />
                      <input
                        type="text"
                        value={adLinkUrl}
                        onChange={(e) => setAdLinkUrl(e.target.value)}
                        placeholder="링크 URL"
                        className="flex-1 px-3 py-2 bg-dark-bg-tertiary border border-dark-border text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text-tertiary transition-colors"
                      />
                    </div>
                    <button
                      onClick={handleCreateAd}
                      disabled={adCreating || !adImageUrl.trim() || !adLinkUrl.trim()}
                      className="w-full py-2 text-xs font-semibold bg-dark-text text-dark-bg hover:bg-dark-text/90 disabled:opacity-40 transition-colors"
                    >
                      {adCreating ? '생성 중...' : '광고 추가'}
                    </button>
                  </div>

                  {/* Ads list */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-dark-text-secondary mb-2">
                      광고 목록 ({ads.length})
                    </h3>
                    {ads.length === 0 ? (
                      <p className="text-xs text-dark-text-tertiary text-center py-8">
                        등록된 광고가 없습니다
                      </p>
                    ) : (
                      ads.map((ad) => (
                        <div
                          key={ad.id}
                          className="border border-dark-border p-3 space-y-2 hover:bg-dark-bg-tertiary/30 transition-colors"
                        >
                          {/* Ad header: title + status */}
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-dark-text truncate">
                              {ad.title || '(제목 없음)'}
                            </span>
                            <span
                              className={`text-[10px] font-semibold px-1.5 py-0.5 flex-shrink-0 ${
                                ad.isActive
                                  ? 'text-green-400 bg-green-500/10 border border-green-500/20'
                                  : 'text-dark-text-tertiary bg-dark-bg-tertiary border border-dark-border'
                              }`}
                            >
                              {ad.isActive ? '활성' : '비활성'}
                            </span>
                          </div>

                          {/* Ad image preview */}
                          <div className="w-full h-20 bg-dark-bg-secondary border border-dark-border overflow-hidden">
                            <img
                              src={ad.imageUrl}
                              alt={ad.title || '광고'}
                              className="w-full h-full object-cover"
                              onError={(e) => {
                                (e.target as HTMLImageElement).style.display = 'none';
                              }}
                            />
                          </div>

                          {/* Ad stats */}
                          <div className="flex items-center gap-3 text-[10px] text-dark-text-tertiary">
                            <div className="flex items-center gap-1">
                              <BarChart3 size={10} />
                              <span>노출 {ad.impressionCount}</span>
                            </div>
                            <div className="flex items-center gap-1">
                              <MousePointerClick size={10} />
                              <span>클릭 {ad.clickCount}</span>
                            </div>
                            <span>{formatRelativeTime(ad.createdAt)}</span>
                          </div>

                          {/* Ad link */}
                          <p className="text-[10px] text-dark-text-tertiary truncate">
                            {ad.linkUrl}
                          </p>

                          {/* Ad actions */}
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              onClick={() => handleToggleAd(ad)}
                              disabled={adTogglingId === ad.id}
                              className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-dark-text-secondary border border-dark-border hover:bg-dark-bg-tertiary disabled:opacity-40 transition-colors"
                            >
                              {ad.isActive ? (
                                <ToggleRight size={13} className="text-green-400" />
                              ) : (
                                <ToggleLeft size={13} />
                              )}
                              {adTogglingId === ad.id ? '...' : ad.isActive ? '비활성화' : '활성화'}
                            </button>
                            <button
                              onClick={() => handleDeleteAd(ad.id)}
                              disabled={adDeletingId === ad.id}
                              className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-red-400 border border-red-500/20 hover:bg-red-500/10 disabled:opacity-40 transition-colors"
                            >
                              <Trash2 size={12} />
                              {adDeletingId === ad.id ? '...' : '삭제'}
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
