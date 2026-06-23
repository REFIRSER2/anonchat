import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ChevronLeft, ThumbsUp, MessageSquare, Eye, Lock, Pin,
  EyeOff, Trash2, PenLine, Loader2, Send, X,
  ChevronRight,
} from 'lucide-react';
import {
  useBoardStore, useAuthStore, verifyPostPassword, getVoteStatus,
  getActiveAd, trackAdClick,
} from '@anon-chat/shared';
import type { BoardState, AuthState, BoardComment } from '@anon-chat/shared';

export default function BoardPostPage() {
  const { boardId, postId } = useParams<{ boardId: string; postId: string }>();
  const navigate = useNavigate();

  // Auth
  const user = useAuthStore((s: AuthState) => s.user);

  // Board store selectors
  const currentBoard = useBoardStore((s: BoardState) => s.currentBoard);
  const currentPost = useBoardStore((s: BoardState) => s.currentPost);
  const comments = useBoardStore((s: BoardState) => s.comments);
  const isLoadingPosts = useBoardStore((s: BoardState) => s.isLoadingPosts);
  const isLoadingComments = useBoardStore((s: BoardState) => s.isLoadingComments);
  const commentPage = useBoardStore((s: BoardState) => s.commentPage);
  const commentTotalPages = useBoardStore((s: BoardState) => s.commentTotalPages);
  const isAdmin = useBoardStore((s: BoardState) => s.isAdmin);
  const fetchBoard = useBoardStore((s: BoardState) => s.fetchBoard);
  const fetchPost = useBoardStore((s: BoardState) => s.fetchPost);
  const fetchComments = useBoardStore((s: BoardState) => s.fetchComments);
  const fetchBoardRole = useBoardStore((s: BoardState) => s.fetchBoardRole);
  const votePost = useBoardStore((s: BoardState) => s.votePost);
  const addComment = useBoardStore((s: BoardState) => s.addComment);
  const deleteComment = useBoardStore((s: BoardState) => s.deleteComment);
  const deletePost = useBoardStore((s: BoardState) => s.deletePost);
  const togglePostPin = useBoardStore((s: BoardState) => s.togglePostPin);
  const togglePostHidden = useBoardStore((s: BoardState) => s.togglePostHidden);
  const setCurrentPost = useBoardStore((s: BoardState) => s.setCurrentPost);

  // Local state
  const [commentText, setCommentText] = useState('');
  const [isSendingComment, setIsSendingComment] = useState(false);
  const [isVoting, setIsVoting] = useState(false);
  const [hasVoted, setHasVoted] = useState(false);
  const [currentCommentPage, setCurrentCommentPage] = useState(1);

  // Password / management state
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [isVerifyingPassword, setIsVerifyingPassword] = useState(false);
  const [passwordVerified, setPasswordVerified] = useState(false);
  const [showManagement, setShowManagement] = useState(false);

  // Ad banner
  const [adData, setAdData] = useState<{ id: string; imageUrl: string; linkUrl: string; title: string | null } | null>(null);

  // Delete confirmation
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);

  const isAuthor = user && currentPost && user.id === currentPost.authorId;

  // Fetch data
  useEffect(() => {
    if (boardId) {
      fetchBoard(boardId);
      fetchBoardRole(boardId);
    }
  }, [boardId, fetchBoard, fetchBoardRole]);

  useEffect(() => {
    if (postId) {
      fetchPost(postId);
      fetchComments(postId, 1);
      setCurrentCommentPage(1);
    }
    return () => {
      setCurrentPost(null);
    };
  }, [postId, fetchPost, fetchComments, setCurrentPost]);

  // Check vote status
  useEffect(() => {
    if (!postId) return;
    getVoteStatus(postId)
      .then((res: { data: { voted: boolean } }) => setHasVoted(res.data.voted))
      .catch(() => {});
  }, [postId]);

  // Fetch ad banner
  useEffect(() => {
    if (!boardId) return;
    getActiveAd(boardId)
      .then((res) => setAdData(res.data))
      .catch(() => {});
  }, [boardId]);

  // Comment pagination
  const handleCommentPageChange = useCallback(
    (page: number) => {
      if (!postId) return;
      setCurrentCommentPage(page);
      fetchComments(postId, page);
    },
    [postId, fetchComments],
  );

  // Comment pagination pages
  const commentPages = useMemo(() => {
    const total = commentTotalPages;
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const pages: (number | 'ellipsis')[] = [1];
    if (currentCommentPage > 3) pages.push('ellipsis');
    const start = Math.max(2, currentCommentPage - 1);
    const end = Math.min(total - 1, currentCommentPage + 1);
    for (let i = start; i <= end; i++) pages.push(i);
    if (currentCommentPage < total - 2) pages.push('ellipsis');
    pages.push(total);
    return pages;
  }, [commentTotalPages, currentCommentPage]);

  // Vote
  const handleVote = useCallback(async () => {
    if (!postId || isVoting) return;
    setIsVoting(true);
    try {
      const result = await votePost(postId);
      setHasVoted(result.voted);
    } catch {
      // ignored
    } finally {
      setIsVoting(false);
    }
  }, [postId, isVoting, votePost]);

  // Add comment
  const handleAddComment = useCallback(async () => {
    if (!postId || !commentText.trim() || isSendingComment) return;
    setIsSendingComment(true);
    try {
      await addComment(postId, commentText.trim());
      setCommentText('');
    } catch {
      // ignored
    } finally {
      setIsSendingComment(false);
    }
  }, [postId, commentText, isSendingComment, addComment]);

  // Delete comment
  const handleDeleteComment = useCallback(
    async (commentId: string) => {
      setDeletingCommentId(commentId);
      try {
        await deleteComment(commentId);
      } catch {
        // ignored
      } finally {
        setDeletingCommentId(null);
      }
    },
    [deleteComment],
  );

  // Password verification
  const handleVerifyPassword = useCallback(async () => {
    if (!postId || !passwordInput || isVerifyingPassword) return;
    setIsVerifyingPassword(true);
    setPasswordError('');
    try {
      const result = await verifyPostPassword(postId, passwordInput);
      if (result.data.verified) {
        setPasswordVerified(true);
        setShowPasswordModal(false);
        setShowManagement(true);
        setPasswordInput('');
      } else {
        setPasswordError('비밀번호가 일치하지 않습니다');
      }
    } catch {
      setPasswordError('비밀번호 확인 중 오류가 발생했습니다');
    } finally {
      setIsVerifyingPassword(false);
    }
  }, [postId, passwordInput, isVerifyingPassword]);

  // Management actions - authors and admins can manage without password
  const handleManageClick = useCallback(() => {
    if (isAdmin || isAuthor) {
      setShowManagement(true);
    }
  }, [isAdmin, isAuthor]);

  // Delete post - no password needed for authenticated author/admin
  const handleDeletePost = useCallback(async () => {
    if (!postId || isDeleting) return;
    setIsDeleting(true);
    try {
      await deletePost(postId);
      navigate(`/boards/${boardId}`);
    } catch {
      // ignored
    } finally {
      setIsDeleting(false);
      setShowDeleteConfirm(false);
    }
  }, [postId, isDeleting, deletePost, navigate, boardId]);

  // Pin/hide toggles
  const handleTogglePin = useCallback(async () => {
    if (!postId) return;
    try {
      await togglePostPin(postId);
    } catch {
      // ignored
    }
  }, [postId, togglePostPin]);

  const handleToggleHidden = useCallback(async () => {
    if (!postId) return;
    try {
      await togglePostHidden(postId);
    } catch {
      // ignored
    }
  }, [postId, togglePostHidden]);

  // Format date
  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr);
    const y = d.getFullYear();
    const m = (d.getMonth() + 1).toString().padStart(2, '0');
    const day = d.getDate().toString().padStart(2, '0');
    const h = d.getHours().toString().padStart(2, '0');
    const min = d.getMinutes().toString().padStart(2, '0');
    return `${y}.${m}.${day} ${h}:${min}`;
  };

  // Loading state
  if (isLoadingPosts && !currentPost) {
    return (
      <div className="flex flex-col h-full bg-dark-bg">
        <div className="flex items-center gap-3 px-4 h-12 border-b border-dark-border bg-dark-bg flex-shrink-0">
          <button
            onClick={() => navigate(`/boards/${boardId}`)}
            className="p-1 hover:bg-dark-bg-tertiary transition-colors"
          >
            <ChevronLeft size={20} className="text-dark-text-secondary" />
          </button>
          <span className="text-sm font-bold text-dark-text">
            {currentBoard?.name || '커뮤니티'}
          </span>
        </div>
        <div className="flex items-center justify-center flex-1">
          <Loader2 size={24} className="animate-spin text-dark-text-tertiary" />
        </div>
      </div>
    );
  }

  if (!currentPost) {
    return (
      <div className="flex flex-col h-full bg-dark-bg">
        <div className="flex items-center gap-3 px-4 h-12 border-b border-dark-border bg-dark-bg flex-shrink-0">
          <button
            onClick={() => navigate(`/boards/${boardId}`)}
            className="p-1 hover:bg-dark-bg-tertiary transition-colors"
          >
            <ChevronLeft size={20} className="text-dark-text-secondary" />
          </button>
          <span className="text-sm font-bold text-dark-text">
            {currentBoard?.name || '커뮤니티'}
          </span>
        </div>
        <div className="flex flex-col items-center justify-center flex-1 text-dark-text-tertiary">
          <p className="text-sm font-medium">게시글을 찾을 수 없습니다</p>
          <button
            onClick={() => navigate(`/boards/${boardId}`)}
            className="mt-4 px-4 py-2 text-xs font-medium bg-dark-bg-tertiary text-dark-text hover:bg-dark-bg-secondary transition-colors"
          >
            목록으로 돌아가기
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-dark-bg">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 h-12 border-b border-dark-border bg-dark-bg flex-shrink-0">
        <button
          onClick={() => navigate(`/boards/${boardId}`)}
          className="p-1 hover:bg-dark-bg-tertiary transition-colors"
        >
          <ChevronLeft size={20} className="text-dark-text-secondary" />
        </button>
        <span className="text-sm font-bold text-dark-text truncate flex-1">
          {currentBoard?.name || '커뮤니티'}
        </span>

        {/* Management button */}
        {(isAdmin || isAuthor) && (
          <button
            onClick={handleManageClick}
            className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-dark-text-secondary hover:bg-dark-bg-tertiary transition-colors"
          >
            <PenLine size={14} />
            편집
          </button>
        )}
      </div>

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto">
          {/* Post content area */}
          <div className="px-5 pt-6 pb-5">
            {/* Badges row */}
            <div className="flex items-center gap-2 mb-3">
              {currentPost.isPinned && (
                <span className="flex items-center gap-1 px-2 py-0.5 bg-yellow-500/10 text-yellow-400 text-[11px] font-semibold">
                  <Pin size={11} />
                  고정
                </span>
              )}
              {currentPost.isHot && (
                <span className="px-2 py-0.5 bg-green-500/10 text-green-400 text-[11px] font-semibold">
                  개념글
                </span>
              )}
              {currentPost.hasPassword && (
                <span className="flex items-center gap-1 px-2 py-0.5 bg-dark-bg-tertiary text-dark-text-tertiary text-[11px] font-semibold">
                  <Lock size={10} />
                  잠금
                </span>
              )}
              {currentPost.isHidden && (
                <span className="flex items-center gap-1 px-2 py-0.5 bg-red-500/10 text-red-400 text-[11px] font-semibold">
                  <EyeOff size={10} />
                  숨김
                </span>
              )}
            </div>

            {/* Title */}
            <h1 className="text-xl font-bold text-dark-text leading-tight mb-3">
              {currentPost.title}
            </h1>

            {/* Author info row */}
            <div className="flex items-center gap-3 text-xs text-dark-text-tertiary mb-5">
              <span className="font-medium text-dark-text-secondary">
                {currentPost.authorName}
                {isAdmin && currentPost.author?.uniqueTag && (
                  <span className="ml-1 text-dark-text-tertiary font-normal">#{currentPost.author.uniqueTag}</span>
                )}
              </span>
              <span>{formatDate(currentPost.createdAt)}</span>
              <span className="flex items-center gap-1">
                <Eye size={12} />
                {currentPost.viewCount}
              </span>
              <span className="flex items-center gap-1">
                <ThumbsUp size={12} />
                {currentPost.voteCount}
              </span>
            </div>

            {/* Content */}
            <div
              className="prose prose-invert max-w-none text-dark-text leading-[1.8] text-[15px] [&_a]:text-blue-400 [&_a]:underline [&_p]:mb-4 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:mb-1.5 [&_h1]:text-xl [&_h1]:font-bold [&_h1]:mb-3 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:mb-2.5 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:mb-2 [&_img]:max-w-full [&_img]:my-2 [&_blockquote]:border-l-2 [&_blockquote]:border-dark-text-tertiary [&_blockquote]:pl-4 [&_blockquote]:text-dark-text-secondary [&_code]:bg-dark-bg-tertiary [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-sm [&_code]:font-mono"
              dangerouslySetInnerHTML={{ __html: currentPost.content }}
            />
          </div>

          {/* Separator */}
          <div className="border-b border-dark-border" />

          {/* Voting section */}
          <div className="flex items-center justify-center py-4">
            <button
              onClick={handleVote}
              disabled={isVoting}
              className={`flex items-center gap-2 px-4 py-2 transition-all ${
                hasVoted
                  ? 'bg-blue-500/10 text-blue-400 border border-blue-500/30'
                  : 'bg-dark-bg-secondary text-dark-text-secondary border border-dark-border hover:bg-dark-bg-tertiary hover:text-dark-text'
              }`}
            >
              {isVoting ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <ThumbsUp size={16} />
              )}
              <span className="text-sm font-bold tabular-nums">{currentPost.voteCount}</span>
              <span className="text-xs font-medium opacity-70">추천</span>
            </button>
          </div>

          {/* Separator */}
          <div className="border-b border-dark-border" />

          {/* Ad Banner */}
          {adData && (
            <div className="mx-5 my-4">
              <a
                href={adData.linkUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => trackAdClick(adData.id).catch(() => {})}
                className="block border border-dark-border hover:border-dark-text-tertiary transition-colors overflow-hidden"
              >
                <img
                  src={adData.imageUrl}
                  alt={adData.title || '광고'}
                  className="w-full h-auto object-cover"
                  style={{ maxHeight: '120px' }}
                />
                {adData.title && (
                  <div className="px-3 py-1.5 bg-dark-bg-secondary text-[11px] text-dark-text-tertiary">
                    AD · {adData.title}
                  </div>
                )}
              </a>
            </div>
          )}

          {/* Comments section */}
          <div className="px-5 pt-5 pb-4">
            <div className="flex items-center gap-2 mb-4">
              <MessageSquare size={16} className="text-dark-text-secondary" />
              <h2 className="text-sm font-bold text-dark-text">
                댓글 {currentPost.commentCount}
              </h2>
            </div>

            {/* Comment list */}
            {isLoadingComments ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 size={20} className="animate-spin text-dark-text-tertiary" />
              </div>
            ) : comments.length === 0 ? (
              <div className="flex flex-col items-center py-8 text-dark-text-tertiary">
                <MessageSquare size={32} className="mb-2 opacity-15" />
                <p className="text-xs">댓글이 없습니다</p>
              </div>
            ) : (
              <div className="space-y-0">
                {comments.map((comment: BoardComment) => (
                  <div
                    key={comment.id}
                    className="py-3 border-b border-dark-border last:border-b-0"
                  >
                    {comment.deletedAt ? (
                      <p className="text-xs text-dark-text-tertiary italic">
                        [삭제된 댓글입니다]
                      </p>
                    ) : (
                      <>
                        <div className="flex items-center justify-between mb-1.5">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-dark-text-secondary">
                              {comment.authorName}
                            </span>
                            <span className="text-[11px] text-dark-text-tertiary">
                              {formatDate(comment.createdAt)}
                            </span>
                          </div>
                          {/* Delete button: own comment or admin */}
                          {(user?.id === comment.authorId || isAdmin) && (
                            <button
                              onClick={() => handleDeleteComment(comment.id)}
                              disabled={deletingCommentId === comment.id}
                              className="p-1 text-dark-text-tertiary hover:text-red-400 transition-colors"
                              title="댓글 삭제"
                            >
                              {deletingCommentId === comment.id ? (
                                <Loader2 size={12} className="animate-spin" />
                              ) : (
                                <Trash2 size={12} />
                              )}
                            </button>
                          )}
                        </div>
                        <p className="text-sm text-dark-text leading-relaxed whitespace-pre-wrap">
                          {comment.content}
                        </p>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Comment pagination */}
            {commentTotalPages > 1 && (
              <div className="flex items-center justify-center gap-1 mt-4">
                <button
                  onClick={() => handleCommentPageChange(Math.max(1, currentCommentPage - 1))}
                  disabled={currentCommentPage <= 1}
                  className="p-1 hover:bg-dark-bg-tertiary disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft size={14} className="text-dark-text-secondary" />
                </button>
                {commentPages.map((page, idx) => {
                  if (page === 'ellipsis') {
                    return (
                      <span
                        key={`ellipsis-${idx}`}
                        className="w-7 h-7 flex items-center justify-center text-[11px] text-dark-text-tertiary"
                      >
                        ...
                      </span>
                    );
                  }
                  return (
                    <button
                      key={page}
                      onClick={() => handleCommentPageChange(page as number)}
                      className={`min-w-[28px] h-7 text-[11px] font-semibold transition-all ${
                        currentCommentPage === page
                          ? 'bg-dark-text text-dark-bg'
                          : 'text-dark-text-secondary hover:bg-dark-bg-tertiary'
                      }`}
                    >
                      {page}
                    </button>
                  );
                })}
                <button
                  onClick={() =>
                    handleCommentPageChange(Math.min(commentTotalPages, currentCommentPage + 1))
                  }
                  disabled={currentCommentPage >= commentTotalPages}
                  className="p-1 hover:bg-dark-bg-tertiary disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronRight size={14} className="text-dark-text-secondary" />
                </button>
              </div>
            )}
          </div>

          {/* Comment input */}
          <div className="sticky bottom-0 px-5 py-3 border-t border-dark-border bg-dark-bg">
            <div className="flex gap-2">
              <textarea
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleAddComment();
                  }
                }}
                placeholder="댓글을 입력하세요..."
                rows={1}
                className="flex-1 px-3 py-2 bg-dark-bg-secondary border border-dark-border text-dark-text text-sm placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text-tertiary resize-none transition-colors"
              />
              <button
                onClick={handleAddComment}
                disabled={!commentText.trim() || isSendingComment}
                className="px-3 py-2 bg-dark-text text-dark-bg hover:opacity-90 disabled:opacity-30 disabled:cursor-not-allowed transition-opacity flex-shrink-0"
              >
                {isSendingComment ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Send size={16} />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Management panel (slide in from bottom) */}
      {showManagement && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50">
          <div className="w-full max-w-3xl bg-dark-bg-secondary border-t border-dark-border anim-slide-up">
            <div className="flex items-center justify-between px-5 py-3 border-b border-dark-border">
              <h3 className="text-sm font-bold text-dark-text">게시글 편집</h3>
              <button
                onClick={() => setShowManagement(false)}
                className="p-1 hover:bg-dark-bg-tertiary transition-colors"
              >
                <X size={16} className="text-dark-text-tertiary" />
              </button>
            </div>
            <div className="p-4 space-y-2">
              {/* Edit (author only) */}
              {(isAuthor || isAdmin) && (
                <button
                  onClick={() => {
                    setShowManagement(false);
                    navigate(`/boards/${boardId}/write?edit=${postId}`);
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3 text-sm text-dark-text hover:bg-dark-bg-tertiary transition-colors text-left"
                >
                  <PenLine size={16} className="text-dark-text-tertiary" />
                  수정
                </button>
              )}

              {/* Pin toggle (admin only) */}
              {isAdmin && (
                <button
                  onClick={() => {
                    handleTogglePin();
                    setShowManagement(false);
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3 text-sm text-dark-text hover:bg-dark-bg-tertiary transition-colors text-left"
                >
                  <Pin size={16} className="text-dark-text-tertiary" />
                  {currentPost.isPinned ? '고정 해제' : '고정'}
                </button>
              )}

              {/* Hide toggle (author or admin) */}
              {(isAdmin || isAuthor) && (
                <button
                  onClick={() => {
                    handleToggleHidden();
                    setShowManagement(false);
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3 text-sm text-dark-text hover:bg-dark-bg-tertiary transition-colors text-left"
                >
                  <EyeOff size={16} className="text-dark-text-tertiary" />
                  {currentPost.isHidden ? '숨김 해제' : '숨기기'}
                </button>
              )}

              {/* Delete (author or admin) */}
              {(isAdmin || isAuthor) && (
                <button
                  onClick={() => {
                    setShowManagement(false);
                    setShowDeleteConfirm(true);
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3 text-sm text-red-400 hover:bg-red-500/5 transition-colors text-left"
                >
                  <Trash2 size={16} />
                  삭제
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Password verification modal */}
      {showPasswordModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowPasswordModal(false);
              setPasswordInput('');
              setPasswordError('');
            }
          }}
        >
          <div className="w-full max-w-sm mx-4 bg-dark-bg-secondary border border-dark-border rounded-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-dark-border">
              <h3 className="text-sm font-bold text-dark-text">비밀번호 확인</h3>
              <button
                onClick={() => {
                  setShowPasswordModal(false);
                  setPasswordInput('');
                  setPasswordError('');
                }}
                className="p-1 hover:bg-dark-bg-tertiary transition-colors rounded-lg"
              >
                <X size={16} className="text-dark-text-tertiary" />
              </button>
            </div>
            <div className="p-5">
              <p className="text-xs text-dark-text-tertiary mb-3">
                글 관리를 위해 비밀번호를 입력하세요
              </p>
              <input
                type="password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleVerifyPassword();
                }}
                placeholder="비밀번호"
                className="w-full px-3 py-2 bg-dark-bg border border-dark-border text-dark-text text-sm placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text-tertiary transition-colors mb-2"
                autoFocus
              />
              {passwordError && (
                <p className="text-xs text-red-400 mb-2">{passwordError}</p>
              )}
              <button
                onClick={handleVerifyPassword}
                disabled={!passwordInput || isVerifyingPassword}
                className="w-full py-2.5 bg-dark-text text-dark-bg text-sm font-semibold hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity flex items-center justify-center gap-2 mt-2"
              >
                {isVerifyingPassword && <Loader2 size={14} className="animate-spin" />}
                확인
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete confirmation modal */}
      {showDeleteConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowDeleteConfirm(false);
          }}
        >
          <div className="w-full max-w-sm mx-4 bg-dark-bg-secondary border border-dark-border rounded-2xl overflow-hidden">
            <div className="p-5 text-center">
              <Trash2 size={32} className="mx-auto mb-3 text-red-400" />
              <h3 className="text-sm font-bold text-dark-text mb-1">게시글 삭제</h3>
              <p className="text-xs text-dark-text-tertiary mb-5">
                정말 이 게시글을 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => setShowDeleteConfirm(false)}
                  className="flex-1 py-2.5 bg-dark-bg-tertiary text-dark-text text-sm font-medium hover:bg-dark-bg transition-colors"
                >
                  취소
                </button>
                <button
                  onClick={handleDeletePost}
                  disabled={isDeleting}
                  className="flex-1 py-2.5 bg-red-500 text-white text-sm font-semibold hover:bg-red-600 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
                >
                  {isDeleting && <Loader2 size={14} className="animate-spin" />}
                  삭제
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
