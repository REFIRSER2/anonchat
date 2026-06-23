/**
 * Scale Configuration
 *
 * Controls how the server behaves at different concurrency levels.
 * Set SCALE_MODE in your .env to switch between modes:
 *
 *   home        - Single process, direct DB writes, no Redis adapter (default)
 *   community   - Redis adapter for multi-process, direct DB writes
 *   production  - Redis adapter, batched DB writes, message queue ready
 *
 * All settings are purely additive -- home mode preserves the original
 * single-server behavior with zero overhead.
 */

export type ScaleMode = 'home' | 'community' | 'production';

function parseScaleMode(value: string | undefined): ScaleMode {
  if (value === 'community' || value === 'production') return value;
  return 'home';
}

export const scaleConfig = {
  /** Current scaling mode */
  mode: parseScaleMode(process.env.SCALE_MODE),

  /**
   * Enable Socket.IO Redis adapter for horizontal scaling.
   * Allows multiple server processes / pods to share the same
   * Socket.IO namespace via Redis pub/sub.
   *
   * - home:       false (single process)
   * - community:  true
   * - production: true
   */
  useRedisAdapter: parseScaleMode(process.env.SCALE_MODE) !== 'home',

  /**
   * Batch database writes for messages.
   * Collects messages in an in-memory buffer and flushes them
   * to the database periodically or when the buffer is full.
   * Reduces DB round-trips under heavy write load.
   *
   * - home:       false (immediate writes)
   * - community:  false (immediate writes)
   * - production: true
   */
  batchWrites: parseScaleMode(process.env.SCALE_MODE) === 'production',

  /** How often to flush the message batch buffer (ms) */
  batchInterval: parseInt(process.env.BATCH_INTERVAL || '100', 10),

  /** Max messages to accumulate before forcing a flush */
  batchSize: parseInt(process.env.BATCH_SIZE || '50', 10),

  /**
   * Placeholder for future message queue integration (e.g., BullMQ).
   * When true, message processing is offloaded to a queue worker.
   */
  useMessageQueue: parseScaleMode(process.env.SCALE_MODE) === 'production',

  /** Maximum WebSocket connections per server process */
  maxConnectionsPerProcess: parseInt(process.env.MAX_CONNECTIONS || '10000', 10),

  /** Per-user message rate limit (messages per second) */
  messagesPerSecondPerUser: parseInt(process.env.MSG_RATE_LIMIT || '10', 10),
} as const;
