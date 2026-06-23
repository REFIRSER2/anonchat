import { useRef, useEffect, useState, useCallback } from 'react';
import WhiteboardToolbar from './WhiteboardToolbar';
import type { PenType, ToolType } from './WhiteboardToolbar';
import type { Stroke } from './CollabWhiteboard';

interface RemoteWhiteboardOverlayProps {
  channelId: string;
  emitter: ((event: string, data: unknown) => void) | null;
  onCollabEvent?: (handler: (payload: { fromUserId: string; action: string; data: unknown }) => void) => (() => void);
  readOnly?: boolean;
  /** The userId of the screen sharer being annotated — used for targeting overlay strokes */
  targetSharerUserId?: string;
}

/** Calculate the video content rect within the container for object-contain videos */
function calcVideoContentRect(
  videoEl: HTMLVideoElement,
  containerW: number,
  containerH: number,
): { left: number; top: number; width: number; height: number } | null {
  const { videoWidth, videoHeight } = videoEl;
  if (!videoWidth || !videoHeight) return null;

  const videoAspect = videoWidth / videoHeight;
  const containerAspect = containerW / containerH;

  if (videoAspect > containerAspect) {
    // Video fills width, letterbox top/bottom
    const w = containerW;
    const h = containerW / videoAspect;
    return { left: 0, top: (containerH - h) / 2, width: w, height: h };
  } else {
    // Video fills height, letterbox left/right
    const h = containerH;
    const w = containerH * videoAspect;
    return { left: (containerW - w) / 2, top: 0, width: w, height: h };
  }
}

/** Find the video element that is a sibling of the overlay */
function findVideoElement(canvasEl: HTMLCanvasElement): HTMLVideoElement | null {
  const overlayDiv = canvasEl.parentElement;
  const parent = overlayDiv?.parentElement;
  return parent?.querySelector('video') || null;
}

export function RemoteWhiteboardOverlay({ channelId, emitter, onCollabEvent, readOnly = false, targetSharerUserId }: RemoteWhiteboardOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [tool, setTool] = useState<ToolType>('pen');
  const [penType, setPenType] = useState<PenType>('permanent');
  const [color, setColor] = useState('#ef4444');
  const [brushWidth, setBrushWidth] = useState(3);
  const [fadeDuration, setFadeDuration] = useState(5000);
  const [customColors, setCustomColors] = useState<string[]>([]);
  const currentStroke = useRef<Stroke | null>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const rafRef = useRef<number | null>(null);
  const remoteProgressRef = useRef<Map<string, Stroke>>(new Map());
  const currentStrokeId = useRef<string | null>(null);
  const lastEmitTime = useRef(0);
  const pendingPoints = useRef<{ x: number; y: number; t?: number }[]>([]);

  const getCtx = useCallback(() => canvasRef.current?.getContext('2d') || null, []);

  /** Get the video content rect for coordinate mapping */
  const getVideoRect = useCallback((): { left: number; top: number; width: number; height: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const videoEl = findVideoElement(canvas);
    if (!videoEl) return null;
    return calcVideoContentRect(videoEl, canvas.width, canvas.height);
  }, []);

  /** Map normalized coords (0-1) to canvas pixel coords, accounting for video letterboxing */
  const mapToCanvas = useCallback((nx: number, ny: number, vcr: { left: number; top: number; width: number; height: number } | null, canvas: HTMLCanvasElement) => {
    if (vcr) {
      return { x: vcr.left + nx * vcr.width, y: vcr.top + ny * vcr.height };
    }
    return { x: nx * canvas.width, y: ny * canvas.height };
  }, []);

  const redrawAll = useCallback(() => {
    const ctx = getCtx();
    const canvas = canvasRef.current;
    if (!ctx || !canvas) return;
    const vcr = getVideoRect();

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const stroke of strokesRef.current) {
      drawOverlayStroke(ctx, stroke, vcr);
    }
    // Draw in-progress volatile stroke with per-segment opacity
    if (currentStroke.current && currentStroke.current.penType === 'volatile' && currentStroke.current.points.length > 1) {
      const cs = currentStroke.current;
      const dur = cs.fadeDuration || 5000;
      const now = performance.now();
      const startTime = cs.strokeStartTime || now;
      ctx.globalCompositeOperation = 'source-over';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = cs.color;
      ctx.lineWidth = cs.width;
      for (let i = 0; i < cs.points.length - 1; i++) {
        const segTime = cs.points[i].t || 0;
        const elapsed = (now - startTime) - segTime;
        const opacity = Math.max(0, 1.0 - elapsed / dur);
        if (opacity <= 0) continue;
        ctx.globalAlpha = opacity;
        ctx.beginPath();
        const from = mapToCanvas(cs.points[i].x, cs.points[i].y, vcr, canvas);
        const to = mapToCanvas(cs.points[i + 1].x, cs.points[i + 1].y, vcr, canvas);
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    // Draw remote in-progress strokes
    remoteProgressRef.current.forEach((stroke) => {
      drawOverlayStroke(ctx, stroke, vcr);
    });
  }, [getCtx, getVideoRect, mapToCanvas]);

  // Resize canvas to match parent
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        canvas.width = entry.contentRect.width;
        canvas.height = entry.contentRect.height;
        redrawAll();
      }
    });
    observer.observe(parent);
    const rect = parent.getBoundingClientRect();
    canvas.width = rect.width;
    canvas.height = rect.height;

    // Also listen for video metadata changes (affects video content rect)
    const videoEl = findVideoElement(canvas);
    const handleVideoResize = () => redrawAll();
    if (videoEl) {
      videoEl.addEventListener('loadedmetadata', handleVideoResize);
      videoEl.addEventListener('resize', handleVideoResize);
    }

    return () => {
      observer.disconnect();
      if (videoEl) {
        videoEl.removeEventListener('loadedmetadata', handleVideoResize);
        videoEl.removeEventListener('resize', handleVideoResize);
      }
    };
  }, [redrawAll]);

  // Volatile pen fade loop
  useEffect(() => {
    let lastTime = performance.now();

    const fadeLoop = (now: number) => {
      const dt = now - lastTime;
      lastTime = now;
      let hasVolatile = false;
      let changed = false;

      for (let i = strokesRef.current.length - 1; i >= 0; i--) {
        const s = strokesRef.current[i];
        if (s.penType === 'volatile') {
          hasVolatile = true;
          const dur = s.fadeDuration || 5000;

          if (s.segmentOpacities && s.segmentOpacities.length > 0) {
            const total = s.segmentOpacities.length;
            let allGone = true;
            for (let j = 0; j < total; j++) {
              if (s.segmentOpacities[j] > 0) {
                s.segmentOpacities[j] -= dt / dur;
                if (s.segmentOpacities[j] < 0) s.segmentOpacities[j] = 0;
                if (s.segmentOpacities[j] > 0) allGone = false;
                changed = true;
              }
            }
            if (allGone) {
              strokesRef.current.splice(i, 1);
            }
          } else {
            s.opacity -= dt / dur;
            changed = true;
            if (s.opacity <= 0) {
              strokesRef.current.splice(i, 1);
            }
          }
        }
      }

      if (changed) redrawAll();
      if (hasVolatile || strokesRef.current.some((s) => s.penType === 'volatile') ||
          currentStroke.current?.penType === 'volatile') {
        rafRef.current = requestAnimationFrame(fadeLoop);
      } else {
        rafRef.current = null;
      }
    };

    const startFadeIfNeeded = () => {
      if (rafRef.current !== null) return;
      if (strokesRef.current.some((s) => s.penType === 'volatile' && s.opacity > 0) ||
          (currentStroke.current?.penType === 'volatile')) {
        lastTime = performance.now();
        rafRef.current = requestAnimationFrame(fadeLoop);
      }
    };

    const interval = setInterval(startFadeIfNeeded, 500);

    return () => {
      clearInterval(interval);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [redrawAll]);

  // Listen for remote overlay events
  useEffect(() => {
    if (!onCollabEvent) return;
    const unsub = onCollabEvent((payload) => {
      if (payload.action === 'stroke') {
        const stroke = payload.data as Stroke;
        if ((stroke as any).overlay) {
          // Filter: only show strokes targeted at the screen share we're viewing
          if (targetSharerUserId && (stroke as any).targetSharerUserId && (stroke as any).targetSharerUserId !== targetSharerUserId) {
            return;
          }
          // Clean up corresponding remote progress entry
          const strokeData = payload.data as any;
          if (strokeData._strokeId) {
            remoteProgressRef.current.delete(strokeData._strokeId);
          }
          // Initialize segmentOpacities for remote volatile strokes
          if (stroke.penType === 'volatile' && !stroke.segmentOpacities && stroke.points.length > 1) {
            const dur = stroke.fadeDuration || 5000;
            const lastT = stroke.points[stroke.points.length - 1].t || 0;
            stroke.segmentOpacities = stroke.points.slice(0, -1).map((pt) => {
              const elapsed = lastT - (pt.t || 0);
              return Math.max(0, 1.0 - elapsed / dur);
            });
          }
          strokesRef.current.push(stroke);
          const ctx = getCtx();
          const vcr = getVideoRect();
          if (ctx) drawOverlayStroke(ctx, stroke, vcr);
        }
      } else if (payload.action === 'clear') {
        strokesRef.current = [];
        remoteProgressRef.current.clear();
        redrawAll();
      } else if (payload.action === 'progress') {
        const data = payload.data as any;
        if (!data.overlay) return; // Only handle overlay progress events
        // Filter: only show progress for strokes targeted at the screen share we're viewing
        if (targetSharerUserId && data.targetSharerUserId && data.targetSharerUserId !== targetSharerUserId) {
          return;
        }
        if (data.progressAction === 'start') {
          remoteProgressRef.current.set(data.strokeId, {
            points: [],
            color: data.color,
            width: data.width,
            tool: data.tool,
            penType: data.penType || 'permanent',
            opacity: 1.0,
            timestamp: Date.now(),
            fadeDuration: data.fadeDuration || 5000,
          });
        } else if (data.progressAction === 'move') {
          const existing = remoteProgressRef.current.get(data.strokeId);
          if (existing && data.points) {
            existing.points.push(...data.points);
            redrawAll();
          }
        } else if (data.progressAction === 'end') {
          remoteProgressRef.current.delete(data.strokeId);
          redrawAll();
        }
      }
    });
    return unsub;
  }, [onCollabEvent, getCtx, redrawAll, targetSharerUserId, getVideoRect]);

  const getPos = (e: React.MouseEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;

    // Map to video content area for 1:1 coordinate matching
    const vcr = getVideoRect();
    if (vcr && vcr.width > 0 && vcr.height > 0) {
      return {
        x: Math.max(0, Math.min(1, (localX - vcr.left) / vcr.width)),
        y: Math.max(0, Math.min(1, (localY - vcr.top) / vcr.height)),
      };
    }

    return {
      x: localX / rect.width,
      y: localY / rect.height,
    };
  };

  const handlePointerDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    setIsDrawing(true);
    const pos = getPos(e);
    const now = performance.now();
    const strokeId = crypto.randomUUID();
    currentStrokeId.current = strokeId;
    lastEmitTime.current = Date.now();
    pendingPoints.current = [];
    currentStroke.current = {
      points: [{ ...pos, t: 0 }],
      color: tool === 'eraser' ? 'transparent' : color,
      width: tool === 'eraser' ? brushWidth * 3 : brushWidth,
      tool,
      penType: tool === 'eraser' ? 'permanent' : penType,
      opacity: 1.0,
      timestamp: Date.now(),
      fadeDuration,
      strokeStartTime: now,
    };
    emitter?.('collab:whiteboard-progress', {
      channelId,
      progressAction: 'start',
      strokeId,
      overlay: true,
      targetSharerUserId,
      color: currentStroke.current.color,
      width: currentStroke.current.width,
      tool: currentStroke.current.tool,
      penType: currentStroke.current.penType,
      fadeDuration: currentStroke.current.fadeDuration,
    });
  };

  const handlePointerMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !currentStroke.current) return;
    const pos = getPos(e);
    const t = currentStroke.current.strokeStartTime
      ? performance.now() - currentStroke.current.strokeStartTime
      : 0;
    const point = { ...pos, t };
    currentStroke.current.points.push(point);
    pendingPoints.current.push(point);

    // Throttle: emit every 3 points or 50ms
    const now = Date.now();
    if (pendingPoints.current.length >= 3 || now - lastEmitTime.current >= 50) {
      if (currentStrokeId.current && pendingPoints.current.length > 0) {
        emitter?.('collab:whiteboard-progress', {
          channelId,
          progressAction: 'move',
          strokeId: currentStrokeId.current,
          overlay: true,
          targetSharerUserId,
          points: pendingPoints.current,
        });
        pendingPoints.current = [];
        lastEmitTime.current = now;
      }
    }

    const ctx = getCtx();
    if (ctx) {
      const pts = currentStroke.current.points;
      if (pts.length >= 2) {
        const canvas = canvasRef.current!;
        const vcr = getVideoRect();
        const from = mapToCanvas(pts[pts.length - 2].x, pts[pts.length - 2].y, vcr, canvas);
        const to = mapToCanvas(pts[pts.length - 1].x, pts[pts.length - 1].y, vcr, canvas);
        ctx.beginPath();
        if (currentStroke.current.tool === 'eraser') {
          ctx.globalCompositeOperation = 'destination-out';
          ctx.globalAlpha = 1;
        } else {
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = currentStroke.current.penType === 'highlighter' ? 0.4 : 1;
        }
        ctx.strokeStyle = currentStroke.current.color;
        ctx.lineWidth = currentStroke.current.width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
      }
    }
  };

  const handlePointerUp = () => {
    if (!isDrawing || !currentStroke.current) return;
    setIsDrawing(false);
    const stroke = currentStroke.current;

    // Flush any remaining pending points
    if (currentStrokeId.current && pendingPoints.current.length > 0) {
      emitter?.('collab:whiteboard-progress', {
        channelId,
        progressAction: 'move',
        strokeId: currentStrokeId.current,
        overlay: true,
        targetSharerUserId,
        points: pendingPoints.current,
      });
      pendingPoints.current = [];
    }

    // Emit progress end
    if (currentStrokeId.current) {
      emitter?.('collab:whiteboard-progress', {
        channelId,
        progressAction: 'end',
        strokeId: currentStrokeId.current,
        overlay: true,
        targetSharerUserId,
      });
    }

    if (stroke.penType === 'volatile' && stroke.points.length > 1) {
      const dur = stroke.fadeDuration || 5000;
      const lastPointTime = stroke.points[stroke.points.length - 1].t || 0;
      stroke.segmentOpacities = stroke.points.slice(0, -1).map((pt, _i) => {
        const segTime = pt.t || 0;
        const elapsed = lastPointTime - segTime;
        return Math.max(0, 1.0 - elapsed / dur);
      });
    }
    delete stroke.strokeStartTime;
    strokesRef.current.push(stroke);
    currentStroke.current = null;
    currentStrokeId.current = null;
    emitter?.('collab:whiteboard', { channelId, action: 'stroke', data: { ...stroke, overlay: true, targetSharerUserId } });
  };

  const handleReset = () => {
    strokesRef.current = [];
    redrawAll();
    emitter?.('collab:whiteboard', { channelId, action: 'clear', data: { overlay: true, targetSharerUserId } });
  };

  const handleAddCustomColor = useCallback((newColor: string) => {
    setCustomColors((prev) => {
      if (prev.includes(newColor)) return prev;
      if (prev.length >= 8) return [...prev.slice(1), newColor];
      return [...prev, newColor];
    });
  }, []);

  return (
    <div className={`absolute inset-0 ${readOnly ? 'pointer-events-none' : 'pointer-events-auto'}`}>
      <canvas
        ref={canvasRef}
        className={`absolute inset-0 ${readOnly ? '' : 'cursor-crosshair'}`}
        onMouseDown={readOnly ? undefined : handlePointerDown}
        onMouseMove={readOnly ? undefined : handlePointerMove}
        onMouseUp={readOnly ? undefined : handlePointerUp}
        onMouseLeave={readOnly ? undefined : handlePointerUp}
      />
      {!readOnly && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 pointer-events-auto">
          <WhiteboardToolbar
            activeTool={tool}
            penType={penType}
            color={color}
            brushWidth={brushWidth}
            customColors={customColors}
            onToolChange={setTool}
            onPenTypeChange={setPenType}
            onColorChange={setColor}
            onBrushWidthChange={setBrushWidth}
            onAddCustomColor={handleAddCustomColor}
            onReset={handleReset}
          />
        </div>
      )}
    </div>
  );
}

function drawOverlayStroke(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  vcr?: { left: number; top: number; width: number; height: number } | null,
) {
  if (stroke.points.length < 2) return;
  const canvas = ctx.canvas;

  const mapX = (x: number) => vcr ? (vcr.left + x * vcr.width) : (x * canvas.width);
  const mapY = (y: number) => vcr ? (vcr.top + y * vcr.height) : (y * canvas.height);

  // Per-segment rendering for volatile strokes with segmentOpacities
  if (stroke.penType === 'volatile' && stroke.segmentOpacities) {
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.width;

    for (let i = 0; i < stroke.points.length - 1; i++) {
      const opacity = stroke.segmentOpacities[i] ?? 0;
      if (opacity <= 0) continue;
      ctx.globalAlpha = opacity;
      ctx.beginPath();
      ctx.moveTo(mapX(stroke.points[i].x), mapY(stroke.points[i].y));
      ctx.lineTo(mapX(stroke.points[i + 1].x), mapY(stroke.points[i + 1].y));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    return;
  }

  ctx.beginPath();
  if (stroke.tool === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 1;
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = stroke.penType === 'highlighter' ? 0.4 : Math.max(0, stroke.opacity);
  }
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = stroke.width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const first = stroke.points[0];
  ctx.moveTo(mapX(first.x), mapY(first.y));
  for (let i = 1; i < stroke.points.length; i++) {
    ctx.lineTo(mapX(stroke.points[i].x), mapY(stroke.points[i].y));
  }
  ctx.stroke();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
}
