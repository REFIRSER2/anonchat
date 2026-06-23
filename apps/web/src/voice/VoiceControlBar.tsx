import { Mic, MicOff, Headphones, HeadphonesIcon, PhoneOff, Video, VideoOff, Monitor, MonitorOff, ExternalLink, Pen, FileText } from 'lucide-react';
import { useVoiceStore } from './voice.store';

interface VoiceControlBarProps {
  roomId?: string;
}

export function VoiceControlBar({ roomId }: VoiceControlBarProps) {
  const currentChannelId = useVoiceStore((s) => s.currentChannelId);
  const connectionState = useVoiceStore((s) => s.connectionState);
  const isMuted = useVoiceStore((s) => s.isMuted);
  const isDeafened = useVoiceStore((s) => s.isDeafened);
  const isCameraOn = useVoiceStore((s) => s.isCameraOn);
  const isScreenSharing = useVoiceStore((s) => s.isScreenSharing);
  const channels = useVoiceStore((s) => s.channels);
  const toggleMute = useVoiceStore((s) => s.toggleMute);
  const toggleDeafen = useVoiceStore((s) => s.toggleDeafen);
  const toggleCamera = useVoiceStore((s) => s.toggleCamera);
  const toggleScreenShare = useVoiceStore((s) => s.toggleScreenShare);
  const leaveChannel = useVoiceStore((s) => s.leaveChannel);

  const isConnected = currentChannelId && connectionState !== 'disconnected' && connectionState !== 'error';
  const currentChannel = isConnected ? channels.find((ch) => ch.id === currentChannelId) : null;

  const openVideoWindow = () => {
    if (!currentChannelId) return;
    const url = `/voice/${roomId || ''}/${currentChannelId}`;
    if ((window as any).electronAPI?.openWindow) {
      (window as any).electronAPI.openWindow(url);
    } else {
      window.open(url, 'voice-meeting', 'width=1024,height=768,toolbar=no,menubar=no');
    }
  };

  return (
    <div className="flex flex-col items-center gap-1.5 py-3 px-1.5 w-12">
      {/* Connection status indicator */}
      <div className="flex flex-col items-center gap-1 pb-1.5 w-full">
        <span
          className={`w-2 h-2 rounded-full ${
            isConnected
              ? connectionState === 'connected' ? 'bg-green-400' : 'bg-yellow-400 animate-pulse'
              : 'bg-dark-text-tertiary/30'
          }`}
          title={isConnected ? (connectionState === 'connected' ? '음성 연결됨' : '연결 중...') : '연결 안 됨'}
        />
      </div>

      {/* Controls — vertical stack (always visible, disabled when not connected) */}
      <ControlButton
        active={isConnected ? !isMuted : false}
        danger={isConnected ? isMuted : false}
        disabled={!isConnected}
        onClick={toggleMute}
        title={isMuted ? '마이크 켜기' : '마이크 끄기'}
      >
        {isMuted ? <MicOff size={15} /> : <Mic size={15} />}
      </ControlButton>

      <ControlButton
        active={isConnected ? !isDeafened : false}
        danger={isConnected ? isDeafened : false}
        disabled={!isConnected}
        onClick={toggleDeafen}
        title={isDeafened ? '헤드셋 켜기' : '헤드셋 끄기'}
      >
        {isDeafened ? <HeadphonesIcon size={15} /> : <Headphones size={15} />}
      </ControlButton>

      <ControlButton
        active={isConnected ? isCameraOn : false}
        accent={isConnected ? isCameraOn : false}
        disabled={!isConnected}
        onClick={toggleCamera}
        title={isCameraOn ? '카메라 끄기' : '카메라 켜기'}
      >
        {isCameraOn ? <Video size={15} /> : <VideoOff size={15} />}
      </ControlButton>

      <ControlButton
        active={isConnected ? isScreenSharing : false}
        accent={isConnected ? isScreenSharing : false}
        disabled={!isConnected}
        onClick={() => {
          toggleScreenShare();
          const state = useVoiceStore.getState();
          state.setMeetingTab('screen');
          state.setShowMeetingPanel(true);
        }}
        title={isScreenSharing ? '화면 공유 중지' : '화면 공유'}
      >
        {isScreenSharing ? <Monitor size={15} /> : <MonitorOff size={15} />}
      </ControlButton>

      <ControlButton
        disabled={!isConnected}
        onClick={() => {
          const state = useVoiceStore.getState();
          state.setMeetingTab('whiteboard');
          state.setShowMeetingPanel(true);
        }}
        title="화이트보드"
      >
        <Pen size={15} />
      </ControlButton>

      <ControlButton
        disabled={!isConnected}
        onClick={() => {
          const state = useVoiceStore.getState();
          state.setMeetingTab('document');
          state.setShowMeetingPanel(true);
        }}
        title="공동 문서"
      >
        <FileText size={15} />
      </ControlButton>

      <div className="flex-1" />

      {/* Open in window */}
      {roomId && (
        <ControlButton disabled={!isConnected} onClick={openVideoWindow} title="별도 창">
          <ExternalLink size={13} />
        </ControlButton>
      )}

      {/* Disconnect */}
      <button
        onClick={leaveChannel}
        disabled={!isConnected}
        className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors ${
          isConnected
            ? 'bg-red-500/15 text-red-400 hover:bg-red-500/25'
            : 'text-dark-text-tertiary/20 cursor-default'
        }`}
        title="연결 끊기"
      >
        <PhoneOff size={14} />
      </button>
    </div>
  );
}

function ControlButton({
  children,
  onClick,
  title,
  active,
  danger,
  accent,
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  title: string;
  active?: boolean;
  danger?: boolean;
  accent?: boolean;
  disabled?: boolean;
}) {
  let className = 'w-8 h-8 flex items-center justify-center rounded-lg transition-colors ';
  if (disabled) {
    className += 'text-dark-text-tertiary/20 cursor-default';
  } else if (danger) {
    className += 'bg-red-500/15 text-red-400 hover:bg-red-500/25';
  } else if (accent) {
    className += 'bg-blue-500/15 text-blue-400 hover:bg-blue-500/25';
  } else {
    className += 'text-dark-text-tertiary hover:bg-dark-bg-tertiary hover:text-dark-text-secondary';
  }

  return (
    <button onClick={disabled ? undefined : onClick} className={className} title={title}>
      {children}
    </button>
  );
}
