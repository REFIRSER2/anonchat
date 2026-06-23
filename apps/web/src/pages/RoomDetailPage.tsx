import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { X, Users, Heart, Hash, Lock, Crown } from 'lucide-react';
import {
  useAuthStore,
  useRoomStore,
  getRoom,
} from '@anon-chat/shared';
import type { Room } from '@anon-chat/shared';

const isElectron = !!(window as any).electronAPI?.isElectron;

function formatRelativeTime(dateStr: string): string {
  const now = new Date();
  const date = new Date(dateStr);
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);

  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (isToday) {
    if (diffMin < 1) return '방금';
    if (diffMin < 60) return `${diffMin}분 전`;
    const ampm = date.getHours() < 12 ? '오전' : '오후';
    const h = date.getHours() % 12 || 12;
    const m = String(date.getMinutes()).padStart(2, '0');
    return `${ampm} ${h}:${m}`;
  }

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate()
  ) return '어제';

  const y = date.getFullYear();
  const mo = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${mo}-${d}`;
}

export default function RoomDetailPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const [room, setRoom] = useState<Room | null>(null);
  const [loading, setLoading] = useState(true);
  const [joinPassword, setJoinPassword] = useState('');
  const [joinProfileType, setJoinProfileType] = useState<'anonymous' | 'main'>('anonymous');
  const [joinError, setJoinError] = useState('');
  const [joinSubmitting, setJoinSubmitting] = useState(false);
  const [joined, setJoined] = useState(false);

  const authUser = useAuthStore((s) => s.user);
  const joinRoom = useRoomStore((s) => s.joinRoom);

  useEffect(() => {
    if (!roomId) return;
    setLoading(true);
    getRoom(roomId)
      .then((r) => setRoom(r.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [roomId]);

  const handleJoinSubmit = async () => {
    if (!room || joinSubmitting) return;
    const nickname = joinProfileType === 'main'
      ? (authUser?.nickname || 'User')
      : (authUser?.anonNickname || 'Anonymous');

    setJoinSubmitting(true);
    setJoinError('');
    try {
      await joinRoom(room.id, nickname, joinPassword || undefined, joinProfileType);
      // Broadcast room join to other windows (overlay, etc.)
      (window as any).electronAPI?.broadcastDataUpdate?.({ type: 'room-joined', roomId: room.id });
      setJoined(true);
      // Open the chat room in main window
      if (isElectron) {
        (window as any).electronAPI.openWindow(`/room/${room.id}?child=1`, {
          width: 480,
          height: 640,
          title: room.title,
        });
        setTimeout(() => (window as any).electronAPI.closeWindow(), 300);
      }
    } catch (err: any) {
      setJoinError(err.response?.data?.error?.message || '참여에 실패했습니다');
    } finally {
      setJoinSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-dark-bg">
        <div className="animate-spin w-6 h-6 border-2 border-dark-text/30 border-t-dark-text rounded-full" />
      </div>
    );
  }

  if (!room) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-dark-bg text-dark-text-tertiary">
        <p className="text-sm">채팅방을 찾을 수 없습니다</p>
      </div>
    );
  }

  if (joined) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-dark-bg text-dark-text gap-2">
        <div className="w-12 h-12 rounded-full bg-green-500/20 flex items-center justify-center">
          <span className="text-green-400 text-xl">✓</span>
        </div>
        <p className="text-sm font-medium">참여 완료!</p>
        <p className="text-xs text-dark-text-tertiary">채팅방으로 이동합니다...</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen bg-dark-bg overflow-hidden">
      {/* Cover image */}
      <div className="relative h-44 bg-dark-bg-tertiary flex-shrink-0">
        {room.coverImageUrl ? (
          <img src={room.coverImageUrl} alt="" className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-dark-bg-tertiary to-dark-bg-secondary" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
        {isElectron && (
          <button
            onClick={() => (window as any).electronAPI.closeWindow()}
            className="absolute top-3 right-3 p-1.5 bg-black/40 hover:bg-black/60 rounded-full transition-colors"
          >
            <X size={16} className="text-white" />
          </button>
        )}
        {/* Logo */}
        <div className="absolute -bottom-8 left-4">
          <div className="w-16 h-16 rounded-xl bg-dark-bg border-2 border-dark-bg flex items-center justify-center overflow-hidden shadow-lg">
            {room.logoImageUrl ? (
              <img src={room.logoImageUrl} alt="" className="w-full h-full object-cover" />
            ) : (
              <span className="text-2xl font-bold text-dark-text-secondary">{room.title[0]}</span>
            )}
          </div>
        </div>
      </div>

      {/* Room info */}
      <div className="flex-1 overflow-y-auto px-4 pt-12 pb-4 space-y-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-dark-text truncate">{room.title}</h2>
            {room.hasPassword && <Lock size={14} className="text-dark-text-tertiary flex-shrink-0" />}
          </div>
          <div className="flex items-center gap-3 mt-1.5 text-dark-text-tertiary text-xs">
            <div className="flex items-center gap-1">
              <Users size={12} />
              <span>{room.memberCount}/{room.maxMembers}명</span>
            </div>
            <div className="flex items-center gap-1">
              <Heart size={12} />
              <span>{room.likeCount || 0}</span>
            </div>
            {room.lastMessage && (
              <span>{formatRelativeTime(room.lastMessage.createdAt)}</span>
            )}
          </div>
        </div>

        {room.description && (
          <p className="text-xs text-dark-text-secondary leading-relaxed">{room.description}</p>
        )}

        {room.hashtags && room.hashtags.length > 0 && (
          <div className="flex gap-1.5 flex-wrap">
            {room.hashtags.map((tag) => (
              <span key={tag} className="inline-flex items-center gap-0.5 px-2 py-1 bg-dark-bg-tertiary rounded-full text-[11px] text-dark-text-tertiary">
                <Hash size={9} />
                {tag}
              </span>
            ))}
          </div>
        )}

        {room.owner && (
          <div className="flex items-center gap-3 p-3 bg-dark-bg-tertiary rounded-xl">
            <div className="w-9 h-9 rounded-full bg-dark-bg-secondary border border-dark-border flex items-center justify-center flex-shrink-0 overflow-hidden">
              {room.owner.avatarUrl ? (
                <img src={room.owner.avatarUrl} alt="" className="w-full h-full object-cover" />
              ) : (
                <span className="text-xs font-bold text-dark-text-secondary">{room.owner.nickname[0]}</span>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-dark-text truncate">{room.owner.nickname}</span>
                <span className="px-1.5 py-0.5 bg-dark-bg-secondary rounded text-[9px] text-dark-text-tertiary font-medium flex items-center gap-0.5">
                  <Crown size={8} /> 방장
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Join section */}
        <div className="space-y-3 pt-2 border-t border-dark-border">
          <span className="text-xs font-medium text-dark-text-secondary">프로필 선택</span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setJoinProfileType('anonymous')}
              className={`flex-1 flex items-center gap-2 p-2.5 rounded-xl border text-left text-xs transition-colors ${
                joinProfileType === 'anonymous'
                  ? 'border-dark-text bg-dark-bg-tertiary'
                  : 'border-dark-border hover:border-dark-text-tertiary'
              }`}
            >
              <div className="w-7 h-7 rounded-full bg-dark-bg-secondary border border-dark-border flex items-center justify-center overflow-hidden flex-shrink-0">
                {authUser?.anonAvatarUrl ? (
                  <img src={authUser.anonAvatarUrl} alt="" className="w-7 h-7 rounded-full object-cover" />
                ) : (
                  <span className="text-[9px] font-bold text-dark-text-tertiary">?</span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium truncate">{authUser?.anonNickname || '익명'}</p>
                <p className="text-[10px] text-dark-text-tertiary">익명 프로필</p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setJoinProfileType('main')}
              className={`flex-1 flex items-center gap-2 p-2.5 rounded-xl border text-left text-xs transition-colors ${
                joinProfileType === 'main'
                  ? 'border-dark-text bg-dark-bg-tertiary'
                  : 'border-dark-border hover:border-dark-text-tertiary'
              }`}
            >
              <div className="w-7 h-7 rounded-full bg-dark-bg-secondary border border-dark-border flex items-center justify-center overflow-hidden flex-shrink-0">
                {authUser?.avatarUrl ? (
                  <img src={authUser.avatarUrl} alt="" className="w-7 h-7 rounded-full object-cover" />
                ) : (
                  <span className="text-[9px] font-bold text-dark-text-secondary">{authUser?.nickname?.[0] || '?'}</span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium truncate">{authUser?.nickname || 'User'}</p>
                <p className="text-[10px] text-dark-text-tertiary">기본 프로필</p>
              </div>
            </button>
          </div>

          {room.hasPassword && (
            <input
              type="password"
              value={joinPassword}
              onChange={(e) => setJoinPassword(e.target.value)}
              placeholder="비밀번호 입력"
              className="w-full px-3 py-2.5 bg-dark-bg-tertiary border border-dark-border rounded-xl text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text"
            />
          )}

          {joinError && <p className="text-xs text-red-400">{joinError}</p>}

          <button
            onClick={handleJoinSubmit}
            disabled={joinSubmitting}
            className="w-full py-3 bg-dark-text text-dark-bg rounded-xl text-sm font-semibold hover:bg-dark-text/90 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            {joinSubmitting ? '참여 중...' : '참여하기'}
          </button>
        </div>
      </div>
    </div>
  );
}
