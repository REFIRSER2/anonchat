/**
 * Redis-backed TTL cache for hot database paths.
 *
 * Use this for frequently-read, rarely-written data such as
 * ban checks, room membership lookups, and typing-indicator nicknames.
 *
 * All keys are namespaced under the `cache:` prefix in Redis to avoid
 * collisions with other Redis usage (sessions, pub/sub, etc.).
 */

import redis from './redis';

/** All cache keys are stored under this Redis key prefix. */
const KEY_PREFIX = 'cache:';

/**
 * Build the full Redis key from a logical cache key.
 */
function redisKey(key: string): string {
  return KEY_PREFIX + key;
}

/**
 * Retrieve a cached value. Returns `null` if the key is missing or expired.
 * This is async because it reads from Redis.
 */
export async function getCached<T>(key: string): Promise<T | null> {
  const raw = await redis.get(redisKey(key));
  if (raw === null) return null;

  try {
    return JSON.parse(raw) as T;
  } catch {
    // Corrupted entry; delete and treat as miss
    await redis.del(redisKey(key));
    return null;
  }
}

/**
 * Store a value with a TTL.
 *
 * @param ttlMs TTL in **milliseconds** (to match the original API).
 *              Internally converted to seconds for Redis SETEX.
 *              Values below 1 000 ms are clamped to 1 second.
 */
export async function setCache(key: string, data: unknown, ttlMs: number): Promise<void> {
  const ttlSeconds = Math.max(1, Math.ceil(ttlMs / 1000));
  await redis.setex(redisKey(key), ttlSeconds, JSON.stringify(data));
}

/**
 * Remove all keys whose logical key starts with `prefix`.
 * Useful for bulk-invalidation (e.g. all bans for a user).
 *
 * Uses SCAN internally to avoid blocking Redis on large key spaces.
 */
export async function invalidateCache(prefix: string): Promise<void> {
  const pattern = redisKey(prefix) + '*';
  let cursor = '0';

  do {
    const [nextCursor, keys] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
    cursor = nextCursor;

    if (keys.length > 0) {
      await redis.del(...keys);
    }
  } while (cursor !== '0');
}

/**
 * Remove a single key from the cache.
 */
export async function deleteCached(key: string): Promise<void> {
  await redis.del(redisKey(key));
}
