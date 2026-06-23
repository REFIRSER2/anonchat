import { useState, useEffect, useCallback } from 'react';
import { Mic, MicOff, Headphones, HeadphonesIcon, PhoneOff, Video, VideoOff, Monitor, MonitorOff, ExternalLink, Pen, FileText, PanelRightOpen, PanelRightClose } from 'lucide-react';

interface VoiceState {
  currentChannelId: string | null;
  connectionState: string;
  isMuted: boolean;
  isDeafened: boolean;
  isCameraOn: boolean;
  isScreenSharing: boolean;
}

const DEFAULT_STATE: VoiceState = {
  currentChannelId: null,
  connectionState: 'disconnected',
  isMuted: false,
  isDeafened: false,
  isCameraOn: false,
  isScreenSharing: false,
};

/**
 * Standalone voice control page for Electron child window.
 * Uses HARDCODED dark colors instead of CSS variables to avoid FOUC
 * (Flash of Unstyled Content) where :root defaults are light theme.
 * Communicates with VoicePanelPage via BroadcastChannel.
 * Route: /voice-control/:roomId
 */
export default function VoiceControlPage() {
  console.log('[VoiceControlPage] Component rendering');
  const [state, setState] = useState<VoiceState>(DEFAULT_STATE);
  const [bc, setBc] = useState<BroadcastChannel | null>(null);
  const [isPanelVisible, setIsPanelVisible] = useState(true);

  // Setup BroadcastChannel
  useEffect(() => {
    const channel = new BroadcastChannel('voice-control-sync');
    setBc(channel);

    channel.onmessage = (e) => {
      if (e.data?.type === 'state') {
        setState(e.data.payload);
      }
    };

    return () => {
      channel.close();
      setBc(null);
    };
  }, []);

  // Listen for voice panel visibility changes from main process
  useEffect(() => {
    const eApi = (window as any).electronAPI;
    if (!eApi?.onVoicePanelVisibility) return;
    const cleanup = eApi.onVoicePanelVisibility((visible: boolean) => {
      setIsPanelVisible(visible);
    });
    return cleanup;
  }, []);

  const handleTogglePanel = useCallback(() => {
    const eApi = (window as any).electronAPI;
    eApi?.toggleVoicePanel?.();
  }, []);

  const sendAction = useCallback(
    (action: string) => {
      bc?.postMessage({ type: 'action', action });
    },
    [bc],
  );

  const isConnected =
    state.currentChannelId &&
    state.connectionState !== 'disconnected' &&
    state.connectionState !== 'error';

  return (
    <div
      className="h-full select-none flex flex-col items-center gap-1.5 py-3 px-1.5 w-full overflow-hidden"
      style={{
        backgroundColor: '#1e1f22',
        WebkitAppRegion: 'drag',
      } as React.CSSProperties}
    >
      {/* Connection status indicator (draggable area) */}
      <div className="flex flex-col items-center gap-1 pb-1.5 w-full">
        <span
          className={`w-2 h-2 rounded-full ${
            isConnected
              ? state.connectionState === 'connected'
                ? 'bg-green-400'
                : 'bg-yellow-400 animate-pulse'
              : 'bg-gray-600'
          }`}
          title={
            isConnected
              ? state.connectionState === 'connected'
                ? '음성 연결됨'
                : '연결 중...'
              : '연결 안 됨'
          }
        />
      </div>

      {/* Controls — each button is no-drag to allow clicking */}
      <ControlButton
        active={isConnected ? !state.isMuted : false}
        danger={isConnected ? state.isMuted : false}
        disabled={!isConnected}
        onClick={() => sendAction('toggleMute')}
        title={state.isMuted ? '마이크 켜기' : '마이크 끄기'}
      >
        {state.isMuted ? <MicOff size={15} /> : <Mic size={15} />}
      </ControlButton>

      <ControlButton
        active={isConnected ? !state.isDeafened : false}
        danger={isConnected ? state.isDeafened : false}
        disabled={!isConnected}
        onClick={() => sendAction('toggleDeafen')}
        title={state.isDeafened ? '헤드셋 켜기' : '헤드셋 끄기'}
      >
        {state.isDeafened ? <HeadphonesIcon size={15} /> : <Headphones size={15} />}
      </ControlButton>

      <ControlButton
        active={isConnected ? state.isCameraOn : false}
        accent={isConnected ? state.isCameraOn : false}
        disabled={!isConnected}
        onClick={() => sendAction('toggleCamera')}
        title={state.isCameraOn ? '카메라 끄기' : '카메라 켜기'}
      >
        {state.isCameraOn ? <Video size={15} /> : <VideoOff size={15} />}
      </ControlButton>

      <ControlButton
        active={isConnected ? state.isScreenSharing : false}
        accent={isConnected ? state.isScreenSharing : false}
        disabled={!isConnected}
        onClick={() => sendAction('toggleScreenShare')}
        title={state.isScreenSharing ? '화면 공유 중지' : '화면 공유'}
      >
        {state.isScreenSharing ? <Monitor size={15} /> : <MonitorOff size={15} />}
      </ControlButton>

      <ControlButton disabled={!isConnected} onClick={() => sendAction('openWhiteboard')} title="화이트보드">
        <Pen size={15} />
      </ControlButton>

      <ControlButton disabled={!isConnected} onClick={() => sendAction('openDocument')} title="공동 문서">
        <FileText size={15} />
      </ControlButton>

      <div className="flex-1" />

      {/* Toggle voice panel */}
      <ControlButton
        onClick={handleTogglePanel}
        title={isPanelVisible ? '음성 패널 접기' : '음성 패널 펼치기'}
      >
        {isPanelVisible ? <PanelRightClose size={13} /> : <PanelRightOpen size={13} />}
      </ControlButton>

      {/* Open in window */}
      <ControlButton disabled={!isConnected} onClick={() => sendAction('openVideoWindow')} title="별도 창">
        <ExternalLink size={13} />
      </ControlButton>

      {/* Disconnect */}
      <button
        onClick={() => sendAction('leaveChannel')}
        disabled={!isConnected}
        style={{
          WebkitAppRegion: 'no-drag',
          backgroundColor: isConnected ? 'rgba(239,68,68,0.15)' : 'rgba(55,55,60,0.5)',
          color: isConnected ? '#f87171' : 'rgba(160,160,170,0.7)',
        } as React.CSSProperties}
        className={`w-8 h-8 flex items-center justify-center transition-colors ${
          isConnected ? 'hover:bg-red-500/25' : 'cursor-default'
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
  // Use HARDCODED colors to avoid CSS variable FOUC in Electron child windows.
  // The :root CSS vars default to light theme (#FFFFFF bg, #999 text) which makes
  // buttons invisible on the dark background until ThemeProvider useEffect fires.
  let bgColor = 'transparent';
  let textColor = '#8a8a90'; // visible gray on dark bg

  if (disabled) {
    bgColor = 'rgba(55,55,60,0.5)';
    textColor = 'rgba(160,160,170,0.7)';
  } else if (danger) {
    bgColor = 'rgba(239,68,68,0.15)';
    textColor = '#f87171';
  } else if (accent) {
    bgColor = 'rgba(59,130,246,0.15)';
    textColor = '#60a5fa';
  }

  return (
    <button
      onClick={disabled ? undefined : onClick}
      style={{
        WebkitAppRegion: 'no-drag',
        backgroundColor: bgColor,
        color: textColor,
      } as React.CSSProperties}
      className={`w-8 h-8 flex items-center justify-center transition-colors ${
        disabled ? 'cursor-default' : 'hover:brightness-125'
      }`}
      title={title}
    >
      {children}
    </button>
  );
}
