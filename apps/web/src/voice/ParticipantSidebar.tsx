import { useRef, useEffect, useState, useCallback } from 'react';
import { Mic, MicOff, Monitor, Volume2, VolumeX } from 'lucide-react';
import { useVoiceStore } from './voice.store';
import type { VoiceParticipant } from '@anon-chat/shared';

interface ParticipantSidebarProps {
  participants: VoiceParticipant[];
  selectedScreenUserId: string | null;
  onSelectScreenUser: (userId: string) => void;
  currentUserId?: string;
}

const AVATAR_COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#a855f7', '#f97316', '#ec4899', '#06b6d4'];

export function ParticipantSidebar({ participants, selectedScreenUserId, onSelectScreenUser, currentUserId }: ParticipantSidebarProps) {
  const speakingUsers = useVoiceStore((s) => s.speakingUsers);
  const remoteVideoStreams = useVoiceStore((s) => s.remoteVideoStreams);
  const localVideoStream = useVoiceStore((s) => s.localVideoStream);
  const isLocalScreenSharing = useVoiceStore((s) => s.isScreenSharing);
  const setMeetingTab = useVoiceStore((s) => s.setMeetingTab);
  const peerVolumes = useVoiceStore((s) => s.peerVolumes);
  const mutedPeers = useVoiceStore((s) => s.mutedPeers);
  const setPeerVolume = useVoiceStore((s) => s.setPeerVolume);
  const togglePeerMute = useVoiceStore((s) => s.togglePeerMute);

  const [volumePopupUserId, setVolumePopupUserId] = useState<string | null>(null);
  const popupRef = useRef<HTMLDivElement>(null);

  // Close popup on outside click
  useEffect(() => {
    if (!volumePopupUserId) return;
    const handleClick = (e: MouseEvent) => {
      if (popupRef.current && !popupRef.current.contains(e.target as Node)) {
        setVolumePopupUserId(null);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [volumePopupUserId]);

  const handleParticipantClick = useCallback((p: VoiceParticipant) => {
    const isMe = p.userId === currentUserId;

    // Screen sharing user → switch to their screen
    if (p.isScreenSharing) {
      onSelectScreenUser(p.userId);
      setMeetingTab('screen');
    }

    // Toggle volume popup (only for other users)
    if (!isMe) {
      setVolumePopupUserId((prev) => prev === p.userId ? null : p.userId);
    }
  }, [currentUserId, onSelectScreenUser, setMeetingTab]);

  return (
    <div className="w-full h-full flex flex-col bg-dark-bg-secondary">
      <div className="px-3 py-2">
        <span className="text-[11px] font-medium text-dark-text-secondary">
          참가자 ({participants.length})
        </span>
      </div>
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {participants.map((p, idx) => {
          const isSpeaking = speakingUsers.has(p.userId);
          const isSharing = p.isScreenSharing;
          const isSelected = selectedScreenUserId === p.userId;
          const avatarColor = AVATAR_COLORS[idx % AVATAR_COLORS.length];
          const isMe = p.userId === currentUserId;
          const showPopup = volumePopupUserId === p.userId && !isMe;
          const screenStream = isMe && isLocalScreenSharing
            ? localVideoStream
            : remoteVideoStreams[p.userId];

          return (
            <div key={p.userId} className="relative">
              <button
                onClick={() => handleParticipantClick(p)}
                className={`w-full flex items-center gap-2 px-2 py-1.5 rounded transition-colors text-left ${
                  isSelected ? 'bg-blue-500/15' : 'hover:bg-dark-bg-tertiary'
                } cursor-pointer`}
              >
                {/* Avatar */}
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${
                    isSpeaking ? 'ring-2 ring-green-400 animate-pulse' : ''
                  }`}
                  style={{ backgroundColor: avatarColor + '30', color: avatarColor }}
                >
                  {p.nickname?.[0]?.toUpperCase() || '?'}
                </div>

                {/* Name + badges */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1">
                    <span className="text-[11px] text-dark-text truncate">
                      {p.nickname}
                      {isMe && <span className="text-dark-text-tertiary ml-0.5">(나)</span>}
                    </span>
                    {p.isMuted ? (
                      <MicOff size={10} className="text-red-400 flex-shrink-0" />
                    ) : (
                      <Mic size={10} className="text-dark-text-tertiary flex-shrink-0" />
                    )}
                  </div>
                  {isSharing && (
                    <div className="flex items-center gap-1 mt-0.5">
                      <Monitor size={9} className="text-blue-400" />
                      <span className="text-[9px] text-blue-400">공유 중</span>
                    </div>
                  )}
                </div>
              </button>

              {/* Inline screen share preview */}
              {isSharing && screenStream && (
                <div className="mt-1">
                  <ScreenPreview stream={screenStream} nickname={p.nickname} />
                </div>
              )}

              {/* Volume popup */}
              {showPopup && (
                <div
                  ref={popupRef}
                  className="absolute left-0 right-0 mt-0.5 z-50 bg-dark-bg-elevated border border-dark-border shadow-xl rounded-md p-2"
                >
                  <VolumePopup
                    userId={p.userId}
                    nickname={p.nickname}
                    volume={peerVolumes[p.userId] ?? 1.0}
                    isMutedByUser={mutedPeers.has(p.userId)}
                    onVolumeChange={setPeerVolume}
                    onToggleMute={togglePeerMute}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function VolumePopup({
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

  const percentage = Math.round(volume * 100);

  return (
    <div>
      <div className="flex items-center gap-2 mb-1.5">
        <button
          onClick={(e) => { e.stopPropagation(); onToggleMute(userId); }}
          className={`flex-shrink-0 p-0.5 rounded transition-colors ${
            isMutedByUser
              ? 'text-red-400 hover:text-red-300'
              : 'text-dark-text-tertiary hover:text-dark-text-secondary'
          }`}
          title={isMutedByUser ? '뮤트 해제' : '뮤트'}
        >
          {isMutedByUser ? <VolumeX size={13} /> : <Volume2 size={13} />}
        </button>
        <span className={`text-[10px] truncate flex-1 ${isMutedByUser ? 'text-red-400/70 line-through' : 'text-dark-text-secondary'}`}>
          {nickname}
        </span>
        <span className="text-[9px] text-dark-text-tertiary tabular-nums">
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
        onClick={(e) => e.stopPropagation()}
        disabled={isMutedByUser}
        className={`w-full h-1 bg-dark-bg-tertiary rounded-full appearance-none cursor-pointer
          [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-2.5 [&::-webkit-slider-thumb]:h-2.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-blue-500
          [&::-moz-range-thumb]:w-2.5 [&::-moz-range-thumb]:h-2.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-blue-500 [&::-moz-range-thumb]:border-none
          ${isMutedByUser ? 'opacity-30 cursor-not-allowed' : ''}`}
      />
    </div>
  );
}

function ScreenPreview({ stream, nickname }: { stream: MediaStream; nickname: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [snapshot, setSnapshot] = useState<string | null>(null);
  const [useLiveVideo, setUseLiveVideo] = useState(true);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !stream) return;
    el.srcObject = stream;

    let rafId: number;
    let retryStart: number;
    let snapshotInterval: ReturnType<typeof setInterval>;
    let switchTimeout: ReturnType<typeof setTimeout>;

    const captureFrame = (): boolean => {
      if (!el || el.videoWidth === 0) return false;
      const canvas = document.createElement('canvas');
      canvas.width = el.videoWidth;
      canvas.height = el.videoHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(el, 0, 0);
        setSnapshot(canvas.toDataURL('image/jpeg', 0.5));
        return true;
      }
      return false;
    };

    // Event-driven initial capture: retry via rAF until videoWidth > 0 (max 5s)
    const tryCapture = () => {
      if (captureFrame()) return;
      if (Date.now() - retryStart > 5000) return; // Give up after 5s, keep showing live video
      rafId = requestAnimationFrame(tryCapture);
    };

    const onVideoReady = () => {
      retryStart = Date.now();
      rafId = requestAnimationFrame(tryCapture);
    };

    el.addEventListener('canplay', onVideoReady);
    el.addEventListener('loadeddata', onVideoReady);

    // After 30s, switch from live video to snapshot mode to save resources
    switchTimeout = setTimeout(() => {
      if (captureFrame()) {
        setUseLiveVideo(false);
      }
      snapshotInterval = setInterval(() => {
        captureFrame();
      }, 30000);
    }, 30000);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(switchTimeout);
      clearInterval(snapshotInterval);
      el.removeEventListener('canplay', onVideoReady);
      el.removeEventListener('loadeddata', onVideoReady);
    };
  }, [stream]);

  return (
    <div className="mx-1 mb-1 rounded overflow-hidden border border-dark-border/30">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={useLiveVideo ? 'w-full h-16 object-cover' : 'hidden'}
      />
      {!useLiveVideo && (
        snapshot ? (
          <img src={snapshot} alt={`${nickname}'s screen`} className="w-full h-16 object-cover" />
        ) : (
          <div className="w-full h-16 bg-dark-bg-tertiary flex items-center justify-center">
            <span className="text-[8px] text-dark-text-tertiary">로딩...</span>
          </div>
        )
      )}
      <div className="text-[8px] text-dark-text-tertiary px-1 py-0.5 bg-dark-bg truncate">
        {nickname}
      </div>
    </div>
  );
}
