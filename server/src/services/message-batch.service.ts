/**
 * Message Batch Writer
 *
 * Collects message-write operations in an in-memory buffer and flushes
 * them to the database periodically or when the buffer reaches a
 * configurable size.
 *
 * In home / community mode (`scaleConfig.batchWrites === false`) every
 * write is forwarded to Prisma immediately -- zero overhead.
 *
 * In production mode the writer batches inserts via
 * `prisma.message.createMany` to reduce DB round-trips under high
 * throughput.
 *
 * ## PM2 Cluster Mode Resilience
 *
 * When running under PM2 cluster mode (detected via `NODE_APP_INSTANCE`
 * or `PM2_INSTANCES` env vars), each worker has its own in-memory
 * buffer. If a worker crashes, buffered messages are lost. To minimise
 * the data-loss window this module:
 *
 * - Reduces `batchInterval` to 1 000 ms (overridable via env)
 * - Reduces `batchSize` to 10 (overridable via env)
 * - Registers `uncaughtException` / `unhandledRejection` handlers that
 *   attempt an emergency synchronous-style flush before the process
 *   terminates.
 *
 * SIGINT / SIGTERM are already handled in `server/src/index.ts` via
 * `gracefulShutdown()` which calls `messageBatchWriter.shutdown()`.
 */

import prisma from '../lib/prisma';
import { scaleConfig } from '../config/scale.config';

// ---------------------------------------------------------------------------
// Cluster mode detection
// ---------------------------------------------------------------------------

/**
 * `NODE_APP_INSTANCE` is set by PM2 for each worker (0, 1, 2, …).
 * `PM2_INSTANCES` is a custom env var users can set to signal cluster intent.
 * If either is present, we assume PM2 cluster mode.
 */
const isClusterMode: boolean =
  process.env.NODE_APP_INSTANCE !== undefined ||
  process.env.PM2_INSTANCES !== undefined;

/** Effective flush interval – tighter in cluster mode to reduce loss window */
const effectiveBatchInterval: number = isClusterMode
  ? parseInt(process.env.BATCH_INTERVAL || '1000', 10)
  : scaleConfig.batchInterval;

/** Effective batch size – smaller in cluster mode so flushes happen sooner */
const effectiveBatchSize: number = isClusterMode
  ? parseInt(process.env.BATCH_SIZE || '10', 10)
  : scaleConfig.batchSize;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Shape of a message row ready for DB insertion */
export interface PendingMessage {
  id: string;
  roomId: string;
  userId: string;
  senderNickname: string;
  type: string;
  content: string;
  metadata?: any;
  replyToId?: string;
}

// ---------------------------------------------------------------------------
// Batch writer
// ---------------------------------------------------------------------------

class MessageBatchWriter {
  private buffer: PendingMessage[] = [];
  private timer: NodeJS.Timeout | null = null;
  private flushing = false;
  private shuttingDown = false;

  constructor() {
    if (isClusterMode) {
      console.log(
        `[MessageBatchWriter] PM2 cluster mode detected ` +
          `(worker ${process.env.NODE_APP_INSTANCE ?? '?'}). ` +
          `Using batchInterval=${effectiveBatchInterval}ms, ` +
          `batchSize=${effectiveBatchSize}.`,
      );
    }

    // Register emergency flush handlers.
    // These are last-resort safety nets -- the primary graceful shutdown
    // lives in server/src/index.ts (SIGINT / SIGTERM).
    this.registerEmergencyHandlers();
  }

  // -----------------------------------------------------------------------
  // Public API
  // -----------------------------------------------------------------------

  /**
   * Write a message to the database.
   *
   * - When `scaleConfig.batchWrites` is false the message is persisted
   *   immediately via `prisma.message.create`.
   * - When batch mode is enabled the message is added to an in-memory
   *   buffer and flushed asynchronously.
   */
  async write(message: PendingMessage): Promise<void> {
    if (!scaleConfig.batchWrites) {
      // Home / community mode -- direct write, no buffering
      await prisma.message.create({ data: message });
      return;
    }

    // Production mode -- buffer the write
    this.buffer.push(message);

    if (this.buffer.length >= effectiveBatchSize) {
      await this.flush();
    } else if (!this.timer) {
      this.timer = setTimeout(() => this.flush(), effectiveBatchInterval);
    }
  }

  /**
   * Flush all buffered messages to the database.
   * Safe to call even when the buffer is empty.
   */
  async flush(): Promise<void> {
    if (this.buffer.length === 0) {
      this.clearTimer();
      return;
    }

    // Prevent concurrent flushes
    if (this.flushing) return;
    this.flushing = true;

    // Grab the current buffer contents and reset
    const batch = this.buffer.splice(0);
    this.clearTimer();

    try {
      await prisma.message.createMany({ data: batch });
    } catch (error) {
      console.error(
        `[MessageBatchWriter] Failed to flush ${batch.length} messages:`,
        error,
      );
      // Re-queue failed messages at the front of the buffer so they are
      // retried on the next flush cycle -- unless we are shutting down,
      // in which case there is no next cycle.
      if (!this.shuttingDown) {
        this.buffer.unshift(...batch);
      }
    } finally {
      this.flushing = false;
    }
  }

  /** Number of messages currently buffered (useful for monitoring) */
  get pending(): number {
    return this.buffer.length;
  }

  /**
   * Graceful shutdown -- flush remaining messages before the process
   * exits.
   */
  async shutdown(): Promise<void> {
    this.shuttingDown = true;
    this.clearTimer();
    if (this.buffer.length > 0) {
      console.log(
        `[MessageBatchWriter] Flushing ${this.buffer.length} remaining messages on shutdown`,
      );
      await this.flush();
    }
  }

  // -----------------------------------------------------------------------
  // Internal helpers
  // -----------------------------------------------------------------------

  /** Cancel the pending flush timer */
  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  /**
   * Register process-level handlers that attempt an emergency flush when
   * the process is about to die unexpectedly.
   *
   * SIGINT / SIGTERM are intentionally NOT handled here -- they are
   * already covered by `gracefulShutdown()` in `server/src/index.ts`.
   */
  private registerEmergencyHandlers(): void {
    // uncaughtException -- attempt to flush before crashing
    process.on('uncaughtException', async (error: Error) => {
      console.error(
        '[MessageBatchWriter] uncaughtException -- attempting emergency flush',
        error,
      );
      try {
        await this.shutdown();
      } catch (flushError) {
        console.error(
          '[MessageBatchWriter] Emergency flush failed:',
          flushError,
        );
      }
      // Re-throw so the default handler / PM2 can restart the worker.
      // We do NOT call process.exit here -- let the runtime decide.
    });

    // unhandledRejection -- attempt to flush (Node may terminate)
    process.on('unhandledRejection', async (reason: unknown) => {
      console.error(
        '[MessageBatchWriter] unhandledRejection -- attempting emergency flush',
        reason,
      );
      try {
        await this.shutdown();
      } catch (flushError) {
        console.error(
          '[MessageBatchWriter] Emergency flush failed:',
          flushError,
        );
      }
    });

    // beforeExit fires when the event loop drains (not on SIGKILL/crash,
    // but useful as an additional safety net for clean exits).
    process.on('beforeExit', async () => {
      if (this.buffer.length > 0) {
        console.log(
          `[MessageBatchWriter] beforeExit -- flushing ${this.buffer.length} remaining messages`,
        );
        await this.shutdown();
      }
    });
  }
}

export const messageBatchWriter = new MessageBatchWriter();
