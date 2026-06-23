import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Hash, MessageCircle, Send, Trash2, Heart, MoreVertical, Eye, Flag, X, Users, Lock, Award } from 'lucide-react';
import { useAuthStore } from '@anon-chat/shared';
import CountryFlag from '../components/CountryFlag';
import type { Profile, NicknameHistoryItem, ProfileComment, ProfileLikeInfo, Friendship } from '@anon-chat/shared';
import {
  getProfile,
  getNicknameHistory,
  getProfileComments,
  addProfileComment,
  deleteProfileComment,
  toggleProfileLike,
  getProfileLikes,
  createReport,
  getUserFriends,
} from '@anon-chat/shared';

export default function UserProfilePage() {
  const { userId } = useParams<{ userId: string }>();
  const [searchParams] = useSearchParams();
  const profileType = searchParams.get('profileType') || undefined;
  const isAnonymous = profileType === 'anonymous';
  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.user);

  const [profile, setProfile] = useState<Profile | null>(null);
  const [history, setHistory] = useState<NicknameHistoryItem[]>([]);
  const [comments, setComments] = useState<ProfileComment[]>([]);
  const [allComments, setAllComments] = useState<ProfileComment[]>([]);
  const [commentsHasMore, setCommentsHasMore] = useState(false);
  const [commentsCursor, setCommentsCursor] = useState<string | null>(null);
  const [commentPage, setCommentPage] = useState(0);
  const COMMENTS_PER_PAGE = 6;
  const [showHistory, setShowHistory] = useState(false);
  const [newComment, setNewComment] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [likeInfo, setLikeInfo] = useState<ProfileLikeInfo>({ count: 0, liked: false });
  const [isLiking, setIsLiking] = useState(false);
  const [commentDropdown, setCommentDropdown] = useState<string | null>(null);
  const commentDropdownRef = useRef<HTMLDivElement>(null);
  const [friends, setFriends] = useState<Friendship[]>([]);
  const [friendsLoading, setFriendsLoading] = useState(false);

  // Report modal
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);

  const handleReportProfile = async () => {
    if (!userId || !reportReason.trim()) return;
    setReportSubmitting(true);
    try {
      await createReport('profile', userId, reportReason.trim());
      setShowReportModal(false);
      setReportReason('');
      alert('신고가 접수되었습니다');
    } catch {
      alert('신고에 실패했습니다');
    } finally {
      setReportSubmitting(false);
    }
  };

  useEffect(() => {
    if (!userId) return;

    setIsLoading(true);
    Promise.all([
      getProfile(userId, profileType).then((r) => {
        setProfile(r.data);
        // Fetch friends if privacy allows
        if (r.data.privacy?.canViewFriends) {
          setFriendsLoading(true);
          getUserFriends(userId)
            .then((fr) => setFriends(fr.data))
            .catch(() => {})
            .finally(() => setFriendsLoading(false));
        }
      }),
      getNicknameHistory(userId).then((r) => setHistory(r.data)),
      getProfileComments(userId, undefined, profileType).then((r) => {
        setAllComments(r.data);
        setComments(r.data);
        setCommentsHasMore(r.meta.hasMore);
        setCommentsCursor(r.meta.cursor);
        setCommentPage(0);
      }),
      getProfileLikes(userId, profileType).then((r) => setLikeInfo(r.data)),
    ])
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, [userId, profileType]);

  const handleLoadMore = async () => {
    if (!userId || !commentsCursor) return;
    try {
      const r = await getProfileComments(userId, commentsCursor, profileType);
      setAllComments((prev) => [...prev, ...r.data]);
      setComments((prev) => [...prev, ...r.data]);
      setCommentsHasMore(r.meta.hasMore);
      setCommentsCursor(r.meta.cursor);
    } catch {}
  };

  // Load all remaining comments for pagination
  useEffect(() => {
    if (commentsHasMore && commentsCursor && userId) {
      handleLoadMore();
    }
  }, [commentsHasMore, commentsCursor]);

  const totalCommentPages = Math.ceil(allComments.length / COMMENTS_PER_PAGE);
  const paginatedComments = allComments.slice(
    commentPage * COMMENTS_PER_PAGE,
    (commentPage + 1) * COMMENTS_PER_PAGE
  );

  const handleAddComment = async () => {
    if (!userId || !newComment.trim()) return;
    setIsSending(true);
    try {
      const r = await addProfileComment(userId, newComment.trim());
      setAllComments((prev) => [r.data, ...prev]);
      setCommentPage(0);
      setNewComment('');
    } catch {}
    setIsSending(false);
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      await deleteProfileComment(commentId);
      setAllComments((prev) => prev.filter((c) => c.id !== commentId));
    } catch {}
  };

  const handleToggleLike = async () => {
    if (!userId || isLiking) return;
    setIsLiking(true);
    try {
      const r = await toggleProfileLike(userId, profileType);
      setLikeInfo((prev) => ({
        count: r.data.liked ? prev.count + 1 : prev.count - 1,
        liked: r.data.liked,
      }));
    } catch {}
    setIsLiking(false);
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (commentDropdownRef.current && !commentDropdownRef.current.contains(e.target as Node)) {
        setCommentDropdown(null);
      }
    };
    if (commentDropdown) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [commentDropdown]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="w-8 h-8 border-2 border-dark-text border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-2">
        <p className="text-sm text-dark-text-tertiary">유저를 찾을 수 없습니다</p>
        <button onClick={() => navigate(-1)} className="text-xs text-blue-400 hover:underline">
          돌아가기
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center gap-3 p-4 border-b border-dark-border">
        <button onClick={() => navigate(-1)} className="text-dark-text-secondary hover:text-dark-text transition-colors">
          <ArrowLeft size={20} />
        </button>
        <h2 className="text-lg font-semibold flex-1">{isAnonymous ? '익명 프로필' : '프로필'}</h2>
        {userId !== currentUser?.id && (
          <button
            onClick={() => setShowReportModal(true)}
            className="p-2 text-dark-text-tertiary hover:text-orange-400 hover:bg-orange-500/10 transition-colors"
            title="프로필 신고"
          >
            <Flag size={18} />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto">
        {/* Banner - Steam-style */}
        <div className="h-36 bg-dark-bg-tertiary relative overflow-hidden">
          {profile.bannerUrl ? (
            <>
              <img
                src={profile.bannerUrl}
                alt=""
                aria-hidden="true"
                className="absolute inset-0 w-full h-full object-cover"
                style={{
                  filter: 'blur(30px) brightness(0.5)',
                  transform: 'scale(1.2)',
                  opacity: 0.9,
                }}
              />
              <div className="relative h-full mx-auto" style={{ maxWidth: '500px' }}>
                <img src={profile.bannerUrl} alt="Banner" className="w-full h-full object-cover" />
              </div>
            </>
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-slate-800 via-indigo-900/30 to-slate-900" />
          )}
          {/* Gradient overlays */}
          <div className="absolute bottom-0 left-0 right-0 h-20 bg-gradient-to-t from-dark-bg to-transparent" />
          <div className="absolute top-0 left-0 right-0 h-10 bg-gradient-to-b from-black/20 to-transparent" />
        </div>

        <div className="px-4 -mt-14 relative z-10">
          {/* Steam-style profile header card */}
          <div className="flex items-end gap-4 mb-4">
            {/* Avatar - Square (no rounded corners) */}
            <div className="w-20 h-20 bg-dark-bg-tertiary border-2 border-dark-border shadow-lg flex items-center justify-center overflow-hidden flex-shrink-0">
              {profile.avatarUrl ? (
                <img src={profile.avatarUrl} alt={profile.nickname} className="w-20 h-20 object-cover" />
              ) : (
                <span className="text-2xl font-bold text-dark-text-secondary">{profile.nickname[0]}</span>
              )}
            </div>
            <div className="flex-1 min-w-0 pb-1">
              <h3 className="text-lg font-bold truncate">{profile.nickname}</h3>
            </div>
          </div>

          {/* Info bar */}
          <div className="flex items-center gap-2 mb-3 flex-wrap">
            {isAnonymous ? (
              <span className="text-[10px] text-dark-text-tertiary bg-dark-bg-tertiary px-1.5 py-0.5">익명 프로필</span>
            ) : (
              <span className="flex items-center gap-1 text-xs text-dark-text-tertiary">
                <Hash size={11} />
                {profile.uniqueTag}
              </span>
            )}
            {!isAnonymous && profile.country && (
              <CountryFlag code={profile.country} size={14} title={profile.country} />
            )}
            {profile.statusText && (
              <span className="flex items-center gap-1 text-xs text-dark-text-secondary">
                <MessageCircle size={11} />
                {profile.statusText}
              </span>
            )}
          </div>

          {/* Stats - Level badge style, no join date */}
          <div className="flex items-center gap-4 mb-4 text-xs text-dark-text-tertiary">
            <span className="flex items-center gap-1 px-2 py-0.5 bg-dark-bg-tertiary border border-dark-border text-dark-text-secondary">
              <Award size={11} className="text-yellow-400" />
              <span className="font-bold">Lv.{profile.level}</span>
            </span>
          </div>

          {/* Like Button */}
          <div className="flex items-center gap-3 mb-4">
            <button
              onClick={handleToggleLike}
              disabled={isLiking || userId === currentUser?.id}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-all ${
                likeInfo.liked
                  ? 'bg-red-500/20 text-red-400'
                  : 'text-dark-text-secondary hover:text-red-400'
              } disabled:opacity-40 disabled:cursor-not-allowed`}
              style={{ background: likeInfo.liked ? undefined : 'linear-gradient(135deg, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0.01) 100%)' }}
            >
              <Heart size={14} className={likeInfo.liked ? 'fill-current' : ''} />
              좋아요
            </button>
            <span className="text-xs text-dark-text-tertiary">
              <span className="font-semibold text-dark-text-secondary">{likeInfo.count}</span>명이 좋아합니다
            </span>
          </div>

          {/* Bio */}
          {profile.privacy?.canViewProfile !== false && profile.bio && (
            <div className="p-3 mb-4" style={{ background: 'linear-gradient(to bottom, rgba(255,255,255,0.03) 0%, transparent 100%)' }}>
              <p className="text-xs text-dark-text-secondary whitespace-pre-wrap leading-relaxed">{profile.bio}</p>
            </div>
          )}

          {/* Friends List - Steam-style */}
          <div className="mb-4">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-medium text-dark-text-tertiary flex items-center gap-1.5">
                <Users size={12} />
                친구
                {profile.privacy?.canViewFriends && friends.length > 0 && (
                  <span className="text-dark-text-tertiary">({friends.length})</span>
                )}
              </h4>
            </div>
            {profile.privacy?.canViewFriends === false ? (
              <div className="flex items-center gap-2 p-3 bg-dark-bg-tertiary text-xs text-dark-text-tertiary">
                <Lock size={12} />
                비공개 설정으로 친구 목록을 볼 수 없습니다
              </div>
            ) : friendsLoading ? (
              <div className="flex justify-center py-4">
                <div className="w-5 h-5 border-2 border-white/20 border-t-white rounded-full animate-spin" />
              </div>
            ) : friends.length === 0 ? (
              <p className="text-xs text-dark-text-tertiary text-center py-3">친구가 없습니다</p>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {friends.slice(0, 8).map((f) => {
                  const friend = f.requesterId === userId ? f.addressee : f.requester;
                  if (!friend) return null;
                  return (
                    <div
                      key={f.id}
                      onClick={() => navigate(`/user/${friend.id}`)}
                      className="flex items-center gap-2.5 p-2.5 bg-dark-bg-tertiary hover:bg-dark-bg-elevated/80 cursor-pointer transition-all group"
                    >
                      <div className="w-10 h-10 bg-dark-bg-elevated flex items-center justify-center overflow-hidden flex-shrink-0 ring-1 ring-white/5 group-hover:ring-white/20 transition-all">
                        {friend.avatarUrl ? (
                          <img src={friend.avatarUrl} alt="" className="w-10 h-10 object-cover" />
                        ) : (
                          <span className="text-sm font-bold text-dark-text-tertiary">{friend.nickname[0]}</span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1">
                          <span className="text-xs font-medium truncate">{friend.nickname}</span>
                          {friend.country && (
                            <CountryFlag code={friend.country} size={14} className="flex-shrink-0" />
                          )}
                        </div>
                        {friend.statusText && (
                          <span className="text-[10px] text-dark-text-tertiary truncate block mt-0.5">{friend.statusText}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {friends.length > 8 && (
              <button
                onClick={() => navigate(`/friends`)}
                className="w-full mt-2 py-2 text-[11px] text-dark-text-tertiary hover:text-dark-text-secondary transition-colors text-center bg-dark-bg-tertiary hover:bg-dark-bg-elevated/50"
              >
                모든 친구 보기 ({friends.length})
              </button>
            )}
          </div>

          {/* Nickname History removed - now accessible from chat room member menu */}

          {/* Profile Comments - gradient section background */}
          <div className="mb-6 p-3" style={{ background: 'linear-gradient(to bottom, rgba(255,255,255,0.03) 0%, transparent 100%)' }}>
            <h4 className="text-xs font-semibold text-dark-text-secondary mb-3 uppercase tracking-wider flex items-center gap-1.5">
              <MessageCircle size={12} />
              댓글
              {allComments.length > 0 && <span className="text-dark-text-tertiary font-normal normal-case">({allComments.length})</span>}
            </h4>

            {profile.privacy?.canViewComments === false ? (
              <div className="flex items-center gap-2 p-3 bg-dark-bg-tertiary text-xs text-dark-text-tertiary">
                <Lock size={12} />
                댓글이 비공개로 설정되어 있습니다
              </div>
            ) : (
            <>
            {/* Add Comment */}
            <div className="flex gap-2 mb-3">
              <input
                type="text"
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                placeholder="댓글을 작성하세요..."
                maxLength={500}
                className="flex-1 px-3 py-2 bg-dark-bg-tertiary border border-dark-border text-xs text-dark-text placeholder-gray-600 focus:outline-none focus:border-gray-500"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleAddComment();
                  }
                }}
              />
              <button
                onClick={handleAddComment}
                disabled={isSending || !newComment.trim()}
                className="px-3 py-2 bg-dark-text text-dark-bg text-xs font-medium disabled:opacity-30"
              >
                <Send size={14} />
              </button>
            </div>

            {/* Comments List */}
            <div className="space-y-2">
              {allComments.length === 0 ? (
                <p className="text-xs text-dark-text-tertiary text-center py-4">아직 댓글이 없습니다</p>
              ) : (
                paginatedComments.map((c) => {
                  const displayName = c.authorNickname || c.author.nickname;
                  const isAnonymous = c.authorProfileType === 'anonymous';
                  return (
                    <div key={c.id} className="p-3" style={{ background: 'linear-gradient(135deg, rgba(255,255,255,0.025) 0%, rgba(255,255,255,0.005) 100%)' }}>
                      <div className="flex items-start gap-3">
                        {/* Avatar - Square */}
                        {!isAnonymous && c.authorId !== userId ? (
                          <div
                            className="w-9 h-9 bg-dark-bg-elevated flex items-center justify-center overflow-hidden flex-shrink-0 cursor-pointer hover:opacity-80 transition-opacity"
                            onClick={() => navigate(`/user/${c.authorId}`)}
                          >
                            {c.author.avatarUrl ? (
                              <img src={c.author.avatarUrl} alt={displayName} className="w-9 h-9 object-cover" />
                            ) : (
                              <span className="text-sm font-bold text-dark-text-tertiary">{displayName[0]}</span>
                            )}
                          </div>
                        ) : (
                          <div className="w-9 h-9 bg-dark-bg-elevated flex items-center justify-center overflow-hidden flex-shrink-0">
                            {!isAnonymous && c.author.avatarUrl ? (
                              <img src={c.author.avatarUrl} alt={displayName} className="w-9 h-9 object-cover" />
                            ) : (
                              <span className="text-sm font-bold text-dark-text-tertiary">{displayName[0]}</span>
                            )}
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between mb-0.5">
                        <div className="flex items-center gap-2">
                          {!isAnonymous && c.authorId !== userId ? (
                            <span
                              className="text-xs font-medium hover:underline cursor-pointer"
                              onClick={() => navigate(`/user/${c.authorId}`)}
                            >{displayName}</span>
                          ) : (
                            <span className="text-xs font-medium">{displayName}</span>
                          )}
                          {isAnonymous && (
                            <span className="text-[9px] text-dark-text-tertiary bg-dark-bg-elevated px-1 py-0.5">익명</span>
                          )}
                          <span className="text-[10px] text-dark-text-tertiary">
                            {new Date(c.createdAt).toLocaleDateString('ko-KR')}
                          </span>
                        </div>
                        <div className="relative" ref={commentDropdown === c.id ? commentDropdownRef : undefined}>
                          <button
                            onClick={() => setCommentDropdown(commentDropdown === c.id ? null : c.id)}
                            className="text-dark-text-tertiary hover:text-dark-text transition-colors p-0.5"
                          >
                            <MoreVertical size={14} />
                          </button>
                          {commentDropdown === c.id && (
                            <div className="absolute right-0 top-6 w-36 bg-dark-bg-elevated border border-dark-border shadow-xl overflow-hidden z-10">
                              {!isAnonymous && (
                                <button
                                  onClick={() => { navigate(`/user/${c.authorId}`); setCommentDropdown(null); }}
                                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-dark-text-secondary hover:bg-dark-bg-tertiary transition-colors"
                                >
                                  <Eye size={12} /> 프로필 보기
                                </button>
                              )}
                              {(c.authorId === currentUser?.id || userId === currentUser?.id) && (
                                <button
                                  onClick={() => { handleDeleteComment(c.id); setCommentDropdown(null); }}
                                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-red-400 hover:bg-dark-bg-tertiary transition-colors"
                                >
                                  <Trash2 size={12} /> 삭제
                                </button>
                              )}
                              {c.authorId !== currentUser?.id && (
                                <button
                                  onClick={async () => {
                                    const reason = prompt('신고 사유를 입력하세요');
                                    if (!reason) return;
                                    try { await createReport('user', c.authorId, reason); alert('신고되었습니다'); } catch { alert('신고에 실패했습니다'); }
                                    setCommentDropdown(null);
                                  }}
                                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-orange-400 hover:bg-dark-bg-tertiary transition-colors"
                                >
                                  <Flag size={12} /> 신고
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-dark-text-secondary mt-1">{c.content}</p>
                      </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Page Navigation */}
            {totalCommentPages > 1 && (
              <div className="flex items-center justify-center gap-1 mt-3">
                {Array.from({ length: totalCommentPages }, (_, i) => (
                  <button
                    key={i}
                    onClick={() => setCommentPage(i)}
                    className={`w-7 h-7 text-xs font-medium transition-colors ${
                      commentPage === i
                        ? 'bg-dark-text text-dark-bg'
                        : 'bg-dark-bg-tertiary text-dark-text-tertiary hover:text-dark-text-secondary'
                    }`}
                  >
                    {i + 1}
                  </button>
                ))}
              </div>
            )}
            </>
            )}
          </div>
        </div>
      </div>

      {/* Profile Report Modal */}
      {showReportModal && (
        <>
          <div className="fixed inset-0 bg-black/60 z-50" onClick={() => setShowReportModal(false)} />
          <div className="fixed inset-0 flex items-center justify-center z-50 p-4 pointer-events-none">
            <div
              className="w-full max-w-sm bg-dark-bg-elevated border border-dark-border rounded-2xl shadow-2xl pointer-events-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-4 py-3 border-b border-dark-border">
                <div className="flex items-center gap-2">
                  <Flag size={16} className="text-orange-400" />
                  <h3 className="text-sm font-semibold">프로필 신고</h3>
                </div>
                <button
                  onClick={() => { setShowReportModal(false); setReportReason(''); }}
                  className="p-1 hover:bg-dark-bg-tertiary transition-colors"
                >
                  <X size={16} className="text-dark-text-tertiary" />
                </button>
              </div>
              <div className="p-4 space-y-3">
                <p className="text-xs text-dark-text-tertiary">
                  이 프로필을 신고하는 사유를 입력해주세요.
                </p>
                <textarea
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  placeholder="신고 사유를 입력하세요..."
                  maxLength={500}
                  rows={4}
                  className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text/30 resize-none"
                />
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-dark-text-tertiary">{reportReason.length}/500</span>
                  <button
                    onClick={handleReportProfile}
                    disabled={!reportReason.trim() || reportSubmitting}
                    className="px-4 py-2 text-xs font-medium bg-orange-500 text-white hover:bg-orange-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
                  >
                    {reportSubmitting ? (
                      <div className="w-3 h-3 border border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <Flag size={12} />
                    )}
                    신고하기
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
