# High-Concurrency Server Configuration Guide

This guide covers how to scale AnonChat from a home server running for friends to a production deployment handling 100,000+ concurrent users. Each tier builds on the previous one, and a single `SCALE_MODE` environment variable controls which features are active.

---

## Table of Contents

1. [Traffic Tiers Overview](#1-traffic-tiers-overview)
2. [Node.js Scaling](#2-nodejs-scaling)
3. [Socket.IO at Scale](#3-socketio-at-scale)
4. [Message Pipeline](#4-message-pipeline)
5. [Database at Scale](#5-database-at-scale)
6. [Configurable Scaling Options](#6-configurable-scaling-options)
7. [Docker Compose Examples](#7-docker-compose-examples)
8. [Cost Estimation by Tier](#8-cost-estimation-by-tier)

---

## 1. Traffic Tiers Overview

| Tier | Users | Processes | Redis | Database | Load Balancer |
|------|-------|-----------|-------|----------|---------------|
| **Home** | 1-100 | Single | Optional (in-memory fallback) | Single PostgreSQL | None |
| **Community** | 100-1,000 | PM2 cluster (2-4 workers) | Single instance | Single PostgreSQL + PgBouncer | Nginx |
| **Medium** | 1,000-10,000 | Multiple servers (4-16 processes) | Redis with replicas | PostgreSQL + read replica | Nginx/HAProxy |
| **Large** | 10,000-100,000+ | Kubernetes pods (auto-scaling) | Redis Cluster | PostgreSQL cluster + sharding | Kubernetes Ingress |

### Tier: Home Server (1-100 users)

The default AnonChat setup. One process, no special configuration needed.

```
[Client] --> [Node.js (Express + Socket.IO)] --> [PostgreSQL]
                                              --> [Redis] (optional)
```

- Single `node server/dist/index.js` process
- Redis is used for rate limiting if available, but falls back gracefully
- In-memory cache (`server/src/lib/cache.ts`) handles hot-path lookups
- No load balancer needed

### Tier: Small Community (100-1,000 users)

Add PM2 for multi-core utilization and proper process management:

```
[Client] --> [Nginx] --> [PM2 Cluster (4 workers)]
                              |
                         [Redis] <-- Socket.IO adapter + rate limiting
                              |
                         [PostgreSQL]
```

### Tier: Medium Scale (1,000-10,000 users)

Multiple servers behind a load balancer with sticky sessions:

```
[Client] --> [Nginx/HAProxy (sticky sessions)]
                |            |            |
           [Server A]   [Server B]   [Server C]
            (4 procs)    (4 procs)    (4 procs)
                \            |            /
                 [Redis (adapter + queues)]
                          |
              [PgBouncer] --> [PostgreSQL Primary]
                                    |
                              [Read Replica]
```

### Tier: Large Scale (10,000-100,000+ users)

Kubernetes with auto-scaling, sharded rooms, and message queues:

```
[Client] --> [Ingress Controller (sticky sessions)]
                        |
              [Kubernetes Pods (HPA)]
              [10-50+ Socket.IO processes]
                        |
              [Redis Cluster (6+ nodes)]
                        |
          [Redis Streams (message queue)]
                        |
              [Message Writer Workers]
                        |
              [PgBouncer] --> [PostgreSQL Primary]
                                    |
                    [Read Replica 1] [Read Replica 2]
```

---

## 2. Node.js Scaling

### 2.1 PM2 Cluster Mode

PM2 forks the Node.js process across CPU cores, multiplying throughput:

```javascript
// ecosystem.config.js
module.exports = {
  apps: [
    {
      name: 'anonchat-server',
      script: './server/dist/index.js',
      instances: process.env.PM2_INSTANCES || 'max', // 'max' = one per CPU core
      exec_mode: 'cluster',
      max_memory_restart: '512M',

      // Environment
      env: {
        NODE_ENV: 'production',
        PORT: 4000,
      },

      // Graceful shutdown
      kill_timeout: 10000,
      listen_timeout: 10000,
      shutdown_with_message: true,

      // Logging
      error_file: './logs/error.log',
      out_file: './logs/out.log',
      merge_logs: true,
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',

      // Auto-restart on crash
      autorestart: true,
      max_restarts: 10,
      restart_delay: 1000,

      // Watch (disable in production)
      watch: false,
    },
  ],
};
```

**Commands:**

```bash
# Start cluster
pm2 start ecosystem.config.js

# Scale up/down
pm2 scale anonchat-server 8

# Zero-downtime reload
pm2 reload anonchat-server

# Monitor
pm2 monit
```

### 2.2 Worker Threads for CPU-Intensive Operations

The main event loop must remain free for I/O. Offload heavy work:

```typescript
// server/src/lib/worker-pool.ts
import { Worker } from 'worker_threads';
import os from 'os';

interface WorkerTask {
  type: string;
  data: unknown;
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
}

class WorkerPool {
  private workers: Worker[] = [];
  private taskQueue: WorkerTask[] = [];
  private freeWorkers: Worker[] = [];

  constructor(workerScript: string, poolSize?: number) {
    const size = poolSize || Math.max(2, Math.floor(os.cpus().length / 2));

    for (let i = 0; i < size; i++) {
      const worker = new Worker(workerScript);
      worker.on('message', (result) => {
        this.freeWorkers.push(worker);
        this.processQueue();
        // Resolve is stored on the worker
        (worker as any).__resolve?.(result);
      });
      worker.on('error', (err) => {
        this.freeWorkers.push(worker);
        this.processQueue();
        (worker as any).__reject?.(err);
      });
      this.freeWorkers.push(worker);
      this.workers.push(worker);
    }
  }

  execute(type: string, data: unknown): Promise<unknown> {
    return new Promise((resolve, reject) => {
      this.taskQueue.push({ type, data, resolve, reject });
      this.processQueue();
    });
  }

  private processQueue(): void {
    if (this.taskQueue.length === 0 || this.freeWorkers.length === 0) return;

    const worker = this.freeWorkers.pop()!;
    const task = this.taskQueue.shift()!;

    (worker as any).__resolve = task.resolve;
    (worker as any).__reject = task.reject;

    worker.postMessage({ type: task.type, data: task.data });
  }

  async shutdown(): Promise<void> {
    await Promise.all(this.workers.map((w) => w.terminate()));
  }
}

// Worker for content processing (profanity filter, mention parsing, etc.)
export const contentWorkerPool = new WorkerPool(
  new URL('./workers/content-worker.js', import.meta.url).pathname,
);
```

**Worker implementation:**

```typescript
// server/src/lib/workers/content-worker.ts
import { parentPort } from 'worker_threads';

parentPort?.on('message', (msg: { type: string; data: any }) => {
  switch (msg.type) {
    case 'parse-mentions': {
      // CPU-intensive regex parsing
      const mentions = parseMentions(msg.data.content);
      parentPort?.postMessage({ mentions });
      break;
    }
    case 'filter-content': {
      // Profanity filtering
      const filtered = filterContent(msg.data.content);
      parentPort?.postMessage({ filtered });
      break;
    }
  }
});

function parseMentions(content: string): string[] {
  const regex = /@(\w+)/g;
  const mentions: string[] = [];
  let match;
  while ((match = regex.exec(content)) !== null) {
    mentions.push(match[1]);
  }
  return mentions;
}

function filterContent(content: string): string {
  // Heavy content filtering logic here
  return content;
}
```

### 2.3 Event Loop Monitoring and Protection

Detect when the event loop is being blocked:

```typescript
// server/src/lib/event-loop-monitor.ts
import { monitorEventLoopDelay } from 'perf_hooks';

const histogram = monitorEventLoopDelay({ resolution: 20 });
histogram.enable();

// Check every 5 seconds
setInterval(() => {
  const p99 = histogram.percentile(99) / 1e6; // Convert ns to ms
  const mean = histogram.mean / 1e6;

  if (p99 > 100) {
    console.warn(`Event loop P99 lag: ${p99.toFixed(1)}ms (mean: ${mean.toFixed(1)}ms)`);
  }

  if (p99 > 500) {
    console.error(`CRITICAL: Event loop blocked for ${p99.toFixed(1)}ms`);
    // Optionally: stop accepting new connections temporarily
  }

  histogram.reset();
}, 5000).unref();

// Expose for health checks
export function getEventLoopHealth(): { p99Ms: number; meanMs: number } {
  return {
    p99Ms: histogram.percentile(99) / 1e6,
    meanMs: histogram.mean / 1e6,
  };
}
```

**Health check endpoint using the monitor:**

```typescript
// server/src/routes/health.routes.ts
import { Router } from 'express';
import { getEventLoopHealth } from '../lib/event-loop-monitor';

const router = Router();

router.get('/health', (req, res) => {
  const el = getEventLoopHealth();
  const healthy = el.p99Ms < 200;

  res.status(healthy ? 200 : 503).json({
    status: healthy ? 'ok' : 'degraded',
    eventLoop: {
      p99Ms: Math.round(el.p99Ms),
      meanMs: Math.round(el.meanMs),
    },
    uptime: process.uptime(),
    memory: process.memoryUsage(),
  });
});

export default router;
```

---

## 3. Socket.IO at Scale

### 3.1 Redis Adapter Configuration

The codebase already uses `@socket.io/redis-adapter` in `server/src/socket/index.ts`. For scaling, the configuration needs tuning:

```typescript
// server/src/socket/index.ts - Scaled adapter configuration
import { createAdapter } from '@socket.io/redis-adapter';
import { createShardedAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';

function setupAdapter(io: SocketIOServer): void {
  const scaleMode = process.env.SCALE_MODE || 'home';
  const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';

  if (scaleMode === 'home') {
    // Home mode: no Redis adapter needed, single process
    console.log('Scale mode: home - using in-process adapter');
    return;
  }

  if (scaleMode === 'production' && process.env.REDIS_CLUSTER_NODES) {
    // Production: Sharded adapter for Redis Cluster
    const nodes = process.env.REDIS_CLUSTER_NODES.split(',').map((node) => {
      const [host, port] = node.split(':');
      return { host, port: parseInt(port, 10) };
    });

    const pubClient = new Redis.Cluster(nodes, {
      redisOptions: {
        password: process.env.REDIS_PASSWORD,
        tls: process.env.REDIS_TLS === 'true' ? {} : undefined,
      },
      scaleReads: 'slave',
    });
    const subClient = pubClient.duplicate();

    io.adapter(createShardedAdapter(pubClient, subClient));
    console.log('Scale mode: production - Redis Cluster sharded adapter');
  } else {
    // Community/medium: Single Redis adapter
    const pubClient = new Redis(redisUrl);
    const subClient = pubClient.duplicate();

    Promise.all([
      new Promise<void>((resolve) => pubClient.on('connect', resolve)),
      new Promise<void>((resolve) => subClient.on('connect', resolve)),
    ]).then(() => {
      io.adapter(createAdapter(pubClient, subClient));
      console.log(`Scale mode: ${scaleMode} - Redis adapter connected`);
    });
  }
}
```

### 3.2 Room Sharding Strategy (Consistent Hashing)

At large scale, a single Redis pub/sub channel for all rooms becomes a bottleneck. Shard rooms across multiple Redis nodes using consistent hashing:

```typescript
// server/src/lib/room-shard.ts
import { createHash } from 'crypto';

const NUM_SHARDS = parseInt(process.env.ROOM_SHARDS || '16', 10);

/**
 * Determine which shard a room belongs to using consistent hashing.
 * This ensures the same room always maps to the same shard, even
 * as shards are added/removed.
 */
export function getRoomShard(roomId: string): number {
  const hash = createHash('md5').update(roomId).digest('hex');
  const numericHash = parseInt(hash.substring(0, 8), 16);
  return numericHash % NUM_SHARDS;
}

/**
 * Get the Redis key prefix for a room's shard.
 * Used for targeted pub/sub instead of broadcasting to all nodes.
 */
export function getRoomShardKey(roomId: string): string {
  const shard = getRoomShard(roomId);
  return `shard:${shard}:room:${roomId}`;
}
```

**Usage in chat handler:**

```typescript
// Only subscribe to shards that have rooms with active members
// on this particular server process
socket.on('room:join', async (payload) => {
  const { roomId } = payload;
  const shardKey = getRoomShardKey(roomId);

  // Join the Socket.IO room (adapter handles cross-process delivery)
  socket.join(roomId);

  // Track which shards this process needs to listen to
  activeShards.add(getRoomShard(roomId));
});
```

### 3.3 Connection Limits per Process

Each Node.js process has finite memory and file descriptors. Set hard limits:

```typescript
// server/src/socket/index.ts
const MAX_CONNECTIONS = parseInt(
  process.env.MAX_SOCKET_CONNECTIONS || '10000',
  10
);

chatNamespace.use((socket, next) => {
  const currentCount = chatNamespace.sockets.size;

  if (currentCount >= MAX_CONNECTIONS) {
    console.warn(`Connection limit reached: ${currentCount}/${MAX_CONNECTIONS}`);
    return next(new Error('SERVER_AT_CAPACITY'));
  }

  next();
});
```

**Recommended limits by tier:**

| Tier | Max Connections/Process | Processes | Total Capacity |
|------|------------------------|-----------|----------------|
| Home | 100 | 1 | 100 |
| Community | 500 | 4 | 2,000 |
| Medium | 5,000 | 16 | 80,000 |
| Large | 10,000 | 50+ | 500,000+ |

### 3.4 Graceful Reconnection Handling

When a server process restarts or scales down, clients need to reconnect smoothly:

```typescript
// server/src/socket/index.ts - Enhanced graceful shutdown
function gracefulShutdown(io: SocketIOServer): void {
  // Step 1: Stop accepting new connections
  io.close();

  // Step 2: Notify connected clients to reconnect to another server
  const chatNamespace = io.of('/chat');
  chatNamespace.emit('server:draining', {
    message: 'Server is shutting down. Reconnecting...',
    reconnectDelay: 1000, // Client should wait 1s then reconnect
  });

  // Step 3: Wait for existing messages to flush (2s grace period)
  setTimeout(() => {
    chatNamespace.disconnectSockets(true);
    console.log('All sockets disconnected gracefully');
  }, 2000);
}
```

**Client-side reconnection (in shared package):**

```typescript
// packages/shared/src/socket.ts
socket.on('server:draining', (data) => {
  console.log('Server draining, will reconnect...');
  // Socket.IO client auto-reconnects; just ensure exponential backoff
});

// Configure reconnection strategy
const socket = io(`${API_URL}/chat`, {
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,        // Start at 1 second
  reconnectionDelayMax: 30000,    // Max 30 seconds
  randomizationFactor: 0.5,      // Jitter to avoid thundering herd
});
```

---

## 4. Message Pipeline

### 4.1 Redis Streams for Message Queuing

Instead of writing every message directly to PostgreSQL (blocking the Socket.IO event handler), queue messages in Redis Streams and batch-write them:

```typescript
// server/src/lib/message-queue.ts
import Redis from 'ioredis';

const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

const STREAM_KEY = 'messages:pending';
const CONSUMER_GROUP = 'message-writers';

/**
 * Enqueue a message for async database write.
 * The message is immediately broadcast via Socket.IO but written to
 * the database asynchronously through Redis Streams.
 */
export async function enqueueMessage(message: {
  id: string;
  roomId: string;
  userId: string;
  senderNickname: string;
  type: string;
  content: string;
  metadata?: string;
  replyToId?: string;
}): Promise<void> {
  await redis.xadd(
    STREAM_KEY,
    '*', // Auto-generate stream ID
    'id', message.id,
    'roomId', message.roomId,
    'userId', message.userId,
    'senderNickname', message.senderNickname,
    'type', message.type,
    'content', message.content,
    'metadata', message.metadata || '',
    'replyToId', message.replyToId || '',
  );
}

/**
 * Initialize the consumer group (run once on startup).
 */
export async function initMessageStream(): Promise<void> {
  try {
    await redis.xgroup('CREATE', STREAM_KEY, CONSUMER_GROUP, '0', 'MKSTREAM');
    console.log('Message stream consumer group created');
  } catch (err: any) {
    // Group already exists - this is fine
    if (!err.message.includes('BUSYGROUP')) {
      throw err;
    }
  }
}
```

### 4.2 Batch Database Writes

Collect messages from the stream and write them to PostgreSQL in batches:

```typescript
// server/src/lib/message-writer.ts
import Redis from 'ioredis';
import prisma from './prisma';

const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

const STREAM_KEY = 'messages:pending';
const CONSUMER_GROUP = 'message-writers';
const CONSUMER_NAME = `writer-${process.pid}`;
const BATCH_SIZE = parseInt(process.env.MESSAGE_BATCH_SIZE || '50', 10);
const FLUSH_INTERVAL_MS = parseInt(process.env.MESSAGE_FLUSH_INTERVAL || '100', 10);

interface PendingMessage {
  streamId: string;
  id: string;
  roomId: string;
  userId: string;
  senderNickname: string;
  type: string;
  content: string;
  metadata?: string;
  replyToId?: string;
}

let buffer: PendingMessage[] = [];
let flushTimer: NodeJS.Timeout | null = null;

/**
 * Read messages from the Redis Stream and buffer them for batch insert.
 */
export async function startMessageWriter(): Promise<void> {
  console.log(`Message writer started: ${CONSUMER_NAME}`);

  // Process loop
  while (true) {
    try {
      const results = await redis.xreadgroup(
        'GROUP', CONSUMER_GROUP, CONSUMER_NAME,
        'COUNT', String(BATCH_SIZE),
        'BLOCK', '1000', // Block for up to 1 second
        'STREAMS', STREAM_KEY, '>',
      );

      if (!results) continue;

      for (const [, messages] of results as any[]) {
        for (const [streamId, fields] of messages) {
          const msg = parseStreamMessage(streamId, fields);
          buffer.push(msg);
        }
      }

      // Flush if buffer is full
      if (buffer.length >= BATCH_SIZE) {
        await flushBuffer();
      } else if (buffer.length > 0 && !flushTimer) {
        // Flush after interval if buffer is not empty
        flushTimer = setTimeout(() => flushBuffer(), FLUSH_INTERVAL_MS);
      }
    } catch (err) {
      console.error('Message writer error:', err);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
}

async function flushBuffer(): Promise<void> {
  if (buffer.length === 0) return;

  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }

  const batch = buffer.splice(0, buffer.length);
  const streamIds = batch.map((m) => m.streamId);

  try {
    // Batch insert using Prisma createMany
    await prisma.message.createMany({
      data: batch.map((msg) => ({
        id: msg.id,
        roomId: msg.roomId,
        userId: msg.userId,
        senderNickname: msg.senderNickname,
        type: msg.type,
        content: msg.content,
        metadata: msg.metadata ? JSON.parse(msg.metadata) : undefined,
        replyToId: msg.replyToId || undefined,
      })),
      skipDuplicates: true, // Handle deduplication
    });

    // Acknowledge processed messages
    await redis.xack(STREAM_KEY, CONSUMER_GROUP, ...streamIds);

    console.log(`Flushed ${batch.length} messages to database`);
  } catch (err) {
    console.error(`Failed to flush ${batch.length} messages:`, err);
    // Messages remain in the stream (not acknowledged)
    // They will be picked up again by XREADGROUP
  }
}

function parseStreamMessage(streamId: string, fields: string[]): PendingMessage {
  const obj: Record<string, string> = {};
  for (let i = 0; i < fields.length; i += 2) {
    obj[fields[i]] = fields[i + 1];
  }
  return {
    streamId,
    id: obj.id,
    roomId: obj.roomId,
    userId: obj.userId,
    senderNickname: obj.senderNickname,
    type: obj.type,
    content: obj.content,
    metadata: obj.metadata || undefined,
    replyToId: obj.replyToId || undefined,
  };
}
```

**Modified chat handler to use the queue:**

```typescript
// server/src/socket/chat.handler.ts (production mode)
import { enqueueMessage } from '../lib/message-queue';
import { v4 as uuidv4 } from 'uuid';

socket.on('chat:message', async (payload, ack) => {
  const scaleMode = process.env.SCALE_MODE || 'home';

  if (scaleMode === 'production') {
    // Generate ID upfront so we can broadcast immediately
    const messageId = uuidv4();
    const createdAt = new Date().toISOString();

    // Enqueue for async database write
    await enqueueMessage({
      id: messageId,
      roomId: payload.roomId,
      userId,
      senderNickname: member.nickname,
      type: payload.type,
      content: payload.content,
      metadata: payload.metadata ? JSON.stringify(payload.metadata) : undefined,
      replyToId: payload.replyToId,
    });

    // Broadcast immediately (before DB write completes)
    namespace.to(payload.roomId).emit('chat:message:new', {
      id: messageId,
      roomId: payload.roomId,
      userId,
      senderNickname: member.nickname,
      type: payload.type,
      content: payload.content,
      createdAt,
      // ...
    });

    if (typeof ack === 'function') ack({ id: messageId, createdAt });
  } else {
    // Home/community: Direct database write (current behavior)
    const message = await messageService.createMessage(roomId, userId, { /* ... */ });
    namespace.to(roomId).emit('chat:message:new', broadcastMessage);
  }
});
```

### 4.3 Message Deduplication

Network issues can cause duplicate messages. Handle deduplication at multiple levels:

```typescript
// server/src/lib/dedup.ts
import redis from './redis';

const DEDUP_TTL = 60; // 60 seconds window
const DEDUP_PREFIX = 'dedup:msg:';

/**
 * Check if a message ID has already been processed.
 * Uses Redis SET NX with TTL for atomic check-and-set.
 */
export async function isDuplicate(messageId: string): Promise<boolean> {
  const key = `${DEDUP_PREFIX}${messageId}`;
  // SET NX returns 'OK' if key was set (not a duplicate), null if key exists (duplicate)
  const result = await redis.set(key, '1', 'EX', DEDUP_TTL, 'NX');
  return result === null; // null means key already existed
}
```

**In the chat handler:**

```typescript
socket.on('chat:message', async (payload, ack) => {
  // Client sends a clientMessageId for deduplication
  if (payload.clientMessageId) {
    const duplicate = await isDuplicate(payload.clientMessageId);
    if (duplicate) {
      console.log(`Duplicate message detected: ${payload.clientMessageId}`);
      if (typeof ack === 'function') ack({ error: 'DUPLICATE' });
      return;
    }
  }

  // ... proceed with message creation
});
```

### 4.4 Offline Message Queue

When a user is offline, messages are stored normally in the database. On reconnect, the client fetches missed messages:

```typescript
// Client reconnection flow (packages/shared/src/stores/chat.ts)
socket.on('connect', async () => {
  // Get the timestamp of the last message we received
  const lastMessageTime = getLastMessageTimestamp();

  if (lastMessageTime) {
    // Fetch messages since we were last online
    const response = await api.get('/messages/since', {
      params: { since: lastMessageTime, roomIds: getJoinedRoomIds() },
    });

    // Apply missed messages to local state
    for (const message of response.data.messages) {
      addMessageToStore(message);
    }
  }
});
```

**Server endpoint for missed messages:**

```typescript
// server/src/routes/message.routes.ts
router.get('/messages/since', authenticate, async (req, res) => {
  const { since, roomIds } = req.query;
  const userId = req.userId;

  // Verify user is a member of all requested rooms
  const memberships = await prisma.roomMember.findMany({
    where: {
      userId,
      roomId: { in: (roomIds as string).split(',') },
      isBanned: false,
    },
    select: { roomId: true },
  });

  const allowedRoomIds = memberships.map((m) => m.roomId);

  const messages = await prisma.message.findMany({
    where: {
      roomId: { in: allowedRoomIds },
      createdAt: { gt: new Date(since as string) },
      deletedAt: null,
    },
    orderBy: { createdAt: 'asc' },
    take: 500, // Cap at 500 messages to prevent overload
  });

  res.json({ data: { messages } });
});
```

---

## 5. Database at Scale

### 5.1 PostgreSQL Tuning

Adjust `postgresql.conf` based on available hardware:

```ini
# postgresql.conf - Tuned for 16GB RAM, 8 cores, SSD

# === Memory ===
shared_buffers = 4GB              # 25% of RAM
effective_cache_size = 12GB       # 75% of RAM
work_mem = 64MB                   # Per-sort/hash operation
maintenance_work_mem = 1GB        # For VACUUM, CREATE INDEX
wal_buffers = 64MB                # WAL write buffer

# === Connections ===
max_connections = 200             # Use PgBouncer in front
superuser_reserved_connections = 3

# === Write-Ahead Log (WAL) ===
wal_level = replica               # Required for replication
max_wal_senders = 5               # For read replicas
wal_keep_size = 1GB               # Keep WAL segments for replicas
synchronous_commit = off          # Async commit for speed (slight data loss risk)
commit_delay = 100                # Batch commits within 100us

# === Query Planning ===
random_page_cost = 1.1            # SSD: almost same as sequential
effective_io_concurrency = 200    # SSD: high concurrency
default_statistics_target = 100

# === Parallel Queries ===
max_parallel_workers_per_gather = 4
max_parallel_workers = 8
max_parallel_maintenance_workers = 4

# === Autovacuum ===
autovacuum_max_workers = 4
autovacuum_naptime = 30s          # More frequent for message table
autovacuum_vacuum_scale_factor = 0.05   # Vacuum at 5% dead rows
autovacuum_analyze_scale_factor = 0.02  # Analyze at 2% changes

# === Logging ===
log_min_duration_statement = 200  # Log queries taking > 200ms
log_checkpoints = on
log_lock_waits = on
log_temp_files = 0
```

### 5.2 Connection Pooling with PgBouncer

```ini
; /etc/pgbouncer/pgbouncer.ini

[databases]
anonchat = host=localhost port=5432 dbname=anonchat

[pgbouncer]
listen_addr = 0.0.0.0
listen_port = 6432
auth_type = md5
auth_file = /etc/pgbouncer/userlist.txt

; Transaction pooling - releases connections after each transaction
pool_mode = transaction

; Pool sizes
default_pool_size = 20         ; Connections per database/user pair
max_client_conn = 2000         ; Max client connections to PgBouncer
min_pool_size = 5
reserve_pool_size = 5
reserve_pool_timeout = 3

; Timeouts
server_idle_timeout = 300
query_timeout = 30
client_idle_timeout = 0

; Performance
server_check_query = SELECT 1
server_check_delay = 10
```

**Prisma connection through PgBouncer:**

```env
# Connect through PgBouncer
DATABASE_URL=postgresql://user:pass@localhost:6432/anonchat?pgbouncer=true&connection_limit=1
```

### 5.3 Table Partitioning for Messages

The `Message` table is the fastest-growing table. Partition by creation date:

```sql
-- Create partitioned table (replacing the original)
CREATE TABLE messages_partitioned (
    id              UUID DEFAULT gen_random_uuid(),
    room_id         UUID NOT NULL,
    user_id         UUID NOT NULL,
    sender_nickname TEXT NOT NULL,
    type            TEXT NOT NULL DEFAULT 'text',
    content         TEXT NOT NULL,
    metadata        JSONB,
    reply_to_id     UUID,
    read_count      INTEGER NOT NULL DEFAULT 0,
    deleted_at      TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

-- Monthly partitions
CREATE TABLE messages_y2025m01 PARTITION OF messages_partitioned
    FOR VALUES FROM ('2025-01-01') TO ('2025-02-01');
CREATE TABLE messages_y2025m02 PARTITION OF messages_partitioned
    FOR VALUES FROM ('2025-02-01') TO ('2025-03-01');
-- ... generated automatically via pg_partman

-- Indexes on each partition (PostgreSQL applies to all partitions)
CREATE INDEX idx_messages_room_created
    ON messages_partitioned (room_id, created_at DESC);
CREATE INDEX idx_messages_user_room
    ON messages_partitioned (user_id, room_id, created_at DESC);
CREATE INDEX idx_messages_room_not_deleted
    ON messages_partitioned (room_id, created_at DESC)
    WHERE deleted_at IS NULL;
```

**Auto-create future partitions with pg_partman:**

```sql
CREATE EXTENSION IF NOT EXISTS pg_partman;

SELECT partman.create_parent(
    p_parent_table := 'public.messages_partitioned',
    p_control := 'created_at',
    p_type := 'range',
    p_interval := '1 month',
    p_premake := 3        -- Create partitions 3 months ahead
);

-- Run maintenance daily (cron job or pg_cron)
SELECT partman.run_maintenance('public.messages_partitioned');
```

### 5.4 Materialized Views for Room Statistics

Instead of running `COUNT(*)` queries on the message table for room stats:

```sql
-- Room statistics materialized view
CREATE MATERIALIZED VIEW room_stats AS
SELECT
    rm.room_id,
    COUNT(DISTINCT rm.user_id) AS member_count,
    COUNT(m.id) AS total_messages,
    MAX(m.created_at) AS last_message_at,
    COUNT(m.id) FILTER (WHERE m.created_at > NOW() - INTERVAL '24 hours') AS messages_24h
FROM room_members rm
LEFT JOIN messages m ON m.room_id = rm.room_id AND m.deleted_at IS NULL
WHERE rm.is_banned = false
GROUP BY rm.room_id;

-- Unique index for concurrent refresh
CREATE UNIQUE INDEX idx_room_stats_room_id ON room_stats (room_id);

-- Refresh periodically (every 5 minutes)
-- Use pg_cron or an application-level scheduler
SELECT cron.schedule(
    'refresh-room-stats',
    '*/5 * * * *',
    'REFRESH MATERIALIZED VIEW CONCURRENTLY room_stats'
);
```

**Usage in the room service:**

```typescript
// server/src/services/room.service.ts
export async function getRoomStats(roomId: string) {
  const stats = await prisma.$queryRaw`
    SELECT member_count, total_messages, last_message_at, messages_24h
    FROM room_stats
    WHERE room_id = ${roomId}::uuid
  `;
  return stats[0] || { member_count: 0, total_messages: 0 };
}
```

---

## 6. Configurable Scaling Options

### 6.1 Environment Variable Configuration

A single `SCALE_MODE` variable controls the scaling behavior. Additional variables fine-tune each tier:

```env
# ============================================================
# AnonChat Scaling Configuration
# ============================================================

# Scale mode: home | community | production
# - home:       Single process, in-memory adapter, no message queue
# - community:  PM2 cluster, Redis adapter, basic rate limiting
# - production: Redis Cluster, message queuing, sharding, monitoring
SCALE_MODE=home

# ============================================================
# Process Configuration
# ============================================================

# Number of PM2 cluster workers (community/production only)
# 'max' = one per CPU core, or specify a number
PM2_INSTANCES=max

# Maximum WebSocket connections per process
MAX_SOCKET_CONNECTIONS=10000

# ============================================================
# Redis Configuration
# ============================================================

# Single Redis instance (home/community)
REDIS_URL=redis://localhost:6379

# Redis Cluster nodes (production only, comma-separated)
# REDIS_CLUSTER_NODES=redis-1.internal:6379,redis-2.internal:6379,redis-3.internal:6379
# REDIS_PASSWORD=
# REDIS_TLS=false

# ============================================================
# Database Configuration
# ============================================================

# Primary database (all writes)
DATABASE_URL=postgresql://user:pass@localhost:5432/anonchat

# Read replica (community/production - falls back to DATABASE_URL)
# DATABASE_READ_REPLICA_URL=postgresql://user:pass@replica.internal:5432/anonchat

# PgBouncer (community/production)
# Append ?pgbouncer=true&connection_limit=1 when using PgBouncer
# DATABASE_URL=postgresql://user:pass@pgbouncer.internal:6432/anonchat?pgbouncer=true&connection_limit=1

# ============================================================
# Message Pipeline (production only)
# ============================================================

# Enable async message writing via Redis Streams
MESSAGE_QUEUE_ENABLED=false

# Batch size for database writes
MESSAGE_BATCH_SIZE=50

# Flush interval in ms (write to DB at least this often)
MESSAGE_FLUSH_INTERVAL=100

# ============================================================
# Room Sharding (production only)
# ============================================================

# Number of virtual shards for room distribution
ROOM_SHARDS=16

# ============================================================
# Socket.IO Tuning
# ============================================================

# Heartbeat configuration (adjust for high-latency regions)
SOCKET_PING_TIMEOUT=30000
SOCKET_PING_INTERVAL=15000

# Enable binary protocol (msgpack)
SOCKET_BINARY_PROTOCOL=false

# ============================================================
# Monitoring (community/production)
# ============================================================

# Expose Prometheus metrics on /metrics endpoint
METRICS_ENABLED=false

# Event loop monitoring threshold (ms) for warnings
EVENT_LOOP_WARN_THRESHOLD=100
```

### 6.2 Scale Mode Implementation

The server reads `SCALE_MODE` at startup and configures itself accordingly:

```typescript
// server/src/lib/scale-config.ts

export type ScaleMode = 'home' | 'community' | 'production';

export interface ScaleConfig {
  mode: ScaleMode;
  useRedisAdapter: boolean;
  useMessageQueue: boolean;
  useReadReplica: boolean;
  useBinaryProtocol: boolean;
  useMetrics: boolean;
  maxConnections: number;
  roomShards: number;
}

export function getScaleConfig(): ScaleConfig {
  const mode = (process.env.SCALE_MODE || 'home') as ScaleMode;

  switch (mode) {
    case 'home':
      return {
        mode,
        useRedisAdapter: false,
        useMessageQueue: false,
        useReadReplica: false,
        useBinaryProtocol: false,
        useMetrics: false,
        maxConnections: 100,
        roomShards: 1,
      };

    case 'community':
      return {
        mode,
        useRedisAdapter: true,
        useMessageQueue: false,
        useReadReplica: !!process.env.DATABASE_READ_REPLICA_URL,
        useBinaryProtocol: process.env.SOCKET_BINARY_PROTOCOL === 'true',
        useMetrics: process.env.METRICS_ENABLED === 'true',
        maxConnections: parseInt(process.env.MAX_SOCKET_CONNECTIONS || '2000', 10),
        roomShards: 1,
      };

    case 'production':
      return {
        mode,
        useRedisAdapter: true,
        useMessageQueue: process.env.MESSAGE_QUEUE_ENABLED === 'true',
        useReadReplica: !!process.env.DATABASE_READ_REPLICA_URL,
        useBinaryProtocol: process.env.SOCKET_BINARY_PROTOCOL !== 'false', // default on
        useMetrics: true,
        maxConnections: parseInt(process.env.MAX_SOCKET_CONNECTIONS || '10000', 10),
        roomShards: parseInt(process.env.ROOM_SHARDS || '16', 10),
      };

    default:
      console.warn(`Unknown SCALE_MODE "${mode}", defaulting to "home"`);
      return getScaleConfig(); // Recursion with fallback won't happen
  }
}
```

**Usage throughout the codebase:**

```typescript
// server/src/socket/index.ts
import { getScaleConfig } from '../lib/scale-config';

export function createSocketServer(httpServer: HttpServer): SocketIOServer {
  const config = getScaleConfig();

  const io = new SocketIOServer(httpServer, {
    parser: config.useBinaryProtocol ? msgpackParser : undefined,
    // ... existing config
  });

  if (config.useRedisAdapter) {
    // Setup Redis adapter (existing code)
  } else {
    console.log('Running without Redis adapter (home mode)');
  }

  // ... rest of setup
}
```

```typescript
// server/src/index.ts
import { getScaleConfig } from '../lib/scale-config';
import { initMessageStream, startMessageWriter } from '../lib/message-queue';

const config = getScaleConfig();

// Start message writer if message queue is enabled
if (config.useMessageQueue) {
  initMessageStream().then(() => {
    startMessageWriter();
    console.log('Message queue writer started');
  });
}

console.log(`AnonChat starting in ${config.mode} mode`);
```

---

## 7. Docker Compose Examples

### 7.1 Home Server

The simplest setup. One container for the server, one each for PostgreSQL and Redis:

```yaml
# docker-compose.home.yml
version: '3.8'

services:
  server:
    build:
      context: .
      dockerfile: server/Dockerfile
    ports:
      - "4000:4000"
    environment:
      NODE_ENV: production
      PORT: 4000
      SCALE_MODE: home
      DATABASE_URL: postgresql://anonchat:secret@postgres:5432/anonchat
      REDIS_URL: redis://redis:6379
      JWT_SECRET: ${JWT_SECRET:-change-me-in-production}
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy
    restart: unless-stopped

  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: anonchat
      POSTGRES_PASSWORD: secret
      POSTGRES_DB: anonchat
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U anonchat"]
      interval: 10s
      timeout: 5s
      retries: 5
    restart: unless-stopped

  redis:
    image: redis:7-alpine
    volumes:
      - redis_data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5
    restart: unless-stopped

volumes:
  postgres_data:
  redis_data:
```

### 7.2 Small Community

Adds Nginx for load balancing, PM2 for clustering, and PgBouncer:

```yaml
# docker-compose.community.yml
version: '3.8'

services:
  nginx:
    image: nginx:alpine
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx/community.conf:/etc/nginx/conf.d/default.conf
      - ./nginx/certs:/etc/nginx/certs
    depends_on:
      - server
    restart: unless-stopped

  server:
    build:
      context: .
      dockerfile: server/Dockerfile
    deploy:
      replicas: 1  # Single container, PM2 handles clustering inside
    environment:
      NODE_ENV: production
      PORT: 4000
      SCALE_MODE: community
      PM2_INSTANCES: 4
      DATABASE_URL: postgresql://anonchat:secret@pgbouncer:6432/anonchat?pgbouncer=true&connection_limit=1
      REDIS_URL: redis://redis:6379
      MAX_SOCKET_CONNECTIONS: 2000
      JWT_SECRET: ${JWT_SECRET}
    depends_on:
      pgbouncer:
        condition: service_started
      redis:
        condition: service_healthy
    restart: unless-stopped

  pgbouncer:
    image: edoburu/pgbouncer
    environment:
      DATABASE_URL: postgresql://anonchat:secret@postgres:5432/anonchat
      POOL_MODE: transaction
      DEFAULT_POOL_SIZE: 20
      MAX_CLIENT_CONN: 500
    depends_on:
      postgres:
        condition: service_healthy
    restart: unless-stopped

  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: anonchat
      POSTGRES_PASSWORD: secret
      POSTGRES_DB: anonchat
    volumes:
      - postgres_data:/var/lib/postgresql/data
      - ./postgres/community.conf:/etc/postgresql/conf.d/tuning.conf
    command: >
      postgres
        -c shared_buffers=1GB
        -c effective_cache_size=3GB
        -c work_mem=32MB
        -c max_connections=200
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U anonchat"]
      interval: 10s
      timeout: 5s
      retries: 5
    restart: unless-stopped

  redis:
    image: redis:7-alpine
    command: >
      redis-server
        --maxmemory 512mb
        --maxmemory-policy allkeys-lru
        --appendonly yes
    volumes:
      - redis_data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5
    restart: unless-stopped

volumes:
  postgres_data:
  redis_data:
```

**Nginx configuration for community tier:**

```nginx
# nginx/community.conf
upstream anonchat {
    ip_hash;  # Sticky sessions for Socket.IO
    server server:4000;
}

server {
    listen 80;
    server_name _;

    # Redirect to HTTPS (uncomment if using SSL)
    # return 301 https://$host$request_uri;

    location /socket.io/ {
        proxy_pass http://anonchat;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
        proxy_send_timeout 60s;
    }

    location / {
        proxy_pass http://anonchat;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

### 7.3 Medium Scale

Multiple server replicas behind Nginx, read replica, monitoring:

```yaml
# docker-compose.medium.yml
version: '3.8'

services:
  nginx:
    image: nginx:alpine
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx/medium.conf:/etc/nginx/conf.d/default.conf
      - ./nginx/certs:/etc/nginx/certs
    depends_on:
      - server-1
      - server-2
      - server-3
    restart: unless-stopped

  server-1:
    build:
      context: .
      dockerfile: server/Dockerfile
    environment:
      NODE_ENV: production
      PORT: 4000
      SCALE_MODE: community
      PM2_INSTANCES: 4
      DATABASE_URL: postgresql://anonchat:secret@pgbouncer:6432/anonchat?pgbouncer=true&connection_limit=1
      DATABASE_READ_REPLICA_URL: postgresql://anonchat:secret@pgbouncer-replica:6432/anonchat?pgbouncer=true&connection_limit=1
      REDIS_URL: redis://redis:6379
      MAX_SOCKET_CONNECTIONS: 5000
      METRICS_ENABLED: "true"
      JWT_SECRET: ${JWT_SECRET}
    depends_on:
      - pgbouncer
      - redis
    restart: unless-stopped

  server-2:
    build:
      context: .
      dockerfile: server/Dockerfile
    environment:
      NODE_ENV: production
      PORT: 4000
      SCALE_MODE: community
      PM2_INSTANCES: 4
      DATABASE_URL: postgresql://anonchat:secret@pgbouncer:6432/anonchat?pgbouncer=true&connection_limit=1
      DATABASE_READ_REPLICA_URL: postgresql://anonchat:secret@pgbouncer-replica:6432/anonchat?pgbouncer=true&connection_limit=1
      REDIS_URL: redis://redis:6379
      MAX_SOCKET_CONNECTIONS: 5000
      METRICS_ENABLED: "true"
      JWT_SECRET: ${JWT_SECRET}
    depends_on:
      - pgbouncer
      - redis
    restart: unless-stopped

  server-3:
    build:
      context: .
      dockerfile: server/Dockerfile
    environment:
      NODE_ENV: production
      PORT: 4000
      SCALE_MODE: community
      PM2_INSTANCES: 4
      DATABASE_URL: postgresql://anonchat:secret@pgbouncer:6432/anonchat?pgbouncer=true&connection_limit=1
      DATABASE_READ_REPLICA_URL: postgresql://anonchat:secret@pgbouncer-replica:6432/anonchat?pgbouncer=true&connection_limit=1
      REDIS_URL: redis://redis:6379
      MAX_SOCKET_CONNECTIONS: 5000
      METRICS_ENABLED: "true"
      JWT_SECRET: ${JWT_SECRET}
    depends_on:
      - pgbouncer
      - redis
    restart: unless-stopped

  pgbouncer:
    image: edoburu/pgbouncer
    environment:
      DATABASE_URL: postgresql://anonchat:secret@postgres-primary:5432/anonchat
      POOL_MODE: transaction
      DEFAULT_POOL_SIZE: 30
      MAX_CLIENT_CONN: 2000
    depends_on:
      - postgres-primary
    restart: unless-stopped

  pgbouncer-replica:
    image: edoburu/pgbouncer
    environment:
      DATABASE_URL: postgresql://anonchat:secret@postgres-replica:5432/anonchat
      POOL_MODE: transaction
      DEFAULT_POOL_SIZE: 30
      MAX_CLIENT_CONN: 2000
    depends_on:
      - postgres-replica
    restart: unless-stopped

  postgres-primary:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: anonchat
      POSTGRES_PASSWORD: secret
      POSTGRES_DB: anonchat
    volumes:
      - postgres_primary_data:/var/lib/postgresql/data
    command: >
      postgres
        -c shared_buffers=2GB
        -c effective_cache_size=6GB
        -c work_mem=64MB
        -c max_connections=200
        -c wal_level=replica
        -c max_wal_senders=5
        -c wal_keep_size=1GB
        -c synchronous_commit=off
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U anonchat"]
      interval: 10s
      timeout: 5s
      retries: 5
    restart: unless-stopped

  postgres-replica:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: anonchat
      POSTGRES_PASSWORD: secret
      POSTGRES_DB: anonchat
    volumes:
      - postgres_replica_data:/var/lib/postgresql/data
    command: >
      postgres
        -c shared_buffers=2GB
        -c effective_cache_size=6GB
        -c hot_standby=on
        -c max_connections=200
    depends_on:
      - postgres-primary
    restart: unless-stopped

  redis:
    image: redis:7-alpine
    command: >
      redis-server
        --maxmemory 1gb
        --maxmemory-policy allkeys-lru
        --appendonly yes
        --tcp-backlog 511
    volumes:
      - redis_data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5
    restart: unless-stopped

  # Monitoring stack
  prometheus:
    image: prom/prometheus
    ports:
      - "9090:9090"
    volumes:
      - ./monitoring/prometheus.yml:/etc/prometheus/prometheus.yml
      - prometheus_data:/prometheus
    restart: unless-stopped

  grafana:
    image: grafana/grafana
    ports:
      - "3000:3000"
    environment:
      GF_SECURITY_ADMIN_PASSWORD: ${GRAFANA_PASSWORD:-admin}
    volumes:
      - grafana_data:/var/lib/grafana
    depends_on:
      - prometheus
    restart: unless-stopped

volumes:
  postgres_primary_data:
  postgres_replica_data:
  redis_data:
  prometheus_data:
  grafana_data:
```

### 7.4 Large Scale (Kubernetes)

At this scale, switch from Docker Compose to Kubernetes. Here is a reference deployment:

```yaml
# k8s/deployment.yml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: anonchat-server
  labels:
    app: anonchat
spec:
  replicas: 10
  selector:
    matchLabels:
      app: anonchat
  template:
    metadata:
      labels:
        app: anonchat
      annotations:
        prometheus.io/scrape: "true"
        prometheus.io/port: "4000"
        prometheus.io/path: "/metrics"
    spec:
      containers:
        - name: anonchat
          image: anonchat/server:latest
          ports:
            - containerPort: 4000
          env:
            - name: NODE_ENV
              value: production
            - name: PORT
              value: "4000"
            - name: SCALE_MODE
              value: production
            - name: REDIS_CLUSTER_NODES
              value: "redis-cluster-0.redis-cluster:6379,redis-cluster-1.redis-cluster:6379,redis-cluster-2.redis-cluster:6379"
            - name: DATABASE_URL
              valueFrom:
                secretKeyRef:
                  name: anonchat-secrets
                  key: database-url
            - name: JWT_SECRET
              valueFrom:
                secretKeyRef:
                  name: anonchat-secrets
                  key: jwt-secret
            - name: MESSAGE_QUEUE_ENABLED
              value: "true"
            - name: SOCKET_BINARY_PROTOCOL
              value: "true"
            - name: ROOM_SHARDS
              value: "32"
            - name: MAX_SOCKET_CONNECTIONS
              value: "10000"
          resources:
            requests:
              memory: "512Mi"
              cpu: "500m"
            limits:
              memory: "1Gi"
              cpu: "1000m"
          livenessProbe:
            httpGet:
              path: /health
              port: 4000
            initialDelaySeconds: 10
            periodSeconds: 15
          readinessProbe:
            httpGet:
              path: /health
              port: 4000
            initialDelaySeconds: 5
            periodSeconds: 5
---
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: anonchat-hpa
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: anonchat-server
  minReplicas: 5
  maxReplicas: 50
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 60
    - type: Pods
      pods:
        metric:
          name: anonchat_active_connections
        target:
          type: AverageValue
          averageValue: "5000"  # Scale when avg connections per pod > 5000
---
apiVersion: v1
kind: Service
metadata:
  name: anonchat
  annotations:
    service.beta.kubernetes.io/aws-load-balancer-type: nlb
    service.beta.kubernetes.io/aws-load-balancer-backend-protocol: tcp
spec:
  type: LoadBalancer
  sessionAffinity: ClientIP  # Sticky sessions for WebSocket
  sessionAffinityConfig:
    clientIP:
      timeoutSeconds: 86400
  ports:
    - port: 80
      targetPort: 4000
      protocol: TCP
  selector:
    app: anonchat
---
# Message writer deployment (separate from Socket.IO servers)
apiVersion: apps/v1
kind: Deployment
metadata:
  name: anonchat-message-writer
spec:
  replicas: 3
  selector:
    matchLabels:
      app: anonchat-writer
  template:
    metadata:
      labels:
        app: anonchat-writer
    spec:
      containers:
        - name: writer
          image: anonchat/server:latest
          command: ["node", "dist/message-writer-entrypoint.js"]
          env:
            - name: SCALE_MODE
              value: production
            - name: DATABASE_URL
              valueFrom:
                secretKeyRef:
                  name: anonchat-secrets
                  key: database-url
            - name: REDIS_URL
              value: "redis://redis:6379"
            - name: MESSAGE_BATCH_SIZE
              value: "100"
            - name: MESSAGE_FLUSH_INTERVAL
              value: "100"
          resources:
            requests:
              memory: "256Mi"
              cpu: "250m"
            limits:
              memory: "512Mi"
              cpu: "500m"
```

---

## Quick Reference: Scaling Checklist

### Moving from Home to Community

- [ ] Set `SCALE_MODE=community`
- [ ] Install PM2: `npm install -g pm2`
- [ ] Create `ecosystem.config.js` with `instances: 4`
- [ ] Ensure Redis is running (required for Socket.IO adapter)
- [ ] Add Nginx in front with `ip_hash` for sticky sessions
- [ ] Set `MAX_SOCKET_CONNECTIONS=2000`

### Moving from Community to Medium

- [ ] Add PgBouncer between server and PostgreSQL
- [ ] Set up PostgreSQL read replica
- [ ] Configure `DATABASE_READ_REPLICA_URL`
- [ ] Deploy 2-3 server instances behind load balancer
- [ ] Enable monitoring: `METRICS_ENABLED=true`
- [ ] Set up Prometheus + Grafana

### Moving from Medium to Large

- [ ] Set `SCALE_MODE=production`
- [ ] Migrate to Kubernetes
- [ ] Deploy Redis Cluster (minimum 6 nodes)
- [ ] Enable message queue: `MESSAGE_QUEUE_ENABLED=true`
- [ ] Deploy dedicated message writer pods
- [ ] Configure HPA for auto-scaling
- [ ] Enable binary protocol: `SOCKET_BINARY_PROTOCOL=true`
- [ ] Set up table partitioning for messages
- [ ] Configure room sharding: `ROOM_SHARDS=32`

---

## 8. Cost Estimation by Tier

> **Baseline**: AWS ap-northeast-2 (Seoul) region, On-Demand pricing, as of March 2026.
> Seoul region prices are approximately 10-15% higher than us-east-1.
> All amounts in USD. KRW conversions use ₩1,350/USD.

### 8.1 Tier Comparison Summary

| Tier | CCU | Monthly Cost (On-Demand) | Monthly Cost (1yr Reserved) |
|------|-----|-------------------------:|----------------------------:|
| **Home** | 1-100 | $0 (self-hosted) | — |
| **Community** | 100-1,000 | $150-400 | $100-280 |
| **Medium** | 1,000-10,000 | $800-2,500 | $560-1,750 |
| **Large** | 10,000-50,000 | $2,700-5,900 | $1,700-3,700 |
| **Large** | 50,000-100,000+ | $5,900-12,000+ | $3,700-7,500+ |

> **CCU** = Concurrent Connected Users (동시접속자)

---

### 8.2 Large Tier: 10,000 CCU Breakdown

Target: Lower bound of Large tier. Kubernetes with auto-scaling, Redis Cluster, message queues.

#### Infrastructure

| Service | Spec | Monthly (USD) | Notes |
|---------|------|-------------:|-------|
| EKS Cluster | 1 cluster | $73 | $0.10/hr × 730h |
| EC2 Worker Nodes | 3× c6g.xlarge (4vCPU, 8GB) | $381 | Hosts 5-8 Socket.IO pods |
| EC2 Writer Nodes | 1× c6g.large (2vCPU, 4GB) | $63 | Hosts 3 Message Writer pods |
| ElastiCache Redis | 6× cache.r6g.large (13GB) | $1,020 | 3 Primary + 3 Replica |
| RDS PostgreSQL Primary | db.r6g.xlarge (4vCPU, 32GB) | $430 | All writes |
| RDS Read Replica ×2 | db.r6g.large (2vCPU, 16GB) | $560 | $280 each, read offload |
| RDS Storage | 200GB gp3 | $24 | $0.115/GB + baseline IOPS |
| NLB | 1× Network Load Balancer | $35 | $0.0225/hr + NLCU |
| TURN Server | 1× c6g.large | $63 | WebRTC voice relay |
| Data Transfer | ~300GB outbound | $27 | $0.09/GB (first 10TB) |
| Other | ECR, Route 53, CloudWatch | $60 | Logging, DNS, registry |
| **Total** | | **~$2,736/mo** | **~₩3,693,600** |

#### Pod Allocation (Kubernetes)

```
Worker Node 1 (c6g.xlarge): 3× Socket.IO pods (500m CPU, 512Mi each)
Worker Node 2 (c6g.xlarge): 3× Socket.IO pods
Worker Node 3 (c6g.xlarge): 2× Socket.IO pods + monitoring
Writer Node 1 (c6g.large):  3× Message Writer pods (250m CPU, 256Mi each)
```

---

### 8.3 Large Tier: 50,000 CCU Breakdown

Target: Upper bound of target range. Full production with aggressive auto-scaling.

#### Infrastructure

| Service | Spec | Monthly (USD) | Notes |
|---------|------|-------------:|-------|
| EKS Cluster | 1 cluster | $73 | Same base cost |
| EC2 Worker Nodes | 10× c6g.xlarge (4vCPU, 8GB) | $1,270 | Hosts 20-25 Socket.IO pods |
| EC2 Writer Nodes | 2× c6g.large (2vCPU, 4GB) | $126 | Hosts 6 Message Writer pods |
| ElastiCache Redis | 6× cache.r6g.xlarge (26GB) | $2,034 | Upgraded for traffic volume |
| RDS PostgreSQL Primary | db.r6g.2xlarge (8vCPU, 64GB) | $860 | High write throughput |
| RDS Read Replica ×2 | db.r6g.xlarge (4vCPU, 32GB) | $860 | $430 each |
| RDS Storage | 500GB gp3 (6,000 IOPS) | $58 | Partitioned message table |
| NLB | 1× Network Load Balancer | $65 | Higher NLCU from connections |
| TURN Server | 2× c6g.xlarge | $254 | Load-balanced voice relay |
| Data Transfer | ~1.5TB outbound | $135 | Messages + media |
| Other | ECR, Route 53, CloudWatch, WAF | $120 | Security + management |
| **Total** | | **~$5,855/mo** | **~₩7,904,250** |

#### Pod Allocation (Kubernetes)

```
Worker Nodes 1-10 (c6g.xlarge):
  - 20-25× Socket.IO pods (500m CPU, 512Mi each)
  - HPA: min=10, max=50, target CPU=60%
  - ~2,000-2,500 connections per pod

Writer Nodes 1-2 (c6g.large):
  - 6× Message Writer pods (250m CPU, 256Mi each)
  - Batch size: 100, flush interval: 100ms

Monitoring (hosted on worker nodes):
  - Prometheus + Grafana (no extra cost)
```

---

### 8.4 Reserved Instance / Savings Plan Discounts

Long-term commitments significantly reduce costs:

| Commitment | Discount | 10K CCU | 30K CCU | 50K CCU |
|------------|----------|--------:|--------:|--------:|
| On-Demand | 0% | $2,736 | $4,300 | $5,855 |
| 1yr No Upfront | ~30% | $1,915 | $3,010 | $4,099 |
| 1yr All Upfront | ~38% | $1,696 | $2,666 | $3,630 |
| 3yr All Upfront | ~55% | $1,231 | $1,935 | $2,635 |

> **Recommendation**: Start with On-Demand for the first 1-2 months to validate actual usage
> patterns, then switch to 1-year All Upfront for the best cost-to-flexibility ratio.

---

### 8.5 Additional / Optional Costs

These services are not included in the base infrastructure but may be needed:

| Service | Monthly Cost | When Needed |
|---------|------------:|-------------|
| SMS Verification (SOLAPI) | $50-200 | Per-message cost (~₩20/msg). Scales with sign-ups |
| CloudFront CDN | $50-150 | If serving web/mobile static assets globally |
| S3 Storage | $20-50 | Chat image/file uploads |
| ACM SSL Certificate | Free | Always use — included with AWS |
| WAF (Web Firewall) | $30-60 | Recommended for DDoS/bot protection |
| RDS Automated Backup | $20-40 | Point-in-time recovery, Redis snapshots |
| CloudWatch Enhanced | $30-80 | Detailed metrics beyond free tier |
| VPN / Bastion Host | $15-30 | Secure SSH access to K8s nodes |
| Multi-AZ (RDS) | +100% DB cost | High availability (doubles RDS compute+storage) |

---

### 8.6 Cost Optimization Tips

1. **Spot Instances for Worker Nodes**: Use Spot for Socket.IO pods (stateless, easily rescheduled). Can save 60-90% on EC2 costs. Use On-Demand for Writer nodes to avoid message loss.

2. **Right-size Redis**: Start with `cache.r6g.large` and upgrade only if memory utilization exceeds 70%. Monitor with CloudWatch `DatabaseMemoryUsagePercentage`.

3. **Graviton (ARM) Instances**: The `c6g`/`r6g`/`m6g` families (ARM-based) are ~20% cheaper than x86 equivalents (`c6i`/`r6i`/`m6i`) with comparable or better performance for Node.js workloads.

4. **RDS Read Replica Scaling**: Start with 1 read replica. Add the second only when read query latency increases beyond 50ms P99.

5. **PgBouncer Transaction Pooling**: Reduces the number of actual PostgreSQL connections needed, allowing smaller RDS instances to handle more throughput.

6. **Message Batching Tuning**: Increase `MESSAGE_BATCH_SIZE` from 50 to 100-200 to reduce database round-trips. Monitor write latency to find the sweet spot.

7. **Redis Connection Multiplexing**: Use the `scaleReads: 'slave'` option (already in the adapter config) to distribute read operations across Redis replicas.

---

### 8.7 Scaling Cost Curve

Approximate monthly costs as CCU grows (On-Demand, Seoul region):

```
Monthly Cost (USD)
    |
$12K|                                              *
    |                                         *
$10K|                                    *
    |                               *
 $8K|                          *
    |                     *
 $6K|                *  ← 50K CCU ($5,855)
    |           *
 $4K|      *  ← 30K CCU ($4,300)
    |   *
 $2K| *  ← 10K CCU ($2,736)
    |
  $0+----+----+----+----+----+----+----+----+----+---→ CCU
    0   10K  20K  30K  40K  50K  60K  70K  80K  90K  100K
```

> **Note**: The curve is sub-linear because fixed costs (EKS, NLB, base monitoring) are amortized
> across more users. Variable costs (EC2 nodes, Redis memory, data transfer) grow roughly linearly.

---

### 8.8 Budget Planning Template

Use this template to plan your actual deployment budget:

```
┌─────────────────────────────────────────────────────────┐
│ AnonChat Infrastructure Budget                          │
├─────────────────────────────────────────────────────────┤
│ Target CCU:          ___________                        │
│ Region:              ap-northeast-2 (Seoul)             │
│ Pricing Model:       □ On-Demand  □ 1yr  □ 3yr         │
│                                                         │
│ Base Infrastructure:            $________/mo            │
│ Additional Services:            $________/mo            │
│ Buffer (+20% hidden costs):     $________/mo            │
│ ───────────────────────────────────────────             │
│ Estimated Monthly Total:        $________/mo            │
│ Estimated Annual Total:         $________/yr            │
│                                                         │
│ Notes:                                                  │
│ - Real AWS bills run 31-47% higher than estimates       │
│   without active cost management                        │
│ - Apply 20% buffer minimum to account for:              │
│   data transfer between AZs, CloudWatch logs,           │
│   inter-service communication, DNS queries              │
│ - Review and right-size monthly using AWS Cost Explorer  │
└─────────────────────────────────────────────────────────┘
```
