import prisma from '../lib/prisma';
import redis from '../lib/redis';
import { hash, compare } from 'bcrypt';
import { AppError } from '../middleware/error.middleware';
import { CreateRoomInput, UpdateRoomInput, UpdateMemberInput } from '../validators/room.schema';
import { initDefaultRoles } from './role.service';
import { getActiveBan } from './admin.service';
import { addXp } from './room-level.service';

export interface RoomQuery {
  search?: string;
  hashtag?: string;
  cursor?: string;
  limit?: number;
}

export interface PaginatedResult<T> {
  data: T[];
  meta: {
    cursor: string | null;
    hasMore: boolean;
    total: number;
  };
}

export async function createRoom(
  userId: string,
  data: CreateRoomInput & { password?: string }
): Promise<any> {
  const passwordHash = data.password ? await hash(data.password, 10) : undefined;

  const room = await prisma.$transaction(async (tx) => {
    // Create the room
    const newRoom = await tx.room.create({
      data: {
        title: data.title,
        description: data.description || '',
        hashtags: data.hashtags || [],
        maxMembers: data.maxMembers || 500,
        isPublic: data.isPublic ?? true,
        roomType: data.roomType || 'open',
        createdBy: userId,
        memberCount: 1,
        ...(data.logoImageUrl && { logoImageUrl: data.logoImageUrl }),
        ...(data.coverImageUrl && { coverImageUrl: data.coverImageUrl }),
        ...(passwordHash && { passwordHash }),
      },
    });

    // If no nickname provided, look up from user profile based on profileType
    let memberNickname = data.nickname;
    if (!memberNickname) {
      const user = await tx.user.findUnique({ where: { id: userId }, select: { nickname: true, anonNickname: true } });
      if ((data.profileType || 'anonymous') === 'main') {
        memberNickname = user?.nickname || 'User';
      } else {
        memberNickname = user?.anonNickname || 'Anonymous';
      }
    }

    // Add the creator as owner with the resolved nickname
    await tx.roomMember.create({
      data: {
        userId,
        roomId: newRoom.id,
        role: 'owner',
        nickname: memberNickname,
        profileType: data.profileType || 'anonymous',
      },
    });

    return newRoom;
  });

  // Initialize default roles for the new room
  await initDefaultRoles(room.id);

  return room;
}

export async function getRooms(
  query: RoomQuery
): Promise<PaginatedResult<any>> {
  const limit = Math.min(query.limit || 20, 50);

  const where: any = {
    isPublic: true,
  };

  if (query.search) {
    where.OR = [
      { title: { contains: query.search, mode: 'insensitive' } },
      { description: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  if (query.hashtag) {
    where.hashtags = { has: query.hashtag };
  }

  const [total, rawRooms] = await Promise.all([
    prisma.room.count({ where }),
    prisma.room.findMany({
      where,
      orderBy: [{ likeCount: 'desc' }, { createdAt: 'desc' }],
      take: limit + 1,
      ...(query.cursor && {
        cursor: { id: query.cursor },
        skip: 1,
      }),
      select: {
        id: true,
        title: true,
        description: true,
        coverImageUrl: true,
        logoImageUrl: true,
        hashtags: true,
        maxMembers: true,
        memberCount: true,
        isPublic: true,
        roomType: true,
        welcomeMessage: true,
        createdBy: true,
        createdAt: true,
        updatedAt: true,
        likeCount: true,
        xp: true,
        level: true,
        passwordHash: true,
        messages: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'desc' as const },
          take: 1,
          select: {
            content: true,
            type: true,
            senderNickname: true,
            createdAt: true,
          },
        },
      },
    }),
  ]);

  const hasMore = rawRooms.length > limit;
  const sliced = hasMore ? rawRooms.slice(0, limit) : rawRooms;

  // Fetch owner profiles for all rooms
  const ownerIds = [...new Set(sliced.map((r) => r.createdBy))];
  const owners = ownerIds.length > 0
    ? await prisma.user.findMany({
        where: { id: { in: ownerIds } },
        select: { id: true, nickname: true, avatarUrl: true },
      })
    : [];
  const ownerMap = new Map(owners.map((o) => [o.id, o]));

  const data = sliced.map(({ messages, passwordHash, ...roomData }) => {
    const lastMsg = messages[0] || null;
    const owner = ownerMap.get(roomData.createdBy) || null;
    return {
      ...roomData,
      hasPassword: !!passwordHash,
      lastMessage: lastMsg
        ? {
            content: lastMsg.content,
            type: lastMsg.type,
            senderNickname: lastMsg.senderNickname,
            createdAt: lastMsg.createdAt.toISOString(),
          }
        : null,
      owner: owner
        ? { id: owner.id, nickname: owner.nickname, avatarUrl: owner.avatarUrl }
        : null,
    };
  });

  const nextCursor = hasMore ? data[data.length - 1].id : null;

  return {
    data,
    meta: {
      cursor: nextCursor,
      hasMore,
      total,
    },
  };
}

export async function getMyRooms(userId: string): Promise<any[]> {
  const memberships = await prisma.roomMember.findMany({
    where: { userId, isBanned: false },
    include: {
      room: {
        select: {
          id: true,
          title: true,
          description: true,
          coverImageUrl: true,
          logoImageUrl: true,
          hashtags: true,
          maxMembers: true,
          memberCount: true,
          isPublic: true,
          roomType: true,
          welcomeMessage: true,
          createdBy: true,
          createdAt: true,
          updatedAt: true,
          likeCount: true,
          xp: true,
          level: true,
          messages: {
            where: { deletedAt: null },
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: {
              content: true,
              type: true,
              senderNickname: true,
              createdAt: true,
            },
          },
        },
      },
    },
    orderBy: { joinedAt: 'desc' },
  });

  // For DM rooms, fetch the other member's avatar
  const dmRoomIds = memberships
    .filter((m) => m.room.roomType === 'dm')
    .map((m) => m.room.id);

  let dmPartnerMap: Record<string, { avatarUrl: string | null; nickname: string }> = {};
  if (dmRoomIds.length > 0) {
    const dmMembers = await prisma.roomMember.findMany({
      where: {
        roomId: { in: dmRoomIds },
        userId: { not: userId },
        isBanned: false,
      },
      select: {
        roomId: true,
        user: { select: { avatarUrl: true, nickname: true } },
      },
    });
    for (const dm of dmMembers) {
      dmPartnerMap[dm.roomId] = {
        avatarUrl: dm.user.avatarUrl,
        nickname: dm.user.nickname,
      };
    }
  }

  const rooms = memberships.map((m) => {
    const { messages, ...roomData } = m.room;
    const lastMsg = messages[0] || null;
    const partner = dmPartnerMap[roomData.id];
    return {
      ...roomData,
      lastMessage: lastMsg
        ? {
            content: lastMsg.content,
            type: lastMsg.type,
            senderNickname: lastMsg.senderNickname,
            createdAt: lastMsg.createdAt.toISOString(),
          }
        : null,
      ...(roomData.roomType === 'dm' && partner ? { dmPartnerAvatarUrl: partner.avatarUrl, dmPartnerNickname: partner.nickname } : {}),
    };
  });

  // Sort by last activity: lastMessage.createdAt (most recent first), fallback to room.createdAt
  rooms.sort((a, b) => {
    const aTime = a.lastMessage ? new Date(a.lastMessage.createdAt).getTime() : new Date(a.createdAt).getTime();
    const bTime = b.lastMessage ? new Date(b.lastMessage.createdAt).getTime() : new Date(b.createdAt).getTime();
    return bTime - aTime;
  });

  return rooms;
}

export async function getRoomById(id: string, requestingUserId?: string): Promise<any> {
  const room = await prisma.room.findUnique({
    where: { id },
    include: {
      members: {
        select: {
          id: true,
          userId: true,
          role: true,
          nickname: true,
          joinedAt: true,
        },
        take: 10,
        orderBy: { joinedAt: 'asc' },
      },
    },
  });

  if (!room) {
    throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found');
  }

  // Fetch owner profile
  const owner = await prisma.user.findUnique({
    where: { id: room.createdBy },
    select: { id: true, nickname: true, avatarUrl: true },
  });

  // For DM rooms, fetch the partner's profile (the other member)
  let dmPartnerAvatarUrl: string | null = null;
  let dmPartnerNickname: string | null = null;
  if (room.roomType === 'dm' && requestingUserId) {
    const partnerMember = room.members.find((m) => m.userId !== requestingUserId);
    if (partnerMember) {
      const partner = await prisma.user.findUnique({
        where: { id: partnerMember.userId },
        select: { avatarUrl: true, nickname: true },
      });
      if (partner) {
        dmPartnerAvatarUrl = partner.avatarUrl;
        dmPartnerNickname = partner.nickname;
      }
    }
  }

  const { passwordHash, ...roomWithoutPassword } = room;
  return {
    ...roomWithoutPassword,
    hasPassword: !!passwordHash,
    owner: owner || null,
    ...(room.roomType === 'dm' ? { dmPartnerAvatarUrl, dmPartnerNickname } : {}),
  };
}

export async function updateRoom(
  id: string,
  data: UpdateRoomInput
): Promise<any> {
  const room = await prisma.room.findUnique({
    where: { id },
    select: { id: true },
  });

  if (!room) {
    throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found');
  }

  const updatedRoom = await prisma.room.update({
    where: { id },
    data: {
      ...(data.title !== undefined && { title: data.title }),
      ...(data.description !== undefined && { description: data.description }),
      ...(data.hashtags !== undefined && { hashtags: data.hashtags }),
      ...(data.maxMembers !== undefined && { maxMembers: data.maxMembers }),
      ...(data.isPublic !== undefined && { isPublic: data.isPublic }),
      ...(data.logoImageUrl !== undefined && { logoImageUrl: data.logoImageUrl }),
      ...(data.coverImageUrl !== undefined && { coverImageUrl: data.coverImageUrl }),
      ...(data.welcomeMessage !== undefined && { welcomeMessage: data.welcomeMessage }),
      ...(data.threadAutoDeleteDays !== undefined && { threadAutoDeleteDays: data.threadAutoDeleteDays }),
      ...(data.slowModeSeconds !== undefined && { slowModeSeconds: data.slowModeSeconds }),
      ...(data.memberApproval !== undefined && { memberApproval: data.memberApproval }),
      ...(data.chatTheme !== undefined && { chatTheme: data.chatTheme }),
      ...(data.chatBgColor !== undefined && { chatBgColor: data.chatBgColor }),
      ...(data.chatMsgBoxColor !== undefined && { chatMsgBoxColor: data.chatMsgBoxColor }),
      ...(data.chatTextColor !== undefined && { chatTextColor: data.chatTextColor }),
      ...(data.chatNicknameColor !== undefined && { chatNicknameColor: data.chatNicknameColor }),
      ...(data.chatTimestampColor !== undefined && { chatTimestampColor: data.chatTimestampColor }),
      ...(data.chatDateDividerColor !== undefined && { chatDateDividerColor: data.chatDateDividerColor }),
      ...(data.chatSystemMsgColor !== undefined && { chatSystemMsgColor: data.chatSystemMsgColor }),
    },
  });

  return updatedRoom;
}

export async function createDMRoom(
  userId: string,
  targetUserId: string,
): Promise<any> {
  // Check if a DM room already exists between these two users.
  const existingMemberships = await prisma.roomMember.findMany({
    where: { userId, room: { roomType: 'dm' } },
    select: { roomId: true },
  });

  if (existingMemberships.length > 0) {
    const roomIds = existingMemberships.map((m) => m.roomId);
    const targetMember = await prisma.roomMember.findFirst({
      where: {
        userId: targetUserId,
        roomId: { in: roomIds },
      },
      select: { roomId: true },
    });

    if (targetMember) {
      return prisma.room.findUnique({ where: { id: targetMember.roomId } });
    }
  }

  // Fetch both users' profile nicknames for auto-assignment
  const [myUser, targetUser] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { nickname: true } }),
    prisma.user.findUnique({ where: { id: targetUserId }, select: { nickname: true } }),
  ]);
  const myNickname = myUser?.nickname || 'User';
  const targetNickname = targetUser?.nickname || 'User';

  // Title is the target user's name (each user sees the other's name in their room list)
  const room = await prisma.$transaction(async (tx) => {
    const newRoom = await tx.room.create({
      data: {
        title: targetNickname,
        isPublic: false,
        roomType: 'dm',
        maxMembers: 2,
        memberCount: 2,
        createdBy: userId,
      },
    });

    await tx.roomMember.createMany({
      data: [
        { userId, roomId: newRoom.id, role: 'owner', nickname: myNickname, profileType: 'main' },
        { userId: targetUserId, roomId: newRoom.id, role: 'member', nickname: targetNickname, profileType: 'main' },
      ],
    });

    return newRoom;
  });

  return room;
}

export async function deleteRoom(id: string, userId: string): Promise<void> {
  const room = await prisma.room.findUnique({
    where: { id },
    select: { id: true, createdBy: true },
  });

  if (!room) {
    throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found');
  }

  if (room.createdBy !== userId) {
    throw new AppError(403, 'PERMISSION_DENIED', 'Only the room owner can delete the room');
  }

  await prisma.room.delete({
    where: { id },
  });
}

export async function joinRoom(
  roomId: string,
  userId: string,
  nickname?: string,
  password?: string,
  profileType: string = 'anonymous'
): Promise<any> {
  // Check for active room_ban or full_ban
  const ban = await getActiveBan(userId, ['room_ban', 'full_ban']);
  if (ban) {
    const expiryMsg = ban.expiresAt
      ? ` (만료: ${new Date(ban.expiresAt).toLocaleString('ko-KR')})`
      : ' (영구)';
    throw new AppError(403, 'USER_BANNED', `제재로 인해 채팅방에 입장할 수 없습니다${expiryMsg}`);
  }

  // Fetch room and check existing membership in parallel
  const [room, existingMember] = await Promise.all([
    prisma.room.findUnique({
      where: { id: roomId },
      select: {
        id: true,
        memberCount: true,
        maxMembers: true,
        passwordHash: true,
        roomType: true,
        isPublic: true,
        title: true,
      },
    }),
    prisma.roomMember.findUnique({
      where: {
        userId_roomId: { userId, roomId },
      },
      select: { id: true, isBanned: true },
    }),
  ]);

  if (!room) {
    throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found');
  }

  if (existingMember) {
    if (existingMember.isBanned) {
      throw new AppError(403, 'USER_BANNED', 'You are banned from this room');
    }
    throw new AppError(409, 'ALREADY_MEMBER', 'You are already a member of this room');
  }

  // Check room capacity
  if (room.memberCount >= room.maxMembers) {
    throw new AppError(400, 'ROOM_FULL', '이 채팅방은 최대 인원에 도달했습니다');
  }

  // Check room password
  if (room.passwordHash) {
    if (!password) {
      throw new AppError(403, 'PASSWORD_REQUIRED', '이 채팅방은 비밀번호가 필요합니다');
    }
    const valid = await compare(password, room.passwordHash);
    if (!valid) {
      throw new AppError(403, 'WRONG_PASSWORD', '비밀번호가 올바르지 않습니다');
    }
  }

  // If no nickname provided, look up from user profile
  if (!nickname) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { nickname: true, anonNickname: true } });
    if (profileType === 'main') {
      nickname = user?.nickname || 'User';
    } else {
      nickname = user?.anonNickname || 'Anonymous';
    }
  }

  const member = await prisma.$transaction(async (tx) => {
    const newMember = await tx.roomMember.create({
      data: {
        userId,
        roomId,
        nickname,
        role: 'member',
        profileType,
      },
    });

    await tx.room.update({
      where: { id: roomId },
      data: { memberCount: { increment: 1 } },
    });

    return newMember;
  });

  // Award invite_member XP to the room (fire-and-forget)
  addXp(roomId, userId, 'invite_member').catch((err) => {
    console.error('[RoomLevel] addXp invite_member error:', err);
  });

  return member;
}

export async function leaveRoom(
  roomId: string,
  userId: string
): Promise<void> {
  const member = await prisma.roomMember.findUnique({
    where: {
      userId_roomId: { userId, roomId },
    },
    select: { id: true, role: true },
  });

  if (!member) {
    throw new AppError(404, 'MEMBER_NOT_FOUND', 'You are not a member of this room');
  }

  if (member.role === 'owner') {
    // Owner leaving = delete the room
    await prisma.room.delete({ where: { id: roomId } });
    return;
  }

  await prisma.$transaction(async (tx) => {
    await tx.roomMember.delete({
      where: { id: member.id },
    });

    await tx.room.update({
      where: { id: roomId },
      data: { memberCount: { decrement: 1 } },
    });
  });
}

export interface MembersQuery {
  cursor?: string;
  limit?: number;
}

export async function getMembers(
  roomId: string,
  query: MembersQuery = {}
): Promise<PaginatedResult<any>> {
  const limit = Math.min(query.limit || 50, 100);

  const memberSelect = {
    id: true,
    userId: true,
    roomId: true,
    role: true,
    nickname: true,
    profileType: true,
    joinedAt: true,
    isMuted: true,
    mutedUntil: true,
    isBanned: true,
  };

  // Fetch room verification, members, and total count in parallel
  const [room, members, total] = await Promise.all([
    prisma.room.findUnique({
      where: { id: roomId },
      select: { id: true },
    }),
    prisma.roomMember.findMany({
      where: { roomId },
      orderBy: [
        { role: 'asc' },
        { joinedAt: 'asc' },
      ],
      take: limit + 1,
      ...(query.cursor && {
        cursor: { id: query.cursor },
        skip: 1,
      }),
      select: memberSelect,
    }),
    prisma.roomMember.count({ where: { roomId } }),
  ]);

  if (!room) {
    throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found');
  }

  const hasMore = members.length > limit;
  const data = hasMore ? members.slice(0, limit) : members;
  const nextCursor = hasMore ? data[data.length - 1].id : null;

  return {
    data,
    meta: {
      cursor: nextCursor,
      hasMore,
      total,
    },
  };
}

export async function updateMember(
  roomId: string,
  targetUserId: string,
  data: UpdateMemberInput
): Promise<any> {
  const member = await prisma.roomMember.findUnique({
    where: {
      userId_roomId: { userId: targetUserId, roomId },
    },
    select: { id: true, role: true },
  });

  if (!member) {
    throw new AppError(404, 'MEMBER_NOT_FOUND', 'Member not found in this room');
  }

  if (member.role === 'owner') {
    throw new AppError(403, 'PERMISSION_DENIED', 'Cannot modify the room owner');
  }

  const updatedMember = await prisma.roomMember.update({
    where: { id: member.id },
    data: {
      ...(data.role !== undefined && { role: data.role }),
      ...(data.isMuted !== undefined && { isMuted: data.isMuted }),
      ...(data.mutedUntil !== undefined && {
        mutedUntil: data.mutedUntil ? new Date(data.mutedUntil) : null,
      }),
      ...(data.isBanned !== undefined && { isBanned: data.isBanned }),
    },
  });

  return updatedMember;
}

export async function transferOwnership(roomId: string, currentOwnerId: string, newOwnerId: string) {
  // Fetch room and new owner member in parallel
  const [room, newOwnerMember] = await Promise.all([
    prisma.room.findUnique({
      where: { id: roomId },
      select: { id: true, createdBy: true },
    }),
    prisma.roomMember.findUnique({
      where: { userId_roomId: { userId: newOwnerId, roomId } },
      select: { id: true },
    }),
  ]);
  if (!room) throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found');
  if (room.createdBy !== currentOwnerId) throw new AppError(403, 'NOT_OWNER', 'Only the room owner can transfer ownership');
  if (!newOwnerMember) throw new AppError(404, 'MEMBER_NOT_FOUND', 'Target user is not a member');

  await prisma.$transaction(async (tx) => {
    // Update room createdBy
    await tx.room.update({ where: { id: roomId }, data: { createdBy: newOwnerId } });
    // Set new owner's role to 'owner'
    await tx.roomMember.update({
      where: { id: newOwnerMember.id },
      data: { role: 'owner' },
    });
    // Set old owner's role to 'admin' (demote)
    const oldOwnerMember = await tx.roomMember.findUnique({
      where: { userId_roomId: { userId: currentOwnerId, roomId } },
    });
    if (oldOwnerMember) {
      await tx.roomMember.update({
        where: { id: oldOwnerMember.id },
        data: { role: 'admin' },
      });
    }
  });

  return prisma.room.findUnique({ where: { id: roomId } });
}

export async function kickMember(
  roomId: string,
  targetUserId: string
): Promise<void> {
  const member = await prisma.roomMember.findUnique({
    where: {
      userId_roomId: { userId: targetUserId, roomId },
    },
    select: { id: true, role: true },
  });

  if (!member) {
    throw new AppError(404, 'MEMBER_NOT_FOUND', 'Member not found in this room');
  }

  if (member.role === 'owner') {
    throw new AppError(403, 'PERMISSION_DENIED', 'Cannot kick the room owner');
  }

  await prisma.$transaction(async (tx) => {
    await tx.roomMember.delete({
      where: { id: member.id },
    });

    await tx.room.update({
      where: { id: roomId },
      data: { memberCount: { decrement: 1 } },
    });
  });
}

export async function likeRoom(roomId: string, userId: string): Promise<boolean> {
  // Check if already liked
  const existing = await prisma.roomLike.findUnique({
    where: { roomId_userId: { roomId, userId } },
  });
  if (existing) return false;

  await prisma.$transaction([
    prisma.roomLike.create({ data: { roomId, userId } }),
    prisma.room.update({ where: { id: roomId }, data: { likeCount: { increment: 1 } } }),
  ]);
  return true;
}

export async function unlikeRoom(roomId: string, userId: string): Promise<boolean> {
  const existing = await prisma.roomLike.findUnique({
    where: { roomId_userId: { roomId, userId } },
  });
  if (!existing) return false;

  await prisma.$transaction([
    prisma.roomLike.delete({ where: { id: existing.id } }),
    prisma.room.update({ where: { id: roomId }, data: { likeCount: { decrement: 1 } } }),
  ]);
  return true;
}

export async function hasUserLikedRoom(roomId: string, userId: string): Promise<boolean> {
  const like = await prisma.roomLike.findUnique({
    where: { roomId_userId: { roomId, userId } },
  });
  return !!like;
}

export async function markRoomAsRead(roomId: string, userId: string): Promise<void> {
  await prisma.roomMember.update({
    where: { userId_roomId: { userId, roomId } },
    data: { lastReadAt: new Date() },
  });

  // Invalidate Redis unread counts cache for this user
  try { await redis.del(`unread:${userId}`); } catch {}
}

export async function getUnreadCounts(userId: string): Promise<Record<string, number>> {
  // Try Redis cache first (5 second TTL to reduce DB load)
  const cacheKey = `unread:${userId}`;
  try {
    const cached = await redis.get(cacheKey);
    if (cached) return JSON.parse(cached);
  } catch {}

  // Single efficient query instead of N parallel queries
  const results = await prisma.$queryRaw<Array<{ roomId: string; count: bigint }>>`
    SELECT rm."room_id" as "roomId", COUNT(m.id)::bigint as count
    FROM "room_members" rm
    INNER JOIN "messages" m ON m."room_id" = rm."room_id"
      AND m."user_id" != ${userId}
      AND m."deleted_at" IS NULL
      AND (rm."last_read_at" IS NULL OR m."created_at" > rm."last_read_at")
    WHERE rm."user_id" = ${userId} AND rm."is_banned" = false
    GROUP BY rm."room_id"
    HAVING COUNT(m.id) > 0
  `;

  const result: Record<string, number> = {};
  for (const row of results) {
    result[row.roomId] = Number(row.count);
  }

  // Cache for 5 seconds
  try { await redis.set(cacheKey, JSON.stringify(result), 'EX', 5); } catch {}

  return result;
}

export async function inviteToRoom(
  roomId: string,
  inviterId: string,
  inviteeIds: string[]
): Promise<any[]> {
  // Verify room exists and is group or dm type
  const room = await prisma.room.findUnique({
    where: { id: roomId },
    select: { id: true, roomType: true, memberCount: true, maxMembers: true },
  });

  if (!room) {
    throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found');
  }

  if (room.roomType !== 'group' && room.roomType !== 'dm') {
    throw new AppError(400, 'INVALID_ROOM_TYPE', '그룹 또는 DM 채팅방에서만 초대할 수 있습니다');
  }

  // Verify inviter is a member
  const inviterMember = await prisma.roomMember.findUnique({
    where: { userId_roomId: { userId: inviterId, roomId } },
    select: { id: true },
  });

  if (!inviterMember) {
    throw new AppError(403, 'NOT_MEMBER', '채팅방 멤버만 초대할 수 있습니다');
  }

  // Verify each invitee is a friend of the inviter
  const friendships = await prisma.friendship.findMany({
    where: {
      status: 'accepted',
      OR: [
        { requesterId: inviterId, addresseeId: { in: inviteeIds } },
        { addresseeId: inviterId, requesterId: { in: inviteeIds } },
      ],
    },
    select: { requesterId: true, addresseeId: true },
  });

  const friendIds = new Set<string>();
  for (const f of friendships) {
    if (f.requesterId === inviterId) friendIds.add(f.addresseeId);
    else friendIds.add(f.requesterId);
  }

  const nonFriends = inviteeIds.filter((id) => !friendIds.has(id));
  if (nonFriends.length > 0) {
    throw new AppError(400, 'NOT_FRIENDS', '친구만 초대할 수 있습니다');
  }

  // Filter out users already in the room
  const existingMembers = await prisma.roomMember.findMany({
    where: { roomId, userId: { in: inviteeIds } },
    select: { userId: true },
  });
  const existingIds = new Set(existingMembers.map((m) => m.userId));
  const newInviteeIds = inviteeIds.filter((id) => !existingIds.has(id));

  if (newInviteeIds.length === 0) {
    return [];
  }

  // Check capacity
  if (room.memberCount + newInviteeIds.length > room.maxMembers) {
    throw new AppError(400, 'ROOM_FULL', '채팅방 인원이 초과됩니다');
  }

  // Fetch invitee user profiles for default nicknames
  const users = await prisma.user.findMany({
    where: { id: { in: newInviteeIds } },
    select: { id: true, nickname: true, anonNickname: true },
  });
  const userMap = new Map(users.map((u) => [u.id, u]));

  // Add all invitees as members in a transaction
  const addedMembers = await prisma.$transaction(async (tx) => {
    const members = [];
    for (const inviteeId of newInviteeIds) {
      const u = userMap.get(inviteeId);
      const nickname = u?.nickname || 'User';
      const member = await tx.roomMember.create({
        data: {
          userId: inviteeId,
          roomId,
          role: 'member',
          nickname,
          profileType: 'main',
        },
      });
      members.push(member);
    }

    await tx.room.update({
      where: { id: roomId },
      data: { memberCount: { increment: newInviteeIds.length } },
    });

    return members;
  });

  return addedMembers;
}
