import { useVoiceStore } from './voice.store';
import { ScreenShareView } from './ScreenShareView';
import { RemoteWhiteboardOverlay } from './RemoteWhiteboardOverlay';
import CollabWhiteboard from './CollabWhiteboard';
import CollabDocument from './CollabDocument';
import type { VoiceParticipant } from '@anon-chat/shared';

interface MeetingMainViewProps {
  channelId: string;
  participants: VoiceParticipant[];
  collabEmitter: ((event: string, data: unknown) => void) | null;
  onWhiteboardEvent?: (handler: (payload: { fromUserId: string; action: string; data: unknown }) => void) => (() => void);
  onDocumentEvent?: (handler: (payload: { fromUserId: string; action: string; data: unknown }) => void) => (() => void);
}

export function MeetingMainView({
  channelId,
  participants,
  collabEmitter,
  onWhiteboardEvent,
  onDocumentEvent,
}: MeetingMainViewProps) {
  const meetingTab = useVoiceStore((s) => s.meetingTab);
  const annotationMode = useVoiceStore((s) => s.annotationMode);
  const selectedScreenUserId = useVoiceStore((s) => s.selectedScreenUserId);

  const renderContent = () => {
    switch (meetingTab) {
      case 'screen':
        return (
          <div className="flex-1 flex flex-col relative min-h-0">
            <ScreenShareView
              selectedUserId={selectedScreenUserId}
              participants={participants}
            />
            <RemoteWhiteboardOverlay
              channelId={channelId}
              emitter={annotationMode ? collabEmitter : null}
              onCollabEvent={onWhiteboardEvent}
              readOnly={!annotationMode}
              targetSharerUserId={selectedScreenUserId || undefined}
            />
          </div>
        );
      case 'whiteboard':
        return (
          <div className="flex-1 flex flex-col min-h-0">
            <CollabWhiteboard
              channelId={channelId}
              emitter={collabEmitter}
              onCollabEvent={onWhiteboardEvent}
            />
          </div>
        );
      case 'document':
        return (
          <div className="flex-1 flex flex-col min-h-0">
            <CollabDocument
              channelId={channelId}
              emitter={collabEmitter}
              onCollabEvent={onDocumentEvent}
              participants={participants}
            />
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <div className="flex-1 flex flex-col relative min-h-0">
      {renderContent()}
    </div>
  );
}
