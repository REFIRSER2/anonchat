import prisma from '../lib/prisma';
import redis from '../lib/redis';
import { AppError } from '../middleware/error.middleware';

/**
 * Add XP to a room for a specific activity.
 * Checks cooldown and daily limit before awarding XP.
 * Automatically levels up the room if enough XP is accumulated.
 */
export async function addXp(
  roomId: string,
  userId: string,
  activityType: string
): Promise<{ xpEarned: number; totalXp: number; level: number; leveledUp: boolean } | null> {
  // Fetch activity config
  const config = await prisma.activityXpConfig.findUnique({
    where: { activityType },
  });

  if (!config) return null;

  // Check cooldown via Redis
  if (config.cooldownSec) {
    const cooldownKey = `xp:cooldown:${roomId}:${userId}:${activityType}`;
    const exists = await redis.exists(cooldownKey);
    if (exists) return null;
  }

  // Check daily limit
  if (config.dailyLimit) {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const count = await prisma.roomActivity.count({
      where: {
        roomId,
        userId,
        type: activityType,
        createdAt: { gte: todayStart },
      },
    });

    if (count >= config.dailyLimit) return null;
  }

  // Set cooldown in Redis
  if (config.cooldownSec) {
    const cooldownKey = `xp:cooldown:${roomId}:${userId}:${activityType}`;
    await redis.set(cooldownKey, '1', 'EX', config.cooldownSec);
  }

  // Record activity and update room XP in a transaction
  const result = await prisma.$transaction(async (tx) => {
    await tx.roomActivity.create({
      data: {
        roomId,
        userId,
        type: activityType,
        xpEarned: config.xpAmount,
      },
    });

    const room = await tx.room.update({
      where: { id: roomId },
      data: { xp: { increment: config.xpAmount } },
      select: { xp: true, level: true },
    });

    return room;
  });

  // Check for level up
  const nextLevelConfig = await prisma.roomLevelConfig.findUnique({
    where: { level: result.level + 1 },
  });

  let leveledUp = false;
  if (nextLevelConfig && result.xp >= nextLevelConfig.requiredXp) {
    await prisma.room.update({
      where: { id: roomId },
      data: { level: result.level + 1 },
    });
    leveledUp = true;
  }

  return {
    xpEarned: config.xpAmount,
    totalXp: result.xp,
    level: leveledUp ? result.level + 1 : result.level,
    leveledUp,
  };
}

/**
 * Get room level info including current XP, level, next level requirements, and benefits.
 */
export async function getRoomLevelInfo(roomId: string): Promise<{
  xp: number;
  level: number;
  currentLevelConfig: any;
  nextLevelConfig: any | null;
  xpToNextLevel: number | null;
}> {
  const room = await prisma.room.findUnique({
    where: { id: roomId },
    select: { id: true, xp: true, level: true },
  });

  if (!room) {
    throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found');
  }

  const [currentLevelConfig, nextLevelConfig] = await Promise.all([
    prisma.roomLevelConfig.findUnique({ where: { level: room.level } }),
    prisma.roomLevelConfig.findUnique({ where: { level: room.level + 1 } }),
  ]);

  return {
    xp: room.xp,
    level: room.level,
    currentLevelConfig: currentLevelConfig
      ? {
          level: currentLevelConfig.level,
          requiredXp: currentLevelConfig.requiredXp,
          maxUploadBytes: Number(currentLevelConfig.maxUploadBytes),
          maxMembers: currentLevelConfig.maxMembers,
          description: currentLevelConfig.description,
        }
      : null,
    nextLevelConfig: nextLevelConfig
      ? {
          level: nextLevelConfig.level,
          requiredXp: nextLevelConfig.requiredXp,
          maxUploadBytes: Number(nextLevelConfig.maxUploadBytes),
          maxMembers: nextLevelConfig.maxMembers,
          description: nextLevelConfig.description,
        }
      : null,
    xpToNextLevel: nextLevelConfig ? nextLevelConfig.requiredXp - room.xp : null,
  };
}

/**
 * Get level config for a specific level.
 */
export async function getLevelConfig(level: number) {
  const config = await prisma.roomLevelConfig.findUnique({
    where: { level },
  });

  if (!config) {
    throw new AppError(404, 'LEVEL_NOT_FOUND', `Level ${level} config not found`);
  }

  return {
    level: config.level,
    requiredXp: config.requiredXp,
    maxUploadBytes: Number(config.maxUploadBytes),
    maxMembers: config.maxMembers,
    description: config.description,
  };
}

/**
 * Check attendance for a room member. Awards attendance XP (once per 24 hours).
 */
export async function checkAttendance(
  roomId: string,
  userId: string
): Promise<{ success: boolean; xpEarned: number; totalXp: number; level: number; leveledUp: boolean }> {
  // Verify membership
  const member = await prisma.roomMember.findUnique({
    where: { userId_roomId: { userId, roomId } },
    select: { id: true },
  });

  if (!member) {
    throw new AppError(403, 'NOT_MEMBER', '채팅방 멤버만 출석 체크할 수 있습니다');
  }

  const result = await addXp(roomId, userId, 'attendance');

  if (!result) {
    throw new AppError(400, 'ATTENDANCE_ALREADY_CHECKED', '오늘 이미 출석 체크를 완료했습니다');
  }

  return {
    success: true,
    xpEarned: result.xpEarned,
    totalXp: result.totalXp,
    level: result.level,
    leveledUp: result.leveledUp,
  };
}

/**
 * Get room activities with cursor-based pagination.
 */
export async function getRoomActivities(
  roomId: string,
  cursor?: string,
  limit: number = 20
): Promise<{ data: any[]; meta: { cursor: string | null; hasMore: boolean } }> {
  const room = await prisma.room.findUnique({
    where: { id: roomId },
    select: { id: true },
  });

  if (!room) {
    throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found');
  }

  const safeLimit = Math.min(limit, 50);

  const activities = await prisma.roomActivity.findMany({
    where: { roomId },
    orderBy: { createdAt: 'desc' },
    take: safeLimit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    select: {
      id: true,
      userId: true,
      type: true,
      xpEarned: true,
      createdAt: true,
    },
  });

  const hasMore = activities.length > safeLimit;
  const data = hasMore ? activities.slice(0, safeLimit) : activities;
  const nextCursor = hasMore ? data[data.length - 1].id : null;

  return {
    data,
    meta: { cursor: nextCursor, hasMore },
  };
}
