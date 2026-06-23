import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Camera,
  ChevronUp,
  ChevronDown,
  Trash2,
  Check,
} from 'lucide-react';
import {
  useAuthStore,
  useUserStore,
  getPresignedUrl,
  getPrivacySettings,
  updatePrivacySettings,
  deleteAccountByPhone,
} from '@anon-chat/shared';
import type { UserState, PrivacySettings, PrivacyLevel } from '@anon-chat/shared';

/* ──────────────────────────── Constants ──────────────────────────── */

type SectionId = 'stats' | 'communities' | 'comments';

const SECTION_LABELS: Record<SectionId, string> = {
  stats: '통계',
  communities: '교류방',
  comments: '댓글',
};

const ALL_SECTIONS: SectionId[] = ['stats', 'communities', 'comments'];

const PRIVACY_OPTIONS: { value: PrivacyLevel; label: string }[] = [
  { value: 'public', label: '전체 공개' },
  { value: 'friends_only', label: '친구만' },
  { value: 'private', label: '비공개' },
];

const PRIVACY_FIELDS: { key: keyof PrivacySettings; label: string }[] = [
  { key: 'privacyProfile', label: '프로필' },
  { key: 'privacyActivity', label: '활동' },
  { key: 'privacyComments', label: '댓글' },
  { key: 'privacyFriends', label: '친구 목록' },
  { key: 'privacyStats', label: '통계' },
];

/* ──────────────────────────── Component ──────────────────────────── */

export default function ProfileSettingsPage() {
  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const updateUserProfile = useUserStore((s: UserState) => s.updateProfile);
  const fetchUserProfile = useUserStore((s: UserState) => s.fetchProfile);
  const isUpdating = useUserStore((s: UserState) => s.isLoading);

  /* ── Profile mode toggle ── */
  const [profileMode, setProfileMode] = useState<'main' | 'anonymous'>('main');
  const isAnon = profileMode === 'anonymous';

  /* ── Profile field states ── */
  const [nicknameInput, setNicknameInput] = useState('');
  const [bioInput, setBioInput] = useState('');
  const [statusInput, setStatusInput] = useState('');
  const [savingField, setSavingField] = useState<string | null>(null);

  /* ── Upload states ── */
  const [isUploading, setIsUploading] = useState(false);
  const [isUploadingBanner, setIsUploadingBanner] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);

  /* ── Privacy ── */
  const [privacy, setPrivacy] = useState<PrivacySettings>({
    privacyProfile: 'public',
    privacyActivity: 'public',
    privacyComments: 'public',
    privacyFriends: 'friends_only',
    privacyStats: 'public',
  });
  const [privacyLoaded, setPrivacyLoaded] = useState(false);

  /* ── Section order ── */
  const [sectionOrder, setSectionOrder] = useState<{ id: SectionId; visible: boolean }[]>(() => {
    try {
      const saved = localStorage.getItem('anonchat_profile_section_order');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0] === 'object') {
          return parsed as { id: SectionId; visible: boolean }[];
        }
        // Legacy format: simple array of ids
        if (Array.isArray(parsed) && typeof parsed[0] === 'string') {
          const ids = parsed as SectionId[];
          return ALL_SECTIONS.map((s) => ({ id: s, visible: ids.includes(s) }));
        }
      }
    } catch { /* ignore */ }
    return ALL_SECTIONS.map((s) => ({ id: s, visible: true }));
  });

  /* ── Account deletion ── */
  const [isDeleting, setIsDeleting] = useState(false);

  /* ── Derived display values ── */
  const displayNickname = isAnon
    ? (currentUser?.anonNickname || '')
    : (currentUser?.nickname || '');
  const displayAvatar = isAnon
    ? (currentUser?.anonAvatarUrl || null)
    : (currentUser?.avatarUrl || null);
  const displayBanner = isAnon
    ? (currentUser?.anonBannerUrl || null)
    : (currentUser?.bannerUrl || null);
  const displayBio = isAnon
    ? (currentUser?.anonBio || '')
    : (currentUser?.bio || '');
  const displayStatus = isAnon
    ? (currentUser?.anonStatusText || '')
    : (currentUser?.statusText || '');

  /* ──────────────────────────── Effects ──────────────────────────── */

  // Load profile, privacy on mount
  useEffect(() => {
    fetchUserProfile().catch(() => {});

    getPrivacySettings()
      .then((r) => { setPrivacy(r.data); setPrivacyLoaded(true); })
      .catch(() => setPrivacyLoaded(true));
  }, [currentUser?.id]);

  // Sync edit fields when mode or user data changes
  useEffect(() => {
    setNicknameInput(displayNickname);
    setBioInput(displayBio);
    setStatusInput(displayStatus);
  }, [profileMode, currentUser]);

  /* ──────────────────────────── Handlers ──────────────────────────── */

  const handleSaveNickname = async () => {
    if (!nicknameInput.trim()) return;
    setSavingField('nickname');
    try {
      if (isAnon) {
        await updateUserProfile({ anonNickname: nicknameInput.trim() });
      } else {
        await updateUserProfile({ nickname: nicknameInput.trim() });
      }
    } catch { /* ignore */ }
    finally { setSavingField(null); }
  };

  const handleSaveBio = async () => {
    setSavingField('bio');
    try {
      if (isAnon) {
        await updateUserProfile({ anonBio: bioInput.trim() });
      } else {
        await updateUserProfile({ bio: bioInput.trim() });
      }
    } catch { /* ignore */ }
    finally { setSavingField(null); }
  };

  const handleSaveStatus = async () => {
    setSavingField('status');
    try {
      if (isAnon) {
        await updateUserProfile({ anonStatusText: statusInput.trim() });
      } else {
        await updateUserProfile({ statusText: statusInput.trim() });
      }
    } catch { /* ignore */ }
    finally { setSavingField(null); }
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
      }
    } catch { /* ignore */ }
    finally {
      setIsUploading(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const handleBannerFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
      }
    } catch { /* ignore */ }
    finally {
      setIsUploadingBanner(false);
      if (bannerInputRef.current) bannerInputRef.current.value = '';
    }
  };

  /* ── Privacy ── */
  const handlePrivacyChange = (key: keyof PrivacySettings, value: PrivacyLevel) => {
    setPrivacy((prev) => ({ ...prev, [key]: value }));
    updatePrivacySettings({ [key]: value }).catch(() => {
      getPrivacySettings().then((res) => setPrivacy(res.data)).catch(() => {});
    });
  };

  /* ── Section order ── */
  const persistSectionOrder = (next: { id: SectionId; visible: boolean }[]) => {
    localStorage.setItem('anonchat_profile_section_order', JSON.stringify(next));
  };

  const toggleSectionVisibility = (id: SectionId) => {
    setSectionOrder((prev) => {
      const next = prev.map((s) => s.id === id ? { ...s, visible: !s.visible } : s);
      persistSectionOrder(next);
      return next;
    });
  };

  const moveSectionUp = (id: SectionId) => {
    setSectionOrder((prev) => {
      const idx = prev.findIndex((s) => s.id === id);
      if (idx <= 0) return prev;
      const next = [...prev];
      [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
      persistSectionOrder(next);
      return next;
    });
  };

  const moveSectionDown = (id: SectionId) => {
    setSectionOrder((prev) => {
      const idx = prev.findIndex((s) => s.id === id);
      if (idx < 0 || idx >= prev.length - 1) return prev;
      const next = [...prev];
      [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
      persistSectionOrder(next);
      return next;
    });
  };

  /* ── Account deletion ── */
  const handleDeleteAccount = async () => {
    if (!currentUser?.phone) return;
    const confirmed = window.confirm(
      '정말로 계정을 삭제하시겠습니까?\n이 작업은 되돌릴 수 없습니다.\n모든 데이터가 영구적으로 삭제됩니다.',
    );
    if (!confirmed) return;
    setIsDeleting(true);
    try {
      await deleteAccountByPhone({ phone: currentUser.phone });
      try { localStorage.removeItem('anonchat_auto_login'); } catch { /* ignore */ }
      logout();
      navigate('/auth');
    } catch {
      alert('계정 삭제에 실패했습니다. 다시 시도해 주세요.');
    } finally {
      setIsDeleting(false);
    }
  };

  /* ── Masked phone ── */
  const maskedPhone = currentUser?.phone
    ? currentUser.phone.replace(/(\d{3})\d{4}(\d{4})/, '$1****$2')
    : '---';

  /* ──────────────────────────── Render ──────────────────────────── */

  return (
    <div className="flex flex-col h-full bg-dark-bg text-dark-text">
      {/* ═══ Header ═══ */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-dark-border bg-dark-bg-secondary">
        <button
          onClick={() => navigate('/profile')}
          className="p-1.5 hover:bg-dark-bg-tertiary transition-colors"
        >
          <ArrowLeft size={18} />
        </button>
        <h1 className="text-base font-semibold">프로필 설정</h1>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-[640px] mx-auto py-4 px-4 space-y-4">

          {/* ═══ Profile mode toggle ═══ */}
          <div
            onClick={() => setProfileMode(isAnon ? 'main' : 'anonymous')}
            className="flex items-center justify-between px-4 py-3 cursor-pointer hover:bg-white/[0.02] transition-colors"
            style={{ background: 'linear-gradient(to bottom, rgba(255,255,255,0.03) 0%, transparent 100%)' }}
          >
            <div className="flex items-center gap-3">
              <div className={`relative w-12 h-7 transition-colors ${isAnon ? 'bg-indigo-500' : 'bg-dark-bg-tertiary border border-dark-border'}`}>
                <div className={`absolute top-0.5 w-6 h-6 bg-white shadow-md transition-transform ${isAnon ? 'translate-x-5' : 'translate-x-0.5'}`} />
              </div>
              <div>
                <span className="text-sm font-medium block">
                  {isAnon ? '익명 프로필' : '메인 프로필'}
                </span>
                <span className="text-xs text-dark-text-tertiary">
                  {isAnon ? '메인 프로필로 전환하려면 클릭' : '익명 프로필로 전환하려면 클릭'}
                </span>
              </div>
            </div>
          </div>

          {/* ═══════════════════════════════════════════════════════════
              Category 1: 프로필 정보 (Profile Info)
             ═══════════════════════════════════════════════════════════ */}
          <div className="mb-2" style={{ background: 'linear-gradient(to bottom, rgba(255,255,255,0.03) 0%, transparent 100%)' }}>
            <div className="px-4 py-2">
              <span className="text-xs font-semibold text-dark-text-secondary uppercase tracking-wider">
                프로필 정보
              </span>
            </div>
            <div className="px-4 pb-4 space-y-5">

              {/* ── Nickname ── */}
              <div>
                <label className="block text-xs text-dark-text-tertiary mb-1.5">닉네임</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={nicknameInput}
                    onChange={(e) => setNicknameInput(e.target.value)}
                    maxLength={20}
                    placeholder={isAnon ? '익명 닉네임 (2~20자)' : '닉네임'}
                    className="flex-1 px-3 py-2 bg-dark-bg-tertiary border border-dark-border text-sm text-white placeholder-gray-600 focus:outline-none focus:border-gray-500"
                    onKeyDown={(e) => { if (e.key === 'Enter') handleSaveNickname(); }}
                  />
                  <button
                    onClick={handleSaveNickname}
                    disabled={savingField === 'nickname' || !nicknameInput.trim()}
                    className="px-4 py-2 bg-white text-black text-xs font-semibold disabled:opacity-30 transition-opacity"
                  >
                    {savingField === 'nickname' ? (
                      <div className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
                    ) : (
                      '저장'
                    )}
                  </button>
                </div>
                <p className="text-[10px] text-dark-text-tertiary mt-1">
                  현재: {displayNickname || '(설정되지 않음)'}
                </p>
              </div>

              {/* ── Bio ── */}
              <div>
                <label className="block text-xs text-dark-text-tertiary mb-1.5">
                  자기소개
                  <span className="ml-2 text-dark-text-tertiary">{bioInput.length}/500</span>
                </label>
                <textarea
                  value={bioInput}
                  onChange={(e) => setBioInput(e.target.value)}
                  maxLength={500}
                  rows={4}
                  placeholder="자기소개를 작성하세요"
                  className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border text-sm text-white placeholder-gray-600 resize-none focus:outline-none focus:border-gray-500"
                />
                <div className="flex justify-end mt-1.5">
                  <button
                    onClick={handleSaveBio}
                    disabled={savingField === 'bio'}
                    className="px-4 py-1.5 bg-white text-black text-xs font-semibold disabled:opacity-30 transition-opacity"
                  >
                    {savingField === 'bio' ? (
                      <div className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
                    ) : (
                      '저장'
                    )}
                  </button>
                </div>
                <p className="text-[10px] text-dark-text-tertiary mt-1">
                  현재: {displayBio ? displayBio.slice(0, 60) + (displayBio.length > 60 ? '...' : '') : '(설정되지 않음)'}
                </p>
              </div>

              {/* ── Status message ── */}
              <div>
                <label className="block text-xs text-dark-text-tertiary mb-1.5">
                  상태 메시지
                  <span className="ml-2 text-dark-text-tertiary">{statusInput.length}/100</span>
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={statusInput}
                    onChange={(e) => setStatusInput(e.target.value)}
                    maxLength={100}
                    placeholder="상태 메시지"
                    className="flex-1 px-3 py-2 bg-dark-bg-tertiary border border-dark-border text-sm text-white placeholder-gray-600 focus:outline-none focus:border-gray-500"
                    onKeyDown={(e) => { if (e.key === 'Enter') handleSaveStatus(); }}
                  />
                  <button
                    onClick={handleSaveStatus}
                    disabled={savingField === 'status'}
                    className="px-4 py-2 bg-white text-black text-xs font-semibold disabled:opacity-30 transition-opacity"
                  >
                    {savingField === 'status' ? (
                      <div className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
                    ) : (
                      '저장'
                    )}
                  </button>
                </div>
                <p className="text-[10px] text-dark-text-tertiary mt-1">
                  현재: {displayStatus || '(설정되지 않음)'}
                </p>
              </div>

              {/* ── Avatar upload ── */}
              <div>
                <label className="block text-xs text-dark-text-tertiary mb-1.5">아바타</label>
                <div className="flex items-center gap-4">
                  <div className="w-20 h-20 bg-dark-bg-tertiary border border-dark-border flex items-center justify-center overflow-hidden flex-shrink-0 relative group">
                    {displayAvatar ? (
                      <img src={displayAvatar} alt="Avatar" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-2xl font-bold text-dark-text-tertiary">
                        {isAnon ? '?' : (displayNickname[0] || '?')}
                      </span>
                    )}
                    {isUploading && (
                      <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                        <div className="w-6 h-6 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      </div>
                    )}
                  </div>
                  <div>
                    <button
                      onClick={() => avatarInputRef.current?.click()}
                      disabled={isUploading}
                      className="flex items-center gap-2 px-3 py-2 bg-dark-bg-tertiary border border-dark-border text-xs text-dark-text-secondary hover:text-white hover:border-gray-500 transition-colors disabled:opacity-50"
                    >
                      <Camera size={14} />
                      이미지 변경
                    </button>
                    <input
                      type="file"
                      ref={avatarInputRef}
                      accept="image/*"
                      className="hidden"
                      onChange={handleAvatarUpload}
                    />
                    <p className="text-[10px] text-dark-text-tertiary mt-1">
                      권장: 정사각형 이미지, 최대 5MB
                    </p>
                  </div>
                </div>
              </div>

              {/* ── Banner upload ── */}
              <div>
                <label className="block text-xs text-dark-text-tertiary mb-1.5">배너</label>
                <div className="relative h-28 bg-dark-bg-tertiary border border-dark-border overflow-hidden">
                  {displayBanner ? (
                    <img src={displayBanner} alt="Banner" className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-slate-800 via-indigo-900/40 to-slate-800 flex items-center justify-center">
                      <span className="text-xs text-dark-text-tertiary">배너 없음</span>
                    </div>
                  )}
                  {isUploadingBanner && (
                    <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                      <div className="w-6 h-6 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    </div>
                  )}
                </div>
                <div className="mt-2">
                  <button
                    onClick={() => bannerInputRef.current?.click()}
                    disabled={isUploadingBanner}
                    className="flex items-center gap-2 px-3 py-2 bg-dark-bg-tertiary border border-dark-border text-xs text-dark-text-secondary hover:text-white hover:border-gray-500 transition-colors disabled:opacity-50"
                  >
                    <Camera size={14} />
                    배너 변경
                  </button>
                  <input
                    type="file"
                    ref={bannerInputRef}
                    accept="image/*"
                    className="hidden"
                    onChange={handleBannerFileSelect}
                  />
                  <p className="text-[10px] text-dark-text-tertiary mt-1">
                    권장: 가로형 이미지 (16:9), 최대 5MB
                  </p>
                </div>
              </div>

            </div>
          </div>

          {/* ═══════════════════════════════════════════════════════════
              Category 2: 레이아웃 설정 (Layout Settings)
             ═══════════════════════════════════════════════════════════ */}
          <div className="mb-2" style={{ background: 'linear-gradient(to bottom, rgba(255,255,255,0.03) 0%, transparent 100%)' }}>
            <div className="px-4 py-2">
              <span className="text-xs font-semibold text-dark-text-secondary uppercase tracking-wider">
                레이아웃 설정
              </span>
            </div>
            <div className="px-4 pb-4 space-y-5">

              {/* ── Section order management ── */}
              <div>
                <label className="block text-xs text-dark-text-tertiary mb-2">섹션 순서 및 표시 설정</label>
                <div className="space-y-1">
                  {sectionOrder.map((section, idx) => (
                    <div
                      key={section.id}
                      className="flex items-center justify-between px-3 py-2 bg-dark-bg-tertiary border border-dark-border/50"
                    >
                      <div className="flex items-center gap-3">
                        {/* Visibility checkbox */}
                        <button
                          onClick={() => toggleSectionVisibility(section.id)}
                          className={`w-5 h-5 border flex items-center justify-center transition-colors ${
                            section.visible
                              ? 'bg-white border-white'
                              : 'bg-dark-bg-tertiary border-dark-border'
                          }`}
                        >
                          {section.visible && <Check size={12} className="text-black" />}
                        </button>
                        <span className={`text-sm ${section.visible ? 'text-dark-text' : 'text-dark-text-tertiary line-through'}`}>
                          {SECTION_LABELS[section.id]}
                        </span>
                      </div>
                      {/* Reorder arrows */}
                      <div className="flex gap-1">
                        <button
                          onClick={() => moveSectionUp(section.id)}
                          disabled={idx === 0}
                          className="p-1 text-dark-text-tertiary hover:text-white disabled:opacity-20 transition-colors"
                        >
                          <ChevronUp size={14} />
                        </button>
                        <button
                          onClick={() => moveSectionDown(section.id)}
                          disabled={idx === sectionOrder.length - 1}
                          className="p-1 text-dark-text-tertiary hover:text-white disabled:opacity-20 transition-colors"
                        >
                          <ChevronDown size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-[10px] text-dark-text-tertiary mt-1.5">
                  체크박스로 섹션 표시/숨기기, 화살표로 순서를 변경합니다.
                </p>
              </div>

            </div>
          </div>

          {/* ═══════════════════════════════════════════════════════════
              Category 3: 공개 설정 (Privacy Settings)
             ═══════════════════════════════════════════════════════════ */}
          <div className="mb-2" style={{ background: 'linear-gradient(to bottom, rgba(255,255,255,0.03) 0%, transparent 100%)' }}>
            <div className="px-4 py-2">
              <span className="text-xs font-semibold text-dark-text-secondary uppercase tracking-wider">
                공개 설정
              </span>
            </div>
            <div className="px-4 pb-4 space-y-3">
              {PRIVACY_FIELDS.map(({ key, label }) => (
                <div key={key} className="flex items-center justify-between">
                  <span className="text-sm text-dark-text-secondary">{label}</span>
                  <div className="flex gap-1">
                    {PRIVACY_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        onClick={() => handlePrivacyChange(key, opt.value)}
                        className={`px-3 py-1.5 text-[11px] border transition-colors ${
                          privacy[key] === opt.value
                            ? 'bg-white text-black border-white'
                            : 'bg-dark-bg-tertiary text-dark-text-tertiary border-dark-border hover:text-dark-text-secondary'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              {!privacyLoaded && (
                <div className="flex items-center justify-center py-2">
                  <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                </div>
              )}
            </div>
          </div>

          {/* ═══════════════════════════════════════════════════════════
              Category 4: 계정 설정 (Account Settings)
             ═══════════════════════════════════════════════════════════ */}
          <div className="mb-2" style={{ background: 'linear-gradient(to bottom, rgba(255,255,255,0.03) 0%, transparent 100%)' }}>
            <div className="px-4 py-2">
              <span className="text-xs font-semibold text-dark-text-secondary uppercase tracking-wider">
                계정 설정
              </span>
            </div>
            <div className="px-4 pb-4 space-y-5">

              {/* ── Phone number display ── */}
              <div>
                <label className="block text-xs text-dark-text-tertiary mb-1.5">전화번호</label>
                <div className="px-3 py-2 bg-dark-bg-tertiary border border-dark-border text-sm text-dark-text-secondary">
                  {maskedPhone}
                </div>
              </div>

              {/* ── Delete account ── */}
              <div className="pt-2 border-t border-dark-border/30">
                <button
                  onClick={handleDeleteAccount}
                  disabled={isDeleting}
                  className="flex items-center gap-2 px-4 py-2.5 bg-red-600/20 border border-red-500/50 text-red-400 text-sm font-medium hover:bg-red-600/30 hover:border-red-500 transition-colors disabled:opacity-50 w-full justify-center"
                >
                  {isDeleting ? (
                    <div className="w-4 h-4 border-2 border-red-400 border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Trash2 size={14} />
                  )}
                  계정 삭제
                </button>
                <p className="text-[10px] text-dark-text-tertiary mt-1.5 text-center">
                  이 작업은 되돌릴 수 없으며, 모든 데이터가 영구적으로 삭제됩니다.
                </p>
              </div>

            </div>
          </div>

        </div>
      </div>

    </div>
  );
}
