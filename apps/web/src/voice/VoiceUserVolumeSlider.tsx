import { useState, useCallback } from 'react';
import { Volume2, VolumeX, Settings } from 'lucide-react';
import { useVoiceStore } from './voice.store';
import type { VoiceParticipant } from '@anon-chat/shared';

interface VoiceUserVolumeSliderProps {
  participants: VoiceParticipant[];
  currentUserId: string | undefined;
}

export function VoiceUserVolumeSlider({ participants, currentUserId }: VoiceUserVolumeSliderProps) {
  const peerVolumes = useVoiceStore((s) => s.peerVolumes);
  const mutedPeers = useVoiceStore((s) => s.mutedPeers);
  const setPeerVolume = useVoiceStore((s) => s.setPeerVolume);
  const togglePeerMute = useVoiceStore((s) => s.togglePeerMute);
  const [open, setOpen] = useState(false);

  const otherParticipants = participants.filter((p) => p.userId !== currentUserId);

  if (otherParticipants.length === 0) return null;

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        className={`w-8 h-8 flex items-center justify-center transition-colors ${
          open
            ? 'bg-dark-bg-tertiary text-dark-text'
            : 'text-dark-text-tertiary hover:bg-dark-bg-tertiary/50 hover:text-dark-text'
        }`}
        title="유저 볼륨 조절"
      >
        <Settings size={14} />
      </button>

      {open && (
        <div className="absolute bottom-full right-0 mb-1 w-60 bg-dark-bg-elevated border border-dark-border shadow-xl z-50 py-2 anim-slide-down">
          <div className="px-3 py-1 text-[11px] font-semibold text-dark-text-tertiary uppercase tracking-wider">
            유저 볼륨
          </div>
          {otherParticipants.map((p) => (
            <UserVolumeRow
              key={p.userId}
              userId={p.userId}
              nickname={p.nickname}
              volume={peerVolumes[p.userId] ?? 1.0}
              isMutedByUser={mutedPeers.has(p.userId)}
              onVolumeChange={setPeerVolume}
              onToggleMute={togglePeerMute}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function UserVolumeRow({
  userId,
  nickname,
  volume,
  isMutedByUser,
  onVolumeChange,
  onToggleMute,
}: {
  userId: string;
  nickname: string;
  volume: number;
  isMutedByUser: boolean;
  onVolumeChange: (userId: string, volume: number) => void;
  onToggleMute: (userId: string) => void;
}) {
  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      onVolumeChange(userId, parseFloat(e.target.value));
    },
    [userId, onVolumeChange],
  );

  const handleMuteToggle = useCallback(() => {
    onToggleMute(userId);
  }, [userId, onToggleMute]);

  const percentage = Math.round(volume * 100);

  return (
    <div className="px-3 py-1.5">
      <div className="flex items-center gap-2 mb-1">
        <button
          onClick={handleMuteToggle}
          className={`flex-shrink-0 p-0.5 rounded transition-colors ${
            isMutedByUser
              ? 'text-red-400 hover:text-red-300'
              : 'text-dark-text-tertiary hover:text-dark-text-secondary'
          }`}
          title={isMutedByUser ? '뮤트 해제' : '뮤트'}
        >
          {isMutedByUser ? <VolumeX size={14} /> : <Volume2 size={14} />}
        </button>
        <span className={`text-xs truncate flex-1 ${isMutedByUser ? 'text-red-400/70 line-through' : 'text-dark-text-secondary'}`}>
          {nickname}
        </span>
        <span className="text-[10px] text-dark-text-tertiary tabular-nums w-8 text-right">
          {isMutedByUser ? '뮤트' : `${percentage}%`}
        </span>
      </div>
      <input
        type="range"
        min="0"
        max="2"
        step="0.05"
        value={volume}
        onChange={handleChange}
        disabled={isMutedByUser}
        className={`w-full h-1 bg-dark-bg-tertiary rounded-full appearance-none cursor-pointer
          [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-blue-500
          [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-blue-500 [&::-moz-range-thumb]:border-none
          ${isMutedByUser ? 'opacity-30 cursor-not-allowed' : ''}`}
      />
    </div>
  );
}
