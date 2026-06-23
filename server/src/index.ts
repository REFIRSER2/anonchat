import dotenv from 'dotenv';
import path from 'path';

// Load environment variables before other imports.
// Use __dirname to find .env relative to the compiled file (dist/index.js → ../.env = server/.env),
// so it works regardless of process.cwd() (important for PM2 cluster mode started from project root).
dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

import { createServer } from 'http';
import app from './app';
import { createSocketServer } from './socket/index';
import { cleanupInactiveThreads } from './jobs/thread-cleanup';
import { cleanupInactiveMembers } from './jobs/inactive-cleanup';
import { scaleConfig } from './config/scale.config';
import { messageBatchWriter } from './services/message-batch.service';

const PORT = parseInt(process.env.PORT || '4000', 10);

// Create HTTP server
const httpServer = createServer(app);

// Attach Socket.IO
const io = createSocketServer(httpServer);

// Graceful shutdown
async function gracefulShutdown(signal: string) {
  console.log(`\n${signal} received. Starting graceful shutdown...`);

  // Flush any pending batched messages before closing
  await messageBatchWriter.shutdown();

  io.close(() => {
    console.log('Socket.IO server closed');
  });

  httpServer.close(() => {
    console.log('HTTP server closed');
    process.exit(0);
  });

  // Force exit after 10 seconds
  setTimeout(() => {
    console.error('Forced shutdown after timeout');
    process.exit(1);
  }, 10000);
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Start server — bind to 0.0.0.0 to accept external connections
httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on 0.0.0.0:${PORT}`);
  console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`Scale mode: ${scaleConfig.mode}`);
  console.log(`REST API: http://0.0.0.0:${PORT}/api`);
  console.log(`Socket.IO: http://0.0.0.0:${PORT}`);

  // Notify PM2 that this worker is ready (for wait_ready: true in ecosystem.config)
  if (process.send) {
    process.send('ready');
    console.log('[PM2] Sent "ready" signal');
  }
});

// Run thread cleanup every hour — but only on the primary worker in cluster mode.
// PM2 sets NODE_APP_INSTANCE (or pm_id) for each worker; we only run on instance "0"
// to avoid duplicate cleanup across workers. In non-cluster mode (env var absent), run normally.
const instanceId = process.env.NODE_APP_INSTANCE ?? process.env.pm_id;
const isPrimaryWorker = instanceId === undefined || instanceId === '0';

if (isPrimaryWorker) {
  setInterval(() => { cleanupInactiveThreads().catch(console.error); }, 60 * 60 * 1000);

  // Inactive member cleanup for open rooms — opt-in via ENABLE_INACTIVE_CLEANUP=true
  if (process.env.ENABLE_INACTIVE_CLEANUP === 'true') {
    const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;
    // Run once after a 30-second startup delay, then every 24 hours
    setTimeout(() => {
      cleanupInactiveMembers().catch(console.error);
      setInterval(() => { cleanupInactiveMembers().catch(console.error); }, TWENTY_FOUR_HOURS);
    }, 30_000);
    console.log('[Jobs] Inactive member cleanup enabled (daily, INACTIVE_CLEANUP_MONTHS=' +
      (process.env.INACTIVE_CLEANUP_MONTHS || '3') + ')');
  }

  if (instanceId !== undefined) {
    console.log('[Cluster] Thread cleanup scheduled on primary worker (instance 0)');
  }
} else {
  console.log(`[Cluster] Thread cleanup skipped on worker instance ${instanceId}`);
}

export { httpServer, io };
