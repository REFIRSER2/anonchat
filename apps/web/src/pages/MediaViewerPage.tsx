import { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { X, ZoomIn, ZoomOut, RotateCw, Download } from 'lucide-react';

const isElectron = !!(window as any).electronAPI?.isElectron;

export default function MediaViewerPage() {
  const [searchParams] = useSearchParams();
  const url = searchParams.get('url') || '';
  const type = searchParams.get('type') || 'image'; // 'image' | 'video'

  // Use refs for ALL transform/interaction state — zero React re-renders during drag/zoom
  const imgRef = useRef<HTMLImageElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef({
    zoom: 1,
    rotation: 0,
    posX: 0,
    posY: 0,
    dragging: false,
    dragStartX: 0,
    dragStartY: 0,
  });

  // React state ONLY for zoom percentage display (not used during drag)
  const [zoomDisplay, setZoomDisplay] = useState(1);

  // Apply transform directly to DOM — no React involvement
  const applyTransform = useCallback(() => {
    const img = imgRef.current;
    if (!img) return;
    const s = stateRef.current;
    img.style.transform = `translate(${s.posX}px, ${s.posY}px) scale(${s.zoom}) rotate(${s.rotation}deg)`;
  }, []);

  const handleClose = useCallback(() => {
    if (isElectron) {
      (window as any).electronAPI?.windowClose?.();
    } else {
      window.close();
    }
  }, []);

  const setZoom = useCallback((updater: (z: number) => number) => {
    const s = stateRef.current;
    s.zoom = Math.max(0.1, Math.min(10, updater(s.zoom)));
    setZoomDisplay(s.zoom);
    applyTransform();
  }, [applyTransform]);

  const resetView = useCallback(() => {
    const s = stateRef.current;
    s.zoom = 1;
    s.rotation = 0;
    s.posX = 0;
    s.posY = 0;
    setZoomDisplay(1);
    applyTransform();
  }, [applyTransform]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      switch (e.key) {
        case 'Escape':
          handleClose();
          break;
        case '+':
        case '=':
          setZoom((z) => z + 0.25);
          break;
        case '-':
          setZoom((z) => z - 0.25);
          break;
        case 'r': {
          const s = stateRef.current;
          s.rotation = (s.rotation + 90) % 360;
          applyTransform();
          break;
        }
        case '0':
          resetView();
          break;
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleClose, setZoom, resetView, applyTransform]);

  // Mouse wheel zoom toward cursor position
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const s = stateRef.current;

      const rect = container.getBoundingClientRect();
      // Cursor position relative to container center
      const cx = e.clientX - rect.left - rect.width / 2;
      const cy = e.clientY - rect.top - rect.height / 2;

      const oldZoom = s.zoom;
      const zoomDelta = e.deltaY > 0 ? -0.15 : 0.15;
      const newZoom = Math.max(0.1, Math.min(10, oldZoom + zoomDelta * oldZoom));

      // Adjust position so zoom centers on cursor
      const scale = newZoom / oldZoom;
      s.posX = cx - scale * (cx - s.posX);
      s.posY = cy - scale * (cy - s.posY);
      s.zoom = newZoom;

      setZoomDisplay(newZoom);
      applyTransform();
    };

    container.addEventListener('wheel', onWheel, { passive: false });
    return () => container.removeEventListener('wheel', onWheel);
  }, [applyTransform]);

  // Drag to pan — pure DOM events, zero React state changes during interaction
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const onMouseDown = (e: MouseEvent) => {
      const s = stateRef.current;
      if (s.zoom <= 0.5) return;
      e.preventDefault();
      s.dragging = true;
      s.dragStartX = e.clientX - s.posX;
      s.dragStartY = e.clientY - s.posY;
      container.style.cursor = 'grabbing';
    };

    const onMouseMove = (e: MouseEvent) => {
      const s = stateRef.current;
      if (!s.dragging) return;
      s.posX = e.clientX - s.dragStartX;
      s.posY = e.clientY - s.dragStartY;
      applyTransform();
    };

    const onMouseUp = () => {
      if (!stateRef.current.dragging) return;
      stateRef.current.dragging = false;
      if (container) container.style.cursor = 'grab';
    };

    container.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      container.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [applyTransform]);

  // Double-click to toggle between 1x and 2x zoom
  const handleDoubleClick = useCallback((e: React.MouseEvent) => {
    const s = stateRef.current;
    const container = containerRef.current;
    if (!container) return;

    const rect = container.getBoundingClientRect();
    const cx = e.clientX - rect.left - rect.width / 2;
    const cy = e.clientY - rect.top - rect.height / 2;

    if (s.zoom > 1.1) {
      // Reset to 1x
      s.zoom = 1;
      s.posX = 0;
      s.posY = 0;
    } else {
      // Zoom to 2x centered on cursor
      const newZoom = 2;
      const scale = newZoom / s.zoom;
      s.posX = cx - scale * (cx - s.posX);
      s.posY = cy - scale * (cy - s.posY);
      s.zoom = newZoom;
    }

    setZoomDisplay(s.zoom);
    // Add brief transition for double-click zoom (but not for drag)
    const img = imgRef.current;
    if (img) {
      img.style.transition = 'transform 0.2s ease-out';
      applyTransform();
      setTimeout(() => {
        if (img) img.style.transition = 'none';
      }, 200);
    }
  }, [applyTransform]);

  const handleDownload = useCallback(() => {
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = url.split('/').pop() || 'download';
    a.target = '_blank';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, [url]);

  if (!url) {
    return (
      <div className="flex items-center justify-center h-screen bg-black text-white text-sm">
        미디어를 찾을 수 없습니다.
      </div>
    );
  }

  return (
    <div className="relative flex flex-col h-screen bg-black select-none overflow-hidden">
      {/* Top bar with controls */}
      <div className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between px-3 py-2 bg-gradient-to-b from-black/70 to-transparent app-drag-region">
        <div className="flex items-center gap-1 no-drag">
          {type === 'image' && (
            <>
              <button
                onClick={() => setZoom((z) => z + 0.25)}
                className="w-8 h-8 flex items-center justify-center rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors"
                title="확대 (+)"
              >
                <ZoomIn size={16} />
              </button>
              <button
                onClick={() => setZoom((z) => z - 0.25)}
                className="w-8 h-8 flex items-center justify-center rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors"
                title="축소 (-)"
              >
                <ZoomOut size={16} />
              </button>
              <span className="text-xs text-white/50 px-1 min-w-[40px] text-center">
                {Math.round(zoomDisplay * 100)}%
              </span>
              <button
                onClick={() => {
                  stateRef.current.rotation = (stateRef.current.rotation + 90) % 360;
                  applyTransform();
                }}
                className="w-8 h-8 flex items-center justify-center rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors"
                title="회전 (R)"
              >
                <RotateCw size={16} />
              </button>
            </>
          )}
          <button
            onClick={handleDownload}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors"
            title="다운로드"
          >
            <Download size={16} />
          </button>
        </div>
        <button
          onClick={handleClose}
          className="no-drag w-8 h-8 flex items-center justify-center rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors"
          title="닫기 (Esc)"
        >
          <X size={18} />
        </button>
      </div>

      {/* Media content */}
      <div
        ref={containerRef}
        className="flex-1 flex items-center justify-center overflow-hidden"
        style={{ cursor: 'grab' }}
      >
        {type === 'video' ? (
          <video
            src={url}
            controls
            autoPlay
            className="max-w-full max-h-full"
            style={{ outline: 'none' }}
          />
        ) : (
          <img
            ref={(el) => {
              (imgRef as React.MutableRefObject<HTMLImageElement | null>).current = el;
              // Set initial transform via ref to avoid React overwriting it on re-render
              if (el) {
                el.style.willChange = 'transform';
                el.style.transition = 'none';
                applyTransform();
              }
            }}
            src={url}
            alt=""
            className="max-w-full max-h-full object-contain"
            draggable={false}
            onDoubleClick={handleDoubleClick}
          />
        )}
      </div>

      {/* Bottom hint */}
      <div className="absolute bottom-3 left-0 right-0 flex justify-center pointer-events-none">
        <span className="text-[10px] text-white/30">
          {type === 'image' ? 'Esc 닫기 | 스크롤 확대/축소 | 더블클릭 확대 | R 회전 | 0 초기화' : 'Esc 닫기'}
        </span>
      </div>
    </div>
  );
}
