import { useCallback } from 'react';
import { Video, Pen, FileText, X } from 'lucide-react';
import { getSocket } from '@anon-chat/shared';
import type { VoiceParticipant } from '@anon-chat/shared';
import { useVoiceStore, getVoiceEmitter } from './voice.store';
import type { PanelKey } from './voice.store';
import { VideoGrid } from './VideoGrid';
import CollabWhiteboard from './CollabWhiteboard';
import CollabDocument from './CollabDocument';

interface MediaPanelProps {
  roomId: string;
  channelId: string;
  participants: VoiceParticipant[];
}

const panels: { key: PanelKey; label: string; icon: React.ReactNode }[] = [
  { key: 'video', label: '영상', icon: <Video size={13} /> },
  { key: 'whiteboard', label: '화이트보드', icon: <Pen size={13} /> },
  { key: 'document', label: '문서', icon: <FileText size={13} /> },
];

export function MediaPanel({ roomId, channelId, participants }: MediaPanelProps) {
  const activePanelKeys = useVoiceStore((s) => s.activePanelKeys);
  const togglePanelKey = useVoiceStore((s) => s.togglePanelKey);
  const setShowMediaPanel = useVoiceStore((s) => s.setShowMediaPanel);

  const collabEmitter = useCallback((event: string, data: unknown) => {
    const emitter = getVoiceEmitter();
    emitter?.(event, data);
  }, []);

  const onWhiteboardEvent = useCallback((handler: (payload: { fromUserId: string; action: string; data: unknown }) => void) => {
    const socket = getSocket();
    socket.on('collab:whiteboard', handler);
    return () => { socket.off('collab:whiteboard', handler); };
  }, []);

  const onDocumentEvent = useCallback((handler: (payload: { fromUserId: string; action: string; data: unknown }) => void) => {
    const socket = getSocket();
    socket.on('collab:document', handler);
    return () => { socket.off('collab:document', handler); };
  }, []);

  const panelCount = activePanelKeys.size;

  return (
    <div className="h-full flex flex-col bg-[var(--color-bg,#1e1f22)]">
      {/* Header with tab buttons + close */}
      <div className="flex items-center gap-1 px-2 py-1.5 border-b border-[var(--color-border,#3f4147)]/60">
        <div className="flex gap-1 flex-1">
          {panels.map((panel) => (
            <button
              key={panel.key}
              onClick={() => togglePanelKey(panel.key)}
              className={`flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded transition-colors ${
                activePanelKeys.has(panel.key)
                  ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                  : 'text-[var(--color-text-tertiary,#6d6f78)] hover:text-[var(--color-text-secondary,#b5bac1)] hover:bg-[var(--color-bg-tertiary,#313338)] border border-transparent'
              }`}
              title={activePanelKeys.has(panel.key) ? `${panel.label} 닫기` : `${panel.label} 열기`}
            >
              {panel.icon}
              {panel.label}
            </button>
          ))}
        </div>
        <button
          onClick={() => setShowMediaPanel(false)}
          className="p-1 rounded hover:bg-[var(--color-bg-tertiary,#313338)] text-[var(--color-text-tertiary,#6d6f78)] hover:text-[var(--color-text,#f2f3f5)] transition-colors"
          title="닫기"
        >
          <X size={14} />
        </button>
      </div>

      {/* Multi-panel content area */}
      <div className={`flex-1 flex ${panelCount > 1 ? 'flex-row' : 'flex-col'} min-h-0`}>
        {activePanelKeys.has('video') && (
          <div className={`${panelCount > 1 ? 'flex-1 min-w-0' : 'flex-1'} ${panelCount > 1 && (activePanelKeys.has('whiteboard') || activePanelKeys.has('document')) ? 'border-r border-[var(--color-border,#3f4147)]' : ''}`}>
            <VideoGrid participants={participants} />
          </div>
        )}
        {activePanelKeys.has('whiteboard') && (
          <div className={`${panelCount > 1 ? 'flex-1 min-w-0' : 'flex-1'} ${panelCount > 1 && activePanelKeys.has('document') ? 'border-r border-[var(--color-border,#3f4147)]' : ''}`}>
            <CollabWhiteboard
              channelId={channelId}
              emitter={collabEmitter}
              onCollabEvent={onWhiteboardEvent}
            />
          </div>
        )}
        {activePanelKeys.has('document') && (
          <div className={`${panelCount > 1 ? 'flex-1 min-w-0' : 'flex-1'}`}>
            <CollabDocument
              channelId={channelId}
              emitter={collabEmitter}
              onCollabEvent={onDocumentEvent}
            />
          </div>
        )}
      </div>
    </div>
  );
}
