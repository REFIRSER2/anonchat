import { useState, useRef, useEffect, useCallback } from 'react';
import {
  X, ZoomIn, ZoomOut, Grid3X3, Maximize, Minimize2, RotateCcw, Eye,
} from 'lucide-react';

interface BannerCropModalProps {
  file: File;
  onComplete: (croppedBlob: Blob) => void;
  onClose: () => void;
  /** Aspect ratio (width / height). Default 3:1 for banner. Use 1 for square logo crop. */
  aspectRatio?: number;
  /** Title shown in the header. Default: '배너 영역 선택' */
  title?: string;
  /** Output width in pixels. Default: 1200 */
  outputWidth?: number;
}

const DEFAULT_ASPECT = 3 / 1;
const DEFAULT_OUTPUT_WIDTH = 1200;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 5;
const ZOOM_STEP = 0.05;
const ARROW_STEP = 2; // px per arrow key press

export default function BannerCropModal({ file, onComplete, onClose, aspectRatio, title, outputWidth }: BannerCropModalProps) {
  const BANNER_ASPECT = aspectRatio ?? DEFAULT_ASPECT;
  const OUTPUT_WIDTH = outputWidth ?? DEFAULT_OUTPUT_WIDTH;
  const OUTPUT_HEIGHT = Math.round(OUTPUT_WIDTH / BANNER_ASPECT);
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const modalRef = useRef<HTMLDivElement>(null);

  const [imgSrc, setImgSrc] = useState('');
  const [imgLoaded, setImgLoaded] = useState(false);
  const [dragging, setDragging] = useState(false); // CSS cursor only

  // Use refs for ALL drag/zoom state to avoid stale closures in pointer events
  const offsetXRef = useRef(0);
  const offsetYRef = useRef(0);
  const zoomRef = useRef(MIN_ZOOM);
  const dragRef = useRef({ active: false, startX: 0, startY: 0, startOffsetX: 0, startOffsetY: 0 });

  // Refs for dimension values to avoid stale closures in clampOffsets
  const containerWidthRef = useRef(600);
  const cropHeightRef = useRef(200);
  const naturalWidthRef = useRef(0);
  const naturalHeightRef = useRef(0);

  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [zoom, setZoom] = useState(MIN_ZOOM);

  // Synchronously update offset refs + state to prevent stale reads during rapid zoom events
  const updateOffsets = useCallback((x: number, y: number) => {
    offsetXRef.current = x;
    offsetYRef.current = y;
    setOffsetX(x);
    setOffsetY(y);
  }, []);

  // Synchronously update zoom ref + state
  const updateZoom = useCallback((z: number) => {
    zoomRef.current = z;
    setZoom(z);
  }, []);

  // UI toggles
  const [showGrid, setShowGrid] = useState(false);
  const [showPreview, setShowPreview] = useState(true);

  // Container dimensions
  const [containerWidth, setContainerWidthState] = useState(600);
  const cropHeight = containerWidth / BANNER_ASPECT;

  // Keep dimension refs in sync on every render
  containerWidthRef.current = containerWidth;
  cropHeightRef.current = cropHeight;

  const setContainerWidth = useCallback((w: number) => {
    containerWidthRef.current = w;
    setContainerWidthState(w);
  }, []);

  // Natural image dimensions
  const [naturalWidth, setNaturalWidthState] = useState(0);
  const [naturalHeight, setNaturalHeightState] = useState(0);

  const setNaturalDimensions = useCallback((w: number, h: number) => {
    naturalWidthRef.current = w;
    naturalHeightRef.current = h;
    setNaturalWidthState(w);
    setNaturalHeightState(h);
  }, []);

  // Scaled image dimensions at current zoom
  const scaledImgWidth = containerWidth * zoom;
  const scaledImgHeight = naturalHeight > 0
    ? (naturalHeight / naturalWidth) * scaledImgWidth
    : 0;

  // Refs are now updated synchronously via updateOffsets/updateZoom helpers
  // No useEffect sync needed - this prevents stale ref reads during rapid zoom events

  // Load image from file
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setImgSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // Measure container width
  useEffect(() => {
    if (containerRef.current) {
      const ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          setContainerWidth(entry.contentRect.width);
        }
      });
      ro.observe(containerRef.current);
      return () => ro.disconnect();
    }
  }, [setContainerWidth]);

  const handleImgLoad = useCallback((e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    imgRef.current = img;
    setNaturalDimensions(img.naturalWidth, img.naturalHeight);

    const cw = containerWidthRef.current;
    const ch = cropHeightRef.current;
    const scale = cw / img.naturalWidth;
    const sh = img.naturalHeight * scale;
    updateOffsets(0, -Math.max(0, (sh - ch) / 2));
    updateZoom(1);
    setImgLoaded(true);
  }, [setNaturalDimensions, updateOffsets, updateZoom]);

  // Clamp offsets to ensure image covers the crop area
  // Uses refs to always read fresh dimension values (avoids stale closures)
  const clampOffsets = useCallback((ox: number, oy: number, z: number) => {
    const cw = containerWidthRef.current;
    const ch = cropHeightRef.current;
    const nw = naturalWidthRef.current;
    const nh = naturalHeightRef.current;

    const sw = cw * z;
    const sh = nh > 0 ? (nh / nw) * sw : 0;

    let cx: number;
    if (sw >= cw) {
      // Image wider than crop: clamp so image covers crop area
      cx = Math.max(-(sw - cw), Math.min(0, ox));
    } else {
      // Image narrower than crop: allow free positioning within crop area
      cx = Math.max(0, Math.min(cw - sw, ox));
    }

    let cy: number;
    if (sh >= ch) {
      // Image taller than crop: clamp so image covers crop area
      cy = Math.max(-(sh - ch), Math.min(0, oy));
    } else {
      // Image shorter than crop: allow free positioning within crop area
      cy = Math.max(0, Math.min(ch - sh, oy));
    }

    return { x: cx, y: cy };
  }, []);

  // Pointer drag handlers - use refs exclusively to avoid stale closures
  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      startOffsetX: offsetXRef.current,
      startOffsetY: offsetYRef.current,
    };
    setDragging(true); // CSS cursor only
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag.active) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const clamped = clampOffsets(drag.startOffsetX + dx, drag.startOffsetY + dy, zoomRef.current);
    updateOffsets(clamped.x, clamped.y);
  }, [clampOffsets, updateOffsets]);

  const handlePointerUp = useCallback(() => {
    dragRef.current.active = false;
    setDragging(false);
  }, []);

  // Zoom with mouse wheel (center-point zoom)
  // Uses refs exclusively to avoid stale closure issues with rapid events
  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -ZOOM_STEP : ZOOM_STEP;
    const prevZoom = zoomRef.current;
    const newZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, prevZoom + delta));

    const containerRect = containerRef.current?.getBoundingClientRect();
    if (containerRect) {
      const cw = containerWidthRef.current;

      // Anchor zoom to mouse cursor position
      const centerX = e.clientX - containerRect.left;
      const centerY = e.clientY - containerRect.top;

      // Calculate the image-space point under the cursor before zoom
      const imgXBefore = (centerX - offsetXRef.current) / (cw * prevZoom);
      const imgYBefore = (centerY - offsetYRef.current) / (cw * prevZoom);

      // Calculate new offsets to keep that image-space point under the cursor after zoom
      const newOx = centerX - imgXBefore * cw * newZoom;
      const newOy = centerY - imgYBefore * cw * newZoom;

      const clamped = clampOffsets(newOx, newOy, newZoom);
      updateOffsets(clamped.x, clamped.y);
    }

    updateZoom(newZoom);
  }, [clampOffsets, updateOffsets, updateZoom]);

  // Zoom with slider - anchors zoom to center of crop area
  const handleSliderChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const newZoom = parseFloat(e.target.value);
    const prevZoom = zoomRef.current;
    const cw = containerWidthRef.current;
    const ch = cropHeightRef.current;

    // Center-point zoom around crop area center
    const centerX = cw / 2;
    const centerY = ch / 2;

    const imgXBefore = (centerX - offsetXRef.current) / (cw * prevZoom);
    const imgYBefore = (centerY - offsetYRef.current) / (cw * prevZoom);

    const newOx = centerX - imgXBefore * cw * newZoom;
    const newOy = centerY - imgYBefore * cw * newZoom;

    const clamped = clampOffsets(newOx, newOy, newZoom);
    updateOffsets(clamped.x, clamped.y);
    updateZoom(newZoom);
  }, [clampOffsets, updateOffsets, updateZoom]);

  // Zoom button handlers - anchors zoom to center of crop area
  const zoomBy = useCallback((amount: number) => {
    const prev = zoomRef.current;
    const newZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, prev + amount));
    const cw = containerWidthRef.current;
    const ch = cropHeightRef.current;

    const centerX = cw / 2;
    const centerY = ch / 2;

    const imgXBefore = (centerX - offsetXRef.current) / (cw * prev);
    const imgYBefore = (centerY - offsetYRef.current) / (cw * prev);

    const newOx = centerX - imgXBefore * cw * newZoom;
    const newOy = centerY - imgYBefore * cw * newZoom;

    const clamped = clampOffsets(newOx, newOy, newZoom);
    updateOffsets(clamped.x, clamped.y);
    updateZoom(newZoom);
  }, [clampOffsets, updateOffsets, updateZoom]);

  // Fit to frame: scale image so it fully fits within the crop area
  const handleFit = useCallback(() => {
    const nw = naturalWidthRef.current;
    const nh = naturalHeightRef.current;
    const cw = containerWidthRef.current;
    const ch = cropHeightRef.current;
    if (!nw || !nh) return;
    const imgAspect = nw / nh;
    const cropAspect = BANNER_ASPECT;

    let fitZoom: number;
    if (imgAspect > cropAspect) {
      fitZoom = 1;
    } else {
      fitZoom = (ch / ((nh / nw) * cw));
    }
    fitZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, fitZoom));

    const sw = cw * fitZoom;
    const sh = (nh / nw) * sw;
    const ox = -(sw - cw) / 2;
    const oy = -(sh - ch) / 2;
    const clamped = clampOffsets(ox, oy, fitZoom);
    updateZoom(fitZoom);
    updateOffsets(clamped.x, clamped.y);
  }, [clampOffsets, updateZoom, updateOffsets]);

  // Fill frame: scale image so crop area is fully covered
  const handleFill = useCallback(() => {
    const nw = naturalWidthRef.current;
    const nh = naturalHeightRef.current;
    const cw = containerWidthRef.current;
    const ch = cropHeightRef.current;
    if (!nw || !nh) return;
    const imgAspect = nw / nh;
    const cropAspect = BANNER_ASPECT;

    let fillZoom: number;
    if (imgAspect > cropAspect) {
      fillZoom = (ch / ((nh / nw) * cw));
    } else {
      fillZoom = 1;
    }
    fillZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, fillZoom));

    const sw = cw * fillZoom;
    const sh = (nh / nw) * sw;
    const ox = -(sw - cw) / 2;
    const oy = -(sh - ch) / 2;
    const clamped = clampOffsets(ox, oy, fillZoom);
    updateZoom(fillZoom);
    updateOffsets(clamped.x, clamped.y);
  }, [clampOffsets, updateZoom, updateOffsets]);

  // Reset to default
  const handleReset = useCallback(() => {
    const nw = naturalWidthRef.current;
    const nh = naturalHeightRef.current;
    const cw = containerWidthRef.current;
    const ch = cropHeightRef.current;
    if (!nw || !nh) return;
    const scale = cw / nw;
    const sh = nh * scale;
    updateZoom(1);
    const ox = 0;
    const oy = -Math.max(0, (sh - ch) / 2);
    updateOffsets(ox, oy);
  }, [updateZoom, updateOffsets]);

  // Keyboard support - uses refs via clampOffsets/zoomBy to avoid stale closures
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!imgLoaded) return;

      switch (e.key) {
        case 'ArrowLeft': {
          e.preventDefault();
          const step = e.shiftKey ? ARROW_STEP * 5 : ARROW_STEP;
          const clamped = clampOffsets(offsetXRef.current + step, offsetYRef.current, zoomRef.current);
          updateOffsets(clamped.x, clamped.y);
          break;
        }
        case 'ArrowRight': {
          e.preventDefault();
          const step = e.shiftKey ? ARROW_STEP * 5 : ARROW_STEP;
          const clamped = clampOffsets(offsetXRef.current - step, offsetYRef.current, zoomRef.current);
          updateOffsets(clamped.x, clamped.y);
          break;
        }
        case 'ArrowUp': {
          e.preventDefault();
          const step = e.shiftKey ? ARROW_STEP * 5 : ARROW_STEP;
          const clamped = clampOffsets(offsetXRef.current, offsetYRef.current + step, zoomRef.current);
          updateOffsets(clamped.x, clamped.y);
          break;
        }
        case 'ArrowDown': {
          e.preventDefault();
          const step = e.shiftKey ? ARROW_STEP * 5 : ARROW_STEP;
          const clamped = clampOffsets(offsetXRef.current, offsetYRef.current - step, zoomRef.current);
          updateOffsets(clamped.x, clamped.y);
          break;
        }
        case '+':
        case '=':
          e.preventDefault();
          zoomBy(ZOOM_STEP * 3);
          break;
        case '-':
        case '_':
          e.preventDefault();
          zoomBy(-ZOOM_STEP * 3);
          break;
        case 'g':
          e.preventDefault();
          setShowGrid((v) => !v);
          break;
        case 'Escape':
          e.preventDefault();
          onClose();
          break;
        case 'Enter':
          e.preventDefault();
          handleCrop();
          break;
      }
    };

    const el = modalRef.current;
    if (el) {
      el.addEventListener('keydown', handleKeyDown);
      el.focus();
      return () => el.removeEventListener('keydown', handleKeyDown);
    }
  }, [imgLoaded, clampOffsets, zoomBy, onClose, updateOffsets]);

  // Draw preview canvas - simulates how the banner appears on the profile page
  // Profile page uses h-32 (128px) full-width container with object-cover
  // Preview renders at 2x for sharp display on high-DPI screens
  const PREVIEW_DISPLAY_W = 240;
  const PREVIEW_DISPLAY_H = 64; // Proportional to profile page's ~4:1 display ratio
  const PREVIEW_DPR = 2;

  useEffect(() => {
    if (!imgLoaded || !showPreview) return;
    const img = imgRef.current;
    const previewCanvas = previewCanvasRef.current;
    if (!img || !previewCanvas) return;

    // Canvas internal resolution (2x for retina)
    const canvasW = PREVIEW_DISPLAY_W * PREVIEW_DPR;
    const canvasH = PREVIEW_DISPLAY_H * PREVIEW_DPR;
    previewCanvas.width = canvasW;
    previewCanvas.height = canvasH;

    const ctx = previewCanvas.getContext('2d');
    if (!ctx) return;

    // First, calculate the source region from the original image (what the crop area captures)
    const displayScale = containerWidth * zoom / img.naturalWidth;
    const srcX = -offsetX / displayScale;
    const srcY = -offsetY / displayScale;
    const srcW = containerWidth / displayScale;
    const srcH = cropHeight / displayScale;

    // The crop output is OUTPUT_WIDTH x OUTPUT_HEIGHT (1200x400, 3:1 ratio)
    // The profile page displays it in a container with ~4:1 ratio (wider than 3:1)
    // object-cover will fit by width and crop top/bottom equally
    // Simulate this: the preview container is wider than 3:1, so we show the center strip
    const outputAspect = OUTPUT_WIDTH / OUTPUT_HEIGHT; // 3:1
    const previewAspect = PREVIEW_DISPLAY_W / PREVIEW_DISPLAY_H; // ~3.75:1

    ctx.clearRect(0, 0, canvasW, canvasH);

    if (previewAspect > outputAspect) {
      // Preview is wider than output - object-cover fits by width, crops top/bottom
      // The visible height in output coords = OUTPUT_HEIGHT * (outputAspect / previewAspect)
      const visibleFraction = outputAspect / previewAspect;
      const cropTop = (1 - visibleFraction) / 2; // fraction cropped from top
      // In source image coords, adjust srcY and srcH
      const adjustedSrcY = srcY + srcH * cropTop;
      const adjustedSrcH = srcH * visibleFraction;
      ctx.drawImage(img, srcX, adjustedSrcY, srcW, adjustedSrcH, 0, 0, canvasW, canvasH);
    } else {
      // Preview is narrower or equal - object-cover fits by height, crops sides
      const visibleFraction = previewAspect / outputAspect;
      const cropLeft = (1 - visibleFraction) / 2;
      const adjustedSrcX = srcX + srcW * cropLeft;
      const adjustedSrcW = srcW * visibleFraction;
      ctx.drawImage(img, adjustedSrcX, srcY, adjustedSrcW, srcH, 0, 0, canvasW, canvasH);
    }
  }, [imgLoaded, showPreview, offsetX, offsetY, zoom, containerWidth, cropHeight]);

  // Crop and export
  const handleCrop = useCallback(() => {
    const img = imgRef.current;
    if (!img) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.width = OUTPUT_WIDTH;
    canvas.height = OUTPUT_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const displayScale = containerWidth * zoom / img.naturalWidth;
    const srcX = -offsetX / displayScale;
    const srcY = -offsetY / displayScale;
    const srcW = containerWidth / displayScale;
    const srcH = cropHeight / displayScale;

    ctx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);

    canvas.toBlob(
      (blob) => {
        if (blob) onComplete(blob);
      },
      'image/jpeg',
      0.92,
    );
  }, [containerWidth, cropHeight, offsetX, offsetY, zoom, onComplete]);

  const zoomPercent = Math.round(zoom * 100);

  // Calculate visible area outside crop for darkening effect
  // Show extra image area above and below the crop area
  const EDGE_REVEAL = 40; // px of extra image to show outside crop
  const totalHeight = cropHeight + EDGE_REVEAL * 2;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        className="bg-[#1a1a1e] rounded-2xl w-[92vw] max-w-[680px] overflow-hidden shadow-2xl shadow-black/50 border border-white/5 outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/8">
          <div className="flex items-center gap-3">
            <h3 className="text-sm font-semibold text-white/90">{title ?? '배너 영역 선택'}</h3>
            <span className="text-[10px] text-white/30 font-mono">{OUTPUT_WIDTH} x {OUTPUT_HEIGHT}px</span>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-white/40 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Toolbar */}
        {imgLoaded && (
          <div className="flex items-center justify-between px-5 py-2 border-b border-white/5 bg-[#151517]">
            <div className="flex items-center gap-1">
              {/* Fit/Fill buttons */}
              <button
                onClick={handleFit}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] text-white/60 hover:text-white hover:bg-white/8 transition-colors"
                title="맞추기 (Fit)"
              >
                <Minimize2 size={13} />
                맞추기
              </button>
              <button
                onClick={handleFill}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] text-white/60 hover:text-white hover:bg-white/8 transition-colors"
                title="채우기 (Fill)"
              >
                <Maximize size={13} />
                채우기
              </button>

              <div className="w-px h-4 bg-white/10 mx-1" />

              {/* Grid toggle */}
              <button
                onClick={() => setShowGrid(!showGrid)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] transition-colors ${
                  showGrid
                    ? 'text-blue-400 bg-blue-500/10'
                    : 'text-white/60 hover:text-white hover:bg-white/8'
                }`}
                title="그리드 (G)"
              >
                <Grid3X3 size={13} />
                그리드
              </button>

              {/* Preview toggle */}
              <button
                onClick={() => setShowPreview(!showPreview)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] transition-colors ${
                  showPreview
                    ? 'text-blue-400 bg-blue-500/10'
                    : 'text-white/60 hover:text-white hover:bg-white/8'
                }`}
                title="미리보기"
              >
                <Eye size={13} />
                미리보기
              </button>

              <div className="w-px h-4 bg-white/10 mx-1" />

              {/* Reset */}
              <button
                onClick={handleReset}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] text-white/60 hover:text-white hover:bg-white/8 transition-colors"
                title="초기화"
              >
                <RotateCcw size={13} />
              </button>
            </div>

            {/* Zoom controls */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => zoomBy(-ZOOM_STEP * 3)}
                disabled={zoom <= MIN_ZOOM}
                className="p-1 rounded-md text-white/50 hover:text-white hover:bg-white/8 transition-colors disabled:opacity-20 disabled:hover:bg-transparent"
              >
                <ZoomOut size={14} />
              </button>

              <div className="relative flex items-center">
                <input
                  type="range"
                  min={MIN_ZOOM}
                  max={MAX_ZOOM}
                  step={ZOOM_STEP}
                  value={zoom}
                  onChange={handleSliderChange}
                  className="w-28 h-1 appearance-none bg-white/10 rounded-full cursor-pointer
                    [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3
                    [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-md
                    [&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb]:hover:scale-125 [&::-webkit-slider-thumb]:transition-transform
                    [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:rounded-full
                    [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:cursor-pointer"
                />
              </div>

              <button
                onClick={() => zoomBy(ZOOM_STEP * 3)}
                disabled={zoom >= MAX_ZOOM}
                className="p-1 rounded-md text-white/50 hover:text-white hover:bg-white/8 transition-colors disabled:opacity-20 disabled:hover:bg-transparent"
              >
                <ZoomIn size={14} />
              </button>

              <span className="text-[11px] text-white/40 font-mono w-10 text-right tabular-nums">
                {zoomPercent}%
              </span>
            </div>
          </div>
        )}

        {/* Crop area with darkened edges */}
        <div className="px-5 pt-4 pb-3">
          <div className="relative" style={{ height: totalHeight }}>
            {/* The actual crop viewport */}
            <div
              ref={containerRef}
              className="absolute left-0 right-0 overflow-hidden"
              style={{
                top: EDGE_REVEAL,
                height: cropHeight || 200,
                cursor: dragging ? 'grabbing' : 'grab',
                borderRadius: '2px',
              }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onWheel={handleWheel}
            >
              {imgSrc && (
                <img
                  src={imgSrc}
                  alt="Preview"
                  onLoad={handleImgLoad}
                  className="select-none pointer-events-none"
                  draggable={false}
                  style={{
                    position: 'absolute',
                    top: offsetY,
                    left: offsetX,
                    width: scaledImgWidth,
                    height: 'auto',
                  }}
                />
              )}

              {/* Rule-of-thirds grid overlay */}
              {showGrid && imgLoaded && (
                <div className="absolute inset-0 pointer-events-none z-10">
                  {/* Vertical lines */}
                  <div className="absolute top-0 bottom-0 left-1/3 w-px bg-white/20" />
                  <div className="absolute top-0 bottom-0 left-2/3 w-px bg-white/20" />
                  {/* Horizontal lines */}
                  <div className="absolute left-0 right-0 top-1/3 h-px bg-white/20" />
                  <div className="absolute left-0 right-0 top-2/3 h-px bg-white/20" />
                  {/* Center crosshair */}
                  <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4">
                    <div className="absolute top-1/2 left-0 right-0 h-px bg-white/30" />
                    <div className="absolute left-1/2 top-0 bottom-0 w-px bg-white/30" />
                  </div>
                </div>
              )}

              {!imgLoaded && (
                <div className="absolute inset-0 flex items-center justify-center bg-[#111]">
                  <div className="w-6 h-6 border-2 border-white/40 border-t-transparent rounded-full animate-spin" />
                </div>
              )}
            </div>

            {/* Darkened top edge (outside crop area) */}
            <div
              className="absolute left-0 right-0 top-0 overflow-hidden pointer-events-none"
              style={{ height: EDGE_REVEAL }}
            >
              {imgSrc && imgLoaded && (
                <img
                  src={imgSrc}
                  alt=""
                  className="select-none pointer-events-none opacity-30"
                  draggable={false}
                  style={{
                    position: 'absolute',
                    top: offsetY - EDGE_REVEAL,
                    left: offsetX,
                    width: scaledImgWidth,
                    height: 'auto',
                    filter: 'brightness(0.4)',
                  }}
                />
              )}
              {/* Gradient fade to dark */}
              <div className="absolute inset-0 bg-gradient-to-b from-[#1a1a1e] to-transparent" />
            </div>

            {/* Darkened bottom edge (outside crop area) */}
            <div
              className="absolute left-0 right-0 overflow-hidden pointer-events-none"
              style={{ top: EDGE_REVEAL + cropHeight, height: EDGE_REVEAL }}
            >
              {imgSrc && imgLoaded && (
                <img
                  src={imgSrc}
                  alt=""
                  className="select-none pointer-events-none opacity-30"
                  draggable={false}
                  style={{
                    position: 'absolute',
                    top: offsetY - EDGE_REVEAL - cropHeight,
                    left: offsetX,
                    width: scaledImgWidth,
                    height: 'auto',
                    filter: 'brightness(0.4)',
                  }}
                />
              )}
              {/* Gradient fade to dark */}
              <div className="absolute inset-0 bg-gradient-to-t from-[#1a1a1e] to-transparent" />
            </div>

            {/* Crop border highlight */}
            <div
              className="absolute left-0 right-0 pointer-events-none z-20"
              style={{ top: EDGE_REVEAL, height: cropHeight }}
            >
              {/* Top and bottom crop edges */}
              <div className="absolute top-0 left-0 right-0 h-px bg-white/30" />
              <div className="absolute bottom-0 left-0 right-0 h-px bg-white/30" />
              {/* Left and right crop edges */}
              <div className="absolute top-0 bottom-0 left-0 w-px bg-white/20" />
              <div className="absolute top-0 bottom-0 right-0 w-px bg-white/20" />
              {/* Corner markers */}
              <div className="absolute top-0 left-0 w-3 h-px bg-white/70" />
              <div className="absolute top-0 left-0 w-px h-3 bg-white/70" />
              <div className="absolute top-0 right-0 w-3 h-px bg-white/70" />
              <div className="absolute top-0 right-0 w-px h-3 bg-white/70" />
              <div className="absolute bottom-0 left-0 w-3 h-px bg-white/70" />
              <div className="absolute bottom-0 left-0 w-px h-3 bg-white/70" />
              <div className="absolute bottom-0 right-0 w-3 h-px bg-white/70" />
              <div className="absolute bottom-0 right-0 w-px h-3 bg-white/70" />
            </div>
          </div>

          {/* Help text */}
          <p className="text-[10px] text-white/25 mt-2 text-center">
            드래그: 이동 | 스크롤: 확대/축소 | 화살표: 미세 이동 | +/-: 줌 | G: 그리드
          </p>
        </div>

        {/* Bottom area: Preview + Actions */}
        <div className="flex items-end justify-between px-5 pb-4 pt-1">
          {/* Preview pane - simulates profile page banner display */}
          <div className={`transition-all duration-200 ${showPreview && imgLoaded ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
            <p className="text-[10px] text-white/30 mb-1.5">프로필 미리보기</p>
            <div className="border border-white/10 rounded-lg overflow-hidden bg-black/40">
              <canvas
                ref={previewCanvasRef}
                className="block"
                style={{ width: PREVIEW_DISPLAY_W, height: PREVIEW_DISPLAY_H }}
              />
            </div>
            <p className="text-[9px] text-white/20 mt-1">프로필 페이지에서 보이는 모습</p>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 text-sm text-white/50 hover:text-white rounded-lg transition-colors"
            >
              취소
            </button>
            <button
              onClick={handleCrop}
              disabled={!imgLoaded}
              className="px-5 py-2 text-sm bg-white text-black rounded-lg font-semibold disabled:opacity-30 hover:bg-gray-100 transition-colors active:scale-[0.98]"
            >
              적용
            </button>
          </div>
        </div>

        {/* Hidden canvas for cropping */}
        <canvas ref={canvasRef} className="hidden" />
      </div>
    </div>
  );
}
