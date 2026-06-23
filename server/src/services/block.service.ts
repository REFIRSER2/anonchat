import prisma from '../lib/prisma';
import { AppError } from '../middleware/error.middleware';

export async function blockUser(
  blockerId: string,
  blockedId: string,
  roomId: string
): Promise<any> {
  if (blockerId === blockedId) {
    throw new AppError(400, 'VALIDATION_ERROR', 'You cannot block yourself');
  }

  // Verify the blocked user exists
  const blockedUser = await prisma.user.findUnique({
    where: { id: blockedId },
  });

  if (!blockedUser) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User to block not found');
  }

  // Verify the room exists
  const room = await prisma.room.findUnique({
    where: { id: roomId },
  });

  if (!room) {
    throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found');
  }

  // Check if already blocked
  const existingBlock = await prisma.userBlock.findUnique({
    where: {
      blockerId_blockedId_roomId: {
        blockerId,
        blockedId,
        roomId,
      },
    },
  });

  if (existingBlock) {
    throw new AppError(409, 'ALREADY_BLOCKED', 'User is already blocked in this room');
  }

  const block = await prisma.userBlock.create({
    data: {
      blockerId,
      blockedId,
      roomId,
    },
    select: {
      id: true,
      blockerId: true,
      blockedId: true,
      roomId: true,
      createdAt: true,
      blocked: {
        select: {
          id: true,
          nickname: true,
          avatarUrl: true,
        },
      },
    },
  });

  return block;
}

export async function unblockUser(
  blockId: string,
  userId: string
): Promise<void> {
  const block = await prisma.userBlock.findUnique({
    where: { id: blockId },
  });

  if (!block) {
    throw new AppError(404, 'BLOCK_NOT_FOUND', 'Block record not found');
  }

  if (block.blockerId !== userId) {
    throw new AppError(403, 'PERMISSION_DENIED', 'You can only unblock users you have blocked');
  }

  await prisma.userBlock.delete({
    where: { id: blockId },
  });
}

/**
 * Check if there is any block between two users (in any room).
 * Returns true if userA has blocked userB or userB has blocked userA.
 */
export async function isBlocked(userA: string, userB: string): Promise<boolean> {
  const block = await prisma.userBlock.findFirst({
    where: {
      OR: [
        { blockerId: userA, blockedId: userB },
        { blockerId: userB, blockedId: userA },
      ],
    },
    select: { id: true },
  });
  return !!block;
}

export async function getBlocks(userId: string): Promise<any[]> {
  const blocks = await prisma.userBlock.findMany({
    where: { blockerId: userId },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      blockerId: true,
      blockedId: true,
      roomId: true,
      createdAt: true,
      blocked: {
        select: {
          id: true,
          nickname: true,
          avatarUrl: true,
        },
      },
      room: {
        select: {
          id: true,
          title: true,
        },
      },
    },
  });

  return blocks;
}
