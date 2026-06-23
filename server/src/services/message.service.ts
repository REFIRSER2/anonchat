import prisma from '../lib/prisma';
import redis from '../lib/redis';
import { AppError } from '../middleware/error.middleware';

export interface CreateMessageData {
  type: string;
  content: string;
  metadata?: Record<string, any>;
  replyToId?: string;
}

export interface MessagePaginatedResult {
  data: any[];
  meta: {
    cursor: string | null;
    hasMore: boolean;
  };
}

export async function getMessages(
  roomId: string,
  cursor?: string,
  limit: number = 50
): Promise<MessagePaginatedResult> {
  const safeLimit = Math.min(limit, 100);

  // Run room verification, messages fetch, and member profileTypes in parallel
  const [room, messages, memberRows] = await Promise.all([
    prisma.room.findUnique({
      where: { id: roomId },
      select: { id: true },
    }),
    prisma.message.findMany({
      where: {
        roomId,
        deletedAt: null,
      },
      orderBy: { createdAt: 'desc' },
      take: safeLimit + 1,
      ...(cursor && {
        cursor: { id: cursor },
        skip: 1,
      }),
      select: {
        id: true,
        roomId: true,
        userId: true,
        senderNickname: true,
        type: true,
        content: true,
        metadata: true,
        replyToId: true,
        replyTo: {
          select: {
            id: true,
            senderNickname: true,
            content: true,
          },
        },
        user: {
          select: {
            avatarUrl: true,
            anonAvatarUrl: true,
            country: true,
          },
        },
        readCount: true,
        createdAt: true,
        editedAt: true,
        recalledAt: true,
        hiddenAt: true,
        hiddenBy: true,
      },
    }),
    prisma.roomMember.findMany({
      where: { roomId },
      select: { userId: true, profileType: true },
    }),
  ]);

  if (!room) {
    throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found');
  }

  const profileTypeMap = new Map(memberRows.map((m) => [m.userId, m.profileType]));

  // Flatten user avatar data into message and truncate replyTo
  const truncatedMessages = messages.map(({ user, ...msg }) => ({
    ...msg,
    senderAvatarUrl: user?.avatarUrl ?? null,
    senderAnonAvatarUrl: user?.anonAvatarUrl ?? null,
    senderCountry: user?.country ?? null,
    senderProfileType: profileTypeMap.get(msg.userId) ?? 'anonymous',
    replyTo: msg.replyTo
      ? {
          ...msg.replyTo,
          content: msg.replyTo.content.substring(0, 100),
        }
      : null,
  }));

  const hasMore = truncatedMessages.length > safeLimit;
  const data = hasMore ? truncatedMessages.slice(0, safeLimit) : truncatedMessages;
  const nextCursor = hasMore ? data[data.length - 1].id : null;

  return {
    data,
    meta: {
      cursor: nextCursor,
      hasMore,
    },
  };
}

export async function createMessage(
  roomId: string,
  userId: string,
  data: CreateMessageData
): Promise<any> {
  // Verify room exists and user is a member in parallel
  const [room, member] = await Promise.all([
    prisma.room.findUnique({
      where: { id: roomId },
      select: { id: true },
    }),
    prisma.roomMember.findUnique({
      where: {
        userId_roomId: { userId, roomId },
      },
    }),
  ]);

  if (!room) {
    throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found');
  }

  if (!member) {
    throw new AppError(403, 'PERMISSION_DENIED', 'You are not a member of this room');
  }

  if (member.isBanned) {
    throw new AppError(403, 'USER_BANNED', 'You are banned from this room');
  }

  if (member.isMuted) {
    // Check if mute has expired
    if (member.mutedUntil && new Date() < member.mutedUntil) {
      throw new AppError(403, 'USER_MUTED', 'You are currently muted in this room');
    }

    // Mute has expired, auto-unmute
    if (member.mutedUntil && new Date() >= member.mutedUntil) {
      await prisma.roomMember.update({
        where: { id: member.id },
        data: { isMuted: false, mutedUntil: null },
      });
    } else if (!member.mutedUntil) {
      // Indefinite mute (no expiry set)
      throw new AppError(403, 'USER_MUTED', 'You are currently muted in this room');
    }
  }

  const message = await prisma.message.create({
    data: {
      roomId,
      userId,
      senderNickname: member.nickname,
      type: data.type,
      content: data.content,
      metadata: data.metadata || undefined,
      replyToId: data.replyToId || undefined,
    },
    select: {
      id: true,
      roomId: true,
      userId: true,
      senderNickname: true,
      type: true,
      content: true,
      metadata: true,
      replyToId: true,
      replyTo: {
        select: {
          id: true,
          senderNickname: true,
          content: true,
        },
      },
      user: {
        select: {
          avatarUrl: true,
          anonAvatarUrl: true,
          country: true,
        },
      },
      readCount: true,
      createdAt: true,
      editedAt: true,
      recalledAt: true,
      hiddenAt: true,
      hiddenBy: true,
    },
  });

  const { user, ...msgData } = message;

  // XP 적립 (fire and forget - 실패해도 메시지 전송에 영향 없음)
  import('./room-level.service').then(({ addXp }) => {
    addXp(roomId, userId, 'message').catch(() => {});
  }).catch(() => {});

  return {
    ...msgData,
    senderAvatarUrl: user?.avatarUrl ?? null,
    senderAnonAvatarUrl: user?.anonAvatarUrl ?? null,
    senderCountry: user?.country ?? null,
    senderProfileType: member.profileType ?? 'anonymous',
    replyTo: message.replyTo
      ? {
          ...message.replyTo,
          content: message.replyTo.content.substring(0, 100),
        }
      : null,
  };
}

export async function deleteMessage(
  messageId: string,
  userId: string
): Promise<{ messageId: string; roomId: string }> {
  const message = await prisma.message.findUnique({
    where: { id: messageId },
    select: { id: true, userId: true, roomId: true, deletedAt: true },
  });

  if (!message) {
    throw new AppError(404, 'MESSAGE_NOT_FOUND', 'Message not found');
  }

  if (message.deletedAt) {
    throw new AppError(400, 'MESSAGE_ALREADY_DELETED', 'Message has already been deleted');
  }

  // Check if user is the message author
  if (message.userId !== userId) {
    // Check if user is an admin or owner in the room
    const member = await prisma.roomMember.findUnique({
      where: {
        userId_roomId: { userId, roomId: message.roomId },
      },
      select: { role: true },
    });

    if (!member || (member.role !== 'owner' && member.role !== 'admin')) {
      throw new AppError(403, 'PERMISSION_DENIED', 'You can only delete your own messages');
    }
  }

  // Soft delete
  await prisma.message.update({
    where: { id: messageId },
    data: { deletedAt: new Date() },
  });

  return { messageId, roomId: message.roomId };
}

export async function editMessage(
  messageId: string,
  userId: string,
  newContent: string,
): Promise<{ messageId: string; roomId: string; content: string; editedAt: Date }> {
  const message = await prisma.message.findUnique({
    where: { id: messageId },
    select: { id: true, userId: true, roomId: true, type: true, deletedAt: true },
  });

  if (!message) {
    throw new AppError(404, 'MESSAGE_NOT_FOUND', 'Message not found');
  }

  if (message.deletedAt) {
    throw new AppError(400, 'MESSAGE_DELETED', 'Cannot edit a deleted message');
  }

  // Only the author can edit their own messages
  if (message.userId !== userId) {
    throw new AppError(403, 'PERMISSION_DENIED', 'You can only edit your own messages');
  }

  // Only text messages can be edited
  if (message.type !== 'text') {
    throw new AppError(400, 'INVALID_TYPE', 'Only text messages can be edited');
  }

  const now = new Date();
  await prisma.message.update({
    where: { id: messageId },
    data: { content: newContent, editedAt: now },
  });

  return { messageId, roomId: message.roomId, content: newContent, editedAt: now };
}

export async function hideMessage(
  messageId: string,
  userId: string
): Promise<{ messageId: string; roomId: string }> {
  const message = await prisma.message.findUnique({
    where: { id: messageId },
    select: { id: true, userId: true, roomId: true, deletedAt: true, hiddenAt: true },
  });

  if (!message) {
    throw new AppError(404, 'MESSAGE_NOT_FOUND', 'Message not found');
  }

  if (message.deletedAt) {
    throw new AppError(400, 'MESSAGE_ALREADY_DELETED', 'Message has already been deleted');
  }

  if (message.hiddenAt) {
    throw new AppError(400, 'MESSAGE_ALREADY_HIDDEN', 'Message has already been hidden');
  }

  // Check if user is an admin or owner in the room
  const member = await prisma.roomMember.findUnique({
    where: {
      userId_roomId: { userId, roomId: message.roomId },
    },
    select: { role: true },
  });

  if (!member || (member.role !== 'owner' && member.role !== 'admin')) {
    throw new AppError(403, 'PERMISSION_DENIED', 'Only admins and owners can hide messages');
  }

  // Hide message
  await prisma.message.update({
    where: { id: messageId },
    data: { hiddenAt: new Date(), hiddenBy: userId },
  });

  return { messageId, roomId: message.roomId };
}

export async function recallMessage(
  messageId: string,
  userId: string
): Promise<{ messageId: string; roomId: string }> {
  const message = await prisma.message.findUnique({
    where: { id: messageId },
    select: { id: true, userId: true, roomId: true, createdAt: true, deletedAt: true, recalledAt: true },
  });

  if (!message) throw new AppError(404, 'MESSAGE_NOT_FOUND', 'Message not found');
  if (message.deletedAt) throw new AppError(400, 'MESSAGE_ALREADY_DELETED', 'Message has already been deleted');
  if (message.recalledAt) throw new AppError(400, 'MESSAGE_ALREADY_RECALLED', '이미 회수된 메시지입니다');
  if (message.userId !== userId) throw new AppError(403, 'PERMISSION_DENIED', '본인의 메시지만 회수할 수 있습니다');

  // 5분 이내 체크
  const fiveMinutesMs = 5 * 60 * 1000;
  if (Date.now() - message.createdAt.getTime() > fiveMinutesMs) {
    throw new AppError(400, 'RECALL_EXPIRED', '메시지 전송 후 5분이 지나 회수할 수 없습니다');
  }

  await prisma.message.update({
    where: { id: messageId },
    data: { recalledAt: new Date() },
  });

  return { messageId, roomId: message.roomId };
}

export async function getMessagesByUser(
  roomId: string,
  userId: string,
  limit: number = 50
): Promise<any[]> {
  const safeLimit = Math.min(limit, 50);

  // Room verification and message fetch in parallel
  const [room, messages] = await Promise.all([
    prisma.room.findUnique({
      where: { id: roomId },
      select: { id: true },
    }),
    prisma.message.findMany({
      where: {
        roomId,
        userId,
        deletedAt: null,
      },
      orderBy: { createdAt: 'desc' },
      take: safeLimit,
      select: {
        id: true,
        roomId: true,
        userId: true,
        senderNickname: true,
        type: true,
        content: true,
        metadata: true,
        createdAt: true,
      },
    }),
  ]);

  if (!room) {
    throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found');
  }

  return messages;
}

/**
 * Mark a single message as read by a specific user.
 * Uses Redis Set for deduplication - same user reading same message won't increment twice.
 * Redis key expires after 7 days to avoid unbounded growth.
 */
export async function updateReadCount(
  messageId: string,
  userId: string
): Promise<{ messageId: string; readCount: number } | null> {
  try {
    const redisKey = `msg:readers:${messageId}`;
    const added = await redis.sadd(redisKey, userId);

    if (added === 0) {
      // User already read this message, return current count without incrementing
      const msg = await prisma.message.findUnique({
        where: { id: messageId },
        select: { id: true, readCount: true },
      });
      return msg ? { messageId: msg.id, readCount: msg.readCount } : null;
    }

    // First time this user reads this message - increment
    await redis.expire(redisKey, 7 * 24 * 60 * 60); // 7 days TTL

    const updated = await prisma.message.update({
      where: { id: messageId },
      data: { readCount: { increment: 1 } },
      select: { id: true, readCount: true },
    });

    return {
      messageId: updated.id,
      readCount: updated.readCount,
    };
  } catch (error: any) {
    if (error?.code === 'P2025') {
      return null;
    }
    throw error;
  }
}

/**
 * Batch mark all unread messages in a room as read by a specific user.
 * Finds messages created after the user's lastReadAt and before/at the target message.
 * Returns list of updated message readCounts for broadcasting.
 */
export async function batchMarkMessagesAsRead(
  roomId: string,
  userId: string,
  upToMessageId: string
): Promise<{ messageId: string; readCount: number }[]> {
  // Get the target message to know its timestamp
  const targetMsg = await prisma.message.findUnique({
    where: { id: upToMessageId },
    select: { createdAt: true },
  });
  if (!targetMsg) return [];

  // Get user's lastReadAt for this room
  const member = await prisma.roomMember.findUnique({
    where: { userId_roomId: { userId, roomId } },
    select: { lastReadAt: true },
  });

  // Find all messages that need to be marked as read
  const whereClause: any = {
    roomId,
    userId: { not: userId }, // Don't count own messages
    deletedAt: null,
    createdAt: { lte: targetMsg.createdAt },
  };

  if (member?.lastReadAt) {
    whereClause.createdAt = {
      gt: member.lastReadAt,
      lte: targetMsg.createdAt,
    };
  }

  const unreadMessages = await prisma.message.findMany({
    where: whereClause,
    select: { id: true },
    orderBy: { createdAt: 'asc' },
    take: 200, // Limit to prevent excessive processing
  });

  if (unreadMessages.length === 0) return [];

  // Bulk Redis deduplication: check which messages this user hasn't read yet
  const newlyRead: string[] = [];
  for (const msg of unreadMessages) {
    const redisKey = `msg:readers:${msg.id}`;
    const added = await redis.sadd(redisKey, userId);
    if (added === 1) {
      await redis.expire(redisKey, 7 * 24 * 60 * 60); // 7 days TTL
      newlyRead.push(msg.id);
    }
  }

  if (newlyRead.length === 0) return [];

  // Single bulk DB increment instead of N individual updates
  await prisma.message.updateMany({
    where: { id: { in: newlyRead } },
    data: { readCount: { increment: 1 } },
  });

  // Fetch updated readCounts for broadcasting
  const updatedMsgs = await prisma.message.findMany({
    where: { id: { in: newlyRead } },
    select: { id: true, readCount: true },
  });

  return updatedMsgs.map((m) => ({ messageId: m.id, readCount: m.readCount }));
}

/**
 * Get files uploaded by a specific user in a room (images, files, videos).
 * Supports cursor-based pagination.
 */
export async function getUserFilesInRoom(
  roomId: string,
  userId: string,
  cursor?: string,
  limit: number = 20
): Promise<{ files: any[]; nextCursor: string | null }> {
  const safeLimit = Math.min(limit, 50);

  const messages = await prisma.message.findMany({
    where: {
      roomId,
      userId,
      deletedAt: null,
      hiddenAt: null,
      type: { in: ['image', 'file', 'video'] },
    },
    orderBy: { createdAt: 'desc' },
    take: safeLimit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    select: {
      id: true,
      type: true,
      content: true,
      metadata: true,
      createdAt: true,
    },
  });

  const hasMore = messages.length > safeLimit;
  const items = hasMore ? messages.slice(0, safeLimit) : messages;

  return {
    files: items,
    nextCursor: hasMore ? items[items.length - 1].id : null,
  };
}
