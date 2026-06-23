import { useState, useEffect, useCallback } from 'react';
import { Monitor, AppWindow, X, Loader2 } from 'lucide-react';

export interface ScreenSource {
  id: string;
  name: string;
  thumbnailDataUrl: string;
  appIconDataUrl: string | null;
  isScreen: boolean;
}

interface ScreenSourcePickerProps {
  onSelect: (sourceId: string) => void;
  onCancel: () => void;
}

export function ScreenSourcePicker({ onSelect, onCancel }: ScreenSourcePickerProps) {
  const [sources, setSources] = useState<ScreenSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'screen' | 'window'>('screen');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    const eApi = (window as any).electronAPI;
    if (!eApi?.getScreenSources) {
      onCancel();
      return;
    }
    eApi.getScreenSources().then((result: ScreenSource[]) => {
      setSources(result);
      setLoading(false);
      // Auto-select first screen if available
      const firstScreen = result.find((s) => s.isScreen);
      if (firstScreen) setSelectedId(firstScreen.id);
    }).catch(() => {
      setLoading(false);
      onCancel();
    });
  }, [onCancel]);

  const screens = sources.filter((s) => s.isScreen);
  const windows = sources.filter((s) => !s.isScreen);
  const currentList = tab === 'screen' ? screens : windows;

  const handleConfirm = useCallback(() => {
    if (selectedId) onSelect(selectedId);
  }, [selectedId, onSelect]);

  // Keyboard: Enter to confirm, Escape to cancel
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
      if (e.key === 'Enter' && selectedId) handleConfirm();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onCancel, selectedId, handleConfirm]);

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/70 z-[300]" onClick={onCancel} />

      {/* Modal */}
      <div className="fixed inset-0 z-[301] flex items-center justify-center p-8">
        <div className="bg-[#2b2d31] rounded-xl shadow-2xl border border-[#3f4147] w-full max-w-[640px] max-h-[520px] flex flex-col">
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#3f4147]">
            <h2 className="text-sm font-semibold text-[#f2f3f5]">화면 공유</h2>
            <button
              onClick={onCancel}
              className="p-1 rounded hover:bg-[#3f4147] text-[#b5bac1] hover:text-[#f2f3f5] transition-colors"
            >
              <X size={16} />
            </button>
          </div>

          {/* Tabs */}
          <div className="flex px-5 pt-3 gap-1">
            <TabButton
              active={tab === 'screen'}
              onClick={() => setTab('screen')}
              icon={<Monitor size={14} />}
              label={`화면 (${screens.length})`}
            />
            <TabButton
              active={tab === 'window'}
              onClick={() => setTab('window')}
              icon={<AppWindow size={14} />}
              label={`창 (${windows.length})`}
            />
          </div>

          {/* Source grid */}
          <div className="flex-1 overflow-y-auto px-5 py-3 min-h-0">
            {loading ? (
              <div className="flex items-center justify-center h-40">
                <Loader2 size={24} className="animate-spin text-[#b5bac1]" />
              </div>
            ) : currentList.length === 0 ? (
              <div className="flex items-center justify-center h-40 text-sm text-[#b5bac1]">
                {tab === 'screen' ? '사용 가능한 화면이 없습니다' : '열린 창이 없습니다'}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-3">
                {currentList.map((source) => (
                  <SourceCard
                    key={source.id}
                    source={source}
                    selected={selectedId === source.id}
                    onClick={() => setSelectedId(source.id)}
                    onDoubleClick={() => onSelect(source.id)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-[#3f4147]">
            <button
              onClick={onCancel}
              className="px-4 py-1.5 text-sm text-[#b5bac1] hover:text-[#f2f3f5] rounded transition-colors"
            >
              취소
            </button>
            <button
              onClick={handleConfirm}
              disabled={!selectedId}
              className="px-4 py-1.5 text-sm bg-[#5865f2] text-white rounded hover:bg-[#4752c4] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              공유
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

function TabButton({ active, onClick, icon, label }: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md transition-colors ${
        active
          ? 'bg-[#5865f2]/15 text-[#5865f2] font-medium'
          : 'text-[#b5bac1] hover:text-[#f2f3f5] hover:bg-[#3f4147]'
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function SourceCard({ source, selected, onClick, onDoubleClick }: {
  source: ScreenSource;
  selected: boolean;
  onClick: () => void;
  onDoubleClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      className={`flex flex-col rounded-lg overflow-hidden border-2 transition-all text-left ${
        selected
          ? 'border-[#5865f2] ring-1 ring-[#5865f2]/30'
          : 'border-transparent hover:border-[#3f4147]'
      }`}
    >
      {/* Thumbnail */}
      <div className="w-full aspect-video bg-black relative">
        <img
          src={source.thumbnailDataUrl}
          alt={source.name}
          className="w-full h-full object-contain"
          draggable={false}
        />
      </div>
      {/* Name */}
      <div className="flex items-center gap-1.5 px-2 py-1.5 bg-[#1e1f22]">
        {source.appIconDataUrl ? (
          <img src={source.appIconDataUrl} alt="" className="w-3.5 h-3.5 flex-shrink-0" />
        ) : (
          <Monitor size={12} className="text-[#b5bac1] flex-shrink-0" />
        )}
        <span className="text-[11px] text-[#b5bac1] truncate">{source.name}</span>
      </div>
    </button>
  );
}
