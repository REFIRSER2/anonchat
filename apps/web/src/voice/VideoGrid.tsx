import { useRef, useEffect, useMemo, useState } from 'react';
import { MicOff, HeadphonesIcon } from 'lucide-react';
import { useVoiceStore } from './voice.store';
import { useAuthStore } from '@anon-chat/shared';
import type { VoiceParticipant } from '@anon-chat/shared';

interface VideoGridProps {
  participants: VoiceParticipant[];
}

export function VideoGrid({ participants }: VideoGridProps) {
  const localVideoStream = useVoiceStore((s) => s.localVideoStream);
  const remoteVideoStreams = useVoiceStore((s) => s.remoteVideoStreams);
  const speakingUsers = useVoiceStore((s) => s.speakingUsers);
  const user = useAuthStore((s) => s.user);

  // Calculate grid layout
  const videoCount = participants.length;
  const gridCols = useMemo(() => {
    if (videoCount <= 1) return 1;
    if (videoCount <= 4) return 2;
    if (videoCount <= 9) return 3;
    return 4;
  }, [videoCount]);

  if (!localVideoStream && Object.keys(remoteVideoStreams).length === 0) {
    return null;
  }

  return (
    <div className="flex-1 bg-dark-bg p-2 overflow-hidden">
      <div
        className="grid h-full gap-2"
        style={{
          gridTemplateColumns: `repeat(${gridCols}, 1fr)`,
          gridAutoRows: '1fr',
        }}
      >
        {participants.map((p) => (
          <VideoTile
            key={p.userId}
            stream={p.userId === user?.id ? localVideoStream : remoteVideoStreams[p.userId]}
            participant={p}
            isSpeaking={speakingUsers.has(p.userId)}
            isLocal={p.userId === user?.id}
          />
        ))}
      </div>
    </div>
  );
}

interface VideoTileProps {
  stream: MediaStream | null | undefined;
  participant?: VoiceParticipant;
  isSpeaking: boolean;
  isLocal?: boolean;
  isScreenShare?: boolean;
  compact?: boolean;
}

function VideoTile({ stream, participant, isSpeaking, isLocal, isScreenShare, compact }: VideoTileProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [hasLiveTrack, setHasLiveTrack] = useState(false);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !stream) {
      setHasLiveTrack(false);
      return;
    }

    el.srcObject = stream;

    const checkTracks = () => {
      setHasLiveTrack(stream.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled));
    };
    checkTracks();

    // Listen for track add/remove/end to update live state
    const onTrackChange = () => checkTracks();
    stream.addEventListener('addtrack', onTrackChange);
    stream.addEventListener('removetrack', onTrackChange);
    const tracks = stream.getVideoTracks();
    for (const t of tracks) {
      t.addEventListener('ended', onTrackChange);
      t.addEventListener('mute', onTrackChange);
      t.addEventListener('unmute', onTrackChange);
    }

    return () => {
      stream.removeEventListener('addtrack', onTrackChange);
      stream.removeEventListener('removetrack', onTrackChange);
      for (const t of tracks) {
        t.removeEventListener('ended', onTrackChange);
        t.removeEventListener('mute', onTrackChange);
        t.removeEventListener('unmute', onTrackChange);
      }
    };
  }, [stream]);

  const hasVideo = hasLiveTrack;

  return (
    <div
      className={`relative bg-dark-bg-secondary rounded-lg overflow-hidden ${
        isSpeaking ? 'ring-2 ring-green-400' : 'ring-1 ring-dark-border/30'
      } ${compact ? 'aspect-video' : 'min-h-0'}`}
    >
      {hasVideo ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={isLocal}
          className={`w-full h-full object-cover ${isLocal && !isScreenShare ? 'transform scale-x-[-1]' : ''}`}
        />
      ) : (
        // No video - show avatar
        <div className="w-full h-full flex items-center justify-center">
          <div
            className={`${compact ? 'w-10 h-10 text-lg' : 'w-16 h-16 text-2xl'} rounded-full bg-dark-bg-tertiary flex items-center justify-center font-bold ${
              isSpeaking ? 'ring-2 ring-green-400 text-green-400' : 'text-dark-text-tertiary'
            }`}
          >
            {participant?.nickname?.[0] || '?'}
          </div>
        </div>
      )}

      {/* Bottom bar with name and status */}
      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 to-transparent px-2 py-1.5">
        <div className="flex items-center gap-1.5">
          <span className={`text-xs font-medium truncate ${isSpeaking ? 'text-green-400' : 'text-white'}`}>
            {participant?.nickname || '???'}
            {isLocal && ' (나)'}
          </span>
          <div className="flex items-center gap-1 ml-auto">
            {participant?.isMuted && <MicOff size={12} className="text-red-400" />}
            {participant?.isDeafened && <HeadphonesIcon size={12} className="text-red-400" />}
          </div>
        </div>
      </div>

      {/* Local PIP indicator */}
      {isLocal && !isScreenShare && (
        <div className="absolute top-1 right-1 bg-blue-500/80 text-white text-[9px] px-1.5 py-0.5 rounded">
          나
        </div>
      )}
    </div>
  );
}
