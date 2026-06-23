import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import {
  useRoomStore,
  useAuthStore,
  getRoomAnnouncement,
  updateRoomAnnouncement,
  createPoll,
  createStandaloneThread,
  getMembers,
  getThreads,
  getThread,
  getThreadMessages,
  getThreadMembers,
  addThreadMember,
  getSocket,
  SOCKET_EVENTS,
  SERVER_EVENTS,
} from '@anon-chat/shared';
import type { Room, RoomState, AuthState, RoomMember, Thread, ThreadMessage, ThreadMemberPermission } from '@anon-chat/shared';
import { X, Plus, BarChart3, Users, Search, Crown, MessageSquare, Archive, Send, Shield } from 'lucide-react';
import {
  RoomSettingsModal,
  AnnouncementDetailModal,
  AnnouncementEditorModal,
} from './ChatPage';

const closeWindow = () => {
  (window as any).electronAPI?.windowClose?.();
};

const openChildWindow = (route: string, options?: { width?: number; height?: number; title?: string }) => {
  (window as any).electronAPI?.openWindow(route, options);
};

const broadcastDataUpdate = (payload: { type: string; roomId: string }) => {
  (window as any).electronAPI?.broadcastDataUpdate?.(payload);
};

/** Hook to listen for cross-window data update events from Electron */
function useDataUpdateListener(
  roomId: string,
  handlers: Record<string, () => void>
) {
  // Use a ref to always have the latest handlers without re-subscribing
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    const handleDataUpdate = (payload: any) => {
      if (payload?.roomId !== roomId) return;
      const handler = handlersRef.current[payload?.type];
      if (handler) handler();
    };
    const cleanup = (window as any).electronAPI?.onDataUpdate?.(handleDataUpdate);
    return () => {
      if (typeof cleanup === 'function') cleanup();
    };
  }, [roomId]);
}

export default function ChatPanelPage() {
  const { roomId, panelType } = useParams<{ roomId: string; panelType: string }>();
  const currentRoom = useRoomStore((s: RoomState) => s.currentRoom);
  const fetchRoom = useRoomStore((s: RoomState) => s.fetchRoom);

  useEffect(() => {
    if (roomId) fetchRoom(roomId);
  }, [roomId, fetchRoom]);

  if (!roomId) {
    return (
      <div className="flex items-center justify-center h-screen bg-dark-bg-secondary text-white text-sm">
        잘못된 접근입니다.
      </div>
    );
  }

  if (!currentRoom) {
    return (
      <div className="flex items-center justify-center h-screen bg-dark-bg-secondary text-white">
        <div className="animate-spin w-6 h-6 border-2 border-white border-t-transparent rounded-full" />
      </div>
    );
  }

  switch (panelType) {
    case 'settings':
      return <SettingsPanel roomId={roomId} room={currentRoom} />;
    case 'members':
      return <MembersPanel roomId={roomId} />;
    case 'threads':
      return <ThreadsPanel roomId={roomId} />;
    case 'info':
      return <InfoPanel roomId={roomId} room={currentRoom} />;
    case 'announcements':
      return <AnnouncementsPanel roomId={roomId} room={currentRoom} />;
    case 'announcement-edit':
      return <AnnouncementEditPanel roomId={roomId} />;
    case 'poll':
      return <PollPanel roomId={roomId} />;
    case 'thread-create':
      return <ThreadCreatePanel roomId={roomId} />;
    case 'thread':
      return <ThreadViewPanel roomId={roomId} />;
    default:
      return (
        <div className="flex items-center justify-center h-screen bg-dark-bg-secondary text-white text-sm">
          알 수 없는 패널입니다.
        </div>
      );
  }
}

/* ─── Settings Panel ──────────────────────────────────────────────── */

function SettingsPanel({ roomId, room }: { roomId: string; room: Room }) {
  return (
    <div className="h-screen bg-dark-bg-secondary text-white">
      <RoomSettingsModal roomId={roomId} room={room} onClose={closeWindow} />
    </div>
  );
}

/* ─── Members Panel ──────────────────────────────────────────────── */

function MembersPanel({ roomId }: { roomId: string }) {
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  const roleLabel = (role: string) => role === 'owner' ? '방장' : role === 'admin' ? '관리자' : '멤버';

  useEffect(() => {
    getMembers(roomId)
      .then((r) => setMembers(r.data || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [roomId]);

  const filtered = members.filter(
    (m) => !searchQuery || m.nickname.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="h-screen bg-dark-bg-secondary text-dark-text flex flex-col">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-3 border-b border-dark-border">
        <Users size={16} className="text-dark-text-secondary" />
        <h3 className="text-sm font-semibold flex-1">멤버 ({members.length})</h3>
        <button onClick={closeWindow} className="p-1 hover:bg-dark-bg-tertiary rounded-lg">
          <X size={16} className="text-dark-text-secondary" />
        </button>
      </div>

      {/* Search */}
      <div className="px-3 pt-3 pb-1">
        <div className="relative">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-dark-text-tertiary" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="닉네임으로 검색..."
            className="w-full pl-8 pr-3 py-1.5 bg-dark-bg-tertiary border border-dark-border rounded-lg text-xs text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text/30 transition-colors"
          />
          {searchQuery && (
            <button onClick={() => setSearchQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-dark-text-tertiary hover:text-dark-text">
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-1">
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <div className="animate-spin w-5 h-5 border-2 border-dark-text-tertiary border-t-transparent rounded-full" />
          </div>
        ) : filtered.length === 0 ? (
          <p className="text-xs text-dark-text-tertiary text-center py-8">멤버가 없습니다</p>
        ) : (
          filtered.map((m) => (
            <div
              key={m.id}
              className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-dark-bg-tertiary transition-colors cursor-pointer"
              onClick={() => {
                const profileQuery = m.profileType === 'anonymous' ? '?profileType=anonymous' : '';
                openChildWindow(`/user/${m.userId}${profileQuery}`, {
                  width: 420,
                  height: 640,
                  title: `${m.nickname} 프로필`,
                });
              }}
            >
              <div className="w-7 h-7 rounded-full bg-dark-bg-tertiary border border-dark-border flex items-center justify-center flex-shrink-0">
                <span className="text-[10px] font-bold text-dark-text-secondary">{m.nickname[0]}</span>
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-xs font-medium truncate block">{m.nickname}</span>
                <div className="flex items-center gap-1">
                  <span className="text-[10px] text-dark-text-tertiary capitalize">{roleLabel(m.role)}</span>
                  {m.profileType === 'anonymous' && (
                    <span className="text-[9px] text-dark-text-tertiary bg-dark-bg-secondary px-1 py-0.5 rounded">익명</span>
                  )}
                </div>
              </div>
              {m.role === 'owner' && <Crown size={12} className="text-yellow-400 flex-shrink-0" />}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/* ─── Threads Panel ──────────────────────────────────────────────── */

function ThreadsPanel({ roomId }: { roomId: string }) {
  const user = useAuthStore((s: AuthState) => s.user);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchThreadsList = useCallback(() => {
    getThreads(roomId)
      .then((r) => setThreads(r.data || []))
      .catch(() => {});
  }, [roomId]);

  useEffect(() => {
    getThreads(roomId)
      .then((r) => setThreads(r.data || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [roomId]);

  // Listen for cross-window data updates (thread creation)
  useDataUpdateListener(roomId, {
    'thread-created': fetchThreadsList,
  });

  const handleOpenThread = async (thread: Thread) => {
    // Auto-join thread as member before opening
    if (user?.id) {
      try { await addThreadMember(thread.id, user.id); } catch { /* already a member */ }
    }
    openChildWindow(`/room/${roomId}/thread/${thread.id}?child=1`, {
      width: 420,
      height: 640,
      title: thread.title,
    });
  };

  return (
    <div className="h-screen bg-dark-bg-secondary text-dark-text flex flex-col">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-3 border-b border-dark-border">
        <MessageSquare size={16} className="text-blue-400" />
        <h3 className="text-sm font-semibold flex-1">세션 ({threads.length})</h3>
        <button onClick={closeWindow} className="p-1 hover:bg-dark-bg-tertiary rounded-lg">
          <X size={16} className="text-dark-text-secondary" />
        </button>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <div className="animate-spin w-5 h-5 border-2 border-dark-text-tertiary border-t-transparent rounded-full" />
          </div>
        ) : threads.length === 0 ? (
          <p className="text-xs text-dark-text-tertiary text-center py-8">세션이 없습니다</p>
        ) : (
          threads.map((t) => (
            <div
              key={t.id}
              onClick={() => handleOpenThread(t)}
              className="px-3 py-2 bg-dark-bg-tertiary rounded-lg cursor-pointer hover:bg-dark-bg-tertiary/80 transition-colors"
            >
              <div className="flex items-center gap-2">
                <MessageSquare size={12} className="text-blue-400 flex-shrink-0" />
                <span className="text-xs font-medium truncate flex-1">{t.title}</span>
              </div>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-[10px] text-dark-text-tertiary">{t.messageCount}개의 메시지</span>
                {t.isArchived && (
                  <span className="text-[9px] px-1.5 py-0.5 bg-dark-bg-secondary rounded text-dark-text-tertiary">보관됨</span>
                )}
              </div>
              {t.lastMessage && (
                <p className="text-[10px] text-dark-text-tertiary mt-1 truncate">{t.lastMessage.content}</p>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/* ─── Info Panel (Combined Announcements + Threads) ──────────────── */

function InfoPanel({ roomId, room }: { roomId: string; room: Room }) {
  const user = useAuthStore((s: AuthState) => s.user);
  const [tab, setTab] = useState<'announcements' | 'threads'>('announcements');
  const [announcement, setAnnouncement] = useState('');
  const [threads, setThreads] = useState<Thread[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchAnnouncement = useCallback(() => {
    getRoomAnnouncement(roomId)
      .then((r) => setAnnouncement(r.data?.announcementContent || ''))
      .catch(() => {});
  }, [roomId]);

  const fetchThreadsList = useCallback(() => {
    getThreads(roomId)
      .then((r) => setThreads(r.data || []))
      .catch(() => {});
  }, [roomId]);

  useEffect(() => {
    Promise.all([
      getRoomAnnouncement(roomId)
        .then((r) => setAnnouncement(r.data?.announcementContent || ''))
        .catch(() => {}),
      getThreads(roomId)
        .then((r) => setThreads(r.data || []))
        .catch(() => {}),
    ]).finally(() => setLoading(false));
  }, [roomId]);

  // Listen for cross-window data updates (announcement edits, thread creation)
  useDataUpdateListener(roomId, {
    'announcement-updated': fetchAnnouncement,
    'thread-created': fetchThreadsList,
  });

  const handleOpenThread = async (thread: Thread) => {
    // Auto-join thread as member before opening
    if (user?.id) {
      try { await addThreadMember(thread.id, user.id); } catch { /* already a member */ }
    }
    openChildWindow(`/room/${roomId}/thread/${thread.id}?child=1`, {
      width: 420,
      height: 640,
      title: thread.title,
    });
  };

  return (
    <div className="h-screen bg-dark-bg-secondary text-dark-text flex flex-col">
      {/* Header with tabs */}
      <div className="flex items-center gap-1 px-3 py-2.5 border-b border-dark-border">
        {(['announcements', 'threads'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className="flex-1 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors"
            style={
              tab === t
                ? { backgroundColor: 'var(--color-category-active)', color: 'var(--color-category-active-text)' }
                : { color: 'var(--color-category-inactive-text)' }
            }
          >
            {t === 'threads' ? '세션' : '공지'}
          </button>
        ))}
        <button onClick={closeWindow} className="p-1 hover:bg-dark-bg-tertiary rounded-lg ml-1 flex-shrink-0">
          <X size={14} className="text-dark-text-secondary" />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-3">
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <div className="animate-spin w-5 h-5 border-2 border-dark-text-tertiary border-t-transparent rounded-full" />
          </div>
        ) : tab === 'announcements' ? (
          <div>
            {room.createdBy === user?.id && (
              <button
                onClick={() => {
                  openChildWindow(`/room/${roomId}/panel/announcement-edit`, { width: 680, height: 700, title: '공지사항 편집' });
                }}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-2 mb-3 text-xs text-blue-400 border border-blue-500/30 rounded-lg hover:bg-blue-500/10 transition-colors"
              >
                공지 편집
              </button>
            )}
            {announcement ? (
              <div
                className="text-xs text-dark-text-primary cursor-pointer hover:bg-dark-bg-tertiary/50 rounded-lg p-2 transition-colors"
                onClick={() => {
                  openChildWindow(`/room/${roomId}/panel/announcements`, { width: 560, height: 640, title: '공지사항' });
                }}
              >
                <p className="line-clamp-5 whitespace-pre-wrap">{announcement}</p>
                <span className="text-[10px] text-blue-400 mt-1 block">전체 보기 →</span>
              </div>
            ) : (
              <p className="text-xs text-dark-text-tertiary text-center py-6">공지가 없습니다</p>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {threads.length === 0 ? (
              <p className="text-xs text-dark-text-tertiary text-center py-8">세션이 없습니다</p>
            ) : (
              threads.map((t) => (
                <div
                  key={t.id}
                  onClick={() => handleOpenThread(t)}
                  className="px-3 py-2 bg-dark-bg-tertiary rounded-lg cursor-pointer hover:bg-dark-bg-tertiary/80 transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <MessageSquare size={12} className="text-blue-400 flex-shrink-0" />
                    <span className="text-xs font-medium truncate flex-1">{t.title}</span>
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-[10px] text-dark-text-tertiary">{t.messageCount}개의 메시지</span>
                    {t.isArchived && (
                      <span className="text-[9px] px-1.5 py-0.5 bg-dark-bg-secondary rounded text-dark-text-tertiary">보관됨</span>
                    )}
                  </div>
                  {t.lastMessage && (
                    <p className="text-[10px] text-dark-text-tertiary mt-1 truncate">{t.lastMessage.content}</p>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Announcements Panel ─────────────────────────────────────────── */

function AnnouncementsPanel({ roomId, room }: { roomId: string; room: Room }) {
  const user = useAuthStore((s: AuthState) => s.user);
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);

  const fetchAnnouncement = useCallback(() => {
    getRoomAnnouncement(roomId)
      .then((r) => setContent(r.data?.announcementContent || ''))
      .catch(() => {});
  }, [roomId]);

  useEffect(() => {
    getRoomAnnouncement(roomId)
      .then((r) => {
        setContent(r.data?.announcementContent || '');
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [roomId]);

  // Listen for cross-window data updates (announcement edits)
  useDataUpdateListener(roomId, {
    'announcement-updated': fetchAnnouncement,
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-dark-bg-secondary text-white">
        <div className="animate-spin w-6 h-6 border-2 border-white border-t-transparent rounded-full" />
      </div>
    );
  }

  return (
    <div className="h-screen bg-dark-bg-secondary text-white">
      <AnnouncementDetailModal
        content={content}
        isOwner={room.createdBy === user?.id}
        onEdit={() => {
          openChildWindow(`/room/${roomId}/panel/announcement-edit`, {
            width: 680,
            height: 700,
            title: '공지사항 편집',
          });
          closeWindow();
        }}
        onClose={closeWindow}
        roomId={roomId}
      />
    </div>
  );
}

/* ─── Announcement Edit Panel ─────────────────────────────────────── */

function AnnouncementEditPanel({ roomId }: { roomId: string }) {
  const [content, setContent] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getRoomAnnouncement(roomId)
      .then((r) => {
        setContent(r.data?.announcementContent || '');
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [roomId]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await updateRoomAnnouncement(roomId, content);
      broadcastDataUpdate({ type: 'announcement-updated', roomId });
      closeWindow();
    } catch {
      alert('공지 저장에 실패했습니다.');
    }
    setIsSaving(false);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-dark-bg-secondary text-white">
        <div className="animate-spin w-6 h-6 border-2 border-white border-t-transparent rounded-full" />
      </div>
    );
  }

  return (
    <div className="h-screen bg-dark-bg-secondary text-white">
      <AnnouncementEditorModal
        value={content}
        onChange={setContent}
        isSaving={isSaving}
        onSave={handleSave}
        onClose={closeWindow}
        roomId={roomId}
      />
    </div>
  );
}

/* ─── Poll Panel ──────────────────────────────────────────────────── */

function PollPanel({ roomId }: { roomId: string }) {
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [pollIsMultiple, setPollIsMultiple] = useState(false);
  const [isCreating, setIsCreating] = useState(false);

  const handleCreate = async () => {
    if (!pollQuestion.trim() || pollOptions.filter((o) => o.trim()).length < 2) return;
    setIsCreating(true);
    try {
      await createPoll(roomId, {
        question: pollQuestion.trim(),
        options: pollOptions.filter((o) => o.trim()),
        isMultiple: pollIsMultiple,
      });
      closeWindow();
    } catch (err: any) {
      alert(err?.response?.data?.error?.message || '투표 생성에 실패했습니다.');
    }
    setIsCreating(false);
  };

  return (
    <div className="h-screen bg-dark-bg-secondary text-white flex items-center justify-center p-4">
      <div className="bg-dark-bg-elevated border border-dark-border rounded-xl shadow-lg p-4 w-full max-w-sm">
        {/* Header */}
        <div className="flex items-center gap-2 mb-3">
          <BarChart3 size={16} className="text-blue-400" />
          <h3 className="text-sm font-semibold flex-1">투표 만들기</h3>
          <button
            onClick={closeWindow}
            className="p-1 hover:bg-dark-bg-tertiary rounded-lg text-dark-text-tertiary hover:text-white"
          >
            <X size={14} />
          </button>
        </div>

        {/* Question */}
        <input
          type="text"
          value={pollQuestion}
          onChange={(e) => setPollQuestion(e.target.value)}
          placeholder="질문을 입력하세요..."
          maxLength={500}
          className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-white placeholder:text-dark-text-tertiary focus:outline-none focus:border-white transition-colors mb-3"
          autoFocus
        />

        {/* Options */}
        <div className="space-y-2 mb-3">
          <label className="text-[10px] text-dark-text-tertiary font-medium uppercase tracking-wide">
            선택지
          </label>
          {pollOptions.map((opt, i) => (
            <div key={i} className="flex items-center gap-2">
              <input
                type="text"
                value={opt}
                onChange={(e) => {
                  const newOpts = [...pollOptions];
                  newOpts[i] = e.target.value;
                  setPollOptions(newOpts);
                }}
                placeholder={`선택지 ${i + 1}`}
                maxLength={200}
                className="flex-1 px-3 py-1.5 bg-dark-bg-tertiary border border-dark-border rounded-lg text-xs text-white placeholder:text-dark-text-tertiary focus:outline-none focus:border-white transition-colors"
              />
              {pollOptions.length > 2 && (
                <button
                  onClick={() => setPollOptions(pollOptions.filter((_, j) => j !== i))}
                  className="text-dark-text-tertiary hover:text-red-400"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          ))}
          {pollOptions.length < 10 && (
            <button
              onClick={() => setPollOptions([...pollOptions, ''])}
              className="flex items-center gap-1 text-xs text-dark-text-secondary hover:text-white transition-colors"
            >
              <Plus size={14} /> 선택지 추가
            </button>
          )}
        </div>

        {/* Multiple choice toggle */}
        <label className="flex items-center gap-2 mb-4 cursor-pointer">
          <input
            type="checkbox"
            checked={pollIsMultiple}
            onChange={(e) => setPollIsMultiple(e.target.checked)}
            className="w-3.5 h-3.5 rounded border-dark-border"
          />
          <span className="text-xs text-dark-text-secondary">복수 선택 허용</span>
        </label>

        {/* Actions */}
        <div className="flex justify-end gap-2">
          <button
            onClick={closeWindow}
            className="px-3 py-1.5 text-xs text-dark-text-secondary hover:bg-dark-bg-tertiary rounded-lg transition-colors"
          >
            취소
          </button>
          <button
            onClick={handleCreate}
            disabled={!pollQuestion.trim() || pollOptions.filter((o) => o.trim()).length < 2 || isCreating}
            className="px-3 py-1.5 text-xs bg-blue-500 text-white rounded-lg hover:bg-blue-400 disabled:opacity-30 disabled:cursor-not-allowed transition-colors font-medium"
          >
            {isCreating ? '생성 중...' : '투표 생성'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── Thread Create Panel ─────────────────────────────────────────── */

function ThreadCreatePanel({ roomId }: { roomId: string }) {
  const [title, setTitle] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  const handleCreate = async () => {
    if (!title.trim()) return;
    setIsCreating(true);
    try {
      await createStandaloneThread(roomId, title.trim());
      broadcastDataUpdate({ type: 'thread-created', roomId });
      closeWindow();
    } catch (err: any) {
      alert(err?.response?.data?.error?.message || '세션 생성에 실패했습니다.');
    }
    setIsCreating(false);
  };

  return (
    <div className="h-screen bg-dark-bg-secondary text-white flex items-center justify-center p-4">
      <div className="bg-dark-bg-elevated border border-dark-border rounded-xl shadow-lg p-4 w-full max-w-xs">
        <h3 className="text-sm font-semibold mb-3">세션 만들기</h3>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleCreate();
            }
          }}
          placeholder="세션 제목을 입력하세요..."
          className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-white placeholder:text-dark-text-tertiary focus:outline-none focus:border-white transition-colors mb-3"
          autoFocus
        />
        <div className="flex justify-end gap-2">
          <button
            onClick={closeWindow}
            className="px-3 py-1.5 text-xs text-dark-text-secondary hover:bg-dark-bg-tertiary rounded-lg transition-colors"
          >
            취소
          </button>
          <button
            onClick={handleCreate}
            disabled={!title.trim() || isCreating}
            className="px-3 py-1.5 text-xs bg-white text-black rounded-lg hover:bg-gray-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            {isCreating ? '생성 중...' : '만들기'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── Thread View Panel (for multi-window thread display) ──────── */

function ThreadViewPanel({ roomId }: { roomId: string }) {
  const params = useParams<{ threadId?: string }>();
  // threadId can come from route params (ThreadViewPage) or query string (panel route)
  const searchParams = new URLSearchParams(window.location.search);
  const threadId = params.threadId || searchParams.get('threadId') || '';

  const [thread, setThread] = useState<Thread | null>(null);
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Fetch thread info and messages
  useEffect(() => {
    if (!threadId) return;
    Promise.all([
      getThread(threadId)
        .then((r) => setThread(r.data))
        .catch(() => {}),
      getThreadMessages(threadId)
        .then((r) => setMessages(r.data || []))
        .catch(() => {}),
    ]).finally(() => setLoading(false));

    // Join thread room for real-time messages (wait for socket connection)
    const socket = getSocket();
    const joinThread = () => socket.emit(SOCKET_EVENTS.THREAD_JOIN, { threadId });
    if (socket.connected) {
      joinThread();
    } else {
      socket.once('connect', joinThread);
    }

    return () => {
      socket.off('connect', joinThread);
      if (socket.connected) socket.emit(SOCKET_EVENTS.THREAD_LEAVE, { threadId });
    };
  }, [threadId]);

  // Listen for real-time thread messages via socket
  useEffect(() => {
    if (!threadId) return;
    const socket = getSocket();

    const handleNewMessage = (msg: ThreadMessage) => {
      if (msg.threadId !== threadId) return;
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev, msg];
      });
    };

    socket.on(SERVER_EVENTS.THREAD_MESSAGE_NEW, handleNewMessage);
    return () => {
      socket.off(SERVER_EVENTS.THREAD_MESSAGE_NEW, handleNewMessage);
    };
  }, [threadId]);

  // Auto-scroll on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = useCallback(() => {
    if (!input.trim() || !threadId) return;
    const socket = getSocket();
    socket.emit(SOCKET_EVENTS.THREAD_MESSAGE, {
      threadId,
      type: 'text',
      content: input.trim(),
    });
    setInput('');
  }, [input, threadId]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend]
  );

  if (!threadId) {
    return (
      <div className="flex items-center justify-center h-screen bg-dark-bg-secondary text-white text-sm">
        잘못된 세션 접근입니다.
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-dark-bg-secondary text-white">
        <div className="animate-spin w-6 h-6 border-2 border-white border-t-transparent rounded-full" />
      </div>
    );
  }

  return (
    <div className="h-screen bg-dark-bg-secondary text-dark-text flex flex-col">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-3 border-b border-dark-border">
        <MessageSquare size={16} className="text-blue-400 flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-semibold truncate">{thread?.title || '세션'}</h3>
          <span className="text-[10px] text-dark-text-tertiary">
            {thread?.messageCount ?? messages.length}개의 메시지
          </span>
        </div>
        <button onClick={closeWindow} className="p-1 hover:bg-dark-bg-tertiary rounded-lg flex-shrink-0">
          <X size={16} className="text-dark-text-secondary" />
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {messages.length === 0 ? (
          <div className="flex items-center justify-center py-8 text-dark-text-tertiary text-xs">
            세션에 메시지가 없습니다
          </div>
        ) : (
          messages.map((tmsg) => {
            const tmsgTime = new Date(tmsg.createdAt).toLocaleTimeString('ko-KR', {
              hour: '2-digit',
              minute: '2-digit',
            });
            return (
              <div key={tmsg.id} className="flex gap-2">
                <div className="w-6 h-6 rounded-full bg-dark-bg-tertiary border border-dark-border flex items-center justify-center flex-shrink-0 mt-0.5">
                  <span className="text-[9px] font-bold text-dark-text-secondary">
                    {tmsg.senderNickname?.[0] || '?'}
                  </span>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-dark-text-secondary">{tmsg.senderNickname}</span>
                    <span className="text-[10px] text-dark-text-tertiary">{tmsgTime}</span>
                  </div>
                  <p className="text-xs text-dark-text mt-0.5 break-words">{tmsg.content}</p>
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div className="px-3 py-2 border-t border-dark-border">
        <div className="flex items-end gap-2">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="세션에 답글 작성..."
            rows={1}
            className="flex-1 px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-xl text-xs text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text resize-none transition-colors"
          />
          <button
            onClick={handleSend}
            disabled={!input.trim()}
            className="p-1.5 bg-white text-black rounded-lg hover:bg-gray-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors flex-shrink-0"
          >
            <Send size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── Thread View Page (standalone route for /room/:roomId/thread/:threadId) ─ */

export function ThreadViewPage() {
  const { roomId, threadId } = useParams<{ roomId: string; threadId: string }>();
  const fetchRoom = useRoomStore((s: RoomState) => s.fetchRoom);

  useEffect(() => {
    if (roomId) fetchRoom(roomId);
  }, [roomId, fetchRoom]);

  if (!roomId || !threadId) {
    return (
      <div className="flex items-center justify-center h-screen bg-dark-bg-secondary text-white text-sm">
        잘못된 접근입니다.
      </div>
    );
  }

  return <ThreadViewPanel roomId={roomId} />;
}
