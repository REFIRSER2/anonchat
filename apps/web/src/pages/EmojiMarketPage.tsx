import { Search, Download, Plus, X, Upload, Trash2, Flag, Hash } from 'lucide-react';
import { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useEmojiStore, getPresignedUrl } from '@anon-chat/shared';
import type { EmojiPack, Emoji, EmojiState } from '@anon-chat/shared';
import EmojiReportModal from '../components/EmojiReportModal';

interface EmojiEntry {
  name: string;
  imageUrl: string;
  file: File | null;
  uploading: boolean;
  previewUrl: string;
}

async function uploadFileWithPresignedUrl(
  file: File,
): Promise<string> {
  const result = await getPresignedUrl({
    fileName: file.name,
    fileType: file.type,
    fileSize: file.size,
    purpose: 'emoji',
  });
  await fetch(result.data.uploadUrl, {
    method: 'PUT',
    body: file,
    headers: { 'Content-Type': file.type },
  });
  return result.data.fileUrl;
}

type CategoryFilter = 'all' | 'reaction' | 'standard';

export default function EmojiMarketPage() {
  const [searchParams] = useSearchParams();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPackId, setSelectedPackId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [reportModal, setReportModal] = useState<{ isOpen: boolean; packId: string; packName: string }>({
    isOpen: false,
    packId: '',
    packName: '',
  });

  const marketPacks = useEmojiStore((s: EmojiState) => s.marketPacks);
  const isLoading = useEmojiStore((s: EmojiState) => s.isLoading);
  const fetchMarketPacks = useEmojiStore((s: EmojiState) => s.fetchMarketPacks);

  // Open specific pack from query param (e.g. from right-click "View emoji pack")
  useEffect(() => {
    const packParam = searchParams.get('pack');
    if (packParam) {
      setSelectedPackId(packParam);
    }
  }, [searchParams]);

  // Single effect: initial fetch + debounced search + category filter
  const initialFetched = useRef(false);
  useEffect(() => {
    if (!initialFetched.current) {
      initialFetched.current = true;
      fetchMarketPacks(categoryFilter !== 'all' ? { category: categoryFilter } : undefined);
      return;
    }
    const timer = setTimeout(() => {
      const params: Record<string, any> = {};
      if (searchQuery.trim()) params.search = searchQuery.trim();
      if (categoryFilter !== 'all') params.category = categoryFilter;
      fetchMarketPacks(Object.keys(params).length > 0 ? params : undefined);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery, categoryFilter, fetchMarketPacks]);

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between p-4 border-b border-dark-border">
        <h2 className="text-lg font-semibold">이모지 마켓</h2>
        <button
          onClick={() => setShowCreateModal(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-white text-black rounded-lg text-sm font-medium hover:bg-gray-200 transition-colors"
        >
          <Plus size={16} />
          이모지 팩 만들기
        </button>
      </div>

      <div className="p-3 space-y-2">
        <div className="relative">
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-dark-text-tertiary"
          />
          <input
            type="text"
            placeholder="이모지 팩 또는 해시태그 검색..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-white placeholder:text-dark-text-tertiary focus:outline-none focus:border-white transition-colors"
          />
        </div>

        {/* Category filter tabs */}
        <div className="flex gap-1.5">
          {([
            { key: 'all' as CategoryFilter, label: '전체' },
            { key: 'reaction' as CategoryFilter, label: '반응용 (32x32)' },
            { key: 'standard' as CategoryFilter, label: '기본 (512x512)' },
          ]).map((tab) => (
            <button
              key={tab.key}
              onClick={() => setCategoryFilter(tab.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                categoryFilter === tab.key
                  ? 'bg-white text-black'
                  : 'bg-dark-bg-tertiary text-dark-text-secondary hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        <h3 className="text-sm font-semibold text-dark-text-secondary mb-3">인기 이모지 팩</h3>

        {isLoading && marketPacks.length === 0 ? (
          <div className="flex items-center justify-center py-12">
            <div className="animate-spin w-6 h-6 border-2 border-white border-t-transparent rounded-full" />
          </div>
        ) : marketPacks.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-dark-text-tertiary">
            <span className="text-3xl mb-2">😊</span>
            <p className="text-sm">이모지 팩이 아직 없습니다</p>
            <p className="text-xs mt-1">첫 이모지 팩을 만들어보세요!</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {marketPacks.map((pack: EmojiPack) => (
              <EmojiPackCard
                key={pack.id}
                pack={pack}
                onClick={() => setSelectedPackId(pack.id)}
              />
            ))}
          </div>
        )}
      </div>

      {selectedPackId && (
        <EmojiPackDetailModal
          packId={selectedPackId}
          onClose={() => setSelectedPackId(null)}
          onReport={(packId: string, packName: string) => {
            setReportModal({ isOpen: true, packId, packName });
          }}
        />
      )}

      {showCreateModal && (
        <CreateEmojiPackModal
          onClose={() => setShowCreateModal(false)}
          onCreated={() => {
            setShowCreateModal(false);
            fetchMarketPacks();
          }}
        />
      )}

      <EmojiReportModal
        isOpen={reportModal.isOpen}
        onClose={() => setReportModal({ isOpen: false, packId: '', packName: '' })}
        emojiPackId={reportModal.packId}
        emojiPackName={reportModal.packName}
      />
    </div>
  );
}

function EmojiPackCard({ pack, onClick }: { pack: EmojiPack; onClick: () => void }) {
  return (
    <div
      onClick={onClick}
      className="flex flex-col p-4 bg-dark-bg-tertiary border border-dark-border rounded-xl hover:border-dark-text-tertiary transition-colors cursor-pointer"
    >
      <div className="w-full h-24 bg-dark-bg-elevated rounded-lg mb-3 flex items-center justify-center">
        {pack.thumbnailUrl ? (
          <img
            src={pack.thumbnailUrl}
            alt={pack.name}
            className="w-full h-full object-cover rounded-lg"
          />
        ) : (
          <span className="text-3xl">😊</span>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <h4 className="text-sm font-semibold truncate">{pack.name}</h4>
        <span
          className={`flex-shrink-0 text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
            pack.category === 'reaction'
              ? 'bg-purple-500/20 text-purple-300'
              : 'bg-blue-500/20 text-blue-300'
          }`}
        >
          {pack.category === 'reaction' ? '반응용' : '기본'}
        </span>
      </div>
      <p className="text-xs text-dark-text-secondary mt-1 line-clamp-2">
        {pack.description || '설명 없음'}
      </p>

      {/* Hashtags */}
      {pack.hashtags && pack.hashtags.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-2">
          {pack.hashtags.map((tag) => (
            <span
              key={tag}
              className="text-[10px] px-1.5 py-0.5 bg-dark-bg-elevated text-dark-text-tertiary rounded-full"
            >
              #{tag}
            </span>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between mt-3 pt-3 border-t border-dark-border">
        <span className="text-xs text-dark-text-tertiary">
          이모지 {pack.emojiCount}개
        </span>
        <div className="flex items-center gap-1 text-dark-text-tertiary">
          <Download size={12} />
          <span className="text-xs">
            {pack.downloadCount >= 1000
              ? `${(pack.downloadCount / 1000).toFixed(1)}k`
              : pack.downloadCount}
          </span>
        </div>
      </div>
    </div>
  );
}

function EmojiPackDetailModal({
  packId,
  onClose,
  onReport,
}: {
  packId: string;
  onClose: () => void;
  onReport: (packId: string, packName: string) => void;
}) {
  const fetchEmojiPack = useEmojiStore((s: EmojiState) => s.fetchEmojiPack);
  const downloadedPacks = useEmojiStore((s: EmojiState) => s.downloadedPacks);
  const myEmojiPackIds = useEmojiStore((s: EmojiState) => s.myEmojiPackIds);
  const addToMyCollection = useEmojiStore((s: EmojiState) => s.addToMyCollection);
  const removeFromMyCollection = useEmojiStore((s: EmojiState) => s.removeFromMyCollection);
  const fetchMyEmojiPacks = useEmojiStore((s: EmojiState) => s.fetchMyEmojiPacks);
  const pack = downloadedPacks[packId];

  const [isAdding, setIsAdding] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const isInMyCollection = myEmojiPackIds.has(packId);

  useEffect(() => {
    fetchEmojiPack(packId);
    fetchMyEmojiPacks();
  }, [packId, fetchEmojiPack, fetchMyEmojiPacks]);

  const handleAddToMyEmojis = async () => {
    setIsAdding(true);
    setActionMsg(null);
    setActionError(null);
    try {
      await addToMyCollection(packId);
      setActionMsg('내 이모지에 추가되었습니다');
    } catch {
      setActionError('추가에 실패했습니다');
    } finally {
      setIsAdding(false);
    }
  };

  const handleRemoveFromMyEmojis = async () => {
    setIsRemoving(true);
    setActionMsg(null);
    setActionError(null);
    try {
      await removeFromMyCollection(packId);
      setActionMsg('내 이모지에서 제거되었습니다');
    } catch {
      setActionError('제거에 실패했습니다');
    } finally {
      setIsRemoving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div
        className="bg-dark-bg-elevated border border-dark-border rounded-2xl w-full max-w-lg max-h-[85vh] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 border-b border-dark-border">
          <h3 className="text-base font-semibold truncate">
            {pack ? pack.name : '로딩 중...'}
          </h3>
          <div className="flex items-center gap-1">
            {pack && (
              <button
                onClick={() => onReport(pack.id, pack.name)}
                className="p-1 rounded-lg hover:bg-dark-bg-tertiary transition-colors text-dark-text-tertiary hover:text-red-400"
                title="신고"
              >
                <Flag size={18} />
              </button>
            )}
            <button
              onClick={onClose}
              className="p-1 rounded-lg hover:bg-dark-bg-tertiary transition-colors text-dark-text-secondary hover:text-white"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {!pack ? (
            <div className="flex items-center justify-center py-12">
              <div className="animate-spin w-6 h-6 border-2 border-white border-t-transparent rounded-full" />
            </div>
          ) : (
            <>
              <div className="flex gap-4 mb-6">
                <div className="w-20 h-20 flex-shrink-0 bg-dark-bg-tertiary rounded-xl flex items-center justify-center">
                  {pack.thumbnailUrl ? (
                    <img
                      src={pack.thumbnailUrl}
                      alt={pack.name}
                      className="w-full h-full object-cover rounded-xl"
                    />
                  ) : (
                    <span className="text-3xl">😊</span>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-dark-text-secondary">
                    {pack.description || '설명 없음'}
                  </p>
                  <div className="flex items-center gap-4 mt-2">
                    <span className="text-xs text-dark-text-tertiary">
                      이모지 {pack.emojiCount}개
                    </span>
                    <div className="flex items-center gap-1 text-dark-text-tertiary">
                      <Download size={12} />
                      <span className="text-xs">
                        {pack.downloadCount >= 1000
                          ? `${(pack.downloadCount / 1000).toFixed(1)}k`
                          : pack.downloadCount}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Hashtags display */}
              {pack.hashtags && pack.hashtags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mb-4">
                  {pack.hashtags.map((tag: string) => (
                    <span
                      key={tag}
                      className="text-xs px-2 py-0.5 bg-dark-bg-tertiary text-dark-text-secondary rounded-full"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}

              <h4 className="text-sm font-semibold text-dark-text-secondary mb-3">이모지 목록</h4>
              {pack.emojis && pack.emojis.length > 0 ? (
                <div className="grid grid-cols-4 sm:grid-cols-5 gap-3">
                  {pack.emojis.map((emoji: Emoji) => (
                    <div
                      key={emoji.id}
                      className="flex flex-col items-center gap-1.5 p-2 rounded-lg hover:bg-dark-bg-tertiary transition-colors"
                    >
                      <img
                        src={emoji.imageUrl}
                        alt={emoji.name}
                        className="w-10 h-10 object-contain"
                      />
                      <span className="text-[10px] text-dark-text-tertiary text-center truncate w-full">
                        {emoji.name}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-dark-text-tertiary text-center py-4">
                  이모지가 없습니다
                </p>
              )}

              {/* Personal emoji collection section */}
              <div className="mt-6 pt-4 border-t border-dark-border">
                {isInMyCollection ? (
                  <button
                    onClick={handleRemoveFromMyEmojis}
                    disabled={isRemoving}
                    className="w-full py-2.5 bg-red-500/10 text-red-400 border border-red-500/30 rounded-lg text-sm font-medium hover:bg-red-500/20 disabled:opacity-30 transition-colors"
                  >
                    {isRemoving ? '제거 중...' : '내 이모지에서 제거'}
                  </button>
                ) : (
                  <button
                    onClick={handleAddToMyEmojis}
                    disabled={isAdding}
                    className="w-full py-2.5 bg-white text-black rounded-lg text-sm font-medium hover:bg-gray-200 disabled:opacity-30 transition-colors"
                  >
                    {isAdding ? '추가 중...' : '내 이모지에 추가'}
                  </button>
                )}
                {actionMsg && (
                  <p className="text-xs text-green-400 mt-2 text-center">{actionMsg}</p>
                )}
                {actionError && (
                  <p className="text-xs text-red-400 mt-2 text-center">{actionError}</p>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function CreateEmojiPackModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: () => void;
}) {
  const createEmojiPack = useEmojiStore((s: EmojiState) => s.createEmojiPack);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<'reaction' | 'standard'>('standard');
  const [hashtags, setHashtags] = useState<string[]>([]);
  const [hashtagInput, setHashtagInput] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [thumbnailPreview, setThumbnailPreview] = useState('');
  const [thumbnailUploading, setThumbnailUploading] = useState(false);
  const [emojis, setEmojis] = useState<EmojiEntry[]>([
    { name: '', imageUrl: '', file: null, uploading: false, previewUrl: '' },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const thumbnailInputRef = useRef<HTMLInputElement>(null);
  const emojiInputRefs = useRef<Record<number, HTMLInputElement | null>>({});

  const handleAddHashtag = () => {
    const tag = hashtagInput.trim().replace(/^#/, '').toLowerCase();
    if (!tag || hashtags.length >= 10 || hashtags.includes(tag)) return;
    setHashtags((prev) => [...prev, tag]);
    setHashtagInput('');
  };

  const handleHashtagKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      handleAddHashtag();
    }
  };

  const removeHashtag = (tag: string) => {
    setHashtags((prev) => prev.filter((t) => t !== tag));
  };

  const handleThumbnailSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setThumbnailUploading(true);
    setThumbnailPreview(URL.createObjectURL(file));
    try {
      const url = await uploadFileWithPresignedUrl(file);
      setThumbnailUrl(url);
    } catch {
      setError('썸네일 업로드에 실패했습니다');
      setThumbnailPreview('');
    } finally {
      setThumbnailUploading(false);
    }
  };

  const handleEmojiImageSelect = async (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setEmojis((prev) => {
      const next = [...prev];
      next[index] = {
        ...next[index],
        file,
        uploading: true,
        previewUrl: URL.createObjectURL(file),
      };
      return next;
    });
    try {
      const url = await uploadFileWithPresignedUrl(file);
      setEmojis((prev) => {
        const next = [...prev];
        next[index] = { ...next[index], imageUrl: url, uploading: false };
        return next;
      });
    } catch {
      setEmojis((prev) => {
        const next = [...prev];
        next[index] = { ...next[index], uploading: false, previewUrl: '' };
        return next;
      });
      setError('이모지 이미지 업로드에 실패했습니다');
    }
  };

  const addEmojiRow = () => {
    setEmojis((prev) => [
      ...prev,
      { name: '', imageUrl: '', file: null, uploading: false, previewUrl: '' },
    ]);
  };

  const removeEmojiRow = (index: number) => {
    setEmojis((prev) => prev.filter((_, i) => i !== index));
  };

  const updateEmojiName = (index: number, value: string) => {
    setEmojis((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], name: value };
      return next;
    });
  };

  const canSubmit =
    name.trim().length > 0 &&
    thumbnailUrl &&
    !thumbnailUploading &&
    emojis.length > 0 &&
    emojis.every((em) => em.name.trim() && em.imageUrl && !em.uploading) &&
    !submitting;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError('');
    try {
      await createEmojiPack({
        name: name.trim(),
        description: description.trim() || undefined,
        thumbnailUrl,
        hashtags: hashtags.length > 0 ? hashtags : undefined,
        category,
        emojis: emojis.map((em, i) => ({
          name: em.name.trim(),
          imageUrl: em.imageUrl,
          order: i,
        })),
      });
      onCreated();
    } catch {
      setError('이모지 팩 생성에 실패했습니다');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div
        className="bg-dark-bg-elevated border border-dark-border rounded-2xl w-full max-w-lg max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 border-b border-dark-border">
          <h3 className="text-base font-semibold">이모지 팩 만들기</h3>
          <div className="flex items-center gap-1">
            <button
              onClick={onClose}
              className="p-1 rounded-lg hover:bg-dark-bg-tertiary transition-colors text-dark-text-secondary hover:text-white"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-dark-text-secondary mb-1.5">
              팩 이름 <span className="text-red-400">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, 30))}
              placeholder="이모지 팩 이름"
              className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-white placeholder:text-dark-text-tertiary focus:outline-none focus:border-white transition-colors"
            />
            <p className="text-[10px] text-dark-text-tertiary mt-1 text-right">{name.length}/30</p>
          </div>

          <div>
            <label className="block text-xs font-medium text-dark-text-secondary mb-1.5">
              설명
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value.slice(0, 200))}
              placeholder="이모지 팩에 대한 설명 (선택)"
              rows={2}
              className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-white placeholder:text-dark-text-tertiary focus:outline-none focus:border-white transition-colors resize-none"
            />
            <p className="text-[10px] text-dark-text-tertiary mt-1 text-right">{description.length}/200</p>
          </div>

          {/* Category selector */}
          <div>
            <label className="block text-xs font-medium text-dark-text-secondary mb-1.5">
              카테고리 <span className="text-red-400">*</span>
            </label>
            <div className="flex gap-3">
              <label
                className={`flex-1 flex items-center gap-2 px-3 py-2.5 rounded-lg border cursor-pointer transition-colors ${
                  category === 'standard'
                    ? 'border-white bg-dark-bg-tertiary'
                    : 'border-dark-border bg-dark-bg-tertiary hover:border-dark-text-tertiary'
                }`}
              >
                <input
                  type="radio"
                  name="category"
                  value="standard"
                  checked={category === 'standard'}
                  onChange={() => setCategory('standard')}
                  className="sr-only"
                />
                <div className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center ${
                  category === 'standard' ? 'border-white' : 'border-dark-text-tertiary'
                }`}>
                  {category === 'standard' && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                </div>
                <div>
                  <span className="text-sm text-white">기본</span>
                  <p className="text-[10px] text-dark-text-tertiary">512x512px, 투명 배경, GIF 지원</p>
                </div>
              </label>
              <label
                className={`flex-1 flex items-center gap-2 px-3 py-2.5 rounded-lg border cursor-pointer transition-colors ${
                  category === 'reaction'
                    ? 'border-white bg-dark-bg-tertiary'
                    : 'border-dark-border bg-dark-bg-tertiary hover:border-dark-text-tertiary'
                }`}
              >
                <input
                  type="radio"
                  name="category"
                  value="reaction"
                  checked={category === 'reaction'}
                  onChange={() => setCategory('reaction')}
                  className="sr-only"
                />
                <div className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center ${
                  category === 'reaction' ? 'border-white' : 'border-dark-text-tertiary'
                }`}>
                  {category === 'reaction' && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                </div>
                <div>
                  <span className="text-sm text-white">반응용</span>
                  <p className="text-[10px] text-dark-text-tertiary">32x32px, 투명 배경, GIF 지원</p>
                </div>
              </label>
            </div>
          </div>

          {/* Hashtag input */}
          <div>
            <label className="block text-xs font-medium text-dark-text-secondary mb-1.5">
              해시태그
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Hash size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-dark-text-tertiary" />
                <input
                  type="text"
                  value={hashtagInput}
                  onChange={(e) => setHashtagInput(e.target.value.slice(0, 30))}
                  onKeyDown={handleHashtagKeyDown}
                  placeholder="해시태그 입력 후 Enter"
                  className="w-full pl-8 pr-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-white placeholder:text-dark-text-tertiary focus:outline-none focus:border-white transition-colors"
                />
              </div>
              <button
                type="button"
                onClick={handleAddHashtag}
                disabled={!hashtagInput.trim() || hashtags.length >= 10}
                className="px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-dark-text-secondary hover:text-white disabled:opacity-30 transition-colors"
              >
                추가
              </button>
            </div>
            {hashtags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {hashtags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 text-xs px-2 py-0.5 bg-dark-bg-tertiary text-dark-text-secondary rounded-full"
                  >
                    #{tag}
                    <button
                      type="button"
                      onClick={() => removeHashtag(tag)}
                      className="text-dark-text-tertiary hover:text-red-400 transition-colors"
                    >
                      <X size={10} />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <p className="text-[10px] text-dark-text-tertiary mt-1 text-right">{hashtags.length}/10</p>
          </div>

          <div>
            <label className="block text-xs font-medium text-dark-text-secondary mb-1.5">
              썸네일 <span className="text-red-400">*</span>
            </label>
            <input
              ref={thumbnailInputRef}
              type="file"
              accept="image/*"
              onChange={handleThumbnailSelect}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => thumbnailInputRef.current?.click()}
              className="w-full h-28 bg-dark-bg-tertiary border border-dark-border border-dashed rounded-lg flex flex-col items-center justify-center hover:border-dark-text-tertiary transition-colors overflow-hidden"
            >
              {thumbnailPreview ? (
                <img
                  src={thumbnailPreview}
                  alt="썸네일 미리보기"
                  className="w-full h-full object-cover"
                />
              ) : thumbnailUploading ? (
                <div className="animate-spin w-5 h-5 border-2 border-white border-t-transparent rounded-full" />
              ) : (
                <>
                  <Upload size={20} className="text-dark-text-tertiary mb-1" />
                  <span className="text-xs text-dark-text-tertiary">클릭하여 썸네일 업로드</span>
                </>
              )}
            </button>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-medium text-dark-text-secondary">
                이모지 목록 <span className="text-red-400">*</span>
                <span className="ml-1.5 font-normal text-dark-text-tertiary">
                  (권장: {category === 'reaction' ? '32x32px' : '512x512px'}, 투명 배경)
                </span>
              </label>
              <button
                type="button"
                onClick={addEmojiRow}
                className="flex items-center gap-1 px-2 py-1 text-xs text-dark-text-secondary hover:text-white transition-colors"
              >
                <Plus size={14} />
                이모지 추가
              </button>
            </div>

            <div className="space-y-2">
              {emojis.map((emoji, index) => (
                <div key={index} className="flex items-center gap-2">
                  <input
                    ref={(el) => {
                      emojiInputRefs.current[index] = el;
                    }}
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleEmojiImageSelect(index, e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => emojiInputRefs.current[index]?.click()}
                    className="w-10 h-10 flex-shrink-0 bg-dark-bg-tertiary border border-dark-border rounded-lg flex items-center justify-center hover:border-dark-text-tertiary transition-colors overflow-hidden"
                  >
                    {emoji.previewUrl ? (
                      <img
                        src={emoji.previewUrl}
                        alt="이모지 미리보기"
                        className="w-full h-full object-contain"
                      />
                    ) : emoji.uploading ? (
                      <div className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
                    ) : (
                      <Upload size={14} className="text-dark-text-tertiary" />
                    )}
                  </button>
                  <input
                    type="text"
                    value={emoji.name}
                    onChange={(e) => updateEmojiName(index, e.target.value)}
                    placeholder="이모지 이름"
                    className="flex-1 px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-white placeholder:text-dark-text-tertiary focus:outline-none focus:border-white transition-colors"
                  />
                  {emojis.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeEmojiRow(index)}
                      className="p-1.5 text-dark-text-tertiary hover:text-red-400 transition-colors"
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {error && (
            <p className="text-xs text-red-400">{error}</p>
          )}
        </div>

        <div className="p-4 border-t border-dark-border">
          <button
            onClick={handleSubmit}
            disabled={!canSubmit}
            className="w-full py-2.5 bg-white text-black rounded-lg text-sm font-medium hover:bg-gray-200 disabled:opacity-30 transition-colors"
          >
            {submitting ? '생성 중...' : '이모지 팩 만들기'}
          </button>
        </div>
      </div>
    </div>
  );
}
