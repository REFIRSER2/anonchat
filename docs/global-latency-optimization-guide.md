# Global Service Latency Optimization Guide

This guide covers strategies for taking AnonChat from a single-server deployment to a globally distributed architecture with low-latency message delivery.

---

## Table of Contents

1. [Current Architecture](#1-current-architecture)
2. [Regional Server Deployment](#2-regional-server-deployment)
3. [Socket.IO Optimization](#3-socketio-optimization)
4. [Edge Computing](#4-edge-computing)
5. [Database Optimization](#5-database-optimization)
6. [Monitoring & Observability](#6-monitoring--observability)

---

## 1. Current Architecture

AnonChat currently runs as a single-server deployment:

```
Client (Web/Mobile/Desktop)
    |
    v
[Express + Socket.IO]  <-- single Node.js process
    |         |
    v         v
[PostgreSQL] [Redis]
```

**Components:**
- **Express** (port 4000) -- REST API for rooms, auth, media, admin
- **Socket.IO** -- Real-time messaging on `/chat` namespace, already using `@socket.io/redis-adapter`
- **PostgreSQL 16** -- Primary database (Prisma ORM)
- **Redis 7** -- Rate limiting, Socket.IO pub/sub adapter, caching
- **In-memory TTL cache** (`server/src/lib/cache.ts`) -- Hot-path caching for ban checks, nicknames

**Current optimizations already in place:**
- HTTP response compression (`compression` middleware)
- Socket.IO `perMessageDeflate` for messages > 1KB
- WebSocket-first transport (`transports: ['websocket', 'polling']`)
- Ping timeout 30s / interval 15s for disconnect detection
- Redis-backed rate limiting
- In-memory TTL cache for frequent lookups
- Parallel Prisma queries in message creation and retrieval

**Limitation:** All users worldwide connect to a single server. Users far from the server region experience 200-400ms round-trip latency just for network transport before any processing occurs.

---

## 2. Regional Server Deployment

### 2.1 Multi-Region Architecture

Deploy AnonChat servers in multiple regions with geo-DNS routing:

```
                    [Geo-DNS / Route 53]
                   /         |          \
                  v          v           v
        [Asia Server]  [US Server]  [EU Server]
         |       |      |      |     |       |
         v       v      v      v     v       v
     [PG Read] [Redis] [PG R] [Redis] [PG R] [Redis]
       Replica  Node   Replica  Node  Replica  Node
                  \       |       /
                   v      v      v
              [Redis Cluster - Cross-Region Pub/Sub]
                         |
                    [PG Primary]
                   (Write Region)
```

### 2.2 Geo-DNS Routing

Use DNS-based routing to direct users to the nearest server:

```hcl
# AWS Route 53 - Latency-based routing example (Terraform)
resource "aws_route53_record" "api" {
  zone_id        = aws_route53_zone.main.zone_id
  name           = "api.anonchat.app"
  type           = "A"
  set_identifier = "asia"

  latency_routing_policy {
    region = "ap-northeast-2"  # Seoul
  }

  alias {
    name                   = aws_lb.api_asia.dns_name
    zone_id                = aws_lb.api_asia.zone_id
    evaluate_target_health = true
  }
}

resource "aws_route53_record" "api_us" {
  zone_id        = aws_route53_zone.main.zone_id
  name           = "api.anonchat.app"
  type           = "A"
  set_identifier = "us"

  latency_routing_policy {
    region = "us-east-1"  # Virginia
  }

  alias {
    name                   = aws_lb.api_us.dns_name
    zone_id                = aws_lb.api_us.zone_id
    evaluate_target_health = true
  }
}
```

### 2.3 Redis Cluster for Cross-Region Pub/Sub

When a user in Asia sends a message to a room with members in the US, the message must propagate across regions. Redis Cluster handles this:

```typescript
// server/src/socket/index.ts - Multi-region Redis adapter
import { createAdapter } from '@socket.io/redis-adapter';
import { createCluster } from 'redis';

export function createSocketServer(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    // ... existing config
  });

  if (process.env.REDIS_CLUSTER_NODES) {
    // Production: Redis Cluster across regions
    const nodes = process.env.REDIS_CLUSTER_NODES.split(',').map((node) => {
      const [host, port] = node.split(':');
      return { url: `redis://${host}:${port}` };
    });

    const pubClient = createCluster({ rootNodes: nodes });
    const subClient = pubClient.duplicate();

    Promise.all([pubClient.connect(), subClient.connect()]).then(() => {
      io.adapter(createAdapter(pubClient, subClient));
      console.log('Socket.IO Redis Cluster adapter connected');
    });
  } else {
    // Development: Single Redis instance (current behavior)
    const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
    const pubClient = new Redis(redisUrl);
    const subClient = pubClient.duplicate();

    Promise.all([
      new Promise<void>((resolve) => pubClient.on('connect', resolve)),
      new Promise<void>((resolve) => subClient.on('connect', resolve)),
    ]).then(() => {
      io.adapter(createAdapter(pubClient, subClient));
      console.log('Socket.IO Redis adapter connected');
    });
  }

  // ... rest of setup
}
```

**Environment variables:**

```env
# Single Redis (development / home server)
REDIS_URL=redis://localhost:6379

# Redis Cluster (production multi-region)
REDIS_CLUSTER_NODES=redis-asia.example.com:6379,redis-us.example.com:6379,redis-eu.example.com:6379
```

### 2.4 PostgreSQL Read Replicas with Write Forwarding

Each region gets a read replica. All writes go to the primary:

```typescript
// server/src/lib/prisma.ts - Read/write splitting
import { PrismaClient } from '@prisma/client';

// Primary (writes)
const prismaWrite = new PrismaClient({
  datasources: {
    db: { url: process.env.DATABASE_URL },
  },
});

// Read replica (local region)
const prismaRead = new PrismaClient({
  datasources: {
    db: { url: process.env.DATABASE_READ_REPLICA_URL || process.env.DATABASE_URL },
  },
});

export { prismaWrite, prismaRead };
export default prismaWrite; // backward-compatible default
```

Usage in services:

```typescript
// server/src/services/message.service.ts
import { prismaRead, prismaWrite } from '../lib/prisma';

export async function getMessages(roomId: string, cursor?: string, limit = 50) {
  // READ from local replica - low latency
  const messages = await prismaRead.message.findMany({
    where: { roomId, deletedAt: null },
    orderBy: { createdAt: 'desc' },
    take: limit + 1,
    // ...
  });
  return messages;
}

export async function createMessage(roomId: string, userId: string, data: CreateMessageData) {
  // WRITE to primary - may cross regions, but writes are less frequent
  const message = await prismaWrite.message.create({
    data: { roomId, userId, /* ... */ },
  });
  return message;
}
```

**Environment variables:**

```env
# Primary database (write)
DATABASE_URL=postgresql://user:pass@primary-db.us-east-1.rds.amazonaws.com:5432/anonchat

# Regional read replica
DATABASE_READ_REPLICA_URL=postgresql://user:pass@replica-db.ap-northeast-2.rds.amazonaws.com:5432/anonchat
```

### 2.5 CDN for Static Assets and Media

```
Client
  |
  v
[CloudFront / Cloudflare CDN]
  |                    |
  v                    v
[S3 Origin]      [API Origin]
(media files)    (dynamic API)
```

```env
# CDN configuration
CDN_BASE_URL=https://cdn.anonchat.app
MEDIA_BUCKET=anonchat-media
CLOUDFRONT_DISTRIBUTION_ID=E1234567890

# Upload URL uses CDN, not direct server
MEDIA_URL_PREFIX=https://cdn.anonchat.app/media
```

Configure S3 bucket with CloudFront:

```typescript
// server/src/lib/s3.ts - Return CDN URLs for uploaded files
function getMediaUrl(key: string): string {
  if (process.env.CDN_BASE_URL) {
    return `${process.env.CDN_BASE_URL}/media/${key}`;
  }
  // Fallback: direct S3 URL or local
  return `${process.env.SERVER_URL}/uploads/${key}`;
}
```

---

## 3. Socket.IO Optimization

### 3.1 Redis Adapter for Horizontal Scaling

The codebase already uses `@socket.io/redis-adapter`. To scale horizontally, ensure every Socket.IO process shares the same Redis:

```typescript
// Already configured in server/src/socket/index.ts
import { createAdapter } from '@socket.io/redis-adapter';

// Each process connects to the same Redis, so emit() in process A
// reaches clients connected to process B
io.adapter(createAdapter(pubClient, subClient));
```

When running multiple processes (PM2 cluster or Kubernetes pods), every instance must connect to the same Redis. Messages emitted in one process are forwarded through Redis pub/sub to all processes.

### 3.2 Sticky Sessions via Load Balancer

Socket.IO's WebSocket upgrade requires the initial HTTP request and the subsequent WebSocket connection to hit the same backend process. Configure sticky sessions:

**Nginx:**

```nginx
upstream socketio_backend {
    ip_hash;  # Sticky sessions based on client IP
    server 10.0.1.10:4000;
    server 10.0.1.11:4000;
    server 10.0.1.12:4000;
}

server {
    listen 443 ssl;
    server_name api.anonchat.app;

    location /socket.io/ {
        proxy_pass http://socketio_backend;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # Timeouts matching Socket.IO config
        proxy_read_timeout 60s;
        proxy_send_timeout 60s;
    }

    location / {
        proxy_pass http://socketio_backend;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

**AWS ALB:**

```hcl
resource "aws_lb_target_group" "socketio" {
  name     = "anonchat-socketio"
  port     = 4000
  protocol = "HTTP"

  stickiness {
    type            = "lb_cookie"
    cookie_duration = 86400  # 24 hours
    enabled         = true
  }

  health_check {
    path                = "/api"
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }
}
```

### 3.3 Binary Protocol with msgpack

Reduce payload sizes by 20-40% using msgpack instead of JSON:

```bash
pnpm add @socket.io/msgpack-parser msgpackr
```

Server:

```typescript
// server/src/socket/index.ts
import { msgpackParser } from '@socket.io/msgpack-parser';

const io = new SocketIOServer(httpServer, {
  parser: msgpackParser,  // Binary serialization
  // ... rest of config
});
```

Client (shared package):

```typescript
// packages/shared/src/socket.ts
import { io } from 'socket.io-client';
import { msgpackParser } from '@socket.io/msgpack-parser';

const socket = io(`${API_URL}/chat`, {
  parser: msgpackParser,  // Must match server
  // ... rest of config
});
```

**Impact:** Chat messages with metadata, nicknames, and timestamps see 25-40% size reduction. Binary payloads also skip JSON.parse/stringify CPU overhead.

### 3.4 Connection Pooling and Heartbeat Tuning

The current config in `server/src/socket/index.ts` is already well-tuned:

```typescript
{
  pingTimeout: 30000,    // 30s - tolerant of mobile network switches
  pingInterval: 15000,   // 15s - detects disconnects in reasonable time
  upgradeTimeout: 10000, // 10s polling-to-websocket upgrade window
}
```

For global deployment, adjust per region:

```typescript
const isHighLatencyRegion = ['sa-east-1', 'af-south-1'].includes(
  process.env.AWS_REGION || ''
);

const socketConfig = {
  pingTimeout: isHighLatencyRegion ? 45000 : 30000,
  pingInterval: isHighLatencyRegion ? 20000 : 15000,
  upgradeTimeout: isHighLatencyRegion ? 15000 : 10000,
};
```

**Connection limit per process:**

```typescript
const MAX_CONNECTIONS_PER_PROCESS = parseInt(
  process.env.MAX_SOCKET_CONNECTIONS || '10000',
  10
);

chatNamespace.use((socket, next) => {
  const currentConnections = chatNamespace.sockets.size;
  if (currentConnections >= MAX_CONNECTIONS_PER_PROCESS) {
    return next(new Error('Server at capacity. Please try another server.'));
  }
  next();
});
```

---

## 4. Edge Computing

### 4.1 Edge Functions for Auth Token Validation

JWT validation does not need to hit the origin server. Move it to the edge:

**Cloudflare Worker:**

```typescript
// edge/auth-validator.ts
import { jwtVerify } from 'jose';

const JWT_SECRET = new TextEncoder().encode(JWT_SECRET_VALUE);

export default {
  async fetch(request: Request): Promise<Response> {
    const token = request.headers.get('Authorization')?.replace('Bearer ', '');

    if (!token) {
      return new Response(JSON.stringify({ error: 'No token' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    try {
      const { payload } = await jwtVerify(token, JWT_SECRET);

      // Forward to origin with verified user info
      const headers = new Headers(request.headers);
      headers.set('X-User-Id', payload.userId as string);
      headers.set('X-Auth-Verified', 'true');

      return fetch(request.url.replace('edge.', 'origin.'), {
        method: request.method,
        headers,
        body: request.body,
      });
    } catch {
      return new Response(JSON.stringify({ error: 'Invalid token' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }
  },
};
```

**Savings:** Eliminates 50-200ms per authenticated request for users far from the origin.

### 4.2 Edge Caching for Room Metadata and Member Lists

Room metadata (name, description, settings) and member lists change infrequently but are read on every page load:

```typescript
// edge/room-cache.ts (Cloudflare Worker with KV)
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Cache room info and member lists at the edge
    if (url.pathname.match(/^\/api\/rooms\/[\w-]+$/)) {
      const cacheKey = `room:${url.pathname}`;
      const cached = await env.ROOM_CACHE.get(cacheKey);

      if (cached) {
        return new Response(cached, {
          headers: {
            'Content-Type': 'application/json',
            'X-Cache': 'HIT',
            'Cache-Control': 'public, max-age=30',
          },
        });
      }

      const response = await fetch(`${env.ORIGIN_URL}${url.pathname}`, {
        headers: request.headers,
      });

      const body = await response.text();

      // Cache for 30 seconds at the edge
      await env.ROOM_CACHE.put(cacheKey, body, { expirationTtl: 30 });

      return new Response(body, {
        headers: {
          'Content-Type': 'application/json',
          'X-Cache': 'MISS',
        },
      });
    }

    // Pass through for other requests
    return fetch(request);
  },
};
```

**Invalidation:** When room settings change, the server publishes an invalidation event through Redis, and edge workers clear their cache:

```typescript
// server/src/services/room.service.ts
import redis from '../lib/redis';

export async function updateRoom(roomId: string, data: UpdateRoomData) {
  const room = await prisma.room.update({ where: { id: roomId }, data });

  // Invalidate edge caches across all regions
  await redis.publish('cache:invalidate', JSON.stringify({
    pattern: `room:/api/rooms/${roomId}*`,
  }));

  return room;
}
```

### 4.3 WebSocket Edge Proxies

For the lowest possible WebSocket latency, terminate the TLS and WebSocket connection at the edge, then maintain a persistent connection to the origin:

**AWS Global Accelerator:**

```
User (Seoul) --[10ms]--> AWS Edge (Seoul) --[persistent TCP]--> Origin (Virginia)
  vs.
User (Seoul) --[180ms]--> Origin (Virginia) directly
```

Global Accelerator provides anycast IP addresses that route through AWS's backbone network instead of the public internet, reducing jitter and improving throughput.

**Cloudflare Spectrum:**

```
User --[nearest PoP]--> Cloudflare Edge --[optimized route]--> Origin
```

Cloudflare Spectrum proxies arbitrary TCP traffic (including WebSocket) through their edge network. This reduces latency significantly for users far from the origin.

---

## 5. Database Optimization

### 5.1 Read Replicas Routing

Route reads to the nearest replica, writes to the primary:

```typescript
// server/src/lib/prisma.ts
import { PrismaClient } from '@prisma/client';

class DatabaseRouter {
  private writeClient: PrismaClient;
  private readClient: PrismaClient;

  constructor() {
    this.writeClient = new PrismaClient({
      datasources: { db: { url: process.env.DATABASE_URL } },
    });

    this.readClient = new PrismaClient({
      datasources: {
        db: {
          url: process.env.DATABASE_READ_REPLICA_URL || process.env.DATABASE_URL,
        },
      },
    });
  }

  /** Use for SELECT queries - reads from nearest replica */
  get read(): PrismaClient {
    return this.readClient;
  }

  /** Use for INSERT/UPDATE/DELETE - writes to primary */
  get write(): PrismaClient {
    return this.writeClient;
  }

  async disconnect(): Promise<void> {
    await Promise.all([
      this.writeClient.$disconnect(),
      this.readClient.$disconnect(),
    ]);
  }
}

export const db = new DatabaseRouter();
export default db.write; // backward-compatible default export
```

### 5.2 Connection Pooling with PgBouncer

Direct Prisma connections are expensive (one TCP connection per query). Use PgBouncer as a connection multiplexer:

```ini
; /etc/pgbouncer/pgbouncer.ini

[databases]
anonchat = host=primary-db.internal port=5432 dbname=anonchat
anonchat_replica = host=replica-db.internal port=5432 dbname=anonchat

[pgbouncer]
listen_addr = 0.0.0.0
listen_port = 6432
auth_type = md5
auth_file = /etc/pgbouncer/userlist.txt

; Transaction pooling - best for web workloads
pool_mode = transaction

; Pool sizing
default_pool_size = 20
max_client_conn = 1000
min_pool_size = 5
reserve_pool_size = 5
reserve_pool_timeout = 3

; Timeouts
server_idle_timeout = 300
client_idle_timeout = 0
query_timeout = 30

; Logging
log_connections = 0
log_disconnections = 0
log_pooler_errors = 1
stats_period = 60
```

**Prisma connection string through PgBouncer:**

```env
# Connect through PgBouncer with pgbouncer=true flag
DATABASE_URL=postgresql://user:pass@pgbouncer.internal:6432/anonchat?pgbouncer=true&connection_limit=1
```

The `pgbouncer=true` flag tells Prisma to disable prepared statements (incompatible with transaction pooling mode), and `connection_limit=1` prevents Prisma from creating its own connection pool on top of PgBouncer.

### 5.3 Message Table Partitioning by Date

The `Message` table grows unbounded. Partition by month for faster queries and easier archival:

```sql
-- Convert messages table to partitioned table
-- Step 1: Create the partitioned table
CREATE TABLE messages_partitioned (
    id          UUID DEFAULT gen_random_uuid(),
    room_id     UUID NOT NULL,
    user_id     UUID NOT NULL,
    sender_nickname TEXT NOT NULL,
    type        TEXT NOT NULL DEFAULT 'text',
    content     TEXT NOT NULL,
    metadata    JSONB,
    reply_to_id UUID,
    read_count  INTEGER NOT NULL DEFAULT 0,
    deleted_at  TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

-- Step 2: Create monthly partitions
CREATE TABLE messages_2025_01 PARTITION OF messages_partitioned
    FOR VALUES FROM ('2025-01-01') TO ('2025-02-01');
CREATE TABLE messages_2025_02 PARTITION OF messages_partitioned
    FOR VALUES FROM ('2025-02-01') TO ('2025-03-01');
-- ... continue for each month

-- Step 3: Create partitions automatically (pg_partman extension)
CREATE EXTENSION IF NOT EXISTS pg_partman;

SELECT partman.create_parent(
    p_parent_table := 'public.messages_partitioned',
    p_control := 'created_at',
    p_type := 'range',
    p_interval := '1 month',
    p_premake := 3  -- Create 3 months ahead
);

-- Step 4: Index each partition
CREATE INDEX idx_messages_room_created ON messages_partitioned (room_id, created_at DESC);
CREATE INDEX idx_messages_user_room ON messages_partitioned (user_id, room_id);
```

**Benefits:**
- Query `WHERE created_at > '2025-01-01'` only scans relevant partitions
- Old partitions can be detached and archived to cold storage
- VACUUM runs faster on smaller partitions

### 5.4 Archive Old Messages Strategy

```sql
-- Archive messages older than 6 months to cold storage
-- Step 1: Create archive table (or use S3 via pg_dumper)
CREATE TABLE messages_archive (LIKE messages_partitioned INCLUDING ALL);

-- Step 2: Move old partitions to archive
BEGIN;
  -- Detach the old partition
  ALTER TABLE messages_partitioned DETACH PARTITION messages_2024_06;

  -- Rename to archive
  ALTER TABLE messages_2024_06 RENAME TO messages_archive_2024_06;

  -- Optionally compress and export to S3
  -- pg_dump -t messages_archive_2024_06 | gzip | aws s3 cp - s3://anonchat-archive/2024-06.sql.gz
COMMIT;
```

**Automated archival script:**

```bash
#!/bin/bash
# archive-old-messages.sh - Run monthly via cron

ARCHIVE_MONTHS_AGO=6
TARGET_MONTH=$(date -d "${ARCHIVE_MONTHS_AGO} months ago" +%Y_%m)
PARTITION_NAME="messages_${TARGET_MONTH}"

echo "Archiving partition: ${PARTITION_NAME}"

# Export to S3
pg_dump -h localhost -U anonchat -t "${PARTITION_NAME}" anonchat \
  | gzip \
  | aws s3 cp - "s3://anonchat-archive/${TARGET_MONTH}.sql.gz"

# Detach partition
psql -h localhost -U anonchat -d anonchat -c \
  "ALTER TABLE messages_partitioned DETACH PARTITION ${PARTITION_NAME};"

# Drop the local partition (data is in S3)
psql -h localhost -U anonchat -d anonchat -c \
  "DROP TABLE ${PARTITION_NAME};"

echo "Archived and removed: ${PARTITION_NAME}"
```

---

## 6. Monitoring & Observability

### 6.1 Per-Region Latency Dashboards

Instrument the server with Prometheus metrics:

```typescript
// server/src/lib/metrics.ts
import { Registry, Histogram, Counter, Gauge } from 'prom-client';

export const register = new Registry();

// Message delivery latency (from send to all recipients receiving)
export const messageDeliveryLatency = new Histogram({
  name: 'anonchat_message_delivery_seconds',
  help: 'Time from message send to delivery confirmation',
  labelNames: ['region', 'room_size'],
  buckets: [0.01, 0.025, 0.05, 0.1, 0.2, 0.5, 1, 2, 5],
  registers: [register],
});

// Socket.IO connection count
export const activeConnections = new Gauge({
  name: 'anonchat_active_connections',
  help: 'Number of active WebSocket connections',
  labelNames: ['region', 'namespace'],
  registers: [register],
});

// Database query latency
export const dbQueryLatency = new Histogram({
  name: 'anonchat_db_query_seconds',
  help: 'Database query execution time',
  labelNames: ['operation', 'table', 'region'],
  buckets: [0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1],
  registers: [register],
});

// Cross-region message propagation
export const crossRegionLatency = new Histogram({
  name: 'anonchat_cross_region_seconds',
  help: 'Time for messages to propagate between regions via Redis',
  labelNames: ['source_region', 'target_region'],
  buckets: [0.05, 0.1, 0.2, 0.3, 0.5, 0.75, 1, 2],
  registers: [register],
});

// Message throughput
export const messagesTotal = new Counter({
  name: 'anonchat_messages_total',
  help: 'Total messages sent',
  labelNames: ['region', 'type'],
  registers: [register],
});
```

**Expose metrics endpoint:**

```typescript
// server/src/routes/metrics.routes.ts
import { Router, Request, Response } from 'express';
import { register } from '../lib/metrics';

const router = Router();

router.get('/metrics', async (_req: Request, res: Response) => {
  res.set('Content-Type', register.contentType);
  res.send(await register.metrics());
});

export default router;
```

**Instrument message delivery:**

```typescript
// In chat.handler.ts - measure message delivery latency
import { messageDeliveryLatency, messagesTotal } from '../lib/metrics';

socket.on('chat:message', async (payload, ack) => {
  const startTime = Date.now();

  // ... existing message creation logic ...

  namespace.to(roomId).emit('chat:message:new', broadcastMessage);

  // Record delivery latency
  const latencySeconds = (Date.now() - startTime) / 1000;
  const region = process.env.AWS_REGION || 'local';

  messageDeliveryLatency.observe(
    { region, room_size: getRoomSizeBucket(roomId) },
    latencySeconds
  );

  messagesTotal.inc({ region, type: payload.type });
});
```

### 6.2 P99 Latency Targets

| Metric | Intra-Region Target | Inter-Region Target |
|--------|--------------------|--------------------|
| Message delivery (P99) | < 200ms | < 500ms |
| API response (P99) | < 100ms | < 300ms |
| WebSocket connect (P99) | < 500ms | < 1000ms |
| Typing indicator (P99) | < 100ms | < 300ms |
| Read receipt (P99) | < 150ms | < 400ms |

**Grafana dashboard queries (PromQL):**

```promql
# P99 message delivery by region
histogram_quantile(0.99,
  rate(anonchat_message_delivery_seconds_bucket[5m])
) by (region)

# Cross-region propagation P99
histogram_quantile(0.99,
  rate(anonchat_cross_region_seconds_bucket[5m])
) by (source_region, target_region)

# Active connections by region
sum(anonchat_active_connections) by (region)

# Message throughput (messages/second)
sum(rate(anonchat_messages_total[1m])) by (region)

# DB query latency P95
histogram_quantile(0.95,
  rate(anonchat_db_query_seconds_bucket[5m])
) by (operation, region)
```

**Alert rules:**

```yaml
# prometheus-alerts.yml
groups:
  - name: anonchat-latency
    rules:
      - alert: HighIntraRegionLatency
        expr: |
          histogram_quantile(0.99,
            rate(anonchat_message_delivery_seconds_bucket{region=~".+"}[5m])
          ) > 0.2
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "P99 intra-region message latency above 200ms in {{ $labels.region }}"

      - alert: HighInterRegionLatency
        expr: |
          histogram_quantile(0.99,
            rate(anonchat_cross_region_seconds_bucket[5m])
          ) > 0.5
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "P99 cross-region latency above 500ms ({{ $labels.source_region }} -> {{ $labels.target_region }})"

      - alert: TooManyConnections
        expr: sum(anonchat_active_connections) by (region) > 50000
        for: 2m
        labels:
          severity: critical
        annotations:
          summary: "Connection count exceeding 50k in {{ $labels.region }}"
```

### 6.3 Client-Side Latency Measurement

The codebase already has a `ping` handler in `server/src/socket/index.ts`. Extend it with region tagging:

```typescript
// Client-side (packages/shared/src/stores/socket.ts)
function measureLatency(socket: Socket): void {
  const start = Date.now();
  socket.emit('ping', () => {
    const rtt = Date.now() - start;
    console.log(`Socket RTT: ${rtt}ms`);

    // Report to analytics
    if (rtt > 500) {
      console.warn(`High latency detected: ${rtt}ms`);
    }
  });
}

// Measure every 30 seconds
setInterval(() => measureLatency(socket), 30000);
```

---

## Summary: Migration Path

| Phase | What to Do | Expected Impact |
|-------|-----------|-----------------|
| **Phase 1** | CDN for static assets + media | 60-80% reduction in media load time |
| **Phase 2** | PgBouncer connection pooling | 30-50% reduction in DB query time |
| **Phase 3** | Read replica in busiest non-primary region | 50% latency reduction for reads in that region |
| **Phase 4** | Edge auth validation | 50-200ms saved per authenticated request |
| **Phase 5** | Full multi-region with Redis Cluster | < 200ms intra-region, < 500ms inter-region |
| **Phase 6** | Message table partitioning + archival | Sustained query performance as data grows |

Start with Phase 1-2 (low effort, high impact). Phase 3-4 when user base grows internationally. Phase 5-6 for production at scale.
