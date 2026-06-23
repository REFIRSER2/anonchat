import { Namespace, Socket } from 'socket.io';
import * as messageService from '../services/message.service';
import * as mentionService from '../services/mention.service';
import * as threadService from '../services/thread.service';
import { markRoomAsRead } from '../services/room.service';
import { getActiveBan } from '../services/admin.service';
import prisma from '../lib/prisma';
import { getCached, setCache } from '../lib/cache';
import { checkMessageRateLimit } from '../middleware/rate-limit.middleware';
import { messageBatchWriter } from '../services/message-batch.service';
import { scaleConfig } from '../config/scale.config';

/** Cache TTL for room-member nickname lookups used by typing indicators (5 minutes) */
const TYPING_NICKNAME_CACHE_TTL_MS = 5 * 60 * 1000;

interface ChatMessagePayload {
  roomId: string;
  type: string;
  content: string;
  metadata?: Record<string, any>;
  replyToId?: string;
}

interface TypingPayload {
  roomId: string;
  isTyping: boolean;
}

interface ReadPayload {
  roomId: string;
  messageId: string;
}

interface RoomPayload {
  roomId: string;
}

export function registerChatHandlers(
  namespace: Namespace,
  socket: Socket
): void {
  const userId: string = socket.data.userId;

  // --- room:join - Join a socket room ---
  socket.on('room:join', async (payload: RoomPayload) => {
    try {
      const { roomId } = payload;

      if (!roomId) {
        socket.emit('error', { code: 'VALIDATION_ERROR', message: 'roomId is required' });
        return;
      }

      // Check for active room_ban or full_ban (admin-level bans)
      const ban = await getActiveBan(userId, ['room_ban', 'full_ban']);
      if (ban) {
        socket.emit('error', {
          code: 'USER_BANNED',
          message: '제재로 인해 채팅방에 입장할 수 없습니다',
          banType: ban.banType,
          expiresAt: ban.expiresAt,
          reason: ban.reason,
        });
        return;
      }

      // Verify membership
      const member = await prisma.roomMember.findUnique({
        where: {
          userId_roomId: { userId, roomId },
        },
        select: {
          userId: true,
          nickname: true,
          role: true,
          profileType: true,
          isBanned: true,
        },
      });

      if (!member) {
        socket.emit('error', { code: 'PERMISSION_DENIED', message: 'You are not a member of this room' });
        return;
      }

      if (member.isBanned) {
        socket.emit('error', { code: 'USER_BANNED', message: 'You are banned from this room' });
        return;
      }

      socket.join(roomId);

      // Run lastReadAt update + welcomeMessage fetch in parallel
      const [, room] = await Promise.all([
        prisma.roomMember.update({
          where: { userId_roomId: { userId, roomId } },
          data: { lastReadAt: new Date() },
        }),
        prisma.room.findUnique({
          where: { id: roomId },
          select: { welcomeMessage: true },
        }),
      ]);

      // Send welcome message to joining user
      if (room?.welcomeMessage) {
        socket.emit('chat:message:new', {
          id: `welcome-${roomId}-${Date.now()}`,
          roomId,
          userId: 'system',
          senderNickname: 'System',
          type: 'system',
          content: room.welcomeMessage,
          metadata: null,
          replyToId: null,
          replyTo: null,
          mentions: [],
          readCount: 0,
          createdAt: new Date().toISOString(),
        });
      }
    } catch (error) {
      console.error('room:join error:', error);
      socket.emit('error', { code: 'INTERNAL_ERROR', message: 'Failed to join room' });
    }
  });

  // --- room:leave - Leave a socket room ---
  socket.on('room:leave', async (payload: RoomPayload) => {
    try {
      const { roomId } = payload;

      if (!roomId) {
        socket.emit('error', { code: 'VALIDATION_ERROR', message: 'roomId is required' });
        return;
      }

      socket.leave(roomId);
      // Note: Do NOT emit room:member:left here. This event fires when a user
      // navigates away from a chat page, not when they actually leave the room
      // membership. The REST POST /:id/leave route handles actual membership
      // removal and emits room:member:left appropriately.
    } catch (error) {
      console.error('room:leave error:', error);
      socket.emit('error', { code: 'INTERNAL_ERROR', message: 'Failed to leave room' });
    }
  });

  // --- chat:message - Send a message ---
  socket.on('chat:message', async (payload: ChatMessagePayload, ack?: Function) => {
    try {
      const { roomId, type, content, metadata, replyToId } = payload;

      if (!roomId || !type || !content) {
        socket.emit('error', { code: 'VALIDATION_ERROR', message: 'roomId, type, and content are required' });
        if (typeof ack === 'function') ack({ error: 'VALIDATION_ERROR' });
        return;
      }

      // Per-user socket rate limit (in-memory, zero-latency check)
      if (!checkMessageRateLimit(userId)) {
        socket.emit('chat:message:error', {
          code: 'RATE_LIMITED',
          message: `메시지 전송이 너무 빠릅니다. 초당 ${scaleConfig.messagesPerSecondPerUser}개까지 보낼 수 있습니다.`,
        });
        if (typeof ack === 'function') ack({ error: 'RATE_LIMITED' });
        return;
      }

      // Check for active mute or full_ban
      const ban = await getActiveBan(userId, ['mute', 'full_ban']);
      if (ban) {
        const expiryMsg = ban.expiresAt
          ? ` (만료: ${new Date(ban.expiresAt).toLocaleString('ko-KR')})`
          : ' (영구)';
        socket.emit('chat:message:error', {
          code: 'USER_MUTED',
          message: `제재로 인해 메시지를 보낼 수 없습니다${expiryMsg}`,
          banType: ban.banType,
          expiresAt: ban.expiresAt,
          reason: ban.reason,
        });
        if (typeof ack === 'function') ack({ error: 'USER_MUTED' });
        return;
      }

      // Create message via the service (handles validation, membership, bans)
      const message = await messageService.createMessage(roomId, userId, {
        type,
        content,
        metadata,
        replyToId,
      });

      // In production batch mode, also queue the message for batch persistence.
      // The createMessage call above already wrote it immediately, but in a
      // future iteration where createMessage returns an optimistic result, the
      // batch writer would handle durable persistence asynchronously.
      // For now this is a no-op in home/community mode and ready for
      // production mode integration.
      if (scaleConfig.batchWrites) {
        // Fire-and-forget: the message is already persisted by createMessage
        // above. This hook exists so production deployments can swap to
        // batch-only persistence when createMessage is refactored for
        // optimistic returns.
        messageBatchWriter.write({
          id: message.id,
          roomId: message.roomId,
          userId: message.userId,
          senderNickname: message.senderNickname,
          type: message.type,
          content: message.content,
          metadata: message.metadata ?? undefined,
          replyToId: message.replyToId ?? undefined,
        }).catch((err) => {
          console.error('[MessageBatchWriter] async write error:', err);
        });
      }

      // Process mentions from message content
      const mentions = await mentionService.processMentions(message.id, roomId, content);

      // Note: XP is awarded inside createMessage (message.service.ts) - no duplicate here

      // Build lean broadcast payload - only include necessary fields
      const broadcastMessage: Record<string, any> = {
        id: message.id,
        roomId: message.roomId,
        userId: message.userId,
        senderNickname: message.senderNickname,
        senderAvatarUrl: message.senderAvatarUrl,
        senderAnonAvatarUrl: message.senderAnonAvatarUrl,
        senderCountry: message.senderCountry ?? null,
        senderProfileType: message.senderProfileType,
        type: message.type,
        content: message.content,
        replyToId: message.replyToId,
        readCount: message.readCount,
        createdAt: message.createdAt,
        mentions,
      };

      // Only include metadata if present
      if (message.metadata) {
        broadcastMessage.metadata = message.metadata;
      }

      // Truncate replyTo content for broadcast
      if (message.replyTo) {
        broadcastMessage.replyTo = {
          id: message.replyTo.id,
          content: message.replyTo.content?.substring(0, 100),
          senderNickname: message.replyTo.senderNickname,
        };
      } else {
        broadcastMessage.replyTo = null;
      }

      // Send acknowledgment back to sender FIRST so optimistic message gets real ID
      // before the broadcast arrives (prevents duplicate message display)
      if (typeof ack === 'function') {
        ack({ id: message.id, createdAt: message.createdAt });
      }

      // Broadcast to all members in the room (including sender)
      namespace.to(roomId).emit('chat:message:new', broadcastMessage);
    } catch (error: any) {
      console.error('chat:message error:', error);

      const code = error.code || 'INTERNAL_ERROR';
      const errorMessage = error.message || 'Failed to send message';

      socket.emit('chat:message:error', {
        code,
        message: errorMessage,
      });

      if (typeof ack === 'function') {
        ack({ error: code });
      }
    }
  });

  // --- chat:typing - Typing indicator ---
  socket.on('chat:typing', async (payload: TypingPayload) => {
    try {
      const { roomId, isTyping } = payload;

      if (!roomId || typeof isTyping !== 'boolean') {
        return;
      }

      // Get member nickname for display (cached for 5 minutes)
      const cacheKey = `member:nick:${userId}:${roomId}`;
      let nickname = await getCached<string>(cacheKey);

      if (nickname === null) {
        const member = await prisma.roomMember.findUnique({
          where: {
            userId_roomId: { userId, roomId },
          },
          select: { nickname: true },
        });

        if (!member) return;

        nickname = member.nickname;
        await setCache(cacheKey, nickname, TYPING_NICKNAME_CACHE_TTL_MS);
      }

      // Broadcast to other members in the room (not sender)
      socket.to(roomId).emit('chat:typing:update', {
        roomId,
        userId,
        nickname,
        isTyping,
      });
    } catch (error) {
      console.error('chat:typing error:', error);
    }
  });

  // --- chat:read - Mark message as read ---
  socket.on('chat:read', async (payload: ReadPayload) => {
    try {
      const { roomId, messageId } = payload;

      if (!roomId || !messageId) {
        return;
      }

      // Batch mark all unread messages up to this one (with deduplication)
      const updates = await messageService.batchMarkMessagesAsRead(roomId, userId, messageId);

      // Update room-level lastReadAt (drives unread badge on room list)
      try {
        await markRoomAsRead(roomId, userId);
      } catch { /* room member may not exist */ }

      // Broadcast updated read counts to room (batch only - no individual events to avoid duplicate processing)
      if (updates.length > 0) {
        namespace.to(roomId).emit('chat:read:update:batch', { updates });
      }
    } catch (error) {
      console.error('chat:read error:', error);
    }
  });

  // --- thread:join - Join a thread room for real-time updates ---
  socket.on('thread:join', async (payload: { threadId: string }) => {
    try {
      const { threadId } = payload;

      if (!threadId) {
        socket.emit('error', { code: 'VALIDATION_ERROR', message: 'threadId is required' });
        return;
      }

      socket.join(`thread:${threadId}`);
    } catch (error) {
      console.error('thread:join error:', error);
      socket.emit('error', { code: 'INTERNAL_ERROR', message: 'Failed to join thread' });
    }
  });

  // --- thread:leave - Leave a thread room ---
  socket.on('thread:leave', async (payload: { threadId: string }) => {
    try {
      const { threadId } = payload;

      if (!threadId) {
        socket.emit('error', { code: 'VALIDATION_ERROR', message: 'threadId is required' });
        return;
      }

      socket.leave(`thread:${threadId}`);
    } catch (error) {
      console.error('thread:leave error:', error);
      socket.emit('error', { code: 'INTERNAL_ERROR', message: 'Failed to leave thread' });
    }
  });

  // --- thread:message - Send a message in a thread ---
  socket.on('thread:message', async (payload: {
    threadId: string;
    type: string;
    content: string;
    metadata?: Record<string, any>;
    replyToId?: string;
  }) => {
    try {
      const { threadId, type, content, metadata, replyToId } = payload;

      if (!threadId || !type || !content) {
        socket.emit('error', { code: 'VALIDATION_ERROR', message: 'threadId, type, and content are required' });
        return;
      }

      const message = await threadService.createThreadMessage(threadId, userId, {
        type,
        content,
        metadata,
        replyToId,
      });

      // Broadcast to all subscribers of this thread
      namespace.to(`thread:${threadId}`).emit('thread:message:new', message);
    } catch (error: any) {
      console.error('thread:message error:', error);

      const code = error.code || 'INTERNAL_ERROR';
      const errorMessage = error.message || 'Failed to send thread message';

      socket.emit('thread:message:error', {
        code,
        message: errorMessage,
      });
    }
  });

  // --- location:create - Create a new location sharing session ---
  socket.on('location:create', async (payload: { roomId: string }) => {
    try {
      const { roomId } = payload;

      if (!roomId) {
        socket.emit('error', { code: 'VALIDATION_ERROR', message: 'roomId is required' });
        return;
      }

      // Verify membership
      const member = await prisma.roomMember.findUnique({
        where: { userId_roomId: { userId, roomId } },
        select: { nickname: true },
      });

      if (!member) {
        socket.emit('error', { code: 'PERMISSION_DENIED', message: 'You are not a member of this room' });
        return;
      }

      // Create location session
      const session = await prisma.locationSession.create({
        data: {
          roomId,
          creatorId: userId,
        },
      });

      // Create system message in the room
      const systemMessage = await messageService.createMessage(roomId, userId, {
        type: 'system',
        content: `${member.nickname}님이 위치 공유를 시작했습니다`,
        metadata: { locationSessionId: session.id },
      });

      // Broadcast to the room
      namespace.to(roomId).emit('chat:message:new', {
        id: systemMessage.id,
        roomId: systemMessage.roomId,
        userId: systemMessage.userId,
        senderNickname: systemMessage.senderNickname,
        type: systemMessage.type,
        content: systemMessage.content,
        metadata: systemMessage.metadata,
        replyToId: null,
        replyTo: null,
        mentions: [],
        readCount: 0,
        createdAt: systemMessage.createdAt,
      });

      // Emit session created event
      namespace.to(roomId).emit('location:created', {
        session: {
          id: session.id,
          roomId: session.roomId,
          creatorId: session.creatorId,
          isActive: session.isActive,
          createdAt: session.createdAt,
        },
      });
    } catch (error) {
      console.error('location:create error:', error);
      socket.emit('error', { code: 'INTERNAL_ERROR', message: 'Failed to create location session' });
    }
  });

  // --- location:join - Join a location sharing session ---
  socket.on('location:join', async (payload: { sessionId: string }) => {
    try {
      const { sessionId } = payload;

      if (!sessionId) {
        socket.emit('error', { code: 'VALIDATION_ERROR', message: 'sessionId is required' });
        return;
      }

      const session = await prisma.locationSession.findUnique({
        where: { id: sessionId },
        select: { roomId: true, isActive: true },
      });

      if (!session || !session.isActive) {
        socket.emit('error', { code: 'NOT_FOUND', message: 'Location session not found or inactive' });
        return;
      }

      // Verify membership in the room and fetch avatar info
      const member = await prisma.roomMember.findUnique({
        where: { userId_roomId: { userId, roomId: session.roomId } },
        select: {
          nickname: true,
          profileType: true,
          user: {
            select: {
              avatarUrl: true,
              anonAvatarUrl: true,
            },
          },
        },
      });

      if (!member) {
        socket.emit('error', { code: 'PERMISSION_DENIED', message: 'You are not a member of this room' });
        return;
      }

      // Determine avatar based on profile type
      const avatarUrl = member.profileType === 'main'
        ? member.user.avatarUrl ?? null
        : member.user.anonAvatarUrl ?? null;

      const locationRoom = `location:${sessionId}`;
      socket.join(locationRoom);

      // Notify others in the session (include avatar for map display)
      socket.to(locationRoom).emit('location:user-joined', {
        sessionId,
        userId,
        nickname: member.nickname,
        avatarUrl,
      });
    } catch (error) {
      console.error('location:join error:', error);
      socket.emit('error', { code: 'INTERNAL_ERROR', message: 'Failed to join location session' });
    }
  });

  // --- location:leave - Leave a location sharing session ---
  socket.on('location:leave', async (payload: { sessionId: string }) => {
    try {
      const { sessionId } = payload;

      if (!sessionId) {
        socket.emit('error', { code: 'VALIDATION_ERROR', message: 'sessionId is required' });
        return;
      }

      const locationRoom = `location:${sessionId}`;
      socket.leave(locationRoom);

      // Notify others in the session
      socket.to(locationRoom).emit('location:user-left', {
        sessionId,
        userId,
      });
    } catch (error) {
      console.error('location:leave error:', error);
      socket.emit('error', { code: 'INTERNAL_ERROR', message: 'Failed to leave location session' });
    }
  });

  // --- location:update - Send location position update ---
  socket.on('location:update', async (payload: { sessionId: string; lat: number; lng: number }) => {
    try {
      const { sessionId, lat, lng } = payload;

      if (!sessionId || typeof lat !== 'number' || typeof lng !== 'number') {
        return;
      }

      // Get user nickname and avatar from room membership (cached)
      const cacheKey = `location:info:${userId}:${sessionId}`;
      let userInfo = await getCached<{ nickname: string; avatarUrl: string | null }>(cacheKey);

      if (userInfo === null) {
        const session = await prisma.locationSession.findUnique({
          where: { id: sessionId },
          select: { roomId: true },
        });

        if (!session) return;

        const member = await prisma.roomMember.findUnique({
          where: { userId_roomId: { userId, roomId: session.roomId } },
          select: {
            nickname: true,
            profileType: true,
            user: {
              select: {
                avatarUrl: true,
                anonAvatarUrl: true,
              },
            },
          },
        });

        if (!member) return;

        const avatarUrl = member.profileType === 'main'
          ? member.user.avatarUrl ?? null
          : member.user.anonAvatarUrl ?? null;

        userInfo = { nickname: member.nickname, avatarUrl };
        await setCache(cacheKey, userInfo, TYPING_NICKNAME_CACHE_TTL_MS);
      }

      const locationRoom = `location:${sessionId}`;

      // Broadcast position to all participants in the location session
      namespace.to(locationRoom).emit('location:position-update', {
        sessionId,
        userId,
        nickname: userInfo.nickname,
        avatarUrl: userInfo.avatarUrl,
        lat,
        lng,
        timestamp: Date.now(),
      });
    } catch (error) {
      console.error('location:update error:', error);
    }
  });

  // --- Handle disconnect: clean up location sessions ---
  // Note: Do NOT emit room:member:left on disconnect. Disconnecting (closing the
  // browser, losing network, etc.) does not mean the user left the room membership.
  // Users are auto-joined to all their room socket rooms on connection for
  // notifications. The REST POST /:id/leave route handles actual membership
  // removal and emits room:member:left appropriately.
  socket.on('disconnecting', () => {
    const rooms = Array.from(socket.rooms).filter((room) => room !== socket.id);

    for (const roomId of rooms) {
      // Only notify location sessions about user leaving
      if (roomId.startsWith('location:')) {
        const sessionId = roomId.replace('location:', '');
        socket.to(roomId).emit('location:user-left', {
          sessionId,
          userId,
        });
      }
    }
  });
}
