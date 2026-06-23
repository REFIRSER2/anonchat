import { useRef, useEffect, useCallback } from 'react';
import { getSocket, connectSocket, isSocketConnected, useAuthStore } from '@anon-chat/shared';
import type { AuthState } from '@anon-chat/shared';

/**
 * AnnotationOverlayPage
 *
 * Full-screen transparent canvas rendered in a dedicated Electron overlay window.
 * Receives remote whiteboard strokes via Socket.IO and draws them on screen
 * (TeamViewer-style annotation overlay on the sharer's desktop).
 *
 * - No user interaction (Electron window is click-through)
 * - Background fully transparent
 * - Listens for collab:whiteboard and collab:whiteboard-progress events with overlay: true
 * - Renders strokes pixel-by-pixel in real-time (not after completion)
 * - Supports volatile pen fade animation
 */

interface Stroke {
  points: { x: number; y: number; t?: number }[];
  color: string;
  width: number;
  tool: string;
  penType?: string;
  opacity: number;
  timestamp: number;
  segmentOpacities?: number[];
  fadeDuration?: number;
  strokeStartTime?: number;
}

function drawOverlayStroke(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  if (stroke.points.length < 2) return;
  const canvas = ctx.canvas;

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
      ctx.moveTo(stroke.points[i].x * canvas.width, stroke.points[i].y * canvas.height);
      ctx.lineTo(stroke.points[i + 1].x * canvas.width, stroke.points[i + 1].y * canvas.height);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    return;
  }

  // In-progress volatile stroke: real-time per-segment fade based on time
  if (stroke.penType === 'volatile' && stroke.strokeStartTime && stroke.points.length > 1) {
    const dur = stroke.fadeDuration || 5000;
    const now = performance.now();
    const startTime = stroke.strokeStartTime;
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.width;

    for (let i = 0; i < stroke.points.length - 1; i++) {
      const segTime = stroke.points[i].t || 0;
      const elapsed = (now - startTime) - segTime;
      const opacity = Math.max(0, 1.0 - elapsed / dur);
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
  ctx.moveTo(first.x * canvas.width, first.y * canvas.height);
  for (let i = 1; i < stroke.points.length; i++) {
    ctx.lineTo(stroke.points[i].x * canvas.width, stroke.points[i].y * canvas.height);
  }
  ctx.stroke();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
}

export default function AnnotationOverlayPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const inProgressStrokes = useRef<Map<string, Stroke>>(new Map());
  const isAuthenticated = useAuthStore((s: AuthState) => s.isAuthenticated);
  const currentUserId = useAuthStore((s: AuthState) => s.user?.id);
  const rafRef = useRef<number | null>(null);

  // Get channelId from URL query params
  const channelId = new URLSearchParams(window.location.search).get('channelId');

  // Make overlay background fully transparent (fix black screen)
  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    document.body.className = '';
    const root = document.getElementById('root');
    if (root) root.style.background = 'transparent';
  }, []);

  const getCtx = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    return canvas.getContext('2d');
  }, []);

  const redraw = useCallback(() => {
    const ctx = getCtx();
    const canvas = canvasRef.current;
    if (!ctx || !canvas) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const stroke of strokesRef.current) {
      drawOverlayStroke(ctx, stroke);
    }
    // Draw in-progress strokes
    for (const stroke of inProgressStrokes.current.values()) {
      if (stroke.points.length >= 2) {
        drawOverlayStroke(ctx, stroke);
      }
    }
  }, [getCtx]);

  // Volatile pen fade loop (matches RemoteWhiteboardOverlay behavior)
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
            let allGone = true;
            for (let j = 0; j < s.segmentOpacities.length; j++) {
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

      // Check in-progress volatile strokes (they need continuous redraw for time-based fade)
      for (const stroke of inProgressStrokes.current.values()) {
        if (stroke.penType === 'volatile' && stroke.points.length >= 2) {
          hasVolatile = true;
          changed = true;
        }
      }

      if (changed) redraw();
      if (hasVolatile || strokesRef.current.some((s) => s.penType === 'volatile')) {
        rafRef.current = requestAnimationFrame(fadeLoop);
      } else {
        rafRef.current = null;
      }
    };

    const startFadeIfNeeded = () => {
      if (rafRef.current !== null) return;
      const hasVolatileStroke = strokesRef.current.some((s) => s.penType === 'volatile' && s.opacity > 0);
      const hasVolatileProgress = Array.from(inProgressStrokes.current.values()).some((s) => s.penType === 'volatile');
      if (hasVolatileStroke || hasVolatileProgress) {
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
  }, [redraw]);

  // Resize canvas to fill window
  useEffect(() => {
    const resize = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      redraw();
    };
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [redraw]);

  // Connect socket and listen for collab events
  useEffect(() => {
    if (!channelId || !isAuthenticated) return;

    if (!isSocketConnected()) {
      connectSocket();
    }
    const socket = getSocket();

    // Join the voice channel room to receive collab events (lightweight, no participant management)
    socket.emit('collab:observe', { channelId });

    // Listen for complete strokes
    const handleWhiteboard = (payload: { fromUserId: string; action: string; data: unknown }) => {
      if (!payload || !payload.data) return;
      const data = payload.data as Record<string, unknown>;

      // Only render strokes marked for overlay
      if (!data.overlay) return;

      // Filter: only render strokes targeted at this user (the screen sharer)
      if (data.targetSharerUserId && currentUserId && data.targetSharerUserId !== currentUserId) return;

      if (payload.action === 'draw' || payload.action === 'stroke') {
        const stroke = data as unknown as Stroke;

        // Clean up corresponding in-progress stroke
        if ((data as any)._strokeId) {
          inProgressStrokes.current.delete((data as any)._strokeId);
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
        redraw();
      } else if (payload.action === 'clear' || payload.action === 'reset') {
        strokesRef.current = [];
        inProgressStrokes.current.clear();
        redraw();
      }
    };

    // Listen for in-progress strokes (pixel-by-pixel real-time rendering)
    const handleProgress = (payload: {
      fromUserId: string;
      channelId: string;
      strokeId: string;
      [key: string]: unknown;
    }) => {
      if (!payload.strokeId) return;

      // Only render strokes marked for overlay
      if (!payload.overlay) return;

      // Filter: only render progress targeted at this user (the screen sharer)
      if (payload.targetSharerUserId && currentUserId && payload.targetSharerUserId !== currentUserId) return;

      // Use progressAction field (matches RemoteWhiteboardOverlay emit format)
      const action = (payload.progressAction as string) || (payload.action as string);

      if (action === 'start') {
        const now = performance.now();
        inProgressStrokes.current.set(payload.strokeId, {
          points: payload.points as { x: number; y: number; t?: number }[] || [],
          color: (payload.color as string) || '#ef4444',
          width: (payload.width as number) || 3,
          tool: (payload.tool as string) || 'pen',
          penType: (payload.penType as string) || 'permanent',
          opacity: 1,
          timestamp: Date.now(),
          fadeDuration: (payload.fadeDuration as number) || 5000,
          strokeStartTime: now,
        });
        redraw();
      } else if (action === 'move') {
        const existing = inProgressStrokes.current.get(payload.strokeId);
        if (existing && payload.points) {
          // Append new points (not replace)
          const newPoints = payload.points as { x: number; y: number; t?: number }[];
          existing.points.push(...newPoints);
          redraw();
        }
      } else if (action === 'end') {
        inProgressStrokes.current.delete(payload.strokeId);
        redraw();
      }
    };

    socket.on('collab:whiteboard', handleWhiteboard);
    socket.on('collab:whiteboard-progress', handleProgress);

    return () => {
      socket.off('collab:whiteboard', handleWhiteboard);
      socket.off('collab:whiteboard-progress', handleProgress);
    };
  }, [channelId, isAuthenticated, currentUserId, redraw]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        pointerEvents: 'none',
        background: 'transparent',
      }}
    />
  );
}
