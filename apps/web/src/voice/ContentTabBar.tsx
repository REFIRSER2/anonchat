import { Monitor, Pen, FileText, Edit3, MessageCircle } from 'lucide-react';
import { useVoiceStore } from './voice.store';
import type { MeetingTab } from './voice.store';

const TABS: { key: MeetingTab; label: string; icon: React.ReactNode }[] = [
  { key: 'screen', label: '화면', icon: <Monitor size={13} /> },
  { key: 'whiteboard', label: '캔버스', icon: <Pen size={13} /> },
  { key: 'document', label: '문서', icon: <FileText size={13} /> },
];

export function ContentTabBar() {
  const meetingTab = useVoiceStore((s) => s.meetingTab);
  const annotationMode = useVoiceStore((s) => s.annotationMode);
  const showVoiceChat = useVoiceStore((s) => s.showVoiceChat);
  const setMeetingTab = useVoiceStore((s) => s.setMeetingTab);
  const setAnnotationMode = useVoiceStore((s) => s.setAnnotationMode);
  const toggleVoiceChat = useVoiceStore((s) => s.toggleVoiceChat);

  return (
    <div className="flex items-center gap-1 px-2 py-1.5 bg-dark-bg-secondary">
      {TABS.map((tab) => (
        <button
          key={tab.key}
          onClick={() => setMeetingTab(tab.key)}
          className={`flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium transition-colors ${
            meetingTab === tab.key
              ? 'bg-blue-500/20 text-blue-400'
              : 'text-dark-text-tertiary hover:text-dark-text-secondary hover:bg-dark-bg-tertiary'
          }`}
        >
          {tab.icon}
          {tab.label}
        </button>
      ))}
      <div className="h-4 w-px bg-dark-border/40 mx-1" />
      <button
        onClick={() => setAnnotationMode(!annotationMode)}
        disabled={meetingTab !== 'screen'}
        className={`flex items-center gap-1 px-2 py-1 text-[11px] font-medium transition-colors ${
          annotationMode && meetingTab === 'screen'
            ? 'bg-orange-500/20 text-orange-400'
            : meetingTab === 'screen'
              ? 'text-dark-text-tertiary hover:text-dark-text-secondary hover:bg-dark-bg-tertiary'
              : 'text-dark-text-tertiary/30 cursor-not-allowed'
        }`}
        title="원격 캔버스"
      >
        <Edit3 size={12} />
        원격 캔버스
      </button>
      <button
        onClick={() => toggleVoiceChat()}
        className={`flex items-center gap-1 px-2 py-1 text-[11px] font-medium transition-colors ${
          showVoiceChat
            ? 'bg-green-500/20 text-green-400'
            : 'text-dark-text-tertiary hover:text-dark-text-secondary hover:bg-dark-bg-tertiary'
        }`}
        title="채팅"
      >
        <MessageCircle size={12} />
        채팅
      </button>
    </div>
  );
}
