import { useRef, useEffect, useState, useCallback } from 'react';
import { getSocket } from '@anon-chat/shared';
import WhiteboardToolbar from './WhiteboardToolbar';
import type { PenType, ToolType } from './WhiteboardToolbar';

export interface Stroke {
  points: { x: number; y: number; t?: number }[];
  color: string;
  width: number;
  tool: 'pen' | 'eraser';
  penType: PenType;
  opacity: number;
  timestamp: number;
  segmentOpacities?: number[];
  fadeDuration: number;
  strokeStartTime?: number; // local only, not serialized
}

interface CollabWhiteboardProps {
  channelId: string;
  emitter: ((event: string, data: unknown) => void) | null;
  onCollabEvent?: (handler: (payload: { fromUserId: string; action: string; data: unknown }) => void) => (() => void);
}

const BG_COLOR = '#1a1a2e';

export default function CollabWhiteboard({ channelId, emitter, onCollabEvent }: CollabWhiteboardProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [color, setColor] = useState('#ffffff');
  const [brushWidth, setBrushWidth] = useState(3);
  const [tool, setTool] = useState<ToolType>('pen');
  const [penType, setPenType] = useState<PenType>('permanent');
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

  const redrawAll = useCallback(() => {
    const ctx = getCtx();
    const canvas = canvasRef.current;
    if (!ctx || !canvas) return;
    ctx.globalAlpha = 1;
    ctx.fillStyle = BG_COLOR;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (const stroke of strokesRef.current) {
      drawStroke(ctx, stroke);
    }
    // Draw in-progress volatile stroke with per-segment opacity
    if (currentStroke.current && currentStroke.current.penType === 'volatile' && currentStroke.current.points.length > 1) {
      const cs = currentStroke.current;
      const dur = cs.fadeDuration || 5000;
      const now = performance.now();
      const startTime = cs.strokeStartTime || now;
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
        ctx.moveTo(cs.points[i].x * canvas.width, cs.points[i].y * canvas.height);
        ctx.lineTo(cs.points[i + 1].x * canvas.width, cs.points[i + 1].y * canvas.height);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    // Draw remote in-progress strokes
    remoteProgressRef.current.forEach((stroke) => {
      drawStroke(ctx, stroke);
    });
  }, [getCtx]);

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
            // Fallback: whole-stroke opacity (for synced strokes without segmentOpacities)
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

    // Start loop if there are volatile strokes
    const startFadeIfNeeded = () => {
      if (rafRef.current !== null) return;
      if (strokesRef.current.some((s) => s.penType === 'volatile' && s.opacity > 0) ||
          (currentStroke.current?.penType === 'volatile')) {
        lastTime = performance.now();
        rafRef.current = requestAnimationFrame(fadeLoop);
      }
    };

    // Check periodically (on each stroke addition, the caller will trigger this)
    const interval = setInterval(startFadeIfNeeded, 500);

    return () => {
      clearInterval(interval);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [redrawAll]);

  // Listen for remote whiteboard events
  useEffect(() => {
    if (!onCollabEvent) return;
    const unsub = onCollabEvent((payload) => {
      if (payload.action === 'stroke') {
        const stroke = payload.data as Stroke;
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
        if (ctx) drawStroke(ctx, stroke);
      } else if (payload.action === 'clear') {
        strokesRef.current = [];
        remoteProgressRef.current.clear();
        redrawAll();
      } else if (payload.action === 'progress') {
        const data = payload.data as any;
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
  }, [onCollabEvent, getCtx, redrawAll]);

  // New joiner sync
  useEffect(() => {
    const socket = getSocket();
    socket.emit('collab:sync-request', { channelId });
    const handler = (data: { strokes: Stroke[]; document: unknown }) => {
      if (data.strokes && data.strokes.length > 0) {
        strokesRef.current = data.strokes;
        redrawAll();
      }
    };
    socket.on('collab:sync-response', handler);
    return () => { socket.off('collab:sync-response', handler); };
  }, [channelId, redrawAll]);

  // Resize canvas on mount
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

    // Initial size
    const rect = parent.getBoundingClientRect();
    canvas.width = rect.width;
    canvas.height = rect.height;
    redrawAll();

    return () => observer.disconnect();
  }, [redrawAll]);

  const getPos = (e: React.MouseEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / rect.width,
      y: (e.clientY - rect.top) / rect.height,
    };
  };

  const handlePointerDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    setIsDrawing(true);
    const pos = getPos(e);
    const isEraser = tool === 'eraser';
    const now = performance.now();
    const strokeId = crypto.randomUUID();
    currentStrokeId.current = strokeId;
    lastEmitTime.current = Date.now();
    pendingPoints.current = [];
    currentStroke.current = {
      points: [{ ...pos, t: 0 }],
      color: isEraser ? BG_COLOR : color,
      width: isEraser ? brushWidth * 3 : brushWidth,
      tool,
      penType: isEraser ? 'permanent' : penType,
      opacity: 1.0,
      timestamp: Date.now(),
      fadeDuration,
      strokeStartTime: now,
    };
    emitter?.('collab:whiteboard-progress', {
      channelId,
      progressAction: 'start',
      strokeId,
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
        const from = pts[pts.length - 2];
        const to = pts[pts.length - 1];
        ctx.beginPath();
        ctx.globalAlpha = currentStroke.current.penType === 'highlighter' ? 0.4 : currentStroke.current.opacity;
        ctx.strokeStyle = currentStroke.current.color;
        ctx.lineWidth = currentStroke.current.width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.moveTo(from.x * canvas.width, from.y * canvas.height);
        ctx.lineTo(to.x * canvas.width, to.y * canvas.height);
        ctx.stroke();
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
    emitter?.('collab:whiteboard', { channelId, action: 'stroke', data: stroke });
  };

  const handleReset = () => {
    strokesRef.current = [];
    redrawAll();
    emitter?.('collab:whiteboard', { channelId, action: 'clear', data: null });
  };

  const handleAddCustomColor = useCallback((newColor: string) => {
    setCustomColors((prev) => {
      if (prev.includes(newColor)) return prev;
      if (prev.length >= 8) return [...prev.slice(1), newColor];
      return [...prev, newColor];
    });
  }, []);

  return (
    <div className="flex flex-col h-full bg-[#1a1a2e]">
      {/* Toolbar */}
      <WhiteboardToolbar
        activeTool={tool}
        penType={penType}
        color={color}
        brushWidth={brushWidth}
        customColors={customColors}
        fadeDuration={fadeDuration}
        onToolChange={setTool}
        onPenTypeChange={setPenType}
        onColorChange={setColor}
        onBrushWidthChange={setBrushWidth}
        onAddCustomColor={handleAddCustomColor}
        onFadeDurationChange={setFadeDuration}
        onReset={handleReset}
      />

      {/* Canvas */}
      <div className="flex-1 relative overflow-hidden">
        <canvas
          ref={canvasRef}
          className="absolute inset-0 cursor-crosshair"
          onMouseDown={handlePointerDown}
          onMouseMove={handlePointerMove}
          onMouseUp={handlePointerUp}
          onMouseLeave={handlePointerUp}
        />
      </div>
    </div>
  );
}

function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  if (stroke.points.length < 2) return;
  const canvas = ctx.canvas;

  // Per-segment rendering for volatile strokes with segmentOpacities
  if (stroke.penType === 'volatile' && stroke.segmentOpacities) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.width;

    for (let i = 0; i < stroke.points.length - 1; i++) {
      const opacity = stroke.segmentOpacities[i] ?? 0;
      if (opacity <= 0) continue;
      ctx.globalAlpha = opacity;
      ctx.beginPath();
      ctx.moveTo(stroke.points[i].x * canvas.width, stroke.points[i].y * canvas.height);
      ctx.lineTo(stroke.points[i + 1].x * canvas.width, stroke.points[i + 1].y * canvas.height);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    return;
  }

  // Original rendering for permanent/highlighter/eraser
  ctx.beginPath();
  if (stroke.penType === 'highlighter') {
    ctx.globalAlpha = 0.4;
  } else if (stroke.penType === 'volatile') {
    ctx.globalAlpha = Math.max(0, stroke.opacity);
  } else {
    ctx.globalAlpha = 1;
  }
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = stroke.width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const first = stroke.points[0];
  ctx.moveTo(first.x * canvas.width, first.y * canvas.height);
  for (let i = 1; i < stroke.points.length; i++) {
    ctx.lineTo(stroke.points[i].x * canvas.width, stroke.points[i].y * canvas.height);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
}
