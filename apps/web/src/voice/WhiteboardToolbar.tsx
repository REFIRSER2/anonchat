import { useCallback, useRef } from 'react';
import { Pen, Eraser, Highlighter, RotateCcw, Minus, Plus } from 'lucide-react';

export type PenType = 'permanent' | 'volatile' | 'highlighter';
export type ToolType = 'pen' | 'eraser';

interface WhiteboardToolbarProps {
  activeTool: ToolType;
  penType: PenType;
  color: string;
  brushWidth: number;
  customColors: string[];
  fadeDuration?: number;
  onToolChange: (tool: ToolType) => void;
  onPenTypeChange: (type: PenType) => void;
  onColorChange: (color: string) => void;
  onBrushWidthChange: (width: number) => void;
  onAddCustomColor: (color: string) => void;
  onFadeDurationChange?: (ms: number) => void;
  onReset: () => void;
}

const DEFAULT_COLORS = ['#ffffff', '#ef4444', '#3b82f6', '#22c55e', '#eab308', '#a855f7', '#f97316', '#ec4899'];

const MAX_CUSTOM_COLORS = 8;

export default function WhiteboardToolbar({
  activeTool,
  penType,
  color,
  brushWidth,
  customColors,
  onToolChange,
  onPenTypeChange,
  onColorChange,
  onBrushWidthChange,
  onAddCustomColor,
  fadeDuration,
  onFadeDurationChange,
  onReset,
}: WhiteboardToolbarProps) {
  const colorInputRef = useRef<HTMLInputElement>(null);

  const handleCustomColorPick = useCallback(() => {
    colorInputRef.current?.click();
  }, []);

  const handleColorInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const newColor = e.target.value;
      onAddCustomColor(newColor);
      onColorChange(newColor);
    },
    [onAddCustomColor, onColorChange],
  );

  const activeBtn = 'bg-blue-500/20 text-blue-400';
  const inactiveBtn = 'text-white/50 hover:bg-white/10 hover:text-white/70';

  const previewSize = Math.min(brushWidth, 20);

  return (
    <div className="flex flex-col gap-0.5 px-3 py-1.5 border-b border-dark-border bg-[#2b2d31] flex-shrink-0 relative z-10">
      {/* Row 1: Tools + Pen Type + Reset */}
      <div className="flex items-center gap-2 flex-wrap">
        {/* Tool: Pen / Eraser */}
        <button
          onClick={() => onToolChange('pen')}
          className={`p-1.5 rounded transition-colors ${activeTool === 'pen' ? activeBtn : inactiveBtn}`}
          title="펜"
        >
          <Pen size={14} />
        </button>
        <button
          onClick={() => onToolChange('eraser')}
          className={`p-1.5 rounded transition-colors ${activeTool === 'eraser' ? activeBtn : inactiveBtn}`}
          title="지우개"
        >
          <Eraser size={14} />
        </button>

        <div className="h-4 w-px bg-white/10 mx-0.5" />

        {/* Pen Type: Permanent / Volatile / Highlighter */}
        <button
          onClick={() => onPenTypeChange('permanent')}
          className={`flex items-center gap-1 px-2 py-1 rounded text-[10px] font-medium transition-colors ${penType === 'permanent' ? activeBtn : inactiveBtn}`}
          title="일반 펜"
        >
          <Pen size={11} />
          <span>영구</span>
        </button>
        <button
          onClick={() => onPenTypeChange('volatile')}
          className={`flex items-center gap-1 px-2 py-1 rounded text-[10px] font-medium transition-colors ${penType === 'volatile' ? activeBtn : inactiveBtn}`}
          title="서서히 사라짐"
        >
          <svg width="11" height="11" viewBox="0 0 12 12" fill="none" className="flex-shrink-0">
            <defs>
              <linearGradient id="volatile-grad" x1="0" y1="0" x2="12" y2="0">
                <stop offset="0%" stopColor="currentColor" stopOpacity="0.1" />
                <stop offset="100%" stopColor="currentColor" stopOpacity="1" />
              </linearGradient>
            </defs>
            <line x1="1" y1="6" x2="11" y2="6" stroke="url(#volatile-grad)" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <span>휘발</span>
        </button>
        <button
          onClick={() => onPenTypeChange('highlighter')}
          className={`flex items-center gap-1 px-2 py-1 rounded text-[10px] font-medium transition-colors ${penType === 'highlighter' ? activeBtn : inactiveBtn}`}
          title="형광펜"
        >
          <Highlighter size={11} />
          <span>형광</span>
        </button>
        {penType === 'volatile' && fadeDuration !== undefined && onFadeDurationChange && (
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] text-white/40">{(fadeDuration / 1000).toFixed(0)}s</span>
            <input
              type="range"
              min={2000}
              max={15000}
              step={1000}
              value={fadeDuration}
              onChange={(e) => onFadeDurationChange(Number(e.target.value))}
              className="w-14 h-1 appearance-none bg-white/20 rounded-full cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-2.5 [&::-webkit-slider-thumb]:h-2.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-orange-400"
            />
          </div>
        )}

        <div className="flex-1" />

        {/* Reset */}
        <button
          onClick={onReset}
          className="p-1.5 rounded text-red-400 hover:bg-red-500/20 transition-colors"
          title="초기화"
        >
          <RotateCcw size={14} />
        </button>
      </div>

      {/* Row 2: Colors + Brush Width */}
      <div className="flex items-center gap-2 flex-wrap">
        {/* Colors: Default + Custom + Picker */}
        <div className="flex items-center gap-1">
          {DEFAULT_COLORS.map((c) => (
            <button
              key={c}
              onClick={() => { onColorChange(c); onToolChange('pen'); }}
              className={`w-4 h-4 rounded-full border-2 transition-transform flex-shrink-0 ${
                color === c && activeTool === 'pen' ? 'border-white scale-125' : 'border-transparent'
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
          {customColors.map((c) => (
            <button
              key={c}
              onClick={() => { onColorChange(c); onToolChange('pen'); }}
              className={`w-4 h-4 rounded-full border-2 transition-transform flex-shrink-0 ${
                color === c && activeTool === 'pen' ? 'border-white scale-125' : 'border-transparent'
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
          {customColors.length < MAX_CUSTOM_COLORS && (
            <button
              onClick={handleCustomColorPick}
              className="w-4 h-4 rounded-full border border-dashed border-white/30 flex items-center justify-center text-white/40 hover:text-white/70 hover:border-white/50 transition-colors flex-shrink-0"
              title="색상 추가"
            >
              <Plus size={8} />
            </button>
          )}
          <input
            ref={colorInputRef}
            type="color"
            className="hidden"
            onChange={handleColorInputChange}
          />
        </div>

        <div className="h-4 w-px bg-white/10 mx-0.5" />

        {/* Width: Slider + Preview */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => onBrushWidthChange(Math.max(1, brushWidth - 1))}
            className="p-0.5 text-white/40 hover:text-white/70 transition-colors"
          >
            <Minus size={10} />
          </button>
          <input
            type="range"
            min={1}
            max={40}
            value={brushWidth}
            onChange={(e) => onBrushWidthChange(Number(e.target.value))}
            className="w-16 h-1 appearance-none bg-white/20 rounded-full cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-2.5 [&::-webkit-slider-thumb]:h-2.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-blue-400"
          />
          <button
            onClick={() => onBrushWidthChange(Math.min(40, brushWidth + 1))}
            className="p-0.5 text-white/40 hover:text-white/70 transition-colors"
          >
            <Plus size={10} />
          </button>
          <div
            className="rounded-full bg-white/80 flex-shrink-0"
            style={{ width: `${previewSize}px`, height: `${previewSize}px` }}
            title={`${brushWidth}px`}
          />
        </div>
      </div>
    </div>
  );
}
