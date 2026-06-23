import { useCallback, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { getSocket, useAuthStore } from '@anon-chat/shared';
import type { VoiceParticipant } from '@anon-chat/shared';
import { useVoiceStore, getVoiceEmitter } from './voice.store';
import { MeetingMainView } from './MeetingMainView';
import { ContentTabBar } from './ContentTabBar';
import { ParticipantSidebar } from './ParticipantSidebar';
import { VoiceChat } from './VoiceChat';

interface MeetingPanelProps {
  roomId: string;
  channelId: string;
  participants: VoiceParticipant[];
}

export function MeetingPanel({ roomId, channelId, participants }: MeetingPanelProps) {
  const selectedScreenUserId = useVoiceStore((s) => s.selectedScreenUserId);
  const setShowMeetingPanel = useVoiceStore((s) => s.setShowMeetingPanel);
  const setSelectedScreenUserId = useVoiceStore((s) => s.setSelectedScreenUserId);
  const channels = useVoiceStore((s) => s.channels);
  const showVoiceChat = useVoiceStore((s) => s.showVoiceChat);
  const currentUserId = useAuthStore((s) => s.user?.id);

  const channel = channels.find((ch) => ch.id === channelId);
  const channelName = channel?.name || '회의';
  const myNickname = participants.find(p => p.userId === currentUserId)?.nickname || '';

  // Resizable state
  const [mainViewRatio, setMainViewRatio] = useState(0.6);
  const [sidebarWidth, setSidebarWidth] = useState(200);
  const bodyRef = useRef<HTMLDivElement>(null);
  const isResizing = useRef<'vertical' | 'horizontal' | null>(null);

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

  // Vertical resize (between main view and voice chat)
  const handleVerticalResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    isResizing.current = 'vertical';
    const startY = e.clientY;
    const startRatio = mainViewRatio;
    const leftCol = bodyRef.current?.querySelector('[data-left-col]') as HTMLElement;
    if (!leftCol) return;
    const containerH = leftCol.clientHeight;

    const onMove = (ev: MouseEvent) => {
      if (isResizing.current !== 'vertical') return;
      const dy = ev.clientY - startY;
      const newRatio = startRatio + dy / containerH;
      setMainViewRatio(Math.max(0.2, Math.min(0.85, newRatio)));
    };
    const onUp = () => {
      isResizing.current = null;
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';
  }, [mainViewRatio]);

  // Horizontal resize (participant sidebar width)
  const handleHorizResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    isResizing.current = 'horizontal';
    const startX = e.clientX;
    const startWidth = sidebarWidth;

    const onMove = (ev: MouseEvent) => {
      if (isResizing.current !== 'horizontal') return;
      const dx = startX - ev.clientX;
      setSidebarWidth(Math.max(120, Math.min(400, startWidth + dx)));
    };
    const onUp = () => {
      isResizing.current = null;
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  }, [sidebarWidth]);

  return (
    <div className="h-full flex flex-col bg-[var(--color-bg,#1e1f22)]">
      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2">
        <span className="text-xs font-medium text-dark-text-secondary flex-1 truncate">
          {channelName}
        </span>
        <button
          onClick={() => setShowMeetingPanel(false)}
          className="p-1 rounded hover:bg-dark-bg-tertiary text-dark-text-tertiary hover:text-dark-text transition-colors"
          title="닫기"
        >
          <X size={14} />
        </button>
      </div>

      {/* Body: horizontal layout with main content + resize handle + participant sidebar */}
      <div ref={bodyRef} className="flex flex-row flex-1 min-h-0">
        {/* Left: Main content + chat (vertical split) + tab bar */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden" data-left-col>
          {/* Top: Main view (screen share / whiteboard / document) */}
          <div
            className="flex flex-col min-h-0"
            style={showVoiceChat ? { flex: `0 0 ${mainViewRatio * 100}%` } : { flex: 1 }}
          >
            <MeetingMainView
              channelId={channelId}
              participants={participants}
              collabEmitter={collabEmitter}
              onWhiteboardEvent={onWhiteboardEvent}
              onDocumentEvent={onDocumentEvent}
            />
          </div>

          {/* Vertical resize handle (between main view and voice chat) */}
          {showVoiceChat && (
            <div
              className="h-1.5 flex-shrink-0 cursor-row-resize hover:bg-blue-500/30 bg-transparent flex items-center justify-center group/vresize"
              onMouseDown={handleVerticalResizeStart}
            >
              <div className="w-8 h-0.5 rounded-full bg-dark-text-tertiary/20 group-hover/vresize:bg-blue-400/60 transition-colors" />
            </div>
          )}

          {/* Bottom: Voice chat (vertical split below main content) */}
          {showVoiceChat && (
            <div
              className="flex-1 flex flex-col bg-dark-bg min-h-[120px]"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <VoiceChat channelId={channelId} nickname={myNickname} />
            </div>
          )}

          <ContentTabBar />
        </div>

        {/* Horizontal resize handle (between main content and participant sidebar) */}
        <div
          className="w-1.5 flex-shrink-0 cursor-col-resize hover:bg-blue-500/30 bg-transparent flex items-center justify-center group/hresize"
          onMouseDown={handleHorizResizeStart}
        >
          <div className="h-8 w-0.5 rounded-full bg-transparent group-hover/hresize:bg-blue-400/60 transition-colors" />
        </div>

        {/* Right: Participant sidebar with controlled width */}
        <div style={{ width: sidebarWidth }} className="flex-shrink-0 h-full">
          <ParticipantSidebar
            participants={participants}
            selectedScreenUserId={selectedScreenUserId}
            onSelectScreenUser={setSelectedScreenUserId}
            currentUserId={currentUserId}
          />
        </div>
      </div>
    </div>
  );
}
