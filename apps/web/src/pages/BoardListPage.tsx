import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Plus, Image as ImageIcon, X, Loader2, ChevronLeft, ChevronRight, ChevronDown, MessageSquare, ThumbsUp, Eye, Vote, Lock, Settings, Trash2, Edit2 } from 'lucide-react';
import { useBoardStore, getPresignedUrl, searchBoardPosts, voteForBoardApproval, checkIsAppAdmin } from '@anon-chat/shared';
import type { BoardState, BoardPost, Board, BoardCategory } from '@anon-chat/shared';

const isElectron = !!(window as any).electronAPI?.isElectron;

const RECENT_BOARDS_KEY = 'anonchat_recent_boards';
const MAX_RECENT_BOARDS = 10;
const COLLAPSED_CATEGORIES_KEY = 'anonchat_collapsed_board_categories';

type SearchPostResult = BoardPost & {
  boardName?: string;
  boardIconUrl?: string | null;
  board?: { id: string; name: string; iconUrl: string | null };
};

function getRelativeTime(dateStr: string): string {
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diff = now - then;
  const seconds = Math.floor(diff / 1000);
  if (seconds < 60) return '방금 전';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}분 전`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}시간 전`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}일 전`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}개월 전`;
  const years = Math.floor(months / 12);
  return `${years}년 전`;
}

function loadRecentBoards(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_BOARDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function addRecentBoard(boardId: string): void {
  const recent = loadRecentBoards();
  const filtered = recent.filter((id) => id !== boardId);
  filtered.unshift(boardId);
  const trimmed = filtered.slice(0, MAX_RECENT_BOARDS);
  localStorage.setItem(RECENT_BOARDS_KEY, JSON.stringify(trimmed));
}

function loadCollapsedCategories(): Set<string> {
  try {
    const raw = localStorage.getItem(COLLAPSED_CATEGORIES_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function saveCollapsedCategories(collapsed: Set<string>): void {
  localStorage.setItem(COLLAPSED_CATEGORIES_KEY, JSON.stringify([...collapsed]));
}

function BoardCard({
  board,
  onClick,
  onVote,
}: {
  board: Board;
  onClick: (boardId: string) => void;
  onVote?: (boardId: string) => void;
}) {
  const isTemporary = !board.isApproved;

  return (
    <button
      onClick={() => onClick(board.id)}
      className={`group flex items-center gap-2.5 px-3 py-2 rounded-none text-left bg-dark-bg-secondary border border-dark-border hover:border-dark-text-tertiary transition-colors ${isTemporary ? 'opacity-80' : ''}`}
    >
      {/* Icon */}
      <div className="flex-shrink-0 relative">
        {board.iconUrl ? (
          <img src={board.iconUrl} alt={board.name} className="w-7 h-7 object-cover rounded-none flex-shrink-0" />
        ) : (
          <div className="w-7 h-7 bg-dark-bg-tertiary flex items-center justify-center text-xs font-bold text-dark-text-secondary rounded-none flex-shrink-0">
            {board.name.charAt(0)}
          </div>
        )}
        {isTemporary && (
          <div className="absolute -top-1 -right-1 w-3.5 h-3.5 bg-yellow-500/90 rounded-full flex items-center justify-center">
            <Lock size={7} className="text-black" />
          </div>
        )}
      </div>
      {/* Name + description */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="text-sm font-semibold text-dark-text truncate">{board.name}</span>
          {isTemporary && (
            <span className="flex-shrink-0 text-[9px] px-1 py-px bg-yellow-500/20 text-yellow-400 font-medium rounded">
              임시
            </span>
          )}
        </div>
        {board.description && (
          <p className="text-xs text-dark-text-tertiary truncate leading-snug">{board.description}</p>
        )}
      </div>
      {/* Post count / vote info */}
      <div className="flex-shrink-0 text-right">
        {isTemporary ? (
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-yellow-400 tabular-nums">{board.approvalVotes ?? 0}/{board.approvalThreshold ?? 10}</span>
            <span
              onClick={(e) => { e.stopPropagation(); onVote?.(board.id); }}
              className="px-1.5 py-0.5 bg-yellow-500/20 text-yellow-400 text-[10px] font-medium hover:bg-yellow-500/30 transition-colors rounded cursor-pointer"
            >
              투표
            </span>
          </div>
        ) : (
          <span className="text-[11px] text-dark-text-tertiary tabular-nums">{board.postCount}글</span>
        )}
      </div>
    </button>
  );
}

export default function BoardListPage() {
  const navigate = useNavigate();

  // Zustand selectors with stable references
  const boards = useBoardStore((s: BoardState) => s.boards);
  const isLoading = useBoardStore((s: BoardState) => s.isLoading);
  const boardPage = useBoardStore((s: BoardState) => s.boardPage);
  const boardTotalPages = useBoardStore((s: BoardState) => s.boardTotalPages);
  const fetchBoards = useBoardStore((s: BoardState) => s.fetchBoards);
  const requestBoard = useBoardStore((s: BoardState) => s.requestBoard);
  const categories = useBoardStore((s: BoardState) => s.categories);
  const fetchCategories = useBoardStore((s: BoardState) => s.fetchCategories);
  const createCategory = useBoardStore((s: BoardState) => s.createCategory);
  const updateCategory = useBoardStore((s: BoardState) => s.updateCategory);
  const deleteCategory = useBoardStore((s: BoardState) => s.deleteCategory);

  // Admin state
  const [isAppAdmin, setIsAppAdmin] = useState(false);
  const [showCategoryManager, setShowCategoryManager] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCategory, setEditingCategory] = useState<{ id: string; name: string } | null>(null);

  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [showModal, setShowModal] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Combined search state (Enter triggers combined board+post results)
  const [showCombinedResults, setShowCombinedResults] = useState(false);
  const [searchPosts, setSearchPosts] = useState<SearchPostResult[]>([]);
  const [searchPostsPagination, setSearchPostsPagination] = useState<{
    page: number;
    totalPages: number;
  }>({ page: 1, totalPages: 1 });
  const [isSearchingPosts, setIsSearchingPosts] = useState(false);

  // Category collapse state (persisted to localStorage)
  const [collapsedCategories, setCollapsedCategories] = useState<Set<string>>(() => loadCollapsedCategories());

  const toggleCategoryCollapse = useCallback((categoryId: string) => {
    setCollapsedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(categoryId)) {
        next.delete(categoryId);
      } else {
        next.add(categoryId);
      }
      saveCollapsedCategories(next);
      return next;
    });
  }, []);

  // Recently visited boards
  const [recentBoardIds, setRecentBoardIds] = useState<string[]>([]);

  // Creation modal state
  const [formName, setFormName] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formIconFile, setFormIconFile] = useState<File | null>(null);
  const [formIconPreview, setFormIconPreview] = useState<string | null>(null);
  const [formCategoryId, setFormCategoryId] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load recent boards, categories, and admin status on mount
  useEffect(() => {
    setRecentBoardIds(loadRecentBoards());
    fetchCategories();
    checkIsAppAdmin().then((r: any) => setIsAppAdmin(r.data?.isAppAdmin ?? false)).catch(() => {});
  }, [fetchCategories]);

  // Fetch boards on mount and when page changes
  useEffect(() => {
    fetchBoards({ page: currentPage, search: search || undefined });
  }, [currentPage]);

  // Search posts function
  const doPostSearch = useCallback(
    async (query: string, page: number = 1) => {
      if (query.length < 2) {
        setSearchPosts([]);
        setSearchPostsPagination({ page: 1, totalPages: 1 });
        return;
      }
      setIsSearchingPosts(true);
      try {
        const result = await searchBoardPosts({ q: query, page, limit: 20 });
        setSearchPosts(result.data);
        setSearchPostsPagination({
          page: (result as any).pagination?.page ?? page,
          totalPages: (result as any).pagination?.totalPages ?? 1,
        });
      } catch {
        setSearchPosts([]);
      } finally {
        setIsSearchingPosts(false);
      }
    },
    [],
  );

  // Debounced search - searches both boards and posts in real-time
  const handleSearchChange = useCallback(
    (value: string) => {
      setSearch(value);
      if (!value.trim()) {
        setShowCombinedResults(false);
      } else {
        setShowCombinedResults(true);
      }
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        setCurrentPage(1);
        fetchBoards({ page: 1, search: value || undefined });
        if (value.trim().length >= 1) {
          doPostSearch(value, 1);
        }
      }, 300);
    },
    [fetchBoards, doPostSearch],
  );

  // Enter key triggers combined search (boards + posts)
  const handleSearchKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter' && search.trim()) {
        e.preventDefault();
        setShowCombinedResults(true);
        setCurrentPage(1);
        fetchBoards({ page: 1, search: search || undefined });
        doPostSearch(search, 1);
      }
    },
    [search, fetchBoards, doPostSearch],
  );

  // Cleanup debounce on unmount
  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  // Pagination page numbers with ellipsis (for board pagination)
  const visiblePages = useMemo(() => {
    const total = boardTotalPages;
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);

    const pages: (number | 'ellipsis-start' | 'ellipsis-end')[] = [];
    pages.push(1);

    if (currentPage > 3) pages.push('ellipsis-start');

    const start = Math.max(2, currentPage - 1);
    const end = Math.min(total - 1, currentPage + 1);
    for (let i = start; i <= end; i++) pages.push(i);

    if (currentPage < total - 2) pages.push('ellipsis-end');

    pages.push(total);
    return pages;
  }, [boardTotalPages, currentPage]);

  // Total pages for board pagination
  const totalPages = boardTotalPages;

  // Group boards by category for fold/unfold display
  const groupedBoards = useMemo(() => {
    if (!categories.length) return null; // No categories = use flat layout

    const categoryMap = new Map<string, { category: BoardCategory; boards: Board[] }>();
    for (const cat of categories) {
      categoryMap.set(cat.id, { category: cat, boards: [] });
    }

    const uncategorized: Board[] = [];
    for (const board of boards) {
      const catId = board.categoryAssignment?.categoryId;
      if (catId && categoryMap.has(catId)) {
        categoryMap.get(catId)!.boards.push(board);
      } else {
        uncategorized.push(board);
      }
    }

    const groups = [...categoryMap.values()].filter((g) => g.boards.length > 0);
    return { groups, uncategorized };
  }, [boards, categories]);

  // Recently visited boards (filtered from loaded boards)
  const recentBoards = useMemo(() => {
    if (!recentBoardIds.length || !boards.length) return [];
    return recentBoardIds
      .map((id) => boards.find((b) => b.id === id))
      .filter(Boolean) as typeof boards;
  }, [recentBoardIds, boards]);

  // Handle board click with recent tracking
  const handleBoardClick = useCallback(
    (boardId: string) => {
      addRecentBoard(boardId);
      setRecentBoardIds(loadRecentBoards());
      if (isElectron) {
        // Electron: open in child window
        (window as any).electronAPI.openWindow(`/boards/${boardId}?child=1`, {
          width: 800,
          height: 700,
          title: '커뮤니티',
        });
      } else {
        navigate(`/boards/${boardId}`);
      }
    },
    [navigate],
  );

  // Handle vote for temporary board approval
  const handleApprovalVote = useCallback(
    async (boardId: string) => {
      try {
        const result = await voteForBoardApproval(boardId);
        if (result.data.isApproved) {
          alert('이 게시판이 정식 승인되었습니다!');
        } else {
          alert('투표가 완료되었습니다.');
        }
        // Refresh boards
        fetchBoards({ page: currentPage, search: search || undefined });
      } catch (err: any) {
        const msg = err?.response?.data?.error?.message || '투표 처리 중 오류가 발생했습니다';
        alert(msg);
      }
    },
    [fetchBoards, currentPage, search],
  );

  // Handle post search page change (within combined view, independent of board pagination)
  const handlePostPageChange = useCallback(
    (page: number) => {
      doPostSearch(search, page);
    },
    [search, doPostSearch],
  );

  // Icon file selection
  const handleIconSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormIconFile(file);
    const reader = new FileReader();
    reader.onload = () => setFormIconPreview(reader.result as string);
    reader.readAsDataURL(file);
  };

  const clearIcon = () => {
    setFormIconFile(null);
    setFormIconPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Submit board creation request
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim() || isSubmitting) return;

    setIsSubmitting(true);
    setSubmitMessage(null);

    try {
      let iconUrl: string | undefined;

      // Upload icon if provided
      if (formIconFile) {
        const presigned = await getPresignedUrl({
          fileName: formIconFile.name,
          fileType: formIconFile.type,
          fileSize: formIconFile.size,
          purpose: 'room-logo',
        });

        await fetch(presigned.data.uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': formIconFile.type },
          body: formIconFile,
        });

        iconUrl = presigned.data.fileUrl;
      }

      await requestBoard({
        name: formName.trim(),
        description: formDescription.trim() || undefined,
        iconUrl,
        categoryId: formCategoryId || undefined,
      });

      setSubmitMessage('임시 게시판이 생성되었습니다. 투표를 통해 정식 승인됩니다.');
      setTimeout(() => {
        setShowModal(false);
        resetForm();
      }, 1500);
    } catch (err: any) {
      setSubmitMessage(err?.response?.data?.error?.message || '요청 중 오류가 발생했습니다');
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetForm = () => {
    setFormName('');
    setFormDescription('');
    setFormIconFile(null);
    setFormIconPreview(null);
    setFormCategoryId('');
    setSubmitMessage(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const openModal = () => {
    resetForm();
    setShowModal(true);
  };

  const showCombinedView = showCombinedResults && search.trim().length >= 1;
  const isLoadingContent = isLoading;

  return (
    <div className="flex flex-col h-full bg-dark-bg">
      {/* Header */}
      <div className="px-5 pt-6 pb-4 bg-dark-bg border-b border-dark-border">
        <div className="flex items-center justify-between mb-4">
          <h1 className="text-lg font-bold text-dark-text">커뮤니티</h1>
          <div className="flex items-center gap-2">
            {isAppAdmin && (
              <button
                onClick={() => setShowCategoryManager((v) => !v)}
                className={`flex items-center gap-1.5 px-3 py-2.5 text-sm font-semibold transition-colors ${
                  showCategoryManager
                    ? 'bg-blue-500/20 text-blue-400'
                    : 'bg-dark-bg-tertiary text-dark-text-secondary hover:bg-dark-bg-secondary'
                }`}
                title="분류 관리"
              >
                <Settings size={14} />
                분류 관리
              </button>
            )}
            <button
              onClick={openModal}
              className="flex items-center gap-2 px-4 py-2.5 bg-dark-bg-tertiary text-dark-text-secondary text-sm font-semibold hover:bg-dark-bg-secondary transition-colors"
            >
              <Plus size={16} />
              커뮤니티 개설 요청
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-dark-text-tertiary" />
          <input
            type="text"
            value={search}
            onChange={(e) => handleSearchChange(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder="검색... (Enter: 통합 검색)"
            className="w-full pl-9 pr-3 py-2 bg-dark-bg-secondary border border-dark-border text-dark-text text-sm placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text-tertiary transition-colors"
          />
        </div>

      </div>

      {/* Category Manager (admin only) */}
      {isAppAdmin && showCategoryManager && (
        <div className="px-5 py-3 border-b border-dark-border bg-dark-bg-secondary/50">
          <div className="flex items-center gap-2 mb-3">
            <span className="text-xs font-bold text-dark-text-secondary uppercase tracking-wider">분류 관리</span>
          </div>
          {/* Add new category */}
          <div className="flex gap-2 mb-3">
            <input
              type="text"
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              placeholder="새 분류 이름"
              className="flex-1 px-3 py-1.5 bg-dark-bg border border-dark-border text-dark-text text-sm placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text-tertiary"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newCategoryName.trim()) {
                  createCategory({ name: newCategoryName.trim(), displayOrder: categories.length }).then(() => {
                    setNewCategoryName('');
                  }).catch(() => {});
                }
              }}
            />
            <button
              onClick={() => {
                if (!newCategoryName.trim()) return;
                createCategory({ name: newCategoryName.trim(), displayOrder: categories.length }).then(() => {
                  setNewCategoryName('');
                }).catch(() => {});
              }}
              disabled={!newCategoryName.trim()}
              className="px-3 py-1.5 bg-blue-500 hover:bg-blue-400 disabled:bg-dark-bg-tertiary disabled:text-dark-text-tertiary text-white text-sm font-semibold transition-colors"
            >
              추가
            </button>
          </div>
          {/* Category list */}
          {categories.length === 0 ? (
            <p className="text-xs text-dark-text-tertiary py-2">분류가 없습니다</p>
          ) : (
            <div className="space-y-1">
              {categories.map((cat) => (
                <div key={cat.id} className="flex items-center gap-2 px-2 py-1.5 bg-dark-bg rounded hover:bg-dark-bg-tertiary/50 group">
                  {editingCategory?.id === cat.id ? (
                    <>
                      <input
                        type="text"
                        value={editingCategory.name}
                        onChange={(e) => setEditingCategory({ ...editingCategory, name: e.target.value })}
                        className="flex-1 px-2 py-0.5 bg-dark-bg-secondary border border-dark-border text-dark-text text-sm focus:outline-none"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && editingCategory.name.trim()) {
                            updateCategory(cat.id, { name: editingCategory.name.trim() }).then(() => {
                              setEditingCategory(null);
                            }).catch(() => {});
                          } else if (e.key === 'Escape') {
                            setEditingCategory(null);
                          }
                        }}
                        autoFocus
                      />
                      <button
                        onClick={() => {
                          if (editingCategory.name.trim()) {
                            updateCategory(cat.id, { name: editingCategory.name.trim() }).then(() => {
                              setEditingCategory(null);
                            }).catch(() => {});
                          }
                        }}
                        className="p-1 text-green-400 hover:bg-green-500/20 rounded transition-colors"
                        title="저장"
                      >
                        <ChevronRight size={14} />
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="flex-1 text-sm text-dark-text">{cat.name}</span>
                      <span className="text-[10px] text-dark-text-tertiary tabular-nums">순서: {cat.displayOrder}</span>
                      <button
                        onClick={() => setEditingCategory({ id: cat.id, name: cat.name })}
                        className="p-1 text-dark-text-tertiary hover:text-dark-text opacity-0 group-hover:opacity-100 transition-all"
                        title="수정"
                      >
                        <Edit2 size={12} />
                      </button>
                      <button
                        onClick={() => {
                          if (confirm(`'${cat.name}' 분류를 삭제하시겠습니까?`)) {
                            deleteCategory(cat.id).catch(() => {});
                          }
                        }}
                        className="p-1 text-dark-text-tertiary hover:text-red-400 opacity-0 group-hover:opacity-100 transition-all"
                        title="삭제"
                      >
                        <Trash2 size={12} />
                      </button>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Recently visited boards */}
      {!search && recentBoards.length > 0 && (
        <div className="px-5 py-3 border-b border-dark-border bg-dark-bg">
          <p className="text-[11px] font-semibold text-dark-text-tertiary mb-2">최근 방문</p>
          <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: 'thin' }}>
            {recentBoards.map((board) => (
              <button
                key={board.id}
                onClick={() => handleBoardClick(board.id)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 bg-dark-bg-secondary border border-dark-border hover:border-dark-text-tertiary flex-shrink-0 transition-colors"
              >
                {board.iconUrl ? (
                  <img
                    src={board.iconUrl}
                    alt={board.name}
                    className="w-5 h-5 object-cover flex-shrink-0"
                  />
                ) : (
                  <div className="w-5 h-5 bg-dark-bg-tertiary flex items-center justify-center text-[10px] font-bold text-dark-text-secondary flex-shrink-0">
                    {board.name.charAt(0)}
                  </div>
                )}
                <span className="text-xs text-dark-text whitespace-nowrap">{board.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        {isLoadingContent ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 size={24} className="animate-spin text-dark-text-tertiary" />
          </div>
        ) : showCombinedView ? (
          /* Combined search results (Enter-triggered) */
          <div>
            {/* Board section */}
            <div className="px-4 py-2 text-xs font-semibold text-dark-text-secondary uppercase tracking-wider border-b border-dark-border">커뮤니티</div>
            {boards.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-dark-text-tertiary">
                <p className="text-sm font-medium">검색 결과 없음</p>
              </div>
            ) : (
              <div className="p-3 grid grid-cols-1 md:grid-cols-2 gap-2">
                {boards.map((board) => (
                  <div
                    key={board.id}
                    onClick={() => handleBoardClick(board.id)}
                    className="group cursor-pointer bg-dark-bg hover:bg-dark-bg-secondary p-4 transition-all border border-transparent hover:border-dark-border"
                    style={{
                      background:
                        'linear-gradient(to bottom, rgba(255,255,255,0.03) 0%, transparent 100%)',
                    }}
                  >
                    <div className="flex gap-3 items-start">
                      <div className="flex-shrink-0 p-1">
                        {board.iconUrl ? (
                          <img src={board.iconUrl} alt={board.name} className="w-14 h-14 object-cover rounded-none" />
                        ) : (
                          <div className="w-14 h-14 bg-dark-bg-tertiary flex items-center justify-center text-lg font-bold text-dark-text-secondary rounded-none">
                            {board.name.charAt(0)}
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="text-sm font-semibold text-dark-text truncate">{board.name}</h3>
                        {board.description && (
                          <p className="text-xs text-dark-text-tertiary mt-0.5 line-clamp-1 leading-relaxed">{board.description}</p>
                        )}
                        <p className="text-xs text-dark-text-tertiary mt-1 tabular-nums">글 {board.postCount}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Divider */}
            <div className="border-t border-dark-border my-2" />

            {/* Post section */}
            <div className="px-4 py-2 text-xs font-semibold text-dark-text-secondary uppercase tracking-wider border-b border-dark-border">게시글</div>
            {isSearchingPosts ? (
              <div className="flex items-center justify-center py-10">
                <Loader2 size={20} className="animate-spin text-dark-text-tertiary" />
              </div>
            ) : searchPosts.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-dark-text-tertiary">
                <p className="text-sm font-medium">검색 결과 없음</p>
              </div>
            ) : (
              <>
                <div className="p-3 space-y-1">
                  {searchPosts.map((post) => {
                    const boardName = post.board?.name ?? post.boardName ?? '알 수 없는 커뮤니티';
                    const boardIcon = post.board?.iconUrl ?? post.boardIconUrl ?? null;

                    return (
                      <div
                        key={post.id}
                        onClick={() => {
                          const route = `/boards/${post.boardId}/post/${post.id}`;
                          if (isElectron) {
                            (window as any).electronAPI.openWindow(`${route}?child=1`, { width: 800, height: 700, title: '게시글' });
                          } else {
                            navigate(route);
                          }
                        }}
                        className="group cursor-pointer bg-dark-bg hover:bg-dark-bg-secondary p-3 transition-all border border-transparent hover:border-dark-border"
                      >
                        <div className="flex items-center gap-1.5 mb-1.5">
                          {boardIcon ? (
                            <img src={boardIcon} alt={boardName} className="w-4 h-4 object-cover flex-shrink-0" />
                          ) : (
                            <div className="w-4 h-4 bg-dark-bg-tertiary flex items-center justify-center text-[8px] font-bold text-dark-text-secondary flex-shrink-0">
                              {boardName.charAt(0)}
                            </div>
                          )}
                          <span className="text-[11px] text-dark-text-tertiary">{boardName}</span>
                          <span className="text-[10px] text-dark-text-tertiary ml-auto">{getRelativeTime(post.createdAt)}</span>
                        </div>
                        <h3 className="text-sm font-semibold text-dark-text truncate mb-1">{post.title}</h3>
                        <div className="flex items-center gap-3 text-[11px] text-dark-text-tertiary tabular-nums">
                          <span className="flex items-center gap-1"><ThumbsUp size={11} />{post.voteCount}</span>
                          <span className="flex items-center gap-1"><Eye size={11} />{post.viewCount}</span>
                          <span className="flex items-center gap-1"><MessageSquare size={11} />{post.commentCount}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {/* Post pagination (within combined view) */}
                {searchPostsPagination.totalPages > 1 && (
                  <div className="flex items-center justify-center gap-2 py-3 border-t border-dark-border/50">
                    <button
                      onClick={() => handlePostPageChange(Math.max(1, searchPostsPagination.page - 1))}
                      disabled={searchPostsPagination.page <= 1}
                      className="p-1.5 hover:bg-dark-bg-tertiary disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
                    >
                      <ChevronLeft size={14} className="text-dark-text-secondary" />
                    </button>
                    <span className="text-xs text-dark-text-tertiary tabular-nums">
                      {searchPostsPagination.page} / {searchPostsPagination.totalPages}
                    </span>
                    <button
                      onClick={() => handlePostPageChange(Math.min(searchPostsPagination.totalPages, searchPostsPagination.page + 1))}
                      disabled={searchPostsPagination.page >= searchPostsPagination.totalPages}
                      className="p-1.5 hover:bg-dark-bg-tertiary disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
                    >
                      <ChevronRight size={14} className="text-dark-text-secondary" />
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        ) : boards.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-dark-text-tertiary">
            <Search size={40} className="mb-4 opacity-15" />
            <p className="text-sm font-medium">
              {search ? '검색 결과가 없습니다' : '커뮤니티가 없습니다'}
            </p>
          </div>
        ) : groupedBoards && (groupedBoards.groups.length > 0 || groupedBoards.uncategorized.length > 0) ? (
          /* Category-grouped layout (dcInside style fold/unfold) */
          <div>
            {groupedBoards.groups.map((group) => {
              const isCollapsed = collapsedCategories.has(group.category.id);
              return (
                <div key={group.category.id}>
                  {/* Category header — clickable to fold/unfold */}
                  <button
                    onClick={() => toggleCategoryCollapse(group.category.id)}
                    className="w-full flex items-center gap-2 px-4 py-3.5 bg-dark-bg-secondary/60 hover:bg-dark-bg-secondary transition-colors"
                  >
                    <ChevronDown
                      size={16}
                      className={`text-dark-text-tertiary transition-transform duration-200 ${isCollapsed ? '-rotate-90' : ''}`}
                    />
                    <span className="text-sm font-bold text-dark-text-secondary uppercase tracking-wider">
                      {group.category.name}
                    </span>
                    <span className="text-xs text-dark-text-tertiary tabular-nums ml-1">
                      ({group.boards.length})
                    </span>
                  </button>
                  {/* Board list — hidden when collapsed */}
                  {!isCollapsed && (
                    <div className="px-3 py-2 flex flex-col gap-1.5">
                      {group.boards.map((board) => (
                        <BoardCard
                          key={board.id}
                          board={board}
                          onClick={handleBoardClick}
                          onVote={handleApprovalVote}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            {/* Uncategorized boards */}
            {groupedBoards.uncategorized.length > 0 && (
              <div>
                <button
                  onClick={() => toggleCategoryCollapse('__uncategorized__')}
                  className="w-full flex items-center gap-2 px-4 py-3.5 bg-dark-bg-secondary/60 hover:bg-dark-bg-secondary transition-colors"
                >
                  <ChevronDown
                    size={16}
                    className={`text-dark-text-tertiary transition-transform duration-200 ${collapsedCategories.has('__uncategorized__') ? '-rotate-90' : ''}`}
                  />
                  <span className="text-sm font-bold text-dark-text-secondary uppercase tracking-wider">기타</span>
                  <span className="text-xs text-dark-text-tertiary tabular-nums ml-1">
                    ({groupedBoards.uncategorized.length})
                  </span>
                </button>
                {!collapsedCategories.has('__uncategorized__') && (
                  <div className="px-3 py-2 flex flex-col gap-1.5">
                    {groupedBoards.uncategorized.map((board) => (
                      <BoardCard
                        key={board.id}
                        board={board}
                        onClick={handleBoardClick}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          /* Flat layout (no categories defined) */
          <div className="px-3 py-2 flex flex-col gap-1.5">
            {boards.map((board) => (
              <BoardCard
                key={board.id}
                board={board}
                onClick={handleBoardClick}
                onVote={handleApprovalVote}
              />
            ))}
          </div>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-5 py-3 border-t border-dark-border bg-dark-bg">
          <span className="text-xs text-dark-text-tertiary tabular-nums">
            {currentPage} / {totalPages}
          </span>

          <div className="flex items-center gap-1">
            <button
              onClick={() => {
                const newPage = Math.max(1, currentPage - 1);
                setCurrentPage(newPage);
              }}
              disabled={currentPage <= 1}
              className="p-1.5 hover:bg-dark-bg-tertiary disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronLeft size={16} className="text-dark-text-secondary" />
            </button>
            {visiblePages.map((page) => {
              if (page === 'ellipsis-start' || page === 'ellipsis-end') {
                return (
                  <span
                    key={page}
                    className="w-8 h-8 flex items-center justify-center text-xs text-dark-text-tertiary"
                  >
                    ...
                  </span>
                );
              }
              return (
                <button
                  key={page}
                  onClick={() => {
                    setCurrentPage(page);
                  }}
                  className={`min-w-[32px] h-8 text-xs font-semibold transition-all ${
                    currentPage === page
                      ? 'bg-dark-text text-dark-bg'
                      : 'text-dark-text-secondary hover:bg-dark-bg-tertiary'
                  }`}
                >
                  {page}
                </button>
              );
            })}
            <button
              onClick={() => {
                const newPage = Math.min(totalPages, currentPage + 1);
                setCurrentPage(newPage);
              }}
              disabled={currentPage >= totalPages}
              className="p-1.5 hover:bg-dark-bg-tertiary disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronRight size={16} className="text-dark-text-secondary" />
            </button>
          </div>
        </div>
      )}

      {/* Creation Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowModal(false);
              resetForm();
            }
          }}
        >
          <div className="w-full max-w-md mx-4 bg-dark-bg-secondary border border-dark-border rounded-2xl overflow-hidden">
            {/* Modal header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-dark-border">
              <h2 className="text-base font-bold text-dark-text">커뮤니티 개설 요청</h2>
              <button
                onClick={() => {
                  setShowModal(false);
                  resetForm();
                }}
                className="p-1 hover:bg-dark-bg-tertiary transition-colors"
              >
                <X size={18} className="text-dark-text-tertiary" />
              </button>
            </div>

            {/* Modal body */}
            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              {/* Board name */}
              <div>
                <label className="block text-xs font-semibold text-dark-text-secondary mb-1.5">
                  커뮤니티 이름 <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value.slice(0, 50))}
                  placeholder="커뮤니티 이름을 입력하세요"
                  maxLength={50}
                  required
                  className="w-full px-3 py-2 bg-dark-bg border border-dark-border text-dark-text text-sm placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text-tertiary transition-colors"
                />
                <p className="text-[10px] text-dark-text-tertiary mt-1 text-right tabular-nums">
                  {formName.length}/50
                </p>
              </div>

              {/* Board description */}
              <div>
                <label className="block text-xs font-semibold text-dark-text-secondary mb-1.5">
                  설명
                </label>
                <textarea
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value.slice(0, 500))}
                  placeholder="커뮤니티에 대한 설명을 입력하세요"
                  maxLength={500}
                  rows={3}
                  className="w-full px-3 py-2 bg-dark-bg border border-dark-border text-dark-text text-sm placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text-tertiary transition-colors resize-none"
                />
                <p className="text-[10px] text-dark-text-tertiary mt-1 text-right tabular-nums">
                  {formDescription.length}/500
                </p>
              </div>

              {/* Board icon */}
              <div>
                <label className="block text-xs font-semibold text-dark-text-secondary mb-1.5">
                  아이콘 (선택)
                </label>
                {formIconPreview ? (
                  <div className="flex items-center gap-3">
                    <img
                      src={formIconPreview}
                      alt="아이콘 미리보기"
                      className="w-12 h-12 object-cover"
                    />
                    <button
                      type="button"
                      onClick={clearIcon}
                      className="text-xs text-dark-text-tertiary hover:text-dark-text transition-colors"
                    >
                      제거
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-2 px-3 py-2 bg-dark-bg border border-dark-border text-dark-text-tertiary text-xs hover:bg-dark-bg-tertiary transition-colors"
                  >
                    <ImageIcon size={14} />
                    이미지 선택
                  </button>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleIconSelect}
                  className="hidden"
                />
              </div>

              {/* Category selection */}
              {categories.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-dark-text-secondary mb-1.5">
                    분류 (선택)
                  </label>
                  <select
                    value={formCategoryId}
                    onChange={(e) => setFormCategoryId(e.target.value)}
                    className="w-full px-3 py-2 bg-dark-bg border border-dark-border text-dark-text text-sm focus:outline-none focus:border-dark-text-tertiary transition-colors"
                  >
                    <option value="">분류 없음</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Note */}
              <p className="text-[11px] text-dark-text-tertiary leading-relaxed">
                임시 게시판으로 생성되며, 다른 사용자들의 투표를 통해 정식 승인됩니다
              </p>

              {/* Submit message */}
              {submitMessage && (
                <p
                  className={`text-xs font-medium ${
                    submitMessage.includes('생성') || submitMessage.includes('전송') ? 'text-green-400' : 'text-red-400'
                  }`}
                >
                  {submitMessage}
                </p>
              )}

              {/* Submit button */}
              <button
                type="submit"
                disabled={!formName.trim() || isSubmitting}
                className="w-full py-2.5 bg-dark-text text-dark-bg text-sm font-semibold hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity flex items-center justify-center gap-2"
              >
                {isSubmitting && <Loader2 size={14} className="animate-spin" />}
                개설 요청
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
