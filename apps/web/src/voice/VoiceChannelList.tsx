import { useState, useCallback } from 'react';
import { Volume2, Plus, Trash2, MicOff, HeadphonesIcon, Users, ChevronDown, Pencil, Check, X } from 'lucide-react';
import { useVoiceStore } from './voice.store';
import { useAuthStore } from '@anon-chat/shared';
import { createVoiceChannel, updateVoiceChannel, deleteVoiceChannel as deleteVoiceChannelApi } from '@anon-chat/shared';
import type { VoiceChannel, VoiceParticipant } from '@anon-chat/shared';

interface VoiceChannelListProps {
  roomId: string;
  nickname: string;
  isAdmin: boolean;
  /** Render in left-side panel mode (larger items) */
  panelMode?: boolean;
}

const MAX_PARTICIPANTS_OPTIONS = [2, 5, 10, 15, 20, 30, 50];

export function VoiceChannelList({ roomId, nickname, isAdmin, panelMode = false }: VoiceChannelListProps) {
  const channels = useVoiceStore((s) => s.channels);
  const currentChannelId = useVoiceStore((s) => s.currentChannelId);
  const connectionState = useVoiceStore((s) => s.connectionState);
  const speakingUsers = useVoiceStore((s) => s.speakingUsers);
  const joinChannel = useVoiceStore((s) => s.joinChannel);
  const user = useAuthStore((s) => s.user);

  // Editing state for inline channel edit
  const [editingChannelId, setEditingChannelId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editMaxParticipants, setEditMaxParticipants] = useState(10);

  const handleJoin = useCallback(
    async (channelId: string) => {
      if (connectionState === 'connecting') return;
      await joinChannel(channelId, roomId, nickname);
    },
    [connectionState, joinChannel, roomId, nickname],
  );

  // One-click create: instant channel creation with default name
  const handleQuickCreate = useCallback(async () => {
    const defaultName = `음성 채널 ${channels.length + 1}`;
    try {
      const res = await createVoiceChannel(roomId, defaultName, 10);
      if (res.data) {
        useVoiceStore.getState().onVoiceChannelCreated(res.data);
        await joinChannel(res.data.id, roomId, nickname);
        // Enter edit mode for the newly created channel
        setEditingChannelId(res.data.id);
        setEditName(defaultName);
        setEditMaxParticipants(res.data.maxParticipants || 10);
      }
    } catch (err) {
      console.error('Failed to create voice channel:', err);
    }
  }, [channels.length, roomId, nickname, joinChannel]);

  const handleStartEdit = useCallback((channel: VoiceChannel) => {
    setEditingChannelId(channel.id);
    setEditName(channel.name);
    setEditMaxParticipants(channel.maxParticipants);
  }, []);

  const handleSaveEdit = useCallback(async () => {
    if (!editingChannelId || !editName.trim()) return;
    try {
      await updateVoiceChannel(editingChannelId, {
        name: editName.trim(),
        maxParticipants: editMaxParticipants,
      });
      // Update local store
      const store = useVoiceStore.getState();
      const updated = store.channels.map((ch) =>
        ch.id === editingChannelId
          ? { ...ch, name: editName.trim(), maxParticipants: editMaxParticipants }
          : ch,
      );
      useVoiceStore.setState({ channels: updated });
    } catch (err) {
      console.error('Failed to update voice channel:', err);
    }
    setEditingChannelId(null);
  }, [editingChannelId, editName, editMaxParticipants]);

  const handleCancelEdit = useCallback(() => {
    setEditingChannelId(null);
  }, []);

  const handleDelete = useCallback(
    async (channelId: string) => {
      try {
        await deleteVoiceChannelApi(channelId);
        useVoiceStore.getState().onVoiceChannelDeleted(channelId);
      } catch (err) {
        console.error('Failed to delete voice channel:', err);
      }
    },
    [],
  );

  if (channels.length === 0 && !isAdmin && !panelMode) return null;

  return (
    <div>
      {/* Add channel — one-click creation */}
      <div className={panelMode ? 'px-3 pt-3 pb-1 mx-[5px]' : 'px-2 pt-2 pb-1'}>
        <button
          onClick={handleQuickCreate}
          className={`w-full flex items-center gap-2 text-dark-text-tertiary hover:text-dark-text hover:bg-dark-bg-tertiary/50 rounded transition-colors ${
            panelMode ? 'px-3 py-2 text-sm' : 'px-2 py-1.5 text-xs'
          }`}
        >
          <Plus size={panelMode ? 16 : 14} />
          <span>음성 채널 추가</span>
        </button>
      </div>

      {/* Flat channel list */}
      <div className={panelMode ? 'px-2 pb-2 flex flex-col gap-2' : 'px-1 pb-1 flex flex-col gap-1'}>
        {channels.map((ch) => (
          <ChannelItem
            key={ch.id}
            channel={ch}
            isActive={currentChannelId === ch.id}
            isConnecting={connectionState === 'connecting' && currentChannelId === ch.id}
            isAdmin={isAdmin}
            currentUserId={user?.id}
            speakingUsers={speakingUsers}
            onJoin={handleJoin}
            onDelete={handleDelete}
            panelMode={panelMode}
            isEditing={editingChannelId === ch.id}
            editName={editName}
            editMaxParticipants={editMaxParticipants}
            onEditNameChange={setEditName}
            onEditMaxParticipantsChange={setEditMaxParticipants}
            onStartEdit={handleStartEdit}
            onSaveEdit={handleSaveEdit}
            onCancelEdit={handleCancelEdit}
          />
        ))}
      </div>

    </div>
  );
}

interface ChannelItemProps {
  channel: VoiceChannel;
  isActive: boolean;
  isConnecting: boolean;
  isAdmin: boolean;
  currentUserId: string | undefined;
  speakingUsers: Set<string>;
  onJoin: (channelId: string) => void;
  onDelete: (channelId: string) => void;
  panelMode?: boolean;
  isEditing: boolean;
  editName: string;
  editMaxParticipants: number;
  onEditNameChange: (name: string) => void;
  onEditMaxParticipantsChange: (max: number) => void;
  onStartEdit: (channel: VoiceChannel) => void;
  onSaveEdit: () => void;
  onCancelEdit: () => void;
}

function ChannelItem({
  channel,
  isActive,
  isConnecting,
  isAdmin,
  currentUserId,
  speakingUsers,
  onJoin,
  onDelete,
  panelMode = false,
  isEditing,
  editName,
  editMaxParticipants,
  onEditNameChange,
  onEditMaxParticipantsChange,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
}: ChannelItemProps) {
  const [isHovered, setIsHovered] = useState(false);
  const isExpanded = isActive || isHovered;

  // Inline editing mode
  if (isEditing) {
    return (
      <div className={`mx-[5px] ${panelMode ? 'py-1.5' : 'py-1'}`}>
        <div className="flex flex-col gap-1.5">
          <input
            type="text"
            value={editName}
            onChange={(e) => onEditNameChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onSaveEdit();
              if (e.key === 'Escape') onCancelEdit();
            }}
            placeholder="채널 이름"
            className={`w-full bg-dark-bg-secondary text-dark-text border border-dark-border/30 outline-none focus:border-blue-500/50 placeholder:text-dark-text-tertiary/50 ${
              panelMode ? 'text-sm px-3 py-1.5' : 'text-xs px-2 py-1'
            }`}
            maxLength={50}
            autoFocus
          />
          <div className="flex items-center gap-2">
            <label className={`text-dark-text-tertiary flex-shrink-0 ${panelMode ? 'text-xs' : 'text-[10px]'}`}>
              <Users size={panelMode ? 12 : 10} className="inline mr-1 opacity-60" />
              인원
            </label>
            <select
              value={editMaxParticipants}
              onChange={(e) => onEditMaxParticipantsChange(Number(e.target.value))}
              className={`bg-dark-bg-secondary text-dark-text border border-dark-border/30 outline-none ${
                panelMode ? 'text-xs px-2 py-1' : 'text-[10px] px-1.5 py-0.5'
              }`}
            >
              {MAX_PARTICIPANTS_OPTIONS.map((n) => (
                <option key={n} value={n}>{n}명</option>
              ))}
            </select>
            <div className="flex-1" />
            <button
              onClick={onSaveEdit}
              className="text-green-400 hover:text-green-300 p-0.5"
              title="저장"
            >
              <Check size={panelMode ? 14 : 12} />
            </button>
            <button
              onClick={onCancelEdit}
              className="text-dark-text-tertiary hover:text-dark-text p-0.5"
              title="취소"
            >
              <X size={panelMode ? 14 : 12} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="group overflow-hidden transition-colors"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Channel row */}
      <button
        onClick={() => !isActive && onJoin(channel.id)}
        className={`w-full flex items-center text-left transition-colors ${
          panelMode
            ? `gap-2.5 px-3 py-2.5 ${
                isActive
                  ? 'text-dark-text'
                  : 'text-dark-text-secondary hover:text-dark-text'
              }`
            : `gap-1.5 px-2 py-[5px] ${
                isActive
                  ? 'text-dark-text'
                  : 'text-dark-text-secondary hover:text-dark-text'
              }`
        }`}
      >
        <Volume2
          size={panelMode ? 20 : 16}
          className={`flex-shrink-0 ${isActive ? 'text-green-400' : 'text-dark-text-tertiary'}`}
        />
        <span className={`truncate flex-1 ${panelMode ? 'text-sm' : 'text-[13px]'}`}>
          {channel.name}
          {isConnecting && (
            <span className={`ml-1.5 text-yellow-400 animate-pulse ${panelMode ? 'text-xs' : 'text-[10px]'}`}>연결 중...</span>
          )}
        </span>
        {/* Participant count */}
        {channel.participants.length > 0 && (
          <span
            className={`ml-auto text-dark-text-tertiary tabular-nums flex items-center gap-0.5 flex-shrink-0 ${
              panelMode ? 'text-xs' : 'text-[10px]'
            }`}
            style={{ marginRight: 5 }}
          >
            <Users size={panelMode ? 12 : 10} className="opacity-60" />
            {channel.participants.length}/{channel.maxParticipants}
          </span>
        )}
        <ChevronDown
          size={panelMode ? 14 : 12}
          className={`ml-1 flex-shrink-0 transition-transform ${isExpanded ? 'rotate-180 text-dark-text-secondary' : 'text-dark-text-tertiary'}`}
        />
        {isAdmin && (
          <span
            onClick={(e) => {
              e.stopPropagation();
              onStartEdit(channel);
            }}
            className="opacity-0 group-hover:opacity-100 text-dark-text-tertiary hover:text-blue-400 transition-all p-0.5"
            title="수정"
          >
            <Pencil size={panelMode ? 12 : 10} />
          </span>
        )}
        {isAdmin && (
          <span
            onClick={(e) => {
              e.stopPropagation();
              onDelete(channel.id);
            }}
            className="opacity-0 group-hover:opacity-100 text-dark-text-tertiary hover:text-red-400 transition-all p-0.5"
            title="삭제"
          >
            <Trash2 size={panelMode ? 14 : 11} />
          </span>
        )}
      </button>

      {/* Participants — hover to expand */}
      {channel.participants.length > 0 && (
        <div
          className={`overflow-hidden transition-all duration-200 ease-in-out ${
            isExpanded ? 'max-h-[320px] opacity-100' : 'max-h-0 opacity-0'
          }`}
        >
          <div className={panelMode ? 'px-2 pb-2' : 'px-1.5 pb-1'}>
            {channel.participants.map((p) => (
              <ParticipantRow
                key={p.userId}
                participant={p}
                isSpeaking={speakingUsers.has(p.userId)}
                isMe={p.userId === currentUserId}
                panelMode={panelMode}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ParticipantRow({
  participant: p,
  isSpeaking,
  isMe,
  panelMode = false,
}: {
  participant: VoiceParticipant;
  isSpeaking: boolean;
  isMe: boolean;
  panelMode?: boolean;
}) {
  const avatarSize = panelMode ? 'w-8 h-8' : 'w-6 h-6';
  const textSize = panelMode ? 'text-[13px]' : 'text-[12px]';
  const badgeSize = panelMode ? 'w-4 h-4' : 'w-3 h-3';
  const badgeIconSize = panelMode ? 9 : 7;

  return (
    <div
      className={`flex items-center rounded transition-colors ${
        panelMode ? 'gap-2 py-1.5 px-2' : 'gap-1.5 py-[3px] px-1.5'
      } ${
        isSpeaking ? 'bg-green-500/5' : ''
      }`}
    >
      {/* Avatar */}
      <div className="relative flex-shrink-0">
        <div
          className={`${avatarSize} rounded-full flex items-center justify-center font-semibold overflow-hidden transition-all duration-150 ${
            isSpeaking
              ? 'ring-[2px] ring-green-400/80 bg-green-500/15'
              : 'bg-dark-bg-tertiary'
          }`}
          style={{ fontSize: panelMode ? '11px' : '9px' }}
        >
          {p.avatarUrl ? (
            <img src={p.avatarUrl} alt="" className="w-full h-full object-cover" />
          ) : (
            <span className={isSpeaking ? 'text-green-300' : 'text-dark-text-tertiary'}>
              {p.nickname?.[0] || '?'}
            </span>
          )}
        </div>
        {/* Status badge */}
        {(p.isMuted || p.isDeafened) && (
          <div className={`absolute -bottom-px -right-px ${badgeSize} bg-dark-bg rounded-full flex items-center justify-center`}>
            {p.isDeafened ? (
              <HeadphonesIcon size={badgeIconSize} className="text-red-400" />
            ) : (
              <MicOff size={badgeIconSize} className="text-red-400" />
            )}
          </div>
        )}
      </div>

      {/* Name */}
      <span
        className={`${textSize} truncate ${
          isSpeaking
            ? 'text-green-400'
            : isMe
              ? 'text-dark-text-secondary'
              : 'text-dark-text-tertiary'
        }`}
      >
        {p.nickname}
        {isMe && <span className={`ml-0.5 opacity-50 ${panelMode ? 'text-[10px]' : 'text-[9px]'}`}>(나)</span>}
      </span>
    </div>
  );
}
