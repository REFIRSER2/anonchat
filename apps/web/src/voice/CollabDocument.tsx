import { useState, useEffect, useRef, useCallback } from 'react';
import {
  FileText, Download, Bold, Italic, Underline, Strikethrough,
  Heading1, Heading2, Heading3, List, ListOrdered,
  AlignLeft, AlignCenter, AlignRight, Code, Type
} from 'lucide-react';
import { getSocket } from '@anon-chat/shared';
import type { VoiceParticipant } from '@anon-chat/shared';

interface CollabDocumentProps {
  channelId: string;
  emitter: ((event: string, data: unknown) => void) | null;
  onCollabEvent?: (handler: (payload: { fromUserId: string; action: string; data: unknown }) => void) => (() => void);
  participants?: VoiceParticipant[];
}

interface CursorInfo {
  userId: string;
  position: number;
  color: string;
}

const CURSOR_COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#a855f7', '#f97316'];

export default function CollabDocument({ channelId, emitter, onCollabEvent, participants }: CollabDocumentProps) {
  const [content, setContent] = useState('');
  const [remoteCursors, setRemoteCursors] = useState<CursorInfo[]>([]);
  const [lastAuthorId, setLastAuthorId] = useState<string>('');
  const [lastAuthorNickname, setLastAuthorNickname] = useState<string>('');
  const editorRef = useRef<HTMLDivElement>(null);
  const isRemoteUpdate = useRef(false);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const colorRef = useRef<HTMLInputElement>(null);

  // Resolve lastAuthorId to nickname via participants
  useEffect(() => {
    if (!lastAuthorId || !participants) {
      setLastAuthorNickname('');
      return;
    }
    const p = participants.find((p) => p.userId === lastAuthorId);
    setLastAuthorNickname(p?.nickname ?? lastAuthorId.slice(0, 8));
  }, [lastAuthorId, participants]);

  // New joiner sync
  useEffect(() => {
    const socket = getSocket();
    socket.emit('collab:sync-request', { channelId });
    const handler = (data: { document: { content: string; lastAuthorId: string } }) => {
      if (data.document?.content) {
        isRemoteUpdate.current = true;
        setContent(data.document.content);
        if (editorRef.current) {
          editorRef.current.innerHTML = data.document.content;
        }
        setLastAuthorId(data.document.lastAuthorId || '');
        requestAnimationFrame(() => { isRemoteUpdate.current = false; });
      }
    };
    socket.on('collab:sync-response', handler);
    return () => { socket.off('collab:sync-response', handler); };
  }, [channelId]);

  const broadcastEdit = useCallback((html: string) => {
    emitter?.('collab:document', { channelId, action: 'edit', data: { content: html, cursorPos: 0 } });
  }, [emitter, channelId]);

  // Listen for remote document events
  useEffect(() => {
    if (!onCollabEvent) return;
    const unsub = onCollabEvent((payload) => {
      if (payload.action === 'edit') {
        const data = payload.data as { content: string; cursorPos: number };
        isRemoteUpdate.current = true;
        setContent(data.content);
        if (editorRef.current) {
          // Save cursor position before remote update
          const sel = window.getSelection();
          const hadFocus = document.activeElement === editorRef.current;
          editorRef.current.innerHTML = data.content;
          // Restore cursor to end if editor was focused
          if (hadFocus && sel) {
            sel.selectAllChildren(editorRef.current);
            sel.collapseToEnd();
          }
        }
        setLastAuthorId(payload.fromUserId);
        setRemoteCursors((prev) => {
          const existing = prev.find((c) => c.userId === payload.fromUserId);
          if (existing) {
            return prev.map((c) => c.userId === payload.fromUserId ? { ...c, position: data.cursorPos } : c);
          }
          const colorIdx = prev.length % CURSOR_COLORS.length;
          return [...prev, { userId: payload.fromUserId, position: data.cursorPos, color: CURSOR_COLORS[colorIdx] }];
        });
        requestAnimationFrame(() => { isRemoteUpdate.current = false; });
      } else if (payload.action === 'clear') {
        isRemoteUpdate.current = true;
        setContent('');
        if (editorRef.current) {
          editorRef.current.innerHTML = '';
        }
        setLastAuthorId('');
        requestAnimationFrame(() => { isRemoteUpdate.current = false; });
      }
    });
    return unsub;
  }, [onCollabEvent]);

  const handleInput = useCallback(() => {
    if (isRemoteUpdate.current) return;
    const html = editorRef.current?.innerHTML || '';
    setContent(html);
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => broadcastEdit(html), 50);
  }, [broadcastEdit]);

  const execFormat = useCallback((cmd: string, value?: string) => {
    document.execCommand(cmd, false, value);
    editorRef.current?.focus();
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => {
      broadcastEdit(editorRef.current?.innerHTML || '');
    }, 50);
  }, [broadcastEdit]);

  const toggleHeading = useCallback((tag: string) => {
    const sel = window.getSelection();
    if (sel && sel.anchorNode) {
      const el = sel.anchorNode.nodeType === 1
        ? sel.anchorNode as HTMLElement
        : sel.anchorNode.parentElement;
      const current = el?.closest('h1, h2, h3');
      if (current && current.tagName.toLowerCase() === tag) {
        document.execCommand('formatBlock', false, '<p>');
      } else {
        document.execCommand('formatBlock', false, `<${tag}>`);
      }
    } else {
      document.execCommand('formatBlock', false, `<${tag}>`);
    }
    editorRef.current?.focus();
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => {
      broadcastEdit(editorRef.current?.innerHTML || '');
    }, 50);
  }, [broadcastEdit]);

  const toggleCodeBlock = useCallback(() => {
    const sel = window.getSelection();
    if (sel && sel.anchorNode) {
      const el = sel.anchorNode.nodeType === 1
        ? sel.anchorNode as HTMLElement
        : sel.anchorNode.parentElement;
      const pre = el?.closest('pre');
      if (pre) {
        document.execCommand('formatBlock', false, '<p>');
      } else {
        document.execCommand('formatBlock', false, '<pre>');
      }
    } else {
      document.execCommand('formatBlock', false, '<pre>');
    }
    editorRef.current?.focus();
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => {
      broadcastEdit(editorRef.current?.innerHTML || '');
    }, 50);
  }, [broadcastEdit]);

  const handleTextColor = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    execFormat('foreColor', e.target.value);
  }, [execFormat]);

  const handleClear = () => {
    setContent('');
    setLastAuthorId('');
    if (editorRef.current) {
      editorRef.current.innerHTML = '';
    }
    emitter?.('collab:document', { channelId, action: 'clear', data: null });
  };

  const handleExport = () => {
    const html = editorRef.current?.innerHTML || '';
    const fullHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>공유 문서</title><style>body{font-family:sans-serif;padding:20px;max-width:800px;margin:0 auto;}</style></head><body>${html}</body></html>`;
    const blob = new Blob([fullHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `collab-doc-${new Date().toISOString().slice(0, 10)}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const charCount = content.replace(/<[^>]*>/g, '').length;

  function FormatBtn({ cmd, icon, title, value }: { cmd: string; icon: React.ReactNode; title: string; value?: string }) {
    return (
      <button
        onMouseDown={(e) => { e.preventDefault(); execFormat(cmd, value); }}
        className="p-1.5 rounded text-dark-text-tertiary hover:text-dark-text hover:bg-dark-bg-tertiary transition-colors"
        title={title}
      >
        {icon}
      </button>
    );
  }

  return (
    <div className="flex flex-col h-full bg-dark-bg">
      {/* Formatting Toolbar */}
      <div className="flex items-center gap-0.5 px-2 py-1.5 border-b border-dark-border bg-dark-bg-secondary flex-wrap">
        <FormatBtn cmd="bold" icon={<Bold size={13} />} title="굵게" />
        <FormatBtn cmd="italic" icon={<Italic size={13} />} title="기울임" />
        <FormatBtn cmd="underline" icon={<Underline size={13} />} title="밑줄" />
        <FormatBtn cmd="strikeThrough" icon={<Strikethrough size={13} />} title="취소선" />

        <div className="w-px h-4 bg-dark-border mx-1" />

        <button
          onMouseDown={(e) => { e.preventDefault(); toggleHeading('h1'); }}
          className="p-1.5 rounded text-dark-text-tertiary hover:text-dark-text hover:bg-dark-bg-tertiary transition-colors"
          title="제목 1"
        >
          <Heading1 size={13} />
        </button>
        <button
          onMouseDown={(e) => { e.preventDefault(); toggleHeading('h2'); }}
          className="p-1.5 rounded text-dark-text-tertiary hover:text-dark-text hover:bg-dark-bg-tertiary transition-colors"
          title="제목 2"
        >
          <Heading2 size={13} />
        </button>
        <button
          onMouseDown={(e) => { e.preventDefault(); toggleHeading('h3'); }}
          className="p-1.5 rounded text-dark-text-tertiary hover:text-dark-text hover:bg-dark-bg-tertiary transition-colors"
          title="제목 3"
        >
          <Heading3 size={13} />
        </button>
        <button
          onMouseDown={(e) => { e.preventDefault(); toggleHeading('p'); }}
          className="p-1.5 rounded text-dark-text-tertiary hover:text-dark-text hover:bg-dark-bg-tertiary transition-colors"
          title="본문"
        >
          <Type size={13} />
        </button>

        <div className="w-px h-4 bg-dark-border mx-1" />

        <FormatBtn cmd="insertUnorderedList" icon={<List size={13} />} title="글머리 기호" />
        <FormatBtn cmd="insertOrderedList" icon={<ListOrdered size={13} />} title="번호 매기기" />

        <div className="w-px h-4 bg-dark-border mx-1" />

        <FormatBtn cmd="justifyLeft" icon={<AlignLeft size={13} />} title="왼쪽 정렬" />
        <FormatBtn cmd="justifyCenter" icon={<AlignCenter size={13} />} title="가운데 정렬" />
        <FormatBtn cmd="justifyRight" icon={<AlignRight size={13} />} title="오른쪽 정렬" />

        <div className="w-px h-4 bg-dark-border mx-1" />

        <button
          onMouseDown={(e) => { e.preventDefault(); toggleCodeBlock(); }}
          className="p-1.5 rounded text-dark-text-tertiary hover:text-dark-text hover:bg-dark-bg-tertiary transition-colors"
          title="코드 블록"
        >
          <Code size={13} />
        </button>

        <div className="relative">
          <button
            onMouseDown={(e) => { e.preventDefault(); colorRef.current?.click(); }}
            className="p-1.5 rounded text-dark-text-tertiary hover:text-dark-text hover:bg-dark-bg-tertiary transition-colors"
            title="글자 색상"
          >
            <span className="text-[11px] font-bold leading-none">A</span>
          </button>
          <input
            ref={colorRef}
            type="color"
            className="absolute w-0 h-0 opacity-0 pointer-events-none"
            onChange={handleTextColor}
            tabIndex={-1}
          />
        </div>
      </div>

      {/* Status Bar */}
      <div className="flex items-center gap-2 px-3 py-1.5 border-b border-dark-border bg-dark-bg-secondary">
        <FileText size={14} className="text-dark-text-secondary" />
        <span className="text-xs font-medium text-dark-text-secondary">공유 문서</span>
        {remoteCursors.length > 0 && (
          <div className="flex items-center gap-1 ml-2">
            {remoteCursors.map((c) => (
              <div key={c.userId} className="w-2 h-2 rounded-full" style={{ backgroundColor: c.color }} title={c.userId} />
            ))}
            <span className="text-[9px] text-dark-text-tertiary">{remoteCursors.length}명 편집 중</span>
          </div>
        )}
        {lastAuthorNickname && (
          <span className="text-[9px] text-dark-text-tertiary ml-2">
            마지막 작성자: {lastAuthorNickname}
          </span>
        )}
        <div className="flex-1" />
        <span className="text-[9px] text-dark-text-tertiary">{charCount}자</span>
        <button
          onMouseDown={(e) => { e.preventDefault(); handleExport(); }}
          className="p-1.5 rounded text-dark-text-tertiary hover:text-dark-text hover:bg-dark-bg-tertiary transition-colors"
          title="내보내기 (.html)"
        >
          <Download size={13} />
        </button>
        <button
          onMouseDown={(e) => { e.preventDefault(); handleClear(); }}
          className="px-2 py-1 text-[10px] text-red-400 hover:bg-red-500/10 rounded transition-colors"
        >
          초기화
        </button>
      </div>

      {/* Rich Text Editor */}
      <div className="flex-1 relative overflow-auto">
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          onInput={handleInput}
          data-placeholder="여기에 함께 작성하세요..."
          className={[
            'w-full h-full p-4 focus:outline-none',
            'text-sm text-dark-text leading-relaxed',
            'empty:before:content-[attr(data-placeholder)] empty:before:text-dark-text-tertiary empty:before:pointer-events-none',
            '[&_h1]:text-xl [&_h1]:font-bold [&_h1]:mb-2',
            '[&_h2]:text-lg [&_h2]:font-semibold [&_h2]:mb-1.5',
            '[&_h3]:text-base [&_h3]:font-medium [&_h3]:mb-1',
            '[&_ul]:list-disc [&_ul]:pl-5',
            '[&_ol]:list-decimal [&_ol]:pl-5',
            '[&_pre]:bg-dark-bg-tertiary [&_pre]:p-2 [&_pre]:rounded [&_pre]:font-mono [&_pre]:text-xs',
            '[&_a]:text-blue-400 [&_a]:underline',
          ].join(' ')}
          spellCheck={false}
        />
      </div>
    </div>
  );
}
