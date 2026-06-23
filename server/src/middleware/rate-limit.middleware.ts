import { Request, Response, NextFunction } from 'express';
import redis from '../lib/redis';
import { AppError } from './error.middleware';
import { scaleConfig } from '../config/scale.config';

interface RateLimitOptions {
  windowMs: number;    // Time window in milliseconds
  max: number;         // Max requests per window
  keyPrefix?: string;  // Redis key prefix
}

export function rateLimit(options: RateLimitOptions) {
  const { windowMs, max, keyPrefix = 'rl' } = options;
  const windowSec = Math.ceil(windowMs / 1000);

  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const identifier = (req as any).userId || req.ip || 'unknown';
      const key = `${keyPrefix}:${identifier}`;

      const current = await redis.incr(key);

      if (current === 1) {
        await redis.expire(key, windowSec);
      }

      if (current > max) {
        const ttl = await redis.ttl(key);
        next(
          new AppError(429, 'RATE_LIMITED', `Too many requests. Please try again in ${ttl} seconds.`)
        );
        return;
      }

      next();
    } catch (error) {
      // If Redis fails, allow the request through
      next();
    }
  };
}

// Pre-configured rate limiters
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  keyPrefix: 'rl:api',
});

export const messageLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  keyPrefix: 'rl:msg',
});

export const uploadLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  keyPrefix: 'rl:upload',
});

// ---------------------------------------------------------------------------
// Per-user Socket.IO message rate limiter (in-memory, per-process)
// ---------------------------------------------------------------------------

/**
 * Lightweight in-memory rate limiter for WebSocket message sending.
 * Tracks per-user message counts in a sliding 1-second window.
 *
 * This is intentionally in-memory (not Redis) to avoid adding a
 * round-trip to every message send. Each server process maintains its
 * own counter, which is acceptable because a single user's socket
 * connections are typically sticky to one process.
 */
const userMessageCounts = new Map<string, { count: number; resetAt: number }>();

/**
 * Check whether a user is within the per-second message rate limit.
 *
 * @returns `true` if the message is allowed, `false` if rate-limited.
 */
export function checkMessageRateLimit(userId: string): boolean {
  const now = Date.now();
  const limit = scaleConfig.messagesPerSecondPerUser;
  const entry = userMessageCounts.get(userId);

  if (!entry || now > entry.resetAt) {
    userMessageCounts.set(userId, { count: 1, resetAt: now + 1000 });
    return true;
  }

  entry.count++;
  return entry.count <= limit;
}

// Periodic cleanup to prevent the map from growing unbounded.
// Entries that have passed their reset window are removed every 30 s.
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of userMessageCounts) {
    if (now > entry.resetAt) {
      userMessageCounts.delete(key);
    }
  }
}, 30_000);
