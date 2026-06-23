import { useRef, useEffect, useState, useCallback } from 'react';
import { Monitor, Loader2, Maximize2, Minimize2, ExternalLink } from 'lucide-react';
import { useVoiceStore } from './voice.store';
import { useAuthStore } from '@anon-chat/shared';
import type { VoiceParticipant } from '@anon-chat/shared';

interface ScreenShareViewProps {
  selectedUserId: string | null;
  participants: VoiceParticipant[];
}

export function ScreenShareView({ selectedUserId, participants }: ScreenShareViewProps) {
  const remoteVideoStreams = useVoiceStore((s) => s.remoteVideoStreams);
  const localVideoStream = useVoiceStore((s) => s.localVideoStream);
  const isScreenSharing = useVoiceStore((s) => s.isScreenSharing);
  const setSelectedScreenUserId = useVoiceStore((s) => s.setSelectedScreenUserId);
  const currentUserId = useAuthStore((s) => s.user?.id);
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const popoutWindowRef = useRef<Window | null>(null);

  // Auto-select first sharing participant when none selected
  useEffect(() => {
    if (selectedUserId) return;
    const firstSharer = participants.find((p) => p.isScreenSharing);
    if (firstSharer) {
      setSelectedScreenUserId(firstSharer.userId);
    }
  }, [selectedUserId, participants, setSelectedScreenUserId]);

  // Find if the selected user is sharing
  const sharingParticipant = participants.find(
    (p) => p.userId === selectedUserId && p.isScreenSharing
  ) ?? participants.find((p) => p.isScreenSharing); // fallback to any sharer

  // Determine stream source: use localVideoStream only when viewing MY OWN screen share
  const isViewingMyOwnScreen = isScreenSharing && sharingParticipant?.userId === currentUserId;
  const stream = sharingParticipant
    ? (isViewingMyOwnScreen
        ? localVideoStream
        : remoteVideoStreams[sharingParticipant.userId])
    : null;

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (stream) {
      el.srcObject = stream;
    } else {
      el.srcObject = null;
    }
  }, [stream]);

  // Track fullscreen changes
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  // Clean up popout window on unmount
  useEffect(() => {
    return () => {
      if (popoutWindowRef.current && !popoutWindowRef.current.closed) {
        popoutWindowRef.current.close();
      }
    };
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else {
      await el.requestFullscreen();
    }
  }, []);

  const handlePopout = useCallback(() => {
    if (!stream) return;

    // Open a popup window
    const popout = window.open(
      '',
      `screen-share-${sharingParticipant?.userId || 'unknown'}`,
      'width=960,height=540,menubar=no,toolbar=no,location=no,status=no'
    );
    if (!popout) return;

    popoutWindowRef.current = popout;

    popout.document.title = `${sharingParticipant?.nickname || ''}의 화면 공유`;
    popout.document.body.style.margin = '0';
    popout.document.body.style.padding = '0';
    popout.document.body.style.background = '#000';
    popout.document.body.style.overflow = 'hidden';

    const video = popout.document.createElement('video');
    video.autoplay = true;
    video.playsInline = true;
    video.muted = true;
    video.style.width = '100%';
    video.style.height = '100vh';
    video.style.objectFit = 'contain';
    video.srcObject = stream;
    popout.document.body.appendChild(video);

    // Label
    const label = popout.document.createElement('div');
    label.textContent = `${sharingParticipant?.nickname || ''}의 화면`;
    label.style.cssText = 'position:fixed;bottom:8px;left:8px;background:rgba(0,0,0,0.6);color:#fff;font-size:11px;padding:4px 8px;border-radius:4px;font-family:sans-serif;';
    popout.document.body.appendChild(label);

    // Clean up ref when window closes
    popout.addEventListener('beforeunload', () => {
      popoutWindowRef.current = null;
    });
  }, [stream, sharingParticipant]);

  // No one is sharing at all
  if (!sharingParticipant) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-dark-bg gap-3 h-full">
        <Monitor size={48} className="text-dark-text-tertiary/40" />
        <span className="text-sm text-dark-text-tertiary">
          화면을 공유하는 참가자가 없습니다
        </span>
      </div>
    );
  }

  // Someone is sharing but stream hasn't arrived yet (WebRTC negotiation in progress)
  if (!stream) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-dark-bg gap-3 h-full">
        <Loader2 size={32} className="text-blue-400 animate-spin" />
        <span className="text-sm text-dark-text-secondary">
          {sharingParticipant.nickname}의 화면 공유 연결 중...
        </span>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="flex-1 h-full relative bg-black overflow-hidden group">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className="w-full h-full object-contain"
      />
      {/* Bottom info bar */}
      <div className="absolute bottom-2 left-2 bg-black/60 text-white text-[11px] px-2 py-1 rounded">
        {sharingParticipant.nickname}의 화면
      </div>
      {/* Control buttons (show on hover) */}
      <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        <button
          onClick={toggleFullscreen}
          className="p-1.5 bg-black/60 hover:bg-black/80 text-white rounded transition-colors"
          title={isFullscreen ? '전체화면 해제' : '전체화면'}
        >
          {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        </button>
        <button
          onClick={handlePopout}
          className="p-1.5 bg-black/60 hover:bg-black/80 text-white rounded transition-colors"
          title="새 창에서 보기"
        >
          <ExternalLink size={14} />
        </button>
      </div>
    </div>
  );
}
