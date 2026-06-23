import express from 'express';
import path from 'path';
import fs from 'fs';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';
import apiRoutes from './routes/index';
import { errorHandler } from './middleware/error.middleware';
import { apiLimiter } from './middleware/rate-limit.middleware';
import { isLocalMode, getLocalUploadDir } from './lib/s3';

const app = express();

// Trust proxy for proper IP detection behind reverse proxy
app.set('trust proxy', true);

// CORS — applied first so preflight OPTIONS are handled for all routes
const corsMiddleware = cors({
  origin: process.env.CORS_ORIGIN?.split(',') || true,
  credentials: true,
});
app.use(corsMiddleware);

// Security middleware — placed after CORS so OPTIONS preflights aren't blocked
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  // Allow cross-origin embedding of uploaded media (images, videos, fonts)
  crossOriginEmbedderPolicy: false,
  // Allow inline scripts for runtime env injection (window.__ENV__)
  contentSecurityPolicy: false,
}));

// Request logging
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

// ─── Local file upload: registered BEFORE body parsers & compression ────
// Uses express.raw() as route-specific middleware for reliable binary body
// parsing in PM2 cluster mode (manual req.on('data') can be drained by
// other middleware in multi-worker setups).
if (isLocalMode()) {
  const rawBodyParser = express.raw({ type: '*/*', limit: '105mb' });

  app.put('/api/media/upload/*', rawBodyParser, (req, res, next) => {
    try {
      const key = (req.params as any)[0] as string | undefined;
      if (!key) {
        res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'File key is required' },
        });
        return;
      }

      const buffer = req.body as Buffer;
      if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        console.warn(`[Media] Empty upload for key: ${key}, Content-Type: ${req.headers['content-type']}, Content-Length: ${req.headers['content-length']}, body type: ${typeof req.body}, isBuffer: ${Buffer.isBuffer(req.body)}`);
        res.status(400).json({
          success: false,
          error: { code: 'EMPTY_UPLOAD', message: 'No file data received' },
        });
        return;
      }

      const uploadDir = getLocalUploadDir();
      const filePath = path.join(uploadDir, key);
      const dir = path.dirname(filePath);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(filePath, buffer);

      // Verify file was written correctly
      const stat = fs.statSync(filePath);
      if (stat.size !== buffer.length) {
        console.error(`[Media] Write verification failed for ${key}: wrote ${buffer.length} bytes but file is ${stat.size} bytes`);
        res.status(500).json({
          success: false,
          error: { code: 'WRITE_ERROR', message: 'File write verification failed' },
        });
        return;
      }

      console.log(`[Media] Uploaded ${key} (${buffer.length} bytes) → ${filePath}`);
      res.json({ success: true, data: { key, size: buffer.length } });
    } catch (error: any) {
      console.error(`[Media] Upload handler error:`, error?.message || error);
      next(error);
    }
  });
}

// HTTP response compression — after upload handler to avoid interfering with raw body
app.use(compression());

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Rate limiting
app.use('/api', apiLimiter);

// Serve uploaded files locally when S3 is not configured
if (isLocalMode()) {
  app.use('/uploads', (_req, res, next) => {
    // Explicit CORS + caching headers for uploaded media files
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    next();
  }, express.static(getLocalUploadDir(), {
    maxAge: '1d',
    immutable: true,
    // Set proper Content-Type for common media types
    setHeaders: (res, filePath) => {
      const ext = path.extname(filePath).toLowerCase();
      const mimeTypes: Record<string, string> = {
        '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
        '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif',
        '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime',
        '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
        '.pdf': 'application/pdf', '.zip': 'application/zip',
      };
      if (mimeTypes[ext]) {
        res.setHeader('Content-Type', mimeTypes[ext]);
      }
    },
  }));
}

// API routes
app.use('/api', apiRoutes);

// ─── Serve built web app (SPA) ──────────────────────────────
// Allows desktop app (and browsers) to connect directly to the Express
// server without needing the Vite dev server running.
const webDistPath = path.resolve(__dirname, '../../apps/web/dist');
if (fs.existsSync(webDistPath)) {
  // Serve static assets (JS, CSS, images) normally
  app.use(express.static(webDistPath, { index: false }));

  // Helper: serve index.html with runtime API URL injection.
  // This ensures the SPA always uses the correct server URL regardless
  // of what was baked in at build time.
  const webIndexPath = path.join(webDistPath, 'index.html');
  let cachedIndexHtml = '';
  function getInjectedIndexHtml(serverOrigin: string): string {
    if (!cachedIndexHtml) {
      cachedIndexHtml = fs.readFileSync(webIndexPath, 'utf-8');
    }
    // Inject window.__ENV__ before other scripts so getBaseUrl() picks it up
    const envScript = `<script>window.__ENV__={API_URL:"${serverOrigin}"};</script>`;
    return cachedIndexHtml.replace('<head>', `<head>${envScript}`);
  }

  // SPA fallback: serve index.html for all non-API GET requests
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads') || req.path.startsWith('/socket.io')) {
      return next();
    }
    // Always derive server origin from the incoming request so the client
    // uses the same host it connected with. This avoids NAT hairpinning issues
    // when SERVER_URL is an external IP but the client connected via localhost.
    // SERVER_URL is only used for server-side absolute URLs (e.g., uploads).
    const serverOrigin = `${req.protocol}://${req.get('host')}`;
    const html = getInjectedIndexHtml(serverOrigin);
    res.type('html').send(html);
  });
}

// 404 handler (only for unmatched API routes now)
app.use((_req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: 'The requested resource was not found',
    },
  });
});

// Global error handler
app.use(errorHandler);

export default app;
