import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Video, Pen, FileText } from 'lucide-react';
import { useAuthStore } from '@anon-chat/shared';
import { VoiceControlBar, VideoGrid, useVoiceStore, getVoiceEmitter, CollabWhiteboard, CollabDocument, MeetingPanel } from '../voice';

/**
 * Standalone voice/video meeting page.
 * Opens in a separate window (popup or Electron child window).
 * Route: /voice/:roomId/:channelId
 *
 * When showMeetingPanel is true, renders MeetingPanel.
 * Otherwise falls back to the legacy multi-panel layout.
 */
type PanelKey = 'video' | 'whiteboard' | 'document';

export default function VoiceChannelPage() {
  const { roomId, channelId } = useParams<{ roomId: string; channelId: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const currentChannelId = useVoiceStore((s) => s.currentChannelId);
  const connectionState = useVoiceStore((s) => s.connectionState);
  const channels = useVoiceStore((s) => s.channels);
  const showMeetingPanel = useVoiceStore((s) => s.showMeetingPanel);
  const bcRef = useRef<BroadcastChannel | null>(null);

  // Multi-panel toggle state (legacy fallback)
  const [activePanels, setActivePanels] = useState<Set<PanelKey>>(new Set(['video']));

  const togglePanel = (key: PanelKey) => {
    setActivePanels((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        if (next.size > 1) next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  // Emit collab events through the voice emitter
  const collabEmitter = useCallback((event: string, data: unknown) => {
    const emitter = getVoiceEmitter();
    emitter?.(event, data);
  }, []);

  const onWhiteboardEvent = useCallback((handler: (payload: { fromUserId: string; action: string; data: unknown }) => void) => {
    const socket = (window as any).__chatSocket;
    if (!socket) return () => {};
    socket.on('collab:whiteboard', handler);
    return () => { socket.off('collab:whiteboard', handler); };
  }, []);

  const onDocumentEvent = useCallback((handler: (payload: { fromUserId: string; action: string; data: unknown }) => void) => {
    const socket = (window as any).__chatSocket;
    if (!socket) return () => {};
    socket.on('collab:document', handler);
    return () => { socket.off('collab:document', handler); };
  }, []);

  const currentChannel = channels.find((ch) => ch.id === channelId);
  const participants = currentChannel?.participants || [];

  // BroadcastChannel for cross-window state sync
  useEffect(() => {
    try {
      const bc = new BroadcastChannel('voice-channel');
      bcRef.current = bc;

      bc.onmessage = (event) => {
        const { type, data } = event.data || {};
        if (type === 'voice-state-update') {
          console.log('Voice state update from main window:', data);
        }
        if (type === 'voice-disconnected') {
          navigate('/');
        }
      };

      bc.postMessage({ type: 'popup-opened', data: { channelId } });

      return () => {
        bc.postMessage({ type: 'popup-closed', data: { channelId } });
        bc.close();
        bcRef.current = null;
      };
    } catch {
      // BroadcastChannel not supported
    }
  }, [channelId, navigate]);

  // If not connected to this channel, show message
  if (!currentChannelId || currentChannelId !== channelId || connectionState === 'disconnected' || connectionState === 'error') {
    return (
      <div className="h-screen bg-dark-bg flex flex-col items-center justify-center text-dark-text-tertiary">
        <p className="text-lg mb-2">음성 채널에 연결되어 있지 않습니다</p>
        <p className="text-sm mb-4">메인 창에서 음성 채널에 먼저 참여해주세요</p>
        <button
          onClick={() => window.close()}
          className="px-4 py-2 bg-dark-bg-tertiary text-dark-text text-sm hover:bg-dark-bg-secondary transition-colors rounded"
        >
          창 닫기
        </button>
      </div>
    );
  }

  // Use MeetingPanel when showMeetingPanel is active
  if (showMeetingPanel && roomId && channelId) {
    return (
      <div className="h-screen bg-dark-bg flex flex-col">
        <div className="flex-1 min-h-0">
          <MeetingPanel roomId={roomId} channelId={channelId} participants={participants} />
        </div>
        <div className="border-t border-dark-border">
          <VoiceControlBar roomId={roomId} />
        </div>
      </div>
    );
  }

  // Legacy multi-panel layout
  const panelCount = activePanels.size;
  const panels: { key: PanelKey; label: string; icon: React.ReactNode }[] = [
    { key: 'video', label: '영상', icon: <Video size={13} /> },
    { key: 'whiteboard', label: '화이트보드', icon: <Pen size={13} /> },
    { key: 'document', label: '문서', icon: <FileText size={13} /> },
  ];

  return (
    <div className="h-screen bg-dark-bg flex flex-col">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-2 border-b border-dark-border bg-dark-bg-secondary">
        <div className="flex-1 min-w-0">
          <h1 className="text-sm font-semibold text-dark-text truncate">
            {currentChannel?.name || '음성 채널'}
          </h1>
          <p className="text-[11px] text-dark-text-tertiary">
            {participants.length}명 참여 중
          </p>
        </div>
        {/* Panel toggle buttons */}
        <div className="flex gap-1">
          {panels.map((panel) => (
            <button
              key={panel.key}
              onClick={() => togglePanel(panel.key)}
              className={`flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded transition-colors ${
                activePanels.has(panel.key)
                  ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                  : 'text-dark-text-tertiary hover:text-dark-text-secondary hover:bg-dark-bg-tertiary border border-transparent'
              }`}
              title={activePanels.has(panel.key) ? `${panel.label} 닫기` : `${panel.label} 열기`}
            >
              {panel.icon}
              {panel.label}
            </button>
          ))}
        </div>
        <button
          onClick={() => window.close()}
          className="text-xs text-dark-text-tertiary hover:text-dark-text transition-colors px-2 py-1 ml-2"
        >
          닫기
        </button>
      </div>

      {/* Multi-panel content area */}
      <div className={`flex-1 flex ${panelCount > 1 ? 'flex-row' : 'flex-col'} min-h-0`}>
        {activePanels.has('video') && (
          <div className={`${panelCount > 1 ? 'flex-1 min-w-0' : 'flex-1'} ${panelCount > 1 && (activePanels.has('whiteboard') || activePanels.has('document')) ? 'border-r border-dark-border' : ''}`}>
            <VideoGrid participants={participants} />
          </div>
        )}
        {activePanels.has('whiteboard') && channelId && (
          <div className={`${panelCount > 1 ? 'flex-1 min-w-0' : 'flex-1'} ${panelCount > 1 && activePanels.has('document') ? 'border-r border-dark-border' : ''}`}>
            <CollabWhiteboard
              channelId={channelId}
              emitter={collabEmitter}
              onCollabEvent={onWhiteboardEvent}
            />
          </div>
        )}
        {activePanels.has('document') && channelId && (
          <div className={`${panelCount > 1 ? 'flex-1 min-w-0' : 'flex-1'}`}>
            <CollabDocument
              channelId={channelId}
              emitter={collabEmitter}
              onCollabEvent={onDocumentEvent}
            />
          </div>
        )}
      </div>

      {/* Control Bar */}
      <div className="border-t border-dark-border">
        <VoiceControlBar roomId={roomId} />
      </div>
    </div>
  );
}
