import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Edit3, Camera, Hash, Send,
  Trash2, Heart, MoreVertical, Eye, Flag, Globe, Award,
  X, ArrowLeft, Copy, Check, Maximize2, Minimize2 as ShrinkIcon,
} from 'lucide-react';
import CountryFlag from '../components/CountryFlag';
import ProfileCustomEditor from '../components/ProfileCustomEditor';
import {
  useAuthStore,
  useUserStore,
  getPresignedUrl,
  getProfile,
  getNicknameHistory,
  getProfileComments,
  addProfileComment,
  deleteProfileComment,
  toggleProfileLike,
  getProfileLikes,
  createReport,
  getMyRooms,
  countryCodeToFlag,
} from '@anon-chat/shared';
import type {
  UserState,
  Profile,
  NicknameHistoryItem,
  ProfileComment,
  ProfileLikeInfo,
  Room,
} from '@anon-chat/shared';

const COUNTRIES = [
  { code: 'KR', name: '대한민국' }, { code: 'US', name: '미국' }, { code: 'JP', name: '일본' },
  { code: 'CN', name: '중국' }, { code: 'GB', name: '영국' }, { code: 'DE', name: '독일' },
  { code: 'FR', name: '프랑스' }, { code: 'CA', name: '캐나다' }, { code: 'AU', name: '호주' },
  { code: 'BR', name: '브라질' }, { code: 'IN', name: '인도' }, { code: 'RU', name: '러시아' },
  { code: 'MX', name: '멕시코' }, { code: 'ES', name: '스페인' }, { code: 'IT', name: '이탈리아' },
  { code: 'TH', name: '태국' }, { code: 'VN', name: '베트남' }, { code: 'PH', name: '필리핀' },
  { code: 'ID', name: '인도네시아' }, { code: 'MY', name: '말레이시아' }, { code: 'SG', name: '싱가포르' },
  { code: 'TW', name: '대만' }, { code: 'HK', name: '홍콩' }, { code: 'NZ', name: '뉴질랜드' },
  { code: 'SE', name: '스웨덴' }, { code: 'NO', name: '노르웨이' }, { code: 'FI', name: '핀란드' },
  { code: 'DK', name: '덴마크' }, { code: 'NL', name: '네덜란드' }, { code: 'CH', name: '스위스' },
  { code: 'AT', name: '오스트리아' }, { code: 'PL', name: '폴란드' }, { code: 'TR', name: '터키' },
  { code: 'SA', name: '사우디아라비아' }, { code: 'AE', name: '아랍에미리트' }, { code: 'EG', name: '이집트' },
  { code: 'ZA', name: '남아프리카' }, { code: 'AR', name: '아르헨티나' }, { code: 'CL', name: '칠레' },
  { code: 'CO', name: '콜롬비아' }, { code: 'PE', name: '페루' },
];

function countryName(code: string): string {
  return COUNTRIES.find((c) => c.code === code)?.name || code;
}

export default function ProfilePage() {
  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.user);
  const fetchUserProfile = useUserStore((s: UserState) => s.fetchProfile);
  const updateUserProfile = useUserStore((s: UserState) => s.updateProfile);
  const storeProfile = useUserStore((s: UserState) => s.profile);
  const isUpdating = useUserStore((s: UserState) => s.isLoading);

  // Sub-toggle within the profile tab: main vs anonymous
  const [profileMode, setProfileMode] = useState<'main' | 'anonymous'>('main');
  // Alias for backward compatibility with existing code
  const profileTab = profileMode;

  // Profile data (loaded via profile service, same as UserProfilePage)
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
  const [commentDropdown, setCommentDropdown] = useState<string | null>(null);
  const commentDropdownRef = useRef<HTMLDivElement>(null);

  // Edit states
  const [isEditingNickname, setIsEditingNickname] = useState(false);
  const [nicknameInput, setNicknameInput] = useState('');
  const [isEditingBio, setIsEditingBio] = useState(false);
  const [bioInput, setBioInput] = useState('');
  const [isEditingStatus, setIsEditingStatus] = useState(false);
  const [statusInput, setStatusInput] = useState('');
  const [isEditingCountry, setIsEditingCountry] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isUploadingBanner, setIsUploadingBanner] = useState(false);
  const [tagCopied, setTagCopied] = useState(false);

  // My rooms (community)
  const [myRooms, setMyRooms] = useState<Room[]>([]);

  // Bio expand/collapse for long bios
  const [bioExpanded, setBioExpanded] = useState(false);
  const BIO_PREVIEW_LENGTH = 150;

  // Section order for customizable layout (managed in settings page)
  type SectionId = 'stats' | 'communities' | 'comments';
  const [sectionOrder] = useState<SectionId[]>(() => {
    try {
      const saved = localStorage.getItem('anonchat_profile_section_order');
      if (saved) {
        const parsed = JSON.parse(saved);
        // Support new format from settings: [{id, visible}] or old format: string[]
        if (Array.isArray(parsed) && parsed.length > 0) {
          if (typeof parsed[0] === 'string') return parsed;
          return parsed.filter((s: any) => s.visible).map((s: any) => s.id);
        }
      }
    } catch {}
    return ['stats', 'communities', 'comments'];
  });

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);

  const userId = currentUser?.id;
  const isAnon = profileMode === 'anonymous';

  // Derive display values based on tab
  const displayNickname = isAnon ? (currentUser?.anonNickname || '') : (profile?.nickname || '');
  const displayAvatar = isAnon ? (currentUser?.anonAvatarUrl || null) : (profile?.avatarUrl || null);
  const displayBanner = isAnon ? (currentUser?.anonBannerUrl || null) : (profile?.bannerUrl || null);
  const displayBio = isAnon ? (currentUser?.anonBio || '') : (profile?.bio || '');
  const displayStatus = isAnon ? (currentUser?.anonStatusText || '') : (profile?.statusText || '');

  // Load profile data
  useEffect(() => {
    if (!userId) return;

    setIsLoading(true);
    Promise.all([
      getProfile(userId).then((r) => setProfile(r.data)),
      getNicknameHistory(userId).then((r) => setHistory(r.data)),
      getProfileComments(userId, undefined, 'main').then((r) => {
        setComments(r.data);
        setAllComments(r.data);
        setCommentsHasMore(r.meta.hasMore);
        setCommentsCursor(r.meta.cursor);
        setCommentPage(0);
      }),
      getProfileLikes(userId, 'main').then((r) => setLikeInfo(r.data)),
      getMyRooms().then((r) => setMyRooms(r.data)).catch(() => {}),
    ])
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, [userId]);

  // Reload comments/likes when profile mode changes
  useEffect(() => {
    if (!userId) return;
    getProfileComments(userId, undefined, profileMode).then((r) => {
      setComments(r.data);
      setAllComments(r.data);
      setCommentsHasMore(r.meta.hasMore);
      setCommentsCursor(r.meta.cursor);
      setCommentPage(0);
    }).catch(() => {});
    getProfileLikes(userId, profileMode).then((r) => setLikeInfo(r.data)).catch(() => {});
  }, [userId, profileMode]);

  // Init edit fields from display data when profile mode or data changes
  useEffect(() => {
    setNicknameInput(displayNickname);
    setBioInput(displayBio);
    setStatusInput(displayStatus);
    // Reset editing states on mode switch
    setIsEditingNickname(false);
    setIsEditingBio(false);
    setIsEditingStatus(false);
  }, [profileMode, profile, currentUser]);

  // Close comment dropdown on outside click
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

  // ---- Edit handlers ----
  const handleSaveNickname = async () => {
    if (!nicknameInput.trim()) return;
    try {
      if (isAnon) {
        await updateUserProfile({ anonNickname: nicknameInput.trim() });
      } else {
        await updateUserProfile({ nickname: nicknameInput.trim() });
        setProfile((prev) => prev ? { ...prev, nickname: nicknameInput.trim() } : prev);
      }
      setIsEditingNickname(false);
    } catch {}
  };

  const handleSaveBio = async () => {
    try {
      if (isAnon) {
        await updateUserProfile({ anonBio: bioInput.trim() });
      } else {
        await updateUserProfile({ bio: bioInput.trim() });
        setProfile((prev) => prev ? { ...prev, bio: bioInput.trim() } : prev);
      }
      setIsEditingBio(false);
    } catch {}
  };

  const handleSaveStatus = async () => {
    try {
      if (isAnon) {
        await updateUserProfile({ anonStatusText: statusInput.trim() });
      } else {
        await updateUserProfile({ statusText: statusInput.trim() });
        setProfile((prev) => prev ? { ...prev, statusText: statusInput.trim() } : prev);
      }
      setIsEditingStatus(false);
    } catch {}
  };

  const handleSaveCountry = async (code: string) => {
    try {
      await updateUserProfile({ country: code });
      setProfile((prev) => prev ? { ...prev, country: code } : prev);
      setIsEditingCountry(false);
    } catch {}
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    try {
      const result = await getPresignedUrl({
        fileName: file.name,
        fileType: file.type,
        fileSize: file.size,
        purpose: 'avatar',
      });
      await fetch(result.data.uploadUrl, {
        method: 'PUT',
        body: file,
        headers: { 'Content-Type': file.type },
      });
      if (isAnon) {
        await updateUserProfile({ anonAvatarUrl: result.data.fileUrl });
      } else {
        await updateUserProfile({ avatarUrl: result.data.fileUrl });
        setProfile((prev) => prev ? { ...prev, avatarUrl: result.data.fileUrl } : prev);
      }
    } catch {}
    finally {
      setIsUploading(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  // Banner display mode: 'original' (natural size) or 'fullscreen' (cover width)
  const [bannerDisplayMode, setBannerDisplayMode] = useState<'original' | 'fullscreen'>(() => {
    try { return (localStorage.getItem('anonchat_banner_mode') as 'original' | 'fullscreen') || 'fullscreen'; } catch { return 'fullscreen'; }
  });
  const toggleBannerMode = () => {
    const next = bannerDisplayMode === 'fullscreen' ? 'original' : 'fullscreen';
    setBannerDisplayMode(next);
    try { localStorage.setItem('anonchat_banner_mode', next); } catch {}
  };

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingBanner(true);
    try {
      const result = await getPresignedUrl({
        fileName: file.name,
        fileType: file.type,
        fileSize: file.size,
        purpose: 'avatar',
      });
      await fetch(result.data.uploadUrl, {
        method: 'PUT',
        body: file,
        headers: { 'Content-Type': file.type },
      });
      if (isAnon) {
        await updateUserProfile({ anonBannerUrl: result.data.fileUrl });
      } else {
        await updateUserProfile({ bannerUrl: result.data.fileUrl });
        setProfile((prev) => prev ? { ...prev, bannerUrl: result.data.fileUrl } : prev);
      }
    } catch {}
    finally {
      setIsUploadingBanner(false);
      if (bannerInputRef.current) bannerInputRef.current.value = '';
    }
  };

  // ---- Comment handlers ----
  const handleLoadMore = async () => {
    if (!userId || !commentsCursor) return;
    try {
      const r = await getProfileComments(userId, commentsCursor, profileMode);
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
      const r = await addProfileComment(userId, newComment.trim(), undefined, undefined, profileMode);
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
        <p className="text-sm text-dark-text-tertiary">프로필을 불러올 수 없습니다</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-dark-border relative z-20">
        <div className="flex items-center gap-2">
          <button
            onClick={() => navigate(-1)}
            className="p-1.5 hover:bg-dark-bg-tertiary transition-colors rounded"
          >
            <ArrowLeft size={18} className="text-dark-text-secondary" />
          </button>
          <h2 className="text-lg font-semibold">내 프로필</h2>
        </div>
        <button
          onClick={() => navigate('/profile/settings')}
          className="px-3 py-1.5 bg-dark-bg-tertiary border border-dark-border text-xs text-dark-text-secondary hover:text-white hover:border-white transition-colors"
        >
          프로필 설정
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-[640px] mx-auto">
        {/* Main / Anonymous profile category tabs */}
        <div className="flex w-full">
          <button
            onClick={() => setProfileMode('main')}
            className={`flex-1 py-3 text-sm font-semibold text-center transition-colors border-b-2 ${
              !isAnon
                ? 'text-white border-white bg-dark-bg-secondary/60'
                : 'text-dark-text-tertiary border-transparent hover:text-dark-text-secondary hover:bg-dark-bg-secondary/30'
            }`}
          >
            메인 프로필
          </button>
          <button
            onClick={() => setProfileMode('anonymous')}
            className={`flex-1 py-3 text-sm font-semibold text-center transition-colors border-b-2 ${
              isAnon
                ? 'text-white border-white bg-dark-bg-secondary/60'
                : 'text-dark-text-tertiary border-transparent hover:text-dark-text-secondary hover:bg-dark-bg-secondary/30'
            }`}
          >
            익명 프로필
          </button>
        </div>

        {/* Banner - half of profile page with gradient fade */}
        <div className="bg-dark-bg-tertiary relative overflow-hidden group/banner" style={{ height: '50vh', maxHeight: '400px', minHeight: '176px' }}>
          {displayBanner ? (
            bannerDisplayMode === 'fullscreen' ? (
              /* Fullscreen mode: cover entire banner area */
              <img
                src={displayBanner}
                alt="Banner"
                className="absolute inset-0 w-full h-full object-cover"
              />
            ) : (
              /* Original mode: natural size, centered */
              <>
                {/* Blurred background fill */}
                <img
                  src={displayBanner}
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full object-cover"
                  style={{ filter: 'blur(30px) brightness(0.4)', transform: 'scale(1.2)' }}
                />
                <div className="relative w-full h-full flex items-center justify-center">
                  <img
                    src={displayBanner}
                    alt="Banner"
                    className="max-w-full max-h-full object-contain"
                  />
                </div>
              </>
            )
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-slate-800 via-indigo-900/30 to-slate-900" />
          )}
          {/* Gradient fade at bottom - shadow effect that gradually hides */}
          <div className="absolute bottom-0 left-0 right-0 pointer-events-none" style={{ height: '50%', background: 'linear-gradient(to top, var(--color-bg, #0a0a0e) 0%, var(--color-bg, #0a0a0e) 10%, transparent 100%)' }} />
          <div className="absolute top-0 left-0 right-0 h-10 bg-gradient-to-b from-black/20 to-transparent pointer-events-none" />
          {/* Banner controls - visible on hover */}
          <div className="absolute top-3 right-3 z-20 flex items-center gap-2 opacity-0 group-hover/banner:opacity-100 transition-all">
            {/* Display mode toggle */}
            {displayBanner && (
              <button
                onClick={toggleBannerMode}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-black/60 hover:bg-black/80 backdrop-blur-sm text-white text-xs font-medium transition-all"
                title={bannerDisplayMode === 'fullscreen' ? '원본 크기' : '전체화면'}
              >
                {bannerDisplayMode === 'fullscreen' ? <ShrinkIcon size={12} /> : <Maximize2 size={12} />}
                {bannerDisplayMode === 'fullscreen' ? '원본' : '전체'}
              </button>
            )}
            {/* Upload button */}
            <button
              onClick={() => bannerInputRef.current?.click()}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-black/60 hover:bg-black/80 backdrop-blur-sm text-white text-xs font-medium transition-all"
            >
              {isUploadingBanner ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <Camera size={12} />
                  배경 변경
                </>
              )}
            </button>
            {/* Remove button */}
            {displayBanner && (
              <button
                onClick={async () => {
                  if (!confirm('배경 이미지를 제거하시겠습니까?')) return;
                  try {
                    if (isAnon) {
                      await updateUserProfile({ anonBannerUrl: '' });
                    } else {
                      await updateUserProfile({ bannerUrl: '' });
                      setProfile((prev) => prev ? { ...prev, bannerUrl: null } : prev);
                    }
                  } catch {}
                }}
                className="flex items-center gap-1 px-2 py-1.5 bg-black/60 hover:bg-red-500/80 backdrop-blur-sm text-white/70 hover:text-white text-xs transition-all"
              >
                <X size={11} />
                제거
              </button>
            )}
          </div>
          <input type="file" ref={bannerInputRef} accept="image/*" className="hidden" onChange={handleBannerUpload} />
        </div>

        <div className="px-4 -mt-14 relative z-10">
          {/* ═══════════ HEADER BLOCK: Avatar | Info ═══════════ */}
          <div className="flex gap-4 mb-0">
            {/* Avatar — square */}
            <div className="relative group flex-shrink-0">
              <div
                onClick={() => avatarInputRef.current?.click()}
                className="w-20 h-20 bg-dark-bg-tertiary border-2 border-dark-border shadow-lg flex items-center justify-center cursor-pointer overflow-hidden"
              >
                {displayAvatar ? (
                  <img src={displayAvatar} alt={displayNickname} className="w-20 h-20 object-cover" />
                ) : (
                  <span className="text-2xl font-bold text-dark-text-secondary">
                    {isAnon ? '?' : (displayNickname[0] || '?')}
                  </span>
                )}
                {isUploading ? (
                  <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                    <div className="w-6 h-6 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  </div>
                ) : (
                  <div className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <Camera size={18} className="text-white mb-0.5" />
                    <span className="text-[10px] text-white font-medium">변경</span>
                  </div>
                )}
              </div>
              <input type="file" ref={avatarInputRef} accept="image/*" className="hidden" onChange={handleAvatarUpload} />
              {/* Likes — below avatar */}
              <div
                className="flex items-center justify-center gap-1 mt-1.5 px-2 py-1 text-xs text-dark-text-secondary"
                style={{ background: 'linear-gradient(135deg, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0.01) 100%)' }}
              >
                <Heart size={12} />
                <span className="font-semibold">{likeInfo.count}</span>
              </div>
            </div>

            {/* Info column: Nickname / Country / Bio preview */}
            <div className="flex-1 min-w-0 pt-1">
              {/* Nickname */}
              {isEditingNickname ? (
                <div className="flex items-center gap-2 mb-1">
                  <input
                    type="text"
                    value={nicknameInput}
                    onChange={(e) => setNicknameInput(e.target.value)}
                    maxLength={20}
                    placeholder={isAnon ? '익명 닉네임 (2~20자)' : undefined}
                    className="px-3 py-1.5 bg-dark-bg-tertiary border border-white text-sm focus:outline-none"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveNickname();
                      if (e.key === 'Escape') setIsEditingNickname(false);
                    }}
                  />
                  <button
                    onClick={handleSaveNickname}
                    disabled={isUpdating || !nicknameInput.trim() || (isAnon && nicknameInput.trim().length < 2)}
                    className="px-3 py-1.5 bg-dark-text text-dark-bg text-sm font-medium disabled:opacity-30"
                  >
                    저장
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setIsEditingNickname(true)}
                  className="flex items-center gap-1.5 text-lg font-bold hover:text-dark-text-secondary transition-colors truncate mb-1"
                >
                  {displayNickname || (isAnon ? '익명 닉네임 설정' : profile.nickname)}
                  <Edit3 size={14} className="text-dark-text-tertiary flex-shrink-0" />
                </button>
              )}

              {/* Status message - below nickname */}
              {isEditingStatus ? (
                <div className="flex items-center gap-2 mb-1">
                  <input
                    type="text"
                    value={statusInput}
                    onChange={(e) => setStatusInput(e.target.value)}
                    maxLength={100}
                    placeholder="상태 메시지"
                    className="flex-1 px-2 py-1 bg-dark-bg-tertiary border border-dark-border text-xs focus:outline-none focus:border-gray-500"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveStatus();
                      if (e.key === 'Escape') setIsEditingStatus(false);
                    }}
                  />
                  <button onClick={handleSaveStatus} className="px-2 py-1 bg-dark-text text-dark-bg text-xs font-medium">저장</button>
                </div>
              ) : (
                <button
                  onClick={() => setIsEditingStatus(true)}
                  className="text-xs text-dark-text-tertiary hover:text-dark-text-secondary transition-colors mb-1 truncate max-w-full text-left"
                >
                  {displayStatus || '상태 메시지 설정'}
                </button>
              )}

              {/* Country */}
              {!isAnon && (
                <div className="mb-1">
                  {isEditingCountry ? (
                    <select
                      value={currentUser?.country || ''}
                      onChange={(e) => handleSaveCountry(e.target.value)}
                      className="px-2 py-0.5 bg-dark-bg-tertiary border border-dark-border text-xs text-white focus:outline-none focus:border-white"
                      autoFocus
                      onBlur={() => setIsEditingCountry(false)}
                    >
                      <option value="">국가 선택</option>
                      {COUNTRIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {countryCodeToFlag(c.code)} {c.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <button
                      onClick={() => setIsEditingCountry(true)}
                      className="flex items-center gap-1 text-xs text-dark-text-tertiary hover:text-dark-text-secondary transition-colors"
                    >
                      {currentUser?.country ? (
                        <>
                          <CountryFlag code={currentUser.country} size={16} title={currentUser.country} />
                          <span className="text-dark-border">|</span>
                          <span>{countryName(currentUser.country)}</span>
                        </>
                      ) : (
                        <>
                          <Globe size={11} />
                          <span>국가 설정</span>
                        </>
                      )}
                      <Edit3 size={9} className="text-dark-text-tertiary" />
                    </button>
                  )}
                </div>
              )}
              {isAnon && (
                <span className="text-[10px] text-dark-text-tertiary bg-dark-bg-tertiary px-1.5 py-0.5 mb-1 inline-block">익명 프로필</span>
              )}

              {/* Bio preview (inline, with "see more" for long bios) */}
              {!isEditingBio ? (
                <div className="text-xs text-dark-text-secondary">
                  {displayBio ? (
                    <>
                      <span className="whitespace-pre-wrap">{bioExpanded ? displayBio : displayBio.slice(0, BIO_PREVIEW_LENGTH)}</span>
                      {displayBio.length > BIO_PREVIEW_LENGTH && (
                        <button
                          onClick={() => setBioExpanded(!bioExpanded)}
                          className="text-blue-400 hover:text-blue-300 ml-1 text-xs"
                        >
                          {bioExpanded ? '접기' : '...더 보기'}
                        </button>
                      )}
                    </>
                  ) : (
                    <button onClick={() => setIsEditingBio(true)} className="text-dark-text-tertiary hover:text-dark-text-secondary text-xs">
                      자기소개를 작성하세요
                    </button>
                  )}
                  <button
                    onClick={() => setIsEditingBio(true)}
                    className="ml-1 text-dark-text-tertiary hover:text-dark-text-secondary inline-flex"
                  >
                    <Edit3 size={10} />
                  </button>
                </div>
              ) : (
                <div>
                  <textarea
                    value={bioInput}
                    onChange={(e) => setBioInput(e.target.value)}
                    maxLength={500}
                    rows={3}
                    placeholder="자기소개를 작성하세요"
                    className="w-full px-2 py-1.5 bg-dark-bg-elevated border border-dark-border text-xs text-white resize-none focus:outline-none focus:border-gray-500"
                  />
                  <div className="flex items-center justify-between mt-1">
                    <span className="text-[10px] text-dark-text-tertiary">{bioInput.length}/500</span>
                    <div className="flex gap-1">
                      <button onClick={() => setIsEditingBio(false)} className="px-2 py-1 bg-dark-bg-tertiary text-dark-text-secondary text-xs">취소</button>
                      <button onClick={handleSaveBio} className="px-2 py-1 bg-dark-text text-dark-bg text-xs font-medium">저장</button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Tag bar + Level badge */}
          <div className="flex items-center gap-3 py-2 text-xs text-dark-text-tertiary flex-wrap">
            {!isAnon && (
              <span
                className="flex items-center gap-1 cursor-pointer hover:text-dark-text-secondary transition-colors"
                title={tagCopied ? '복사됨!' : '태그 복사'}
                onClick={() => {
                  if (profile.uniqueTag) {
                    const text = profile.uniqueTag;
                    const onSuccess = () => {
                      setTagCopied(true);
                      setTimeout(() => setTagCopied(false), 2000);
                    };
                    if (navigator.clipboard?.writeText) {
                      navigator.clipboard.writeText(text).then(onSuccess).catch(() => {
                        // Fallback for non-HTTPS or Electron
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
                  }
                }}
              >
                <Hash size={11} />
                {profile.uniqueTag}
                {tagCopied ? (
                  <Check size={11} className="text-green-400" />
                ) : (
                  <Copy size={11} className="opacity-50 hover:opacity-100" />
                )}
              </span>
            )}
            {/* Steam-style level badge */}
            <span className="flex items-center gap-1 px-2 py-0.5 bg-dark-bg-tertiary border border-dark-border text-dark-text-secondary">
              <Award size={11} className="text-yellow-400" />
              <span className="font-bold">Lv.{profile.level}</span>
            </span>
          </div>

          {/* ═══════════ SECTION SPACER ═══════════ */}
          <div className="h-2" />

          {/* ═══════════ CUSTOM CONTENT EDITOR ═══════════ */}
          {userId && (
            <ProfileCustomEditor userId={userId} isOwner={true} />
          )}

          {/* ═══════════ CUSTOMIZABLE SECTIONS ═══════════ */}
          {sectionOrder.filter((id) => id !== 'stats').filter((id) => {
            // Only render sections that have visible content
            if (id === 'communities' && !isAnon) return false;
            return true;
          }).map((sectionId) => (
              <div key={sectionId}>
                <div className="mb-1" style={{ background: 'linear-gradient(to bottom, rgba(255,255,255,0.03) 0%, transparent 100%)' }}>
                  <div className="p-3">

                    {/* ── Communities Section ── */}
                    {sectionId === 'communities' && isAnon && (
                      <div>
                        <div className="flex items-center gap-2 mb-2">
                          <button
                            onClick={() => navigate('/chat')}
                            className="text-xs font-semibold text-dark-text-secondary uppercase tracking-wider hover:text-dark-text transition-colors"
                          >
                            교류방
                          </button>
                          <span className="text-dark-border">|</span>
                          <span className="text-xs text-dark-text-tertiary">{myRooms.length}</span>
                        </div>
                        {myRooms.length === 0 ? (
                          <p className="text-xs text-dark-text-tertiary py-2">가입된 교류방이 없습니다</p>
                        ) : (
                          <div className="grid grid-cols-5 gap-2">
                            {myRooms.slice(0, 5).map((room) => (
                              <div
                                key={room.id}
                                className="flex flex-col items-center gap-1 cursor-pointer group"
                                onClick={() => navigate(`/room/${room.id}`)}
                              >
                                <div className="w-12 h-12 bg-dark-bg-tertiary border border-dark-border flex items-center justify-center overflow-hidden group-hover:border-dark-text-secondary transition-colors">
                                  {room.logoImageUrl ? (
                                    <img src={room.logoImageUrl} alt="" className="w-full h-full object-cover" />
                                  ) : (
                                    <span className="text-xs font-bold text-dark-text-secondary">{room.title[0]}</span>
                                  )}
                                </div>
                                <span className="text-[10px] text-dark-text-tertiary text-center truncate w-full group-hover:text-dark-text-secondary transition-colors">
                                  {room.title}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* ── Comments Section ── */}
                    {sectionId === 'comments' && (
                      <div>
                        <h4 className="text-xs font-semibold text-dark-text-secondary mb-3 uppercase tracking-wider">
                          댓글
                          {allComments.length > 0 && <span className="text-dark-text-tertiary font-normal normal-case ml-1.5">({allComments.length})</span>}
                        </h4>

                        <div className="flex gap-2 mb-3">
                          <input
                            type="text"
                            value={newComment}
                            onChange={(e) => setNewComment(e.target.value)}
                            placeholder="댓글을 작성하세요..."
                            maxLength={500}
                            className="flex-1 px-3 py-2 bg-dark-bg-tertiary border border-dark-border text-xs text-white placeholder-gray-600 focus:outline-none focus:border-gray-500"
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
                                    {!isAnonymous && c.authorId !== currentUser?.id ? (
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
                          {!isAnonymous && c.authorId !== currentUser?.id ? (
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
                            className="text-dark-text-tertiary hover:text-white transition-colors p-0.5"
                          >
                            <MoreVertical size={14} />
                          </button>
                          {commentDropdown === c.id && (
                            <div className="absolute right-0 top-6 w-36 bg-dark-bg-elevated border border-dark-border shadow-xl overflow-hidden z-10 anim-scale-in">
                              {!isAnonymous && c.authorId !== currentUser?.id && (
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
                      </div>
                    )}

                    {/* ── Privacy Section ── */}
                  </div>
                </div>
              </div>
          ))}

        </div>
        </div>
      </div>

    </div>
  );
}
