import prisma from '../lib/prisma';
import { AppError } from '../middleware/error.middleware';
import { isBlocked } from './block.service';

// Shared select for user info in friendships (includes both main and anon fields)
const FRIEND_USER_SELECT = {
  id: true,
  nickname: true,
  avatarUrl: true,
  uniqueTag: true,
  statusText: true,
  country: true,
  lastActiveAt: true,
  anonNickname: true,
  anonAvatarUrl: true,
  anonStatusText: true,
} as const;

/**
 * Map user data based on profileType.
 * For anonymous friendships, mask main profile and only show anon fields.
 */
function mapFriendUser(user: any, profileType: string) {
  if (profileType === 'anonymous') {
    return {
      id: user.id,
      nickname: user.anonNickname || user.nickname,
      avatarUrl: user.anonAvatarUrl || null,
      uniqueTag: '', // Hidden for anonymous
      statusText: user.anonStatusText || '',
      country: null,
      lastActiveAt: user.lastActiveAt,
    };
  }
  return {
    id: user.id,
    nickname: user.nickname,
    avatarUrl: user.avatarUrl,
    uniqueTag: user.uniqueTag,
    statusText: user.statusText,
    country: user.country,
    lastActiveAt: user.lastActiveAt,
    anonNickname: user.anonNickname,
    anonAvatarUrl: user.anonAvatarUrl,
    anonStatusText: user.anonStatusText,
  };
}

function mapFriendship(f: any) {
  return {
    ...f,
    requester: f.requester ? mapFriendUser(f.requester, f.profileType) : undefined,
    addressee: f.addressee ? mapFriendUser(f.addressee, f.profileType) : undefined,
  };
}

// ─── Friend Requests ───────────────────────────────────

export async function sendRequest(requesterId: string, addresseeId: string, profileType: string = 'main') {
  if (requesterId === addresseeId) {
    throw new AppError(400, 'INVALID_REQUEST', 'Cannot send a friend request to yourself');
  }

  // Check if addressee exists
  const addressee = await prisma.user.findUnique({ where: { id: addresseeId }, select: { id: true } });
  if (!addressee) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  }

  // Check if blocked (either direction via UserBlock)
  if (await isBlocked(requesterId, addresseeId)) {
    throw new AppError(403, 'USER_BLOCKED', 'Cannot send friend request to this user');
  }

  // Check for existing friendship for this specific profileType
  const existing = await prisma.friendship.findFirst({
    where: {
      profileType,
      OR: [
        { requesterId, addresseeId },
        { requesterId: addresseeId, addresseeId: requesterId },
      ],
    },
  });

  if (existing) {
    if (existing.status === 'accepted') {
      throw new AppError(409, 'ALREADY_FRIENDS', 'You are already friends with this user on this profile');
    }
    if (existing.status === 'blocked') {
      throw new AppError(403, 'USER_BLOCKED', 'Cannot send friend request to this user');
    }
    if (existing.status === 'pending') {
      throw new AppError(409, 'REQUEST_EXISTS', 'A pending friend request already exists for this profile');
    }
  }

  const friendship = await prisma.friendship.create({
    data: {
      requesterId,
      addresseeId,
      profileType,
      status: 'pending',
    },
    include: {
      requester: { select: FRIEND_USER_SELECT },
      addressee: { select: FRIEND_USER_SELECT },
    },
  });

  return mapFriendship(friendship);
}

export async function acceptRequest(friendshipId: string, userId: string) {
  const friendship = await prisma.friendship.findUnique({ where: { id: friendshipId } });

  if (!friendship) {
    throw new AppError(404, 'NOT_FOUND', 'Friend request not found');
  }

  if (friendship.addresseeId !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'Only the recipient can accept a friend request');
  }

  if (friendship.status !== 'pending') {
    throw new AppError(400, 'INVALID_STATUS', 'This request is no longer pending');
  }

  const updated = await prisma.friendship.update({
    where: { id: friendshipId },
    data: { status: 'accepted' },
    include: {
      requester: { select: FRIEND_USER_SELECT },
      addressee: { select: FRIEND_USER_SELECT },
    },
  });

  return mapFriendship(updated);
}

export async function declineRequest(friendshipId: string, userId: string) {
  const friendship = await prisma.friendship.findUnique({ where: { id: friendshipId } });

  if (!friendship) {
    throw new AppError(404, 'NOT_FOUND', 'Friend request not found');
  }

  if (friendship.addresseeId !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'Only the recipient can decline a friend request');
  }

  if (friendship.status !== 'pending') {
    throw new AppError(400, 'INVALID_STATUS', 'This request is no longer pending');
  }

  await prisma.friendship.delete({ where: { id: friendshipId } });

  return friendship;
}

export async function removeFriend(userId: string, friendId: string, profileType?: string) {
  const where: any = {
    status: 'accepted',
    OR: [
      { requesterId: userId, addresseeId: friendId },
      { requesterId: friendId, addresseeId: userId },
    ],
  };

  if (profileType) {
    where.profileType = profileType;
  }

  const friendship = await prisma.friendship.findFirst({ where });

  if (!friendship) {
    throw new AppError(404, 'NOT_FOUND', 'Friendship not found');
  }

  // Also remove from any friend groups
  await prisma.$transaction([
    prisma.friendGroupMember.deleteMany({
      where: {
        friendId,
        group: { userId },
      },
    }),
    prisma.friendGroupMember.deleteMany({
      where: {
        friendId: userId,
        group: { userId: friendId },
      },
    }),
    prisma.friendship.delete({ where: { id: friendship.id } }),
  ]);
}

export async function areFriends(userA: string, userB: string, profileType?: string): Promise<boolean> {
  if (userA === userB) return true;
  const where: any = {
    status: 'accepted',
    OR: [
      { requesterId: userA, addresseeId: userB },
      { requesterId: userB, addresseeId: userA },
    ],
  };
  if (profileType) {
    where.profileType = profileType;
  }
  const f = await prisma.friendship.findFirst({
    where,
    select: { id: true },
  });
  return !!f;
}

export async function getFriends(userId: string, profileType?: string) {
  const where: any = {
    status: 'accepted',
    OR: [
      { requesterId: userId },
      { addresseeId: userId },
    ],
  };
  if (profileType) {
    where.profileType = profileType;
  }

  const friendships = await prisma.friendship.findMany({
    where,
    include: {
      requester: { select: FRIEND_USER_SELECT },
      addressee: { select: FRIEND_USER_SELECT },
    },
  });

  return friendships.map(mapFriendship);
}

export async function getPendingRequests(userId: string) {
  const friendships = await prisma.friendship.findMany({
    where: {
      addresseeId: userId,
      status: 'pending',
    },
    include: {
      requester: { select: FRIEND_USER_SELECT },
    },
    orderBy: { createdAt: 'desc' },
  });

  return friendships.map(mapFriendship);
}

export async function getSentRequests(userId: string) {
  const friendships = await prisma.friendship.findMany({
    where: {
      requesterId: userId,
      status: 'pending',
    },
    include: {
      addressee: { select: FRIEND_USER_SELECT },
    },
    orderBy: { createdAt: 'desc' },
  });

  return friendships.map(mapFriendship);
}

// ─── Contact Sync ─────────────────────────────────────

/**
 * Look up which phone numbers from the user's contact list are registered.
 * Returns matching users excluding self, existing friends, and blocked users.
 * Max 500 phones per request for performance.
 */
export async function syncContacts(userId: string, phones: string[]) {
  if (!phones.length) return [];

  // Normalize phone numbers: strip spaces, dashes, country code prefix
  const normalized = phones
    .map((p) => p.replace(/[\s\-()]/g, ''))
    .filter((p) => p.length >= 8 && p.length <= 15);

  if (!normalized.length) return [];

  // Get existing friend IDs (both accepted and pending)
  const existingFriendships = await prisma.friendship.findMany({
    where: {
      OR: [
        { requesterId: userId },
        { addresseeId: userId },
      ],
    },
    select: { requesterId: true, addresseeId: true },
  });

  const excludeIds = new Set<string>([userId]);
  for (const f of existingFriendships) {
    excludeIds.add(f.requesterId);
    excludeIds.add(f.addresseeId);
  }

  // Get globally blocked user IDs (either direction)
  const blocks = await prisma.userBlock.findMany({
    where: {
      OR: [
        { blockerId: userId },
        { blockedId: userId },
      ],
    },
    select: { blockerId: true, blockedId: true },
  });

  for (const b of blocks) {
    excludeIds.add(b.blockerId);
    excludeIds.add(b.blockedId);
  }

  // Find registered users matching these phone numbers
  const users = await prisma.user.findMany({
    where: {
      phone: { in: normalized },
      id: { notIn: Array.from(excludeIds) },
    },
    select: {
      id: true,
      nickname: true,
      avatarUrl: true,
      uniqueTag: true,
      statusText: true,
      phone: true,
    },
  });

  return users;
}

// ─── Friend Groups ─────────────────────────────────────

export async function createGroup(userId: string, name: string) {
  const count = await prisma.friendGroup.count({ where: { userId } });

  return prisma.friendGroup.create({
    data: {
      userId,
      name,
      order: count,
    },
  });
}

export async function updateGroup(groupId: string, userId: string, data: { name?: string; order?: number }) {
  const group = await prisma.friendGroup.findUnique({ where: { id: groupId } });

  if (!group) {
    throw new AppError(404, 'NOT_FOUND', 'Friend group not found');
  }

  if (group.userId !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only update your own groups');
  }

  return prisma.friendGroup.update({
    where: { id: groupId },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.order !== undefined && { order: data.order }),
    },
  });
}

export async function deleteGroup(groupId: string, userId: string) {
  const group = await prisma.friendGroup.findUnique({ where: { id: groupId } });

  if (!group) {
    throw new AppError(404, 'NOT_FOUND', 'Friend group not found');
  }

  if (group.userId !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only delete your own groups');
  }

  await prisma.friendGroup.delete({ where: { id: groupId } });
}

export async function getGroups(userId: string) {
  return prisma.friendGroup.findMany({
    where: { userId },
    include: {
      _count: {
        select: { members: true },
      },
    },
    orderBy: { order: 'asc' },
  });
}

export async function addToGroup(groupId: string, userId: string, friendId: string) {
  const group = await prisma.friendGroup.findUnique({ where: { id: groupId } });

  if (!group) {
    throw new AppError(404, 'NOT_FOUND', 'Friend group not found');
  }

  if (group.userId !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only manage your own groups');
  }

  // Verify friendship exists and is accepted (any profileType counts)
  const friendship = await prisma.friendship.findFirst({
    where: {
      status: 'accepted',
      OR: [
        { requesterId: userId, addresseeId: friendId },
        { requesterId: friendId, addresseeId: userId },
      ],
    },
  });

  if (!friendship) {
    throw new AppError(400, 'NOT_FRIENDS', 'You must be friends with this user to add them to a group');
  }

  // Check if already in group
  const existing = await prisma.friendGroupMember.findUnique({
    where: { groupId_friendId: { groupId, friendId } },
  });

  if (existing) {
    throw new AppError(409, 'ALREADY_IN_GROUP', 'This friend is already in this group');
  }

  return prisma.friendGroupMember.create({
    data: { groupId, friendId },
  });
}

export async function removeFromGroup(groupId: string, userId: string, friendId: string) {
  const group = await prisma.friendGroup.findUnique({ where: { id: groupId } });

  if (!group) {
    throw new AppError(404, 'NOT_FOUND', 'Friend group not found');
  }

  if (group.userId !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only manage your own groups');
  }

  const member = await prisma.friendGroupMember.findUnique({
    where: { groupId_friendId: { groupId, friendId } },
  });

  if (!member) {
    throw new AppError(404, 'NOT_FOUND', 'Friend is not in this group');
  }

  await prisma.friendGroupMember.delete({ where: { id: member.id } });
}
