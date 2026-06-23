import prisma from '../lib/prisma';
import { AppError } from '../middleware/error.middleware';

export interface CreateThreadMessageData {
  type: string;
  content: string;
  metadata?: Record<string, any>;
  replyToId?: string;
}

export interface ThreadMessagePaginatedResult {
  data: any[];
  meta: {
    cursor: string | null;
    hasMore: boolean;
  };
}

export async function createThread(
  roomId: string,
  parentMessageId: string,
  title: string,
  creatorId: string
) {
  // Verify the parent message exists and belongs to this room
  const parentMessage = await prisma.message.findUnique({
    where: { id: parentMessageId },
  });

  if (!parentMessage) {
    throw new AppError(404, 'MESSAGE_NOT_FOUND', 'Parent message not found');
  }

  if (parentMessage.roomId !== roomId) {
    throw new AppError(400, 'INVALID_MESSAGE', 'Message does not belong to this room');
  }

  // Check no existing thread on this message
  const existingThread = await prisma.thread.findUnique({
    where: { parentMsgId: parentMessageId },
  });

  if (existingThread) {
    throw new AppError(409, 'THREAD_EXISTS', 'A thread already exists for this message');
  }

  // Verify creator is a room member
  const member = await prisma.roomMember.findUnique({
    where: {
      userId_roomId: { userId: creatorId, roomId },
    },
  });

  if (!member) {
    throw new AppError(403, 'PERMISSION_DENIED', 'You are not a member of this room');
  }

  if (member.isBanned) {
    throw new AppError(403, 'USER_BANNED', 'You are banned from this room');
  }

  // Create thread and auto-add creator as ThreadMember in a transaction
  const thread = await prisma.$transaction(async (tx) => {
    const newThread = await tx.thread.create({
      data: {
        roomId,
        parentMsgId: parentMessageId,
        title,
        creatorId,
      },
    });

    await tx.threadMember.create({
      data: {
        threadId: newThread.id,
        userId: creatorId,
      },
    });

    return newThread;
  });

  // Return thread with members included
  return prisma.thread.findUnique({
    where: { id: thread.id },
    include: {
      members: { select: { userId: true } },
    },
  });
}

export async function createStandaloneThread(
  roomId: string,
  title: string,
  creatorId: string
) {
  // Verify room exists
  const room = await prisma.room.findUnique({ where: { id: roomId } });
  if (!room) throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found');

  // Verify creator is a room member
  const member = await prisma.roomMember.findUnique({
    where: { userId_roomId: { userId: creatorId, roomId } },
  });
  if (!member) throw new AppError(403, 'PERMISSION_DENIED', 'You are not a member of this room');
  if (member.isBanned) throw new AppError(403, 'USER_BANNED', 'You are banned from this room');

  // Create thread (no parent message needed)
  const thread = await prisma.$transaction(async (tx) => {
    const newThread = await tx.thread.create({
      data: {
        roomId,
        title,
        creatorId,
      },
    });

    await tx.threadMember.create({
      data: {
        threadId: newThread.id,
        userId: creatorId,
      },
    });

    return newThread;
  });

  return prisma.thread.findUnique({
    where: { id: thread.id },
    include: {
      members: { select: { userId: true } },
    },
  });
}

export async function getThreads(roomId: string) {
  return prisma.thread.findMany({
    where: {
      roomId,
      isArchived: false,
    },
    orderBy: { lastActiveAt: 'desc' },
    include: {
      members: {
        select: { userId: true },
      },
      messages: {
        take: 1,
        orderBy: { createdAt: 'desc' },
        select: {
          content: true,
          senderNickname: true,
          createdAt: true,
        },
      },
      _count: {
        select: { messages: true, members: true },
      },
    },
  });
}

export async function getThread(threadId: string) {
  const thread = await prisma.thread.findUnique({
    where: { id: threadId },
    include: {
      members: { select: { userId: true } },
    },
  });

  if (!thread) {
    throw new AppError(404, 'THREAD_NOT_FOUND', 'Thread not found');
  }

  return thread;
}

export async function getThreadMessages(
  threadId: string,
  cursor?: string,
  limit: number = 50
): Promise<ThreadMessagePaginatedResult> {
  const safeLimit = Math.min(limit, 100);

  // Verify thread exists
  const thread = await prisma.thread.findUnique({
    where: { id: threadId },
  });

  if (!thread) {
    throw new AppError(404, 'THREAD_NOT_FOUND', 'Thread not found');
  }

  const messages = await prisma.threadMessage.findMany({
    where: {
      threadId,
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
      threadId: true,
      userId: true,
      senderNickname: true,
      type: true,
      content: true,
      metadata: true,
      replyToId: true,
      createdAt: true,
    },
  });

  const hasMore = messages.length > safeLimit;
  const data = hasMore ? messages.slice(0, safeLimit) : messages;
  const nextCursor = hasMore ? data[data.length - 1].id : null;

  return {
    data,
    meta: {
      cursor: nextCursor,
      hasMore,
    },
  };
}

export async function createThreadMessage(
  threadId: string,
  userId: string,
  data: CreateThreadMessageData
) {
  // Verify thread exists and is not archived
  const thread = await prisma.thread.findUnique({
    where: { id: threadId },
  });

  if (!thread) {
    throw new AppError(404, 'THREAD_NOT_FOUND', 'Thread not found');
  }

  if (thread.isArchived) {
    throw new AppError(403, 'THREAD_ARCHIVED', 'This thread is archived');
  }

  // Verify user is a member of the room
  const member = await prisma.roomMember.findUnique({
    where: {
      userId_roomId: { userId, roomId: thread.roomId },
    },
  });

  if (!member) {
    throw new AppError(403, 'PERMISSION_DENIED', 'You are not a member of this room');
  }

  if (member.isBanned) {
    throw new AppError(403, 'USER_BANNED', 'You are banned from this room');
  }

  if (member.isMuted) {
    if (member.mutedUntil && new Date() < member.mutedUntil) {
      throw new AppError(403, 'USER_MUTED', 'You are currently muted in this room');
    }

    if (!member.mutedUntil) {
      throw new AppError(403, 'USER_MUTED', 'You are currently muted in this room');
    }

    // Mute has expired, auto-unmute
    if (member.mutedUntil && new Date() >= member.mutedUntil) {
      await prisma.roomMember.update({
        where: { id: member.id },
        data: { isMuted: false, mutedUntil: null },
      });
    }
  }

  // Check thread-level send permission (OR with role permission)
  // Allow if: room role is owner/admin OR thread-level canSend is true (or no thread member record)
  const threadMember = await prisma.threadMember.findUnique({
    where: { threadId_userId: { threadId, userId } },
  });
  const isRoomPrivileged = member.role === 'owner' || member.role === 'admin';
  if (threadMember && !threadMember.canSend && !isRoomPrivileged) {
    throw new AppError(403, 'THREAD_SEND_DENIED', 'You cannot send messages in this thread');
  }

  // Create message, increment messageCount, update lastActiveAt, upsert ThreadMember
  const message = await prisma.$transaction(async (tx) => {
    const threadMessage = await tx.threadMessage.create({
      data: {
        threadId,
        userId,
        senderNickname: member.nickname,
        type: data.type,
        content: data.content,
        metadata: data.metadata || undefined,
        replyToId: data.replyToId || undefined,
      },
      select: {
        id: true,
        threadId: true,
        userId: true,
        senderNickname: true,
        type: true,
        content: true,
        metadata: true,
        replyToId: true,
        createdAt: true,
      },
    });

    await tx.thread.update({
      where: { id: threadId },
      data: {
        messageCount: { increment: 1 },
        lastActiveAt: new Date(),
      },
    });

    // Auto-upsert the user as a ThreadMember
    await tx.threadMember.upsert({
      where: {
        threadId_userId: { threadId, userId },
      },
      create: {
        threadId,
        userId,
      },
      update: {},
    });

    return threadMessage;
  });

  return message;
}

export async function updateThread(
  threadId: string,
  userId: string,
  updates: { title?: string; isArchived?: boolean }
) {
  // Verify thread exists
  const thread = await prisma.thread.findUnique({
    where: { id: threadId },
  });

  if (!thread) {
    throw new AppError(404, 'THREAD_NOT_FOUND', 'Thread not found');
  }

  // Only creator or room admin/owner can update
  if (thread.creatorId !== userId) {
    const member = await prisma.roomMember.findUnique({
      where: {
        userId_roomId: { userId, roomId: thread.roomId },
      },
    });

    if (!member || (member.role !== 'owner' && member.role !== 'admin')) {
      throw new AppError(403, 'PERMISSION_DENIED', 'Only the thread creator or room admin can update this thread');
    }
  }

  const dataToUpdate: Record<string, any> = {};
  if (updates.title !== undefined) dataToUpdate.title = updates.title;
  if (updates.isArchived !== undefined) dataToUpdate.isArchived = updates.isArchived;

  return prisma.thread.update({
    where: { id: threadId },
    data: dataToUpdate,
    include: {
      members: { select: { userId: true } },
    },
  });
}

export async function getThreadMembers(threadId: string) {
  const thread = await prisma.thread.findUnique({ where: { id: threadId } });
  if (!thread) throw new AppError(404, 'THREAD_NOT_FOUND', 'Thread not found');

  const members = await prisma.threadMember.findMany({
    where: { threadId },
    select: {
      userId: true,
      canView: true,
      canJoin: true,
      canSend: true,
      joinedAt: true,
    },
  });

  // Get room members to resolve nicknames
  const roomMembers = await prisma.roomMember.findMany({
    where: {
      roomId: thread.roomId,
      userId: { in: members.map(m => m.userId) },
    },
    select: { userId: true, nickname: true },
  });

  const nicknameMap = new Map(roomMembers.map(rm => [rm.userId, rm.nickname]));

  return members.map(m => ({
    ...m,
    nickname: nicknameMap.get(m.userId) || 'Unknown',
  }));
}

export async function updateThreadMemberPermission(
  threadId: string,
  requesterId: string,
  targetUserId: string,
  permissions: { canView?: boolean; canJoin?: boolean; canSend?: boolean }
) {
  // Verify thread exists
  const thread = await prisma.thread.findUnique({ where: { id: threadId } });
  if (!thread) throw new AppError(404, 'THREAD_NOT_FOUND', 'Thread not found');

  // Only thread creator or room owner/admin can manage permissions
  if (thread.creatorId !== requesterId) {
    const member = await prisma.roomMember.findUnique({
      where: { userId_roomId: { userId: requesterId, roomId: thread.roomId } },
    });
    if (!member || (member.role !== 'owner' && member.role !== 'admin')) {
      throw new AppError(403, 'PERMISSION_DENIED', 'Only thread creator or room admin can manage thread permissions');
    }
  }

  // Upsert the target member with permissions
  return prisma.threadMember.upsert({
    where: { threadId_userId: { threadId, userId: targetUserId } },
    create: {
      threadId,
      userId: targetUserId,
      canView: permissions.canView ?? true,
      canJoin: permissions.canJoin ?? true,
      canSend: permissions.canSend ?? true,
    },
    update: {
      ...(permissions.canView !== undefined && { canView: permissions.canView }),
      ...(permissions.canJoin !== undefined && { canJoin: permissions.canJoin }),
      ...(permissions.canSend !== undefined && { canSend: permissions.canSend }),
    },
  });
}

export async function addThreadMember(threadId: string, userId: string) {
  const thread = await prisma.thread.findUnique({ where: { id: threadId } });
  if (!thread) throw new AppError(404, 'THREAD_NOT_FOUND', 'Thread not found');

  return prisma.threadMember.upsert({
    where: { threadId_userId: { threadId, userId } },
    create: { threadId, userId },
    update: {},
  });
}

export async function removeThreadMember(threadId: string, requesterId: string, targetUserId: string) {
  const thread = await prisma.thread.findUnique({ where: { id: threadId } });
  if (!thread) throw new AppError(404, 'THREAD_NOT_FOUND', 'Thread not found');

  // Only thread creator or room owner/admin can remove members
  if (thread.creatorId !== requesterId && targetUserId !== requesterId) {
    const member = await prisma.roomMember.findUnique({
      where: { userId_roomId: { userId: requesterId, roomId: thread.roomId } },
    });
    if (!member || (member.role !== 'owner' && member.role !== 'admin')) {
      throw new AppError(403, 'PERMISSION_DENIED', 'Only thread creator or room admin can remove thread members');
    }
  }

  return prisma.threadMember.deleteMany({
    where: { threadId, userId: targetUserId },
  });
}
