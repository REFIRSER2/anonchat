import prisma from '../lib/prisma';
import { AppError } from '../middleware/error.middleware';
import { getCached, setCache, invalidateCache } from '../lib/cache';
import { isBlocked } from './block.service';

export async function createInvitation(
  roomId: string,
  inviterId: string,
  inviteeId: string
): Promise<any> {
  // Verify room exists and is private/dm
  const room = await prisma.room.findUnique({ where: { id: roomId } });
  if (!room) throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found');
  if (room.roomType === 'open') throw new AppError(400, 'INVALID_ROOM_TYPE', 'Cannot invite to open rooms');

  // Verify inviter is a member
  const inviterMember = await prisma.roomMember.findUnique({
    where: { userId_roomId: { userId: inviterId, roomId } },
  });
  if (!inviterMember) throw new AppError(403, 'NOT_A_MEMBER', 'You are not a member of this room');

  // Verify invitee exists
  const invitee = await prisma.user.findUnique({ where: { id: inviteeId } });
  if (!invitee) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');

  // Check if blocked (either direction)
  if (await isBlocked(inviterId, inviteeId)) {
    throw new AppError(403, 'USER_BLOCKED', 'Cannot invite a blocked user');
  }

  // Check if already a member
  const existingMember = await prisma.roomMember.findUnique({
    where: { userId_roomId: { userId: inviteeId, roomId } },
  });
  if (existingMember) throw new AppError(409, 'ALREADY_MEMBER', 'User is already a member');

  // Check if invitation already pending
  const existingInvite = await prisma.roomInvitation.findUnique({
    where: { roomId_inviteeId: { roomId, inviteeId } },
  });
  if (existingInvite && existingInvite.status === 'pending' && existingInvite.expiresAt > new Date()) {
    throw new AppError(409, 'INVITATION_EXISTS', 'An invitation is already pending');
  }

  // Delete old invitation if exists
  if (existingInvite) {
    await prisma.roomInvitation.delete({ where: { id: existingInvite.id } });
  }

  const invitation = await prisma.roomInvitation.create({
    data: {
      roomId,
      inviterId,
      inviteeId,
      status: 'pending',
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
    },
  });

  // Invalidate invitee's invitation cache
  await invalidateCache(`invitations:${inviteeId}`);

  return invitation;
}

export async function getMyInvitations(userId: string): Promise<any[]> {
  const cacheKey = `invitations:${userId}`;
  const cached = await getCached<any[]>(cacheKey);
  if (cached) return cached;

  const invitations = await prisma.roomInvitation.findMany({
    where: {
      inviteeId: userId,
      status: 'pending',
      expiresAt: { gt: new Date() },
    },
    include: {
      room: {
        select: {
          id: true,
          title: true,
          description: true,
          logoImageUrl: true,
          memberCount: true,
          roomType: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  await setCache(cacheKey, invitations, 30 * 1000); // 30 seconds
  return invitations;
}

export async function acceptInvitation(
  invitationId: string,
  userId: string,
  nickname: string
): Promise<any> {
  const invitation = await prisma.roomInvitation.findUnique({
    where: { id: invitationId },
  });

  if (!invitation) throw new AppError(404, 'INVITATION_NOT_FOUND', 'Invitation not found');
  if (invitation.inviteeId !== userId) throw new AppError(403, 'PERMISSION_DENIED', 'This invitation is not for you');
  if (invitation.status !== 'pending') throw new AppError(400, 'INVITATION_NOT_PENDING', 'Invitation is no longer pending');
  if (invitation.expiresAt < new Date()) throw new AppError(400, 'INVITATION_EXPIRED', 'Invitation has expired');

  const result = await prisma.$transaction(async (tx) => {
    // Update invitation status
    await tx.roomInvitation.update({
      where: { id: invitationId },
      data: { status: 'accepted' },
    });

    // Add as member
    const member = await tx.roomMember.create({
      data: {
        userId,
        roomId: invitation.roomId,
        nickname,
        role: 'member',
      },
    });

    // Increment member count
    await tx.room.update({
      where: { id: invitation.roomId },
      data: { memberCount: { increment: 1 } },
    });

    return member;
  });

  // Invalidate user's invitation cache
  await invalidateCache(`invitations:${userId}`);

  return result;
}

export async function declineInvitation(
  invitationId: string,
  userId: string
): Promise<void> {
  const invitation = await prisma.roomInvitation.findUnique({
    where: { id: invitationId },
  });

  if (!invitation) throw new AppError(404, 'INVITATION_NOT_FOUND', 'Invitation not found');
  if (invitation.inviteeId !== userId) throw new AppError(403, 'PERMISSION_DENIED', 'This invitation is not for you');

  await prisma.roomInvitation.update({
    where: { id: invitationId },
    data: { status: 'declined' },
  });

  // Invalidate user's invitation cache
  await invalidateCache(`invitations:${userId}`);
}

export async function searchUsers(query: string, currentUserId: string): Promise<any[]> {
  if (!query || query.length < 2) return [];

  const trimmed = query.trim();

  // Check if query looks like a tag (e.g., "ABCD-1234" or "#ABCD-1234")
  const tagQuery = trimmed.replace(/^#/, '');
  const isTagSearch = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(tagQuery);

  // Check if query looks like a phone number
  const isPhoneSearch = /^0\d{9,10}$/.test(trimmed);

  if (isTagSearch) {
    // Exact match for tag (case-insensitive)
    const users = await prisma.user.findMany({
      where: {
        id: { not: currentUserId },
        uniqueTag: { equals: tagQuery.toUpperCase(), mode: 'insensitive' },
      },
      select: {
        id: true,
        nickname: true,
        avatarUrl: true,
        uniqueTag: true,
        statusText: true,
      },
      take: 20,
    });
    return users;
  }

  if (isPhoneSearch) {
    // Exact match for phone number
    const users = await prisma.user.findMany({
      where: {
        id: { not: currentUserId },
        phone: trimmed,
      },
      select: {
        id: true,
        nickname: true,
        avatarUrl: true,
        uniqueTag: true,
        statusText: true,
      },
      take: 20,
    });
    return users;
  }

  // Default: nickname search (partial match)
  const users = await prisma.user.findMany({
    where: {
      AND: [
        { id: { not: currentUserId } },
        {
          OR: [
            { nickname: { contains: trimmed, mode: 'insensitive' } },
            { email: { contains: trimmed, mode: 'insensitive' } },
          ],
        },
      ],
    },
    select: {
      id: true,
      nickname: true,
      avatarUrl: true,
      uniqueTag: true,
      statusText: true,
    },
    take: 20,
  });

  return users;
}

