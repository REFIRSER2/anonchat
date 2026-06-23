import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ChevronLeft, Bold, Italic, Underline, Strikethrough, Heading2,
  Quote, Code, Link2, Image as ImageIcon, Lock, Loader2,
} from 'lucide-react';
import { useBoardStore, getPresignedUrl, verifyPostPassword } from '@anon-chat/shared';
import type { BoardState } from '@anon-chat/shared';

export default function PostEditorPage() {
  const { boardId } = useParams<{ boardId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const editPostId = searchParams.get('edit');
  const isEditMode = !!editPostId;

  // Board store
  const currentBoard = useBoardStore((s: BoardState) => s.currentBoard);
  const currentPost = useBoardStore((s: BoardState) => s.currentPost);
  const fetchBoard = useBoardStore((s: BoardState) => s.fetchBoard);
  const fetchPost = useBoardStore((s: BoardState) => s.fetchPost);
  const createPost = useBoardStore((s: BoardState) => s.createPost);
  const updatePost = useBoardStore((s: BoardState) => s.updatePost);
  const setCurrentPost = useBoardStore((s: BoardState) => s.setCurrentPost);

  // Form state
  const [title, setTitle] = useState('');
  const [usePassword, setUsePassword] = useState(false);
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoadingPost, setIsLoadingPost] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Edit-mode password verification
  const [needsPasswordVerify, setNeedsPasswordVerify] = useState(false);
  const [verifyPasswordInput, setVerifyPasswordInput] = useState('');
  const [verifyPasswordError, setVerifyPasswordError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [passwordVerified, setPasswordVerified] = useState(false);

  // Image upload
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  const editorRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Fetch board
  useEffect(() => {
    if (boardId) fetchBoard(boardId);
  }, [boardId, fetchBoard]);

  // Fetch post for edit mode
  useEffect(() => {
    if (isEditMode && editPostId) {
      setIsLoadingPost(true);
      fetchPost(editPostId)
        .then(() => setIsLoadingPost(false))
        .catch(() => setIsLoadingPost(false));
    }
    return () => {
      setCurrentPost(null);
    };
  }, [isEditMode, editPostId, fetchPost, setCurrentPost]);

  // Populate form when post loads in edit mode
  useEffect(() => {
    if (isEditMode && currentPost) {
      setTitle(currentPost.title);
      if (editorRef.current) {
        editorRef.current.innerHTML = currentPost.content;
      }
      if (currentPost.hasPassword) {
        setNeedsPasswordVerify(true);
      }
    }
  }, [isEditMode, currentPost]);

  // Password verification for edit
  const handleVerifyPassword = useCallback(async () => {
    if (!editPostId || !verifyPasswordInput || isVerifying) return;
    setIsVerifying(true);
    setVerifyPasswordError('');
    try {
      const result = await verifyPostPassword(editPostId, verifyPasswordInput);
      if (result.data.verified) {
        setPasswordVerified(true);
        setNeedsPasswordVerify(false);
      } else {
        setVerifyPasswordError('비밀번호가 일치하지 않습니다');
      }
    } catch {
      setVerifyPasswordError('비밀번호 확인 중 오류가 발생했습니다');
    } finally {
      setIsVerifying(false);
    }
  }, [editPostId, verifyPasswordInput, isVerifying]);

  // Toolbar exec command
  const execCmd = useCallback((cmd: string, value?: string) => {
    document.execCommand(cmd, false, value);
    editorRef.current?.focus();
  }, []);

  // Code wrap
  const handleCode = useCallback(() => {
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      const selectedText = range.toString();
      if (selectedText) {
        const code = document.createElement('code');
        code.textContent = selectedText;
        range.deleteContents();
        range.insertNode(code);
        // Move cursor after code element
        range.setStartAfter(code);
        range.setEndAfter(code);
        selection.removeAllRanges();
        selection.addRange(range);
      }
    }
    editorRef.current?.focus();
  }, []);

  // Link insert
  const handleLink = useCallback(() => {
    const url = prompt('URL을 입력하세요:');
    if (url) {
      execCmd('createLink', url);
    }
  }, [execCmd]);

  // Image upload
  const handleImageUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingImage(true);
    try {
      const presigned = await getPresignedUrl({
        fileName: file.name,
        fileType: file.type,
        fileSize: file.size,
        purpose: 'chat-image',
      });

      await fetch(presigned.data.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      });

      execCmd('insertImage', presigned.data.fileUrl);
    } catch {
      setError('이미지 업로드에 실패했습니다');
      setTimeout(() => setError(null), 3000);
    } finally {
      setIsUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }, [execCmd]);

  // Submit
  const handleSubmit = useCallback(async () => {
    if (!boardId || isSubmitting) return;

    const content = editorRef.current?.innerHTML?.trim() || '';
    const trimmedTitle = title.trim();

    if (!trimmedTitle) {
      setError('제목을 입력하세요');
      setTimeout(() => setError(null), 3000);
      return;
    }
    if (!content || content === '<br>') {
      setError('내용을 입력하세요');
      setTimeout(() => setError(null), 3000);
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      if (isEditMode && editPostId) {
        // Update post
        const data: { title?: string; content?: string; password?: string } = {
          title: trimmedTitle,
          content,
        };
        if (usePassword && password.length >= 6) {
          data.password = password;
        }
        await updatePost(editPostId, data);
        navigate(`/boards/${boardId}/post/${editPostId}`);
      } else {
        // Create new post
        const data: { title: string; content: string; password?: string } = {
          title: trimmedTitle,
          content,
        };
        if (usePassword && password.length >= 6) {
          data.password = password;
        }
        const newPost = await createPost(boardId, data);
        navigate(`/boards/${boardId}/post/${newPost.id}`);
      }
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || '게시글 저장에 실패했습니다');
    } finally {
      setIsSubmitting(false);
    }
  }, [boardId, title, password, usePassword, isSubmitting, isEditMode, editPostId, createPost, updatePost, navigate]);

  // Password verification screen for edit mode
  if (isEditMode && needsPasswordVerify && !passwordVerified) {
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
          <span className="text-sm font-bold text-dark-text">글 수정</span>
        </div>

        <div className="flex-1 flex items-center justify-center">
          <div className="w-full max-w-sm mx-4 p-6">
            <Lock size={32} className="mx-auto mb-4 text-dark-text-tertiary" />
            <h2 className="text-sm font-bold text-dark-text text-center mb-1">비밀번호 확인</h2>
            <p className="text-xs text-dark-text-tertiary text-center mb-5">
              글을 수정하려면 비밀번호를 입력하세요
            </p>
            <input
              type="password"
              value={verifyPasswordInput}
              onChange={(e) => setVerifyPasswordInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleVerifyPassword();
              }}
              placeholder="비밀번호"
              className="w-full px-3 py-2 bg-dark-bg-secondary border border-dark-border text-dark-text text-sm placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text-tertiary transition-colors mb-2"
              autoFocus
            />
            {verifyPasswordError && (
              <p className="text-xs text-red-400 mb-2">{verifyPasswordError}</p>
            )}
            <button
              onClick={handleVerifyPassword}
              disabled={!verifyPasswordInput || isVerifying}
              className="w-full py-2.5 bg-dark-text text-dark-bg text-sm font-semibold hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity flex items-center justify-center gap-2 mt-2"
            >
              {isVerifying && <Loader2 size={14} className="animate-spin" />}
              확인
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Loading state
  if (isEditMode && isLoadingPost) {
    return (
      <div className="flex flex-col h-full bg-dark-bg">
        <div className="flex items-center gap-3 px-4 h-12 border-b border-dark-border bg-dark-bg flex-shrink-0">
          <button
            onClick={() => navigate(`/boards/${boardId}`)}
            className="p-1 hover:bg-dark-bg-tertiary transition-colors"
          >
            <ChevronLeft size={20} className="text-dark-text-secondary" />
          </button>
          <span className="text-sm font-bold text-dark-text">글 수정</span>
        </div>
        <div className="flex items-center justify-center flex-1">
          <Loader2 size={24} className="animate-spin text-dark-text-tertiary" />
        </div>
      </div>
    );
  }

  const toolbarButtons = [
    { icon: <Bold size={16} />, action: () => execCmd('bold'), title: '굵게' },
    { icon: <Italic size={16} />, action: () => execCmd('italic'), title: '기울임' },
    { icon: <Underline size={16} />, action: () => execCmd('underline'), title: '밑줄' },
    { icon: <Strikethrough size={16} />, action: () => execCmd('strikethrough'), title: '취소선' },
    { type: 'separator' as const },
    { icon: <Heading2 size={16} />, action: () => execCmd('formatBlock', 'h2'), title: '제목' },
    { icon: <Quote size={16} />, action: () => execCmd('formatBlock', 'blockquote'), title: '인용' },
    { icon: <Code size={16} />, action: handleCode, title: '코드' },
    { type: 'separator' as const },
    { icon: <Link2 size={16} />, action: handleLink, title: '링크' },
    {
      icon: isUploadingImage ? <Loader2 size={16} className="animate-spin" /> : <ImageIcon size={16} />,
      action: () => fileInputRef.current?.click(),
      title: '이미지',
      disabled: isUploadingImage,
    },
  ];

  return (
    <div className="flex flex-col h-full bg-dark-bg">
      {/* Editor styles */}
      <style>{`
        .board-post-editor {
          min-height: 300px;
          outline: none;
          line-height: 1.7;
        }
        .board-post-editor h2 {
          font-size: 1.25rem;
          font-weight: 700;
          margin: 0.5em 0;
        }
        .board-post-editor blockquote {
          border-left: 3px solid rgba(255,255,255,0.2);
          padding-left: 1rem;
          color: rgba(255,255,255,0.6);
        }
        .board-post-editor code {
          background: rgba(255,255,255,0.06);
          padding: 0.1em 0.3em;
          font-family: monospace;
        }
        .board-post-editor img {
          max-width: 100%;
          margin: 0.5em 0;
        }
        .board-post-editor a {
          color: #60a5fa;
          text-decoration: underline;
        }
        .board-post-editor p {
          margin-bottom: 0.5em;
        }
        .board-post-editor:empty::before {
          content: attr(data-placeholder);
          color: var(--color-text-tertiary);
          pointer-events: none;
        }
      `}</style>

      {/* Header */}
      <div className="flex items-center gap-3 px-4 h-12 border-b border-dark-border bg-dark-bg flex-shrink-0">
        <button
          onClick={() => navigate(`/boards/${boardId}`)}
          className="p-1 hover:bg-dark-bg-tertiary transition-colors"
        >
          <ChevronLeft size={20} className="text-dark-text-secondary" />
        </button>
        <span className="text-sm font-bold text-dark-text truncate flex-1">
          {isEditMode ? '글 수정' : '글쓰기'}
        </span>
        <button
          onClick={handleSubmit}
          disabled={isSubmitting || !title.trim()}
          className="px-4 py-1.5 bg-dark-text text-dark-bg text-xs font-semibold hover:opacity-90 disabled:opacity-30 disabled:cursor-not-allowed transition-opacity flex items-center gap-1.5"
        >
          {isSubmitting && <Loader2 size={12} className="animate-spin" />}
          등록
        </button>
      </div>

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto">
          {/* Error message */}
          {error && (
            <div className="mx-5 mt-3 px-3 py-2 bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-medium">
              {error}
            </div>
          )}

          {/* Title input */}
          <div className="px-5 pt-5 pb-3 border-b border-dark-border">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value.slice(0, 100))}
              placeholder="제목을 입력하세요"
              maxLength={100}
              className="w-full text-lg font-bold bg-transparent text-dark-text placeholder:text-dark-text-tertiary focus:outline-none"
            />
            <p className="text-[10px] text-dark-text-tertiary mt-1.5 text-right tabular-nums">
              {title.length}/100
            </p>
          </div>

          {/* Toolbar */}
          <div className="flex items-center gap-0.5 px-5 py-2 border-b border-dark-border overflow-x-auto">
            {toolbarButtons.map((btn, idx) => {
              if ('type' in btn && btn.type === 'separator') {
                return (
                  <div
                    key={`sep-${idx}`}
                    className="w-px h-5 bg-dark-border mx-1 flex-shrink-0"
                  />
                );
              }
              const b = btn as { icon: React.ReactNode; action: () => void; title: string; disabled?: boolean };
              return (
                <button
                  key={b.title}
                  onClick={b.action}
                  disabled={b.disabled}
                  title={b.title}
                  className="p-2 text-dark-text-secondary hover:text-dark-text hover:bg-dark-bg-tertiary disabled:opacity-30 transition-colors flex-shrink-0"
                >
                  {b.icon}
                </button>
              );
            })}
          </div>

          {/* Content editor */}
          <div className="px-5 py-4">
            <div
              ref={editorRef}
              contentEditable
              data-placeholder="내용을 입력하세요..."
              className="board-post-editor text-dark-text text-sm"
              onInput={() => {
                // Trigger re-render for submit button state if needed
              }}
            />
          </div>

          {/* Password setting */}
          <div className="px-5 py-4 border-t border-dark-border">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={usePassword}
                onChange={(e) => {
                  setUsePassword(e.target.checked);
                  if (!e.target.checked) setPassword('');
                }}
                className="w-4 h-4 accent-white bg-dark-bg-secondary border-dark-border"
              />
              <Lock size={14} className="text-dark-text-tertiary" />
              <span className="text-sm text-dark-text-secondary font-medium">
                비밀번호 설정
              </span>
            </label>

            {usePassword && (
              <div className="mt-3 ml-6">
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="비밀번호 (6자 이상)"
                  minLength={6}
                  className="w-full max-w-xs px-3 py-2 bg-dark-bg-secondary border border-dark-border text-dark-text text-sm placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text-tertiary transition-colors"
                />
                <p className="text-[11px] text-dark-text-tertiary mt-1.5 leading-relaxed">
                  비밀번호를 설정하면 본인만 글을 수정/삭제할 수 있습니다
                </p>
                {usePassword && password.length > 0 && password.length < 6 && (
                  <p className="text-[11px] text-red-400 mt-1">
                    비밀번호는 6자 이상이어야 합니다
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Hidden file input for image upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleImageUpload}
        className="hidden"
      />
    </div>
  );
}
