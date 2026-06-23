import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Edit3,
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  Save,
  Type,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Heading,
  Image,
  Upload,
  Minus,
  MoveVertical,
  Bold,
  Italic,
} from 'lucide-react';
import { getPresignedUrl } from '@anon-chat/shared';

/* ──────────────────────────── Types ──────────────────────────── */

interface Block {
  id: string;
  type: 'heading' | 'text' | 'divider' | 'image' | 'spacer';
  content?: string;
  level?: 'h2' | 'h3';
  color?: string;
  align?: 'left' | 'center' | 'right';
  bold?: boolean;
  italic?: boolean;
  height?: number;
}

interface CustomPage {
  id: string;
  title: string;
  blocks: Block[];
}

/** Legacy format that stored raw HTML in `content` */
interface LegacyPage {
  id: string;
  title: string;
  content: string;
}

interface ProfileCustomEditorProps {
  userId: string;
  isOwner: boolean;
}

/* ──────────────────────────── Constants ──────────────────────────── */

const STORAGE_KEY_PREFIX = 'anonchat_profile_custom_';
const MAX_PAGES = 10;

const PRESET_COLORS = [
  { value: '#eeeeee', label: '밝은 회색' },
  { value: '#aaaaaa', label: '회색' },
  { value: '#f87171', label: '빨강' },
  { value: '#60a5fa', label: '파랑' },
  { value: '#4ade80', label: '초록' },
  { value: '#facc15', label: '노랑' },
];

/* ──────────────────────────── Helpers ──────────────────────────── */

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

/** Strip all HTML tags from a string, returning plain text. */
function stripHtml(html: string): string {
  // Replace <br>, <br/>, <br /> and block-level closing tags with newlines
  let text = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|h[1-6]|li|tr)>/gi, '\n');
  // Remove all remaining HTML tags
  text = text.replace(/<[^>]*>/g, '');
  // Decode common HTML entities
  text = text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
  // Collapse multiple newlines
  text = text.replace(/\n{3,}/g, '\n\n').trim();
  return text;
}

/** Migrate a legacy page (HTML content string) to the new block format. */
function migrateLegacyPage(legacy: LegacyPage): CustomPage {
  const plainText = stripHtml(legacy.content);
  const blocks: Block[] = plainText
    ? [
        {
          id: generateId(),
          type: 'text' as const,
          content: plainText,
          color: '#eeeeee',
          align: 'left' as const,
        },
      ]
    : [];
  return {
    id: legacy.id,
    title: legacy.title,
    blocks,
  };
}

/* ──────────────────────────── Storage ──────────────────────────── */

function loadPages(userId: string): CustomPage[] {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_PREFIX + userId);
    if (!saved) return [];
    const parsed = JSON.parse(saved) as (CustomPage | LegacyPage)[];
    return parsed.map((page) => {
      // Detect legacy format: has `content` string and no `blocks` array
      if ('content' in page && typeof (page as LegacyPage).content === 'string' && !('blocks' in page)) {
        return migrateLegacyPage(page as LegacyPage);
      }
      return page as CustomPage;
    });
  } catch {
    return [];
  }
}

function savePages(userId: string, pages: CustomPage[]) {
  localStorage.setItem(STORAGE_KEY_PREFIX + userId, JSON.stringify(pages));
}

/* ──────────────────────────── Block Factories ──────────────────────────── */

function createBlock(type: Block['type']): Block {
  const base = { id: generateId(), type };
  switch (type) {
    case 'heading':
      return { ...base, type: 'heading', content: '제목', level: 'h2' };
    case 'text':
      return { ...base, type: 'text', content: '텍스트를 입력하세요', color: '#eeeeee', align: 'left' };
    case 'divider':
      return { ...base, type: 'divider' };
    case 'image':
      return { ...base, type: 'image', content: '' };
    case 'spacer':
      return { ...base, type: 'spacer', height: 24 };
    default:
      return { ...base, type: 'text', content: '' };
  }
}

/* ──────────────────────────── Block Renderer (View) ──────────────────────────── */

function RenderBlock({ block }: { block: Block }) {
  switch (block.type) {
    case 'heading': {
      const style: React.CSSProperties = {
        color: '#eeeeee',
        textAlign: (block.align as React.CSSProperties['textAlign']) || 'left',
      };
      if (block.level === 'h3') {
        return (
          <h3 className="text-base font-semibold mb-1" style={style}>
            {block.content}
          </h3>
        );
      }
      return (
        <h2 className="text-lg font-bold mb-1" style={style}>
          {block.content}
        </h2>
      );
    }

    case 'text': {
      const style: React.CSSProperties = {
        color: block.color || '#eeeeee',
        textAlign: (block.align as React.CSSProperties['textAlign']) || 'left',
        fontWeight: block.bold ? 'bold' : 'normal',
        fontStyle: block.italic ? 'italic' : 'normal',
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
        fontSize: '13px',
        lineHeight: '1.6',
      };
      return (
        <p style={style}>
          {block.content}
        </p>
      );
    }

    case 'divider':
      return <hr className="border-dark-border/50 my-2" />;

    case 'image':
      return block.content ? (
        <div className="my-1">
          <img
            src={block.content}
            alt=""
            className="max-w-full h-auto"
            style={{ display: 'block' }}
            onError={(e) => {
              (e.target as HTMLImageElement).style.display = 'none';
            }}
          />
        </div>
      ) : null;

    case 'spacer':
      return <div style={{ height: block.height || 24 }} />;

    default:
      return null;
  }
}

/* ──────────────────────────── Block Editor (Single Block) ──────────────────────────── */

interface BlockEditorProps {
  block: Block;
  onChange: (updated: Block) => void;
  onDelete: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  isFirst: boolean;
  isLast: boolean;
}

function BlockEditor({ block, onChange, onDelete, onMoveUp, onMoveDown, isFirst, isLast }: BlockEditorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isImageUploading, setIsImageUploading] = useState(false);
  const imageFileRef = useRef<HTMLInputElement>(null);

  const update = (partial: Partial<Block>) => {
    onChange({ ...block, ...partial });
  };

  const handleImageFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsImageUploading(true);
    try {
      const result = await getPresignedUrl({
        fileName: file.name,
        fileType: file.type,
        fileSize: file.size,
        purpose: 'chat-image',
      });
      await fetch(result.data.uploadUrl, {
        method: 'PUT',
        body: file,
        headers: { 'Content-Type': file.type },
      });
      update({ content: result.data.fileUrl });
    } catch {
      alert('이미지 업로드에 실패했습니다');
    } finally {
      setIsImageUploading(false);
      if (imageFileRef.current) imageFileRef.current.value = '';
    }
  };

  return (
    <div className="border border-dark-border/40 bg-dark-bg-secondary/30 mb-1">
      {/* Block header bar */}
      <div className="flex items-center justify-between px-2 py-1 bg-dark-bg-tertiary/50 border-b border-dark-border/20">
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] text-dark-text-tertiary uppercase tracking-wider font-mono">
            {block.type === 'heading' && '제목'}
            {block.type === 'text' && '텍스트'}
            {block.type === 'divider' && '구분선'}
            {block.type === 'image' && '이미지'}
            {block.type === 'spacer' && '여백'}
          </span>
          <button
            onClick={() => setIsOpen(!isOpen)}
            className="p-0.5 text-dark-text-tertiary hover:text-white transition-colors"
            title={isOpen ? '접기' : '편집'}
          >
            <Edit3 size={10} />
          </button>
        </div>
        <div className="flex items-center gap-0.5">
          {!isFirst && (
            <button
              onClick={onMoveUp}
              className="p-0.5 text-dark-text-tertiary hover:text-white transition-colors"
              title="위로"
            >
              <ChevronUp size={12} />
            </button>
          )}
          {!isLast && (
            <button
              onClick={onMoveDown}
              className="p-0.5 text-dark-text-tertiary hover:text-white transition-colors"
              title="아래로"
            >
              <ChevronDown size={12} />
            </button>
          )}
          <button
            onClick={onDelete}
            className="p-0.5 text-red-400/70 hover:text-red-400 transition-colors ml-1"
            title="삭제"
          >
            <Trash2 size={10} />
          </button>
        </div>
      </div>

      {/* Block preview (always visible) */}
      {!isOpen && (
        <div
          className="px-2 py-1.5 cursor-pointer hover:bg-dark-bg-tertiary/20 transition-colors"
          onClick={() => setIsOpen(true)}
        >
          <RenderBlock block={block} />
        </div>
      )}

      {/* Block edit form (when open) */}
      {isOpen && (
        <div className="p-2 space-y-2">
          {/* Heading editor */}
          {block.type === 'heading' && (
            <>
              <input
                type="text"
                value={block.content || ''}
                onChange={(e) => update({ content: e.target.value })}
                placeholder="제목 텍스트"
                className="w-full px-2 py-1.5 bg-dark-bg border border-dark-border text-xs text-white focus:outline-none focus:border-gray-500"
              />
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-dark-text-tertiary">크기:</span>
                <button
                  onClick={() => update({ level: 'h2' })}
                  className={`px-2 py-0.5 text-[10px] border transition-colors ${
                    block.level === 'h2'
                      ? 'bg-white text-black border-white'
                      : 'bg-dark-bg-tertiary text-dark-text-tertiary border-dark-border hover:text-white'
                  }`}
                >
                  H2
                </button>
                <button
                  onClick={() => update({ level: 'h3' })}
                  className={`px-2 py-0.5 text-[10px] border transition-colors ${
                    block.level === 'h3'
                      ? 'bg-white text-black border-white'
                      : 'bg-dark-bg-tertiary text-dark-text-tertiary border-dark-border hover:text-white'
                  }`}
                >
                  H3
                </button>
              </div>
            </>
          )}

          {/* Text editor */}
          {block.type === 'text' && (
            <>
              <textarea
                value={block.content || ''}
                onChange={(e) => update({ content: e.target.value })}
                placeholder="텍스트 내용"
                rows={3}
                className="w-full px-2 py-1.5 bg-dark-bg border border-dark-border text-xs text-white focus:outline-none focus:border-gray-500 resize-y"
              />
              {/* Style controls */}
              <div className="flex items-center gap-3 flex-wrap">
                {/* Bold / Italic */}
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => update({ bold: !block.bold })}
                    className={`p-1 border transition-colors ${
                      block.bold
                        ? 'bg-white text-black border-white'
                        : 'bg-dark-bg-tertiary text-dark-text-tertiary border-dark-border hover:text-white'
                    }`}
                    title="굵게"
                  >
                    <Bold size={10} />
                  </button>
                  <button
                    onClick={() => update({ italic: !block.italic })}
                    className={`p-1 border transition-colors ${
                      block.italic
                        ? 'bg-white text-black border-white'
                        : 'bg-dark-bg-tertiary text-dark-text-tertiary border-dark-border hover:text-white'
                    }`}
                    title="기울임"
                  >
                    <Italic size={10} />
                  </button>
                </div>

                {/* Alignment */}
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => update({ align: 'left' })}
                    className={`p-1 border transition-colors ${
                      (!block.align || block.align === 'left')
                        ? 'bg-white text-black border-white'
                        : 'bg-dark-bg-tertiary text-dark-text-tertiary border-dark-border hover:text-white'
                    }`}
                    title="왼쪽"
                  >
                    <AlignLeft size={10} />
                  </button>
                  <button
                    onClick={() => update({ align: 'center' })}
                    className={`p-1 border transition-colors ${
                      block.align === 'center'
                        ? 'bg-white text-black border-white'
                        : 'bg-dark-bg-tertiary text-dark-text-tertiary border-dark-border hover:text-white'
                    }`}
                    title="가운데"
                  >
                    <AlignCenter size={10} />
                  </button>
                  <button
                    onClick={() => update({ align: 'right' })}
                    className={`p-1 border transition-colors ${
                      block.align === 'right'
                        ? 'bg-white text-black border-white'
                        : 'bg-dark-bg-tertiary text-dark-text-tertiary border-dark-border hover:text-white'
                    }`}
                    title="오른쪽"
                  >
                    <AlignRight size={10} />
                  </button>
                </div>

                {/* Color */}
                <div className="flex items-center gap-1">
                  <span className="text-[10px] text-dark-text-tertiary">색:</span>
                  {PRESET_COLORS.map((c) => (
                    <button
                      key={c.value}
                      onClick={() => update({ color: c.value })}
                      className={`w-4 h-4 border transition-all ${
                        block.color === c.value
                          ? 'border-white scale-110'
                          : 'border-dark-border/50 hover:border-dark-border'
                      }`}
                      style={{ backgroundColor: c.value }}
                      title={c.label}
                    />
                  ))}
                </div>
              </div>
            </>
          )}

          {/* Image editor */}
          {block.type === 'image' && (
            <div>
              <div className="flex items-center gap-2 mb-1.5">
                <button
                  onClick={() => imageFileRef.current?.click()}
                  disabled={isImageUploading}
                  className="flex items-center gap-1 px-2.5 py-1.5 bg-dark-bg-tertiary border border-dark-border text-[10px] text-dark-text-secondary hover:text-white transition-colors disabled:opacity-50"
                >
                  {isImageUploading ? (
                    <div className="w-3 h-3 border border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <Upload size={10} />
                  )}
                  파일 업로드
                </button>
                <span className="text-[10px] text-dark-text-tertiary">또는 URL 직접 입력</span>
                <input
                  ref={imageFileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleImageFileUpload}
                />
              </div>
              <input
                type="text"
                value={block.content || ''}
                onChange={(e) => update({ content: e.target.value })}
                placeholder="이미지 URL (https://...)"
                className="w-full px-2 py-1.5 bg-dark-bg border border-dark-border text-xs text-white focus:outline-none focus:border-gray-500"
              />
              {block.content && (
                <div className="mt-2 p-1 bg-dark-bg border border-dark-border/30">
                  <img
                    src={block.content}
                    alt="미리보기"
                    className="max-w-full max-h-32 h-auto"
                    onError={(e) => {
                      (e.target as HTMLImageElement).style.display = 'none';
                    }}
                  />
                </div>
              )}
            </div>
          )}

          {/* Spacer editor */}
          {block.type === 'spacer' && (
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-dark-text-tertiary">높이:</span>
              <input
                type="range"
                min={8}
                max={80}
                step={4}
                value={block.height || 24}
                onChange={(e) => update({ height: Number(e.target.value) })}
                className="flex-1 accent-white"
              />
              <span className="text-[10px] text-dark-text-tertiary font-mono w-8 text-right">
                {block.height || 24}px
              </span>
            </div>
          )}

          {/* Divider has no settings, just show preview */}
          {block.type === 'divider' && (
            <div className="py-1">
              <hr className="border-dark-border/50" />
              <p className="text-[10px] text-dark-text-tertiary mt-1">구분선 (설정 없음)</p>
            </div>
          )}

          {/* Collapse button */}
          <div className="flex justify-end">
            <button
              onClick={() => setIsOpen(false)}
              className="px-2 py-0.5 text-[10px] text-dark-text-tertiary border border-dark-border/40 hover:text-white transition-colors"
            >
              접기
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ──────────────────────────── Add Block Toolbar ──────────────────────────── */

interface AddBlockToolbarProps {
  onAdd: (type: Block['type']) => void;
}

function AddBlockToolbar({ onAdd }: AddBlockToolbarProps) {
  const buttons: { type: Block['type']; icon: React.ReactNode; label: string }[] = [
    { type: 'heading', icon: <Heading size={11} />, label: '제목' },
    { type: 'text', icon: <Type size={11} />, label: '텍스트' },
    { type: 'divider', icon: <Minus size={11} />, label: '구분선' },
    { type: 'image', icon: <Image size={11} />, label: '이미지' },
    { type: 'spacer', icon: <MoveVertical size={11} />, label: '여백' },
  ];

  return (
    <div className="flex items-center gap-1 flex-wrap">
      <span className="text-[10px] text-dark-text-tertiary mr-1">블록 추가:</span>
      {buttons.map((btn) => (
        <button
          key={btn.type}
          onClick={() => onAdd(btn.type)}
          className="flex items-center gap-1 px-2 py-1 text-[10px] bg-dark-bg-tertiary border border-dark-border/40 text-dark-text-tertiary hover:text-white hover:border-dark-border transition-colors"
          title={btn.label}
        >
          {btn.icon}
          {btn.label}
        </button>
      ))}
    </div>
  );
}

/* ──────────────────────────── Main Component ──────────────────────────── */

export default function ProfileCustomEditor({ userId, isOwner }: ProfileCustomEditorProps) {
  const [pages, setPages] = useState<CustomPage[]>(() => loadPages(userId));
  const [activePageIdx, setActivePageIdx] = useState(0);
  const [isEditing, setIsEditing] = useState(false);
  const [editBlocks, setEditBlocks] = useState<Block[]>([]);
  const [editTitle, setEditTitle] = useState('');

  // Sync pages from storage on userId change
  useEffect(() => {
    setPages(loadPages(userId));
    setActivePageIdx(0);
    setIsEditing(false);
  }, [userId]);

  const activePage = pages[activePageIdx] || null;

  /* ── Page Management ── */

  const handleAddPage = () => {
    if (pages.length >= MAX_PAGES) return;
    const newPage: CustomPage = {
      id: generateId(),
      title: '새 페이지',
      blocks: [
        createBlock('heading'),
        createBlock('text'),
      ],
    };
    const updated = [...pages, newPage];
    setPages(updated);
    savePages(userId, updated);
    setActivePageIdx(updated.length - 1);
    setEditBlocks(newPage.blocks);
    setEditTitle(newPage.title);
    setIsEditing(true);
  };

  const handleDeletePage = (idx: number) => {
    if (!confirm('이 페이지를 삭제하시겠습니까?')) return;
    const updated = pages.filter((_, i) => i !== idx);
    setPages(updated);
    savePages(userId, updated);
    if (activePageIdx >= updated.length) {
      setActivePageIdx(Math.max(0, updated.length - 1));
    }
    setIsEditing(false);
  };

  const handleStartEdit = () => {
    if (!activePage) return;
    setEditBlocks(activePage.blocks.map((b) => ({ ...b })));
    setEditTitle(activePage.title);
    setIsEditing(true);
  };

  const handleSave = () => {
    if (!activePage) return;
    const updated = pages.map((p, i) =>
      i === activePageIdx
        ? { ...p, title: editTitle.trim() || p.title, blocks: editBlocks }
        : p
    );
    setPages(updated);
    savePages(userId, updated);
    setIsEditing(false);
  };

  const handleCancel = () => {
    setIsEditing(false);
  };

  /* ── Block Management ── */

  const handleAddBlock = useCallback((type: Block['type']) => {
    setEditBlocks((prev) => [...prev, createBlock(type)]);
  }, []);

  const handleUpdateBlock = useCallback((blockId: string, updated: Block) => {
    setEditBlocks((prev) => prev.map((b) => (b.id === blockId ? updated : b)));
  }, []);

  const handleDeleteBlock = useCallback((blockId: string) => {
    setEditBlocks((prev) => prev.filter((b) => b.id !== blockId));
  }, []);

  const handleMoveBlock = useCallback((blockId: string, direction: 'up' | 'down') => {
    setEditBlocks((prev) => {
      const idx = prev.findIndex((b) => b.id === blockId);
      if (idx < 0) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
      return next;
    });
  }, []);

  /* ── Render ── */

  // No pages and not owner = nothing to show
  if (pages.length === 0 && !isOwner) return null;

  return (
    <div className="mb-1" style={{ background: 'linear-gradient(to bottom, rgba(255,255,255,0.03) 0%, transparent 100%)' }}>
      {/* Sidebar + Content layout */}
      <div className="flex min-h-[120px]">
        {/* ── Left Sidebar: Page list ── */}
        <div className="w-36 flex-shrink-0 border-r border-dark-border/20 bg-dark-bg-tertiary/20">
          <div className="py-2">
            {pages.map((page, idx) => (
              <button
                key={page.id}
                onClick={() => {
                  setActivePageIdx(idx);
                  setIsEditing(false);
                }}
                className={`w-full flex items-center gap-1.5 px-3 py-2 text-xs text-left transition-colors ${
                  idx === activePageIdx
                    ? 'bg-white/[0.06] text-white border-l-2 border-l-white'
                    : 'text-dark-text-tertiary hover:text-dark-text-secondary hover:bg-white/[0.02] border-l-2 border-l-transparent'
                }`}
              >
                <span className="truncate">{page.title}</span>
              </button>
            ))}
          </div>
          {isOwner && pages.length < MAX_PAGES && (
            <div className="px-2 pb-2">
              <button
                onClick={handleAddPage}
                className="w-full flex items-center justify-center gap-1 px-2 py-1.5 text-[10px] text-dark-text-tertiary hover:text-white border border-dashed border-dark-border/40 hover:border-dark-border transition-colors"
                title="페이지 추가"
              >
                <Plus size={10} />
                페이지 추가
              </button>
            </div>
          )}
        </div>

        {/* ── Center Content ── */}
        <div className="flex-1 min-w-0">
          {pages.length === 0 ? (
            isOwner ? (
              <div className="p-6 text-center">
                <p className="text-xs text-dark-text-tertiary mb-3">
                  커스텀 페이지를 추가하여 프로필을 꾸며보세요
                </p>
                <button
                  onClick={handleAddPage}
                  className="px-4 py-2 bg-dark-bg-tertiary border border-dark-border text-xs text-dark-text-secondary hover:text-white transition-colors"
                >
                  <Plus size={12} className="inline mr-1" />
                  첫 페이지 만들기
                </button>
              </div>
            ) : null
          ) : isEditing && isOwner ? (
            /* ── Editor Mode ── */
            <div>
              {/* Editor toolbar */}
              <div className="flex items-center justify-between px-3 py-1.5 bg-dark-bg-tertiary/60 border-b border-dark-border/30">
                <div className="flex items-center gap-2">
                  <Edit3 size={12} className="text-dark-text-tertiary" />
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    maxLength={30}
                    placeholder="페이지 제목"
                    className="px-2 py-0.5 bg-dark-bg-elevated border border-dark-border text-xs text-white focus:outline-none focus:border-gray-500 w-32"
                  />
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => handleDeletePage(activePageIdx)}
                    className="px-2 py-1 text-[10px] border border-dark-border text-red-400 hover:text-red-300 hover:border-red-400 transition-colors"
                  >
                    <Trash2 size={10} className="inline mr-0.5" />
                    삭제
                  </button>
                </div>
              </div>

              {/* Block list */}
              <div className="p-2 max-h-[500px] overflow-y-auto">
                {editBlocks.length === 0 && (
                  <div className="py-6 text-center text-xs text-dark-text-tertiary">
                    블록을 추가하여 콘텐츠를 만드세요
                  </div>
                )}
                {editBlocks.map((block, idx) => (
                  <BlockEditor
                    key={block.id}
                    block={block}
                    onChange={(updated) => handleUpdateBlock(block.id, updated)}
                    onDelete={() => handleDeleteBlock(block.id)}
                    onMoveUp={() => handleMoveBlock(block.id, 'up')}
                    onMoveDown={() => handleMoveBlock(block.id, 'down')}
                    isFirst={idx === 0}
                    isLast={idx === editBlocks.length - 1}
                  />
                ))}

                {/* Add block toolbar */}
                <div className="mt-2 pt-2 border-t border-dark-border/20">
                  <AddBlockToolbar onAdd={handleAddBlock} />
                </div>
              </div>

              {/* Save/Cancel buttons */}
              <div className="flex items-center justify-end gap-2 px-3 py-2 border-t border-dark-border/30 bg-dark-bg-tertiary/40">
                <button
                  onClick={handleCancel}
                  className="px-3 py-1.5 bg-dark-bg-tertiary text-dark-text-secondary text-xs border border-dark-border hover:text-white transition-colors"
                >
                  취소
                </button>
                <button
                  onClick={handleSave}
                  className="px-3 py-1.5 bg-white text-black text-xs font-medium"
                >
                  <Save size={10} className="inline mr-0.5" />
                  저장
                </button>
              </div>
            </div>
          ) : activePage ? (
            /* ── View Mode ── */
            <div className="relative group">
              {/* Rendered blocks */}
              <div className="p-3 min-h-[60px]">
                {activePage.blocks.length === 0 && (
                  <p className="text-xs text-dark-text-tertiary text-center py-2">
                    (빈 페이지)
                  </p>
                )}
                {activePage.blocks.map((block) => (
                  <RenderBlock key={block.id} block={block} />
                ))}
              </div>

              {/* Edit button overlay (owner only) */}
              {isOwner && (
                <button
                  onClick={handleStartEdit}
                  className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 p-1.5 bg-dark-bg-tertiary/90 border border-dark-border text-dark-text-tertiary hover:text-white transition-all"
                >
                  <Edit3 size={12} />
                </button>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
