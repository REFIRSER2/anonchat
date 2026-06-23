import prisma from '../lib/prisma';
import { AppError } from '../middleware/error.middleware';

/** Get all voice channels for a room (enriched with participant avatars) */
export async function getVoiceChannels(roomId: string) {
  const channels = await prisma.voiceChannel.findMany({
    where: { roomId },
    orderBy: { sortOrder: 'asc' },
    include: {
      participants: {
        orderBy: { joinedAt: 'asc' },
      },
    },
  });

  // Enrich participants with avatar data
  const userIds = channels.flatMap((ch) => ch.participants.map((p) => p.userId));
  if (userIds.length > 0) {
    const avatarMap = await getUserAvatarMap(userIds, roomId);
    for (const ch of channels) {
      for (const p of ch.participants) {
        (p as any).avatarUrl = avatarMap.get(p.userId) ?? null;
      }
    }
  }

  return channels;
}

/** Build a userId -> avatarUrl map respecting room profile type */
async function getUserAvatarMap(userIds: string[], roomId: string): Promise<Map<string, string | null>> {
  const [users, members] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, avatarUrl: true, anonAvatarUrl: true },
    }),
    prisma.roomMember.findMany({
      where: { roomId, userId: { in: userIds } },
      select: { userId: true, profileType: true },
    }),
  ]);

  const userMap = new Map(users.map((u) => [u.id, u]));
  const memberMap = new Map(members.map((m) => [m.userId, m.profileType]));
  const result = new Map<string, string | null>();

  for (const uid of userIds) {
    const user = userMap.get(uid);
    const profileType = memberMap.get(uid) ?? 'anonymous';
    if (!user) {
      result.set(uid, null);
    } else if (profileType === 'main') {
      result.set(uid, user.avatarUrl ?? null);
    } else {
      result.set(uid, user.anonAvatarUrl ?? user.avatarUrl ?? null);
    }
  }

  return result;
}

/** Create a new voice channel in a room */
export async function createVoiceChannel(
  roomId: string,
  name: string,
  createdBy: string,
  maxParticipants = 10,
) {
  // Get next sort order
  const lastChannel = await prisma.voiceChannel.findFirst({
    where: { roomId },
    orderBy: { sortOrder: 'desc' },
  });
  const sortOrder = (lastChannel?.sortOrder ?? -1) + 1;

  return prisma.voiceChannel.create({
    data: {
      roomId,
      name,
      createdBy,
      maxParticipants,
      sortOrder,
    },
    include: {
      participants: true,
    },
  });
}

/** Update a voice channel */
export async function updateVoiceChannel(
  channelId: string,
  userId: string,
  updates: { name?: string; maxParticipants?: number },
) {
  const channel = await prisma.voiceChannel.findUnique({ where: { id: channelId } });
  if (!channel) throw new AppError(404, 'NOT_FOUND', 'Voice channel not found');

  // Only creator or room admin/owner can update
  const member = await prisma.roomMember.findUnique({
    where: { userId_roomId: { userId, roomId: channel.roomId } },
  });
  if (channel.createdBy !== userId && (!member || (member.role !== 'owner' && member.role !== 'admin'))) {
    throw new AppError(403, 'FORBIDDEN', 'Not authorized to update this channel');
  }

  return prisma.voiceChannel.update({
    where: { id: channelId },
    data: updates,
    include: { participants: true },
  });
}

/** Delete a voice channel */
export async function deleteVoiceChannel(channelId: string, userId: string) {
  const channel = await prisma.voiceChannel.findUnique({ where: { id: channelId } });
  if (!channel) throw new AppError(404, 'NOT_FOUND', 'Voice channel not found');

  const member = await prisma.roomMember.findUnique({
    where: { userId_roomId: { userId, roomId: channel.roomId } },
  });
  if (channel.createdBy !== userId && (!member || (member.role !== 'owner' && member.role !== 'admin'))) {
    throw new AppError(403, 'FORBIDDEN', 'Not authorized to delete this channel');
  }

  await prisma.voiceChannel.delete({ where: { id: channelId } });
}

/** Join a voice channel */
export async function joinVoiceChannel(channelId: string, userId: string, nickname: string) {
  const channel = await prisma.voiceChannel.findUnique({
    where: { id: channelId },
    include: { participants: true },
  });
  if (!channel) throw new AppError(404, 'NOT_FOUND', 'Voice channel not found');

  // Check if already in this channel
  const existing = channel.participants.find((p) => p.userId === userId);
  if (existing) return existing;

  // Check capacity
  if (channel.participants.length >= channel.maxParticipants) {
    throw new AppError(409, 'CHANNEL_FULL', 'Voice channel is full');
  }

  // Remove from any other voice channel in the same room first
  await prisma.voiceParticipant.deleteMany({
    where: {
      userId,
      channel: { roomId: channel.roomId },
    },
  });

  return prisma.voiceParticipant.create({
    data: {
      channelId,
      userId,
      nickname,
    },
  });
}

/** Leave a voice channel */
export async function leaveVoiceChannel(channelId: string, userId: string) {
  await prisma.voiceParticipant.deleteMany({
    where: { channelId, userId },
  });
}

/** Check if user has any voice channel participations (fast check before cleanup) */
export async function getUserVoiceParticipations(userId: string) {
  return prisma.voiceParticipant.findMany({
    where: { userId },
    select: { channelId: true },
  });
}

/** Remove user from all voice channels (disconnect cleanup) */
export async function removeFromAllChannels(userId: string) {
  const deleted = await prisma.voiceParticipant.findMany({
    where: { userId },
    select: { channelId: true, channel: { select: { roomId: true } } },
  });

  await prisma.voiceParticipant.deleteMany({
    where: { userId },
  });

  return deleted;
}

/** Update participant state (mute/deafen) */
export async function updateParticipantState(
  channelId: string,
  userId: string,
  updates: { isMuted?: boolean; isDeafened?: boolean },
) {
  const participant = await prisma.voiceParticipant.findUnique({
    where: { channelId_userId: { channelId, userId } },
  });
  if (!participant) throw new AppError(404, 'NOT_FOUND', 'Not in this voice channel');

  return prisma.voiceParticipant.update({
    where: { id: participant.id },
    data: updates,
  });
}

/** Delete a voice channel if it has no participants */
export async function deleteEmptyChannel(channelId: string): Promise<boolean> {
  const count = await prisma.voiceParticipant.count({ where: { channelId } });
  if (count === 0) {
    try {
      await prisma.voiceChannel.delete({ where: { id: channelId } });
      return true;
    } catch {
      // Channel may have been deleted already (race condition)
      return false;
    }
  }
  return false;
}

/** Get channel with participants (enriched with avatars) */
export async function getVoiceChannel(channelId: string) {
  const channel = await prisma.voiceChannel.findUnique({
    where: { id: channelId },
    include: { participants: { orderBy: { joinedAt: 'asc' } } },
  });

  if (channel && channel.participants.length > 0) {
    const userIds = channel.participants.map((p) => p.userId);
    const avatarMap = await getUserAvatarMap(userIds, channel.roomId);
    for (const p of channel.participants) {
      (p as any).avatarUrl = avatarMap.get(p.userId) ?? null;
    }
  }

  return channel;
}
