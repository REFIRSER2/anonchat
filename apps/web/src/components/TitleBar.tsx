import { useState, useEffect } from 'react';
import { Minus, Square, X, Copy } from 'lucide-react';

const electronAPI = (window as any).electronAPI;
const isElectron = !!electronAPI?.isElectron;

export default function TitleBar() {
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    if (!isElectron) return;
    electronAPI.isMaximized().then((v: boolean) => setIsMaximized(v));
  }, []);

  if (!isElectron || electronAPI?.isOverlayWindow || electronAPI?.isVoicePanelWindow || electronAPI?.isVoiceControlWindow || window.location.pathname.includes('annotation-overlay')) return null;

  const handleMinimize = () => electronAPI.windowMinimize();
  const handleMaximize = async () => {
    await electronAPI.windowMaximize();
    const max = await electronAPI.isMaximized();
    setIsMaximized(max);
  };
  const handleClose = () => electronAPI.windowClose();

  return (
    <div
      className="flex items-center h-8 bg-dark-bg select-none flex-shrink-0"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      <div className="flex-1 px-3 text-xs text-dark-text-tertiary font-medium truncate">
        AnonChat
      </div>
      <div
        className="flex items-center h-full"
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      >
        <button
          onClick={handleMinimize}
          className="w-11 h-full flex items-center justify-center text-dark-text-secondary hover:bg-dark-bg-tertiary transition-colors"
        >
          <Minus size={14} />
        </button>
        <button
          onClick={handleMaximize}
          className="w-11 h-full flex items-center justify-center text-dark-text-secondary hover:bg-dark-bg-tertiary transition-colors"
        >
          {isMaximized ? <Copy size={12} /> : <Square size={12} />}
        </button>
        <button
          onClick={handleClose}
          className="w-11 h-full flex items-center justify-center text-dark-text-secondary hover:bg-red-600 hover:text-white transition-colors"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}
