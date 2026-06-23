import { Server as HttpServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import { authenticateSocket } from '../middleware/auth.middleware';
import { registerChatHandlers } from './chat.handler';
import { registerVoiceHandlers, cleanupVoiceOnDisconnect } from './voice.handler';
import prisma from '../lib/prisma';
import { scaleConfig } from '../config/scale.config';
import { getUnreadCounts } from '../services/room.service';
import { getMyInvitations } from '../services/invitation.service';

let io: SocketIOServer;

export function createSocketServer(httpServer: HttpServer): SocketIOServer {
  // In cluster mode (community/production), force WebSocket-only transport.
  // This eliminates the need for sticky sessions, since HTTP long-polling
  // sends multiple requests that must reach the same worker process.
  // WebSocket connections are persistent and stay on one worker.
  const clusterTransports = scaleConfig.useRedisAdapter
    ? { transports: ['websocket'] as ('websocket' | 'polling')[], allowUpgrades: false }
    : { transports: ['websocket', 'polling'] as ('websocket' | 'polling')[], allowUpgrades: true };

  io = new SocketIOServer(httpServer, {
    cors: {
      origin: process.env.CORS_ORIGIN?.split(',') || true,
      credentials: true,
    },

    // Performance optimizations for cross-region latency
    pingTimeout: 60000,        // 60s - tolerant of network jitter and mobile background
    pingInterval: 25000,       // 25s heartbeat - detect disconnects while being gentle
    upgradeTimeout: 10000,     // 10s to upgrade from polling to websocket

    // Transport config — websocket-only in cluster mode to avoid sticky sessions
    ...clusterTransports,

    // Compression for large messages (reduces bandwidth for international traffic)
    perMessageDeflate: {
      threshold: 1024,         // Only compress messages > 1KB
      zlibDeflateOptions: {
        chunkSize: 16 * 1024,
      },
      zlibInflateOptions: {
        chunkSize: 16 * 1024,
      },
    },

    // HTTP long-polling optimization
    httpCompression: true,

    // Max payload size
    maxHttpBufferSize: 1e6,    // 1MB
  });

  console.log(`[Socket.IO] Scale mode: ${scaleConfig.mode}`);
  if (scaleConfig.useRedisAdapter) {
    console.log('[Socket.IO] Cluster mode: WebSocket-only transport (no sticky sessions needed)');
  }

  // Setup Redis adapter for horizontal scaling (community / production modes)
  if (scaleConfig.useRedisAdapter) {
    const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
    const pubClient = new Redis(redisUrl);
    const subClient = pubClient.duplicate();

    // Set adapter synchronously — createAdapter handles reconnection internally.
    // The adapter queues messages until Redis is connected, so events won't be lost.
    io.adapter(createAdapter(pubClient, subClient));
    console.log('[Socket.IO] Redis adapter set (connecting...)');

    let pubReady = false;
    let subReady = false;
    pubClient.on('connect', () => { pubReady = true; console.log('[Socket.IO] Redis pub client connected'); });
    subClient.on('connect', () => { subReady = true; console.log('[Socket.IO] Redis sub client connected'); });
    pubClient.on('error', (err) => console.error('[Socket.IO] Redis pub error:', err.message));
    subClient.on('error', (err) => console.error('[Socket.IO] Redis sub error:', err.message));

    // Log adapter health after a brief startup delay
    setTimeout(() => {
      if (pubReady && subReady) {
        console.log('[Socket.IO] Redis adapter healthy — pub/sub both connected');
      } else {
        console.warn(`[Socket.IO] Redis adapter NOT fully ready — pub: ${pubReady}, sub: ${subReady}`);
      }
    }, 3000);
  } else {
    console.log('[Socket.IO] Running in home mode (no Redis adapter)');
  }

  // Chat namespace
  const chatNamespace = io.of('/chat');

  // Apply auth middleware
  chatNamespace.use(authenticateSocket);

  // Register event handlers
  chatNamespace.on('connection', async (socket) => {
    const userId = socket.data.userId;
    console.log(`User connected to /chat: ${userId}`);

    // Auto-join personal room for direct notifications (friend requests, etc.)
    socket.join(`user:${userId}`);

    registerChatHandlers(chatNamespace, socket);
    registerVoiceHandlers(chatNamespace, socket);

    // Latency measurement ping handler - client can measure round-trip time
    socket.on('ping', (callback: Function) => {
      if (typeof callback === 'function') {
        callback();
      }
    });

    // Update lastActiveAt and notify friends about online status
    try {
      await prisma.user.update({
        where: { id: userId },
        data: { lastActiveAt: new Date() },
      });
      const friendships = await prisma.friendship.findMany({
        where: {
          status: 'accepted',
          OR: [{ requesterId: userId }, { addresseeId: userId }],
        },
        select: { requesterId: true, addresseeId: true },
      });
      for (const f of friendships) {
        const friendId = f.requesterId === userId ? f.addresseeId : f.requesterId;
        chatNamespace.to(`user:${friendId}`).emit('friend:status:changed', {
          userId,
          isOnline: true,
        });
      }
    } catch (err) {
      console.error(`Failed to update presence for ${userId}:`, err);
    }

    // Auto-join all rooms the user is a member of so they receive
    // chat:message:new events for notifications (like Discord/KakaoTalk)
    try {
      const memberships = await prisma.roomMember.findMany({
        where: { userId, isBanned: false },
        select: { roomId: true },
      });
      for (const m of memberships) {
        socket.join(m.roomId);
      }
      if (memberships.length > 0) {
        console.log(`User ${userId} auto-joined ${memberships.length} rooms`);
      }
    } catch (err) {
      console.error(`Failed to auto-join rooms for ${userId}:`, err);
    }

    // Send initial unread counts so client doesn't need to poll API
    try {
      const unreadCounts = await getUnreadCounts(userId);
      socket.emit('unread:counts:init', unreadCounts);
    } catch (err) {
      console.error(`Failed to send unread counts for ${userId}:`, err);
    }

    // Send pending invitations so client doesn't need to poll API
    try {
      const pendingInvitations = await getMyInvitations(userId);
      if (pendingInvitations.length > 0) {
        socket.emit('invitation:init', pendingInvitations);
      }
    } catch (err) {
      console.error(`Failed to send invitations for ${userId}:`, err);
    }

    socket.on('disconnect', async (reason) => {
      console.log(`User disconnected from /chat: ${userId}, reason: ${reason}`);

      // Cleanup voice channel participations
      await cleanupVoiceOnDisconnect(chatNamespace, userId);

      // Update lastActiveAt to mark user as offline immediately
      try {
        await prisma.user.update({
          where: { id: userId },
          data: { lastActiveAt: new Date(Date.now() - 5 * 60 * 1000) },
        });

        // Notify friends about offline status
        const friendships = await prisma.friendship.findMany({
          where: {
            status: 'accepted',
            OR: [{ requesterId: userId }, { addresseeId: userId }],
          },
          select: { requesterId: true, addresseeId: true },
        });
        for (const f of friendships) {
          const friendId = f.requesterId === userId ? f.addresseeId : f.requesterId;
          chatNamespace.to(`user:${friendId}`).emit('friend:status:changed', {
            userId,
            isOnline: false,
          });
        }
      } catch (err) {
        console.error(`Failed to update presence for ${userId}:`, err);
      }
    });
  });

  // Default namespace for presence and general events
  io.use(authenticateSocket);

  io.on('connection', (socket) => {
    const userId = socket.data.userId;
    console.log(`User connected: ${userId}`);

    socket.on('disconnect', () => {
      console.log(`User disconnected: ${userId}`);
    });
  });

  return io;
}

export function getIO(): SocketIOServer {
  if (!io) {
    throw new Error('Socket.IO server not initialized');
  }
  return io;
}
