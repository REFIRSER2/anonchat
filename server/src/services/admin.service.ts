import prisma from '../lib/prisma';
import { AppError } from '../middleware/error.middleware';
import { getCached, setCache, invalidateCache } from '../lib/cache';

// ─── Dashboard Stats ───────────────────────────────────

export async function getStats() {
  const now = new Date();
  const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  const [totalUsers, totalRooms, totalMessages, pendingReports, activeToday] = await Promise.all([
    prisma.user.count(),
    prisma.room.count(),
    prisma.message.count(),
    prisma.report.count({ where: { status: 'pending' } }),
    prisma.user.count({ where: { lastActiveAt: { gte: twentyFourHoursAgo } } }),
  ]);

  return {
    totalUsers,
    totalRooms,
    totalMessages,
    pendingReports,
    activeToday,
  };
}

// ─── User Management ───────────────────────────────────

export async function getUsers(page: number, limit: number, search?: string) {
  const skip = (page - 1) * limit;

  const where = search
    ? {
        OR: [
          { nickname: { contains: search, mode: 'insensitive' as const } },
          { phone: { contains: search } },
          { uniqueTag: { contains: search, mode: 'insensitive' as const } },
        ],
      }
    : {};

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: {
        id: true,
        uniqueTag: true,
        phone: true,
        nickname: true,
        avatarUrl: true,
        isAdmin: true,
        isSuspended: true,
        createdAt: true,
        lastActiveAt: true,
      },
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.user.count({ where }),
  ]);

  return {
    users,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function toggleAdmin(userId: string, adminId: string, isAdmin: boolean) {
  if (userId === adminId) {
    throw new AppError(403, 'FORBIDDEN', 'Cannot change your own admin status');
  }
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  }
  return prisma.user.update({
    where: { id: userId },
    data: { isAdmin },
    select: { id: true, nickname: true, uniqueTag: true, isAdmin: true },
  });
}

export async function suspendUser(userId: string, _adminId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, isAdmin: true } });

  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  }

  if (user.isAdmin) {
    throw new AppError(403, 'FORBIDDEN', 'Cannot suspend an admin user');
  }

  return prisma.user.update({
    where: { id: userId },
    data: { isSuspended: true },
    select: {
      id: true,
      nickname: true,
      uniqueTag: true,
      isSuspended: true,
    },
  });
}

export async function unsuspendUser(userId: string, _adminId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });

  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  }

  return prisma.user.update({
    where: { id: userId },
    data: { isSuspended: false },
    select: {
      id: true,
      nickname: true,
      uniqueTag: true,
      isSuspended: true,
    },
  });
}

// ─── Room Management ───────────────────────────────────

export async function getRooms(page: number, limit: number, search?: string) {
  const skip = (page - 1) * limit;

  const where = search
    ? {
        title: { contains: search, mode: 'insensitive' as const },
      }
    : {};

  const [rooms, total] = await Promise.all([
    prisma.room.findMany({
      where,
      select: {
        id: true,
        title: true,
        description: true,
        coverImageUrl: true,
        memberCount: true,
        isPublic: true,
        roomType: true,
        createdBy: true,
        createdAt: true,
      },
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.room.count({ where }),
  ]);

  return {
    rooms,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function forceDeleteRoom(roomId: string) {
  const room = await prisma.room.findUnique({ where: { id: roomId }, select: { id: true } });

  if (!room) {
    throw new AppError(404, 'NOT_FOUND', 'Room not found');
  }

  await prisma.room.delete({ where: { id: roomId } });
}

// ─── Report Management ─────────────────────────────────

export async function getReports(page: number, limit: number, status?: string) {
  const skip = (page - 1) * limit;

  const where = status ? { status } : {};

  const [reports, total] = await Promise.all([
    prisma.report.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.report.count({ where }),
  ]);

  return {
    reports,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function resolveReport(reportId: string, adminId: string, status: 'resolved' | 'dismissed') {
  const report = await prisma.report.findUnique({ where: { id: reportId } });

  if (!report) {
    throw new AppError(404, 'NOT_FOUND', 'Report not found');
  }

  if (report.status !== 'pending') {
    throw new AppError(400, 'ALREADY_RESOLVED', 'This report has already been processed');
  }

  return prisma.report.update({
    where: { id: reportId },
    data: {
      status,
      resolvedBy: adminId,
      resolvedAt: new Date(),
    },
  });
}

export async function createReport(reporterId: string, targetType: string, targetId: string, reason: string) {
  const validTypes = ['user', 'room', 'message', 'emoji', 'profile'];
  if (!validTypes.includes(targetType)) {
    throw new AppError(400, 'INVALID_TYPE', 'Target type must be user, room, message, emoji, or profile');
  }

  return prisma.report.create({
    data: {
      reporterId,
      targetType,
      targetId,
      reason,
    },
  });
}

// ─── User's Own Reports ───────────────────────────────

export async function getMyReports(userId: string, page: number = 1, limit: number = 20) {
  const skip = (page - 1) * limit;

  const where = { reporterId: userId };

  const [reports, total] = await Promise.all([
    prisma.report.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.report.count({ where }),
  ]);

  return {
    reports,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

// ─── App Banner Management ────────────────────────────

export async function getBanners() {
  return prisma.appBanner.findMany({
    orderBy: { order: 'asc' },
  });
}

export async function getActiveBanners() {
  const cached = await getCached<any[]>('active_banners');
  if (cached) return cached;

  const now = new Date();
  const banners = await prisma.appBanner.findMany({
    where: {
      isActive: true,
      OR: [
        { expiresAt: null },
        { expiresAt: { gt: now } },
      ],
    },
    orderBy: { order: 'asc' },
  });

  await setCache('active_banners', banners, 5 * 60 * 1000); // 5 minutes
  return banners;
}

export async function createBanner(data: { title: string; imageUrl: string; linkUrl?: string; order?: number; expiresAt?: string }) {
  const banner = await prisma.appBanner.create({
    data: {
      title: data.title,
      imageUrl: data.imageUrl,
      linkUrl: data.linkUrl || null,
      order: data.order ?? 0,
      expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
    },
  });
  await invalidateCache('active_banners');
  return banner;
}

export async function updateBanner(bannerId: string, data: Partial<{ title: string; imageUrl: string; linkUrl: string | null; isActive: boolean; order: number; expiresAt: string | null }>) {
  const banner = await prisma.appBanner.findUnique({ where: { id: bannerId } });
  if (!banner) throw new AppError(404, 'NOT_FOUND', 'Banner not found');

  const updated = await prisma.appBanner.update({
    where: { id: bannerId },
    data: {
      ...(data.title !== undefined && { title: data.title }),
      ...(data.imageUrl !== undefined && { imageUrl: data.imageUrl }),
      ...(data.linkUrl !== undefined && { linkUrl: data.linkUrl }),
      ...(data.isActive !== undefined && { isActive: data.isActive }),
      ...(data.order !== undefined && { order: data.order }),
      ...(data.expiresAt !== undefined && { expiresAt: data.expiresAt ? new Date(data.expiresAt) : null }),
    },
  });
  await invalidateCache('active_banners');
  return updated;
}

export async function deleteBanner(bannerId: string) {
  const banner = await prisma.appBanner.findUnique({ where: { id: bannerId } });
  if (!banner) throw new AppError(404, 'NOT_FOUND', 'Banner not found');
  await prisma.appBanner.delete({ where: { id: bannerId } });
  await invalidateCache('active_banners');
}

export async function trackBannerClick(bannerId: string, userId: string) {
  const banner = await prisma.appBanner.findUnique({ where: { id: bannerId } });
  if (!banner) return;

  await prisma.$transaction([
    prisma.bannerClick.create({
      data: { bannerId, userId },
    }),
    prisma.appBanner.update({
      where: { id: bannerId },
      data: { clickCount: { increment: 1 } },
    }),
  ]);
}

export async function getBannerClickStats(bannerId: string) {
  const [totalClicks, uniqueClicks] = await Promise.all([
    prisma.bannerClick.count({ where: { bannerId } }),
    prisma.bannerClick.groupBy({ by: ['userId'], where: { bannerId } }).then(r => r.length),
  ]);
  return { totalClicks, uniqueClicks };
}

// ─── Admin Emoji Pack Management ──────────────────────

export async function getEmojiPacks(page: number, limit: number, search?: string) {
  const skip = (page - 1) * limit;
  const where = search ? { name: { contains: search, mode: 'insensitive' as const } } : {};

  const [packs, total] = await Promise.all([
    prisma.emojiPack.findMany({
      where,
      include: { creator: { select: { nickname: true, uniqueTag: true } } },
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.emojiPack.count({ where }),
  ]);

  return {
    packs,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function togglePackApproval(packId: string, isApproved: boolean) {
  const pack = await prisma.emojiPack.findUnique({ where: { id: packId } });
  if (!pack) throw new AppError(404, 'NOT_FOUND', 'Emoji pack not found');
  return prisma.emojiPack.update({ where: { id: packId }, data: { isApproved } });
}

export async function deleteEmojiPack(packId: string) {
  const pack = await prisma.emojiPack.findUnique({ where: { id: packId } });
  if (!pack) throw new AppError(404, 'NOT_FOUND', 'Emoji pack not found');
  await prisma.emojiPack.delete({ where: { id: packId } });
}

// ─── Room Monitoring (Admin) ─────────────────────────────

export async function getRoomMessages(roomId: string, page: number, limit: number) {
  const room = await prisma.room.findUnique({ where: { id: roomId }, select: { id: true } });
  if (!room) throw new AppError(404, 'NOT_FOUND', 'Room not found');

  // Privacy: max 30 messages per page
  const safeLimit = Math.min(limit, 30);
  const skip = (page - 1) * safeLimit;

  const [messages, total] = await Promise.all([
    prisma.message.findMany({
      where: { roomId, deletedAt: null },
      select: {
        id: true,
        content: true,
        senderNickname: true,
        userId: true,
        type: true,
        createdAt: true,
      },
      skip,
      take: safeLimit,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.message.count({ where: { roomId, deletedAt: null } }),
  ]);

  // Anonymize userId: show only first 4 chars + '...'
  const anonymizedMessages = messages.map((m) => ({
    ...m,
    senderUserId: m.userId.slice(0, 4) + '...',
    userId: undefined,
  }));

  return {
    messages: anonymizedMessages,
    pagination: {
      page,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit),
    },
  };
}

export async function getRoomSessions(roomId: string) {
  const room = await prisma.room.findUnique({
    where: { id: roomId },
    select: {
      id: true,
      title: true,
      memberCount: true,
      createdAt: true,
    },
  });
  if (!room) throw new AppError(404, 'NOT_FOUND', 'Room not found');

  const [totalMessages, members] = await Promise.all([
    prisma.message.count({ where: { roomId } }),
    prisma.roomMember.findMany({
      where: { roomId },
      select: {
        nickname: true,
        role: true,
        joinedAt: true,
        isBanned: true,
      },
      orderBy: { joinedAt: 'desc' },
      take: 50,
    }),
  ]);

  return {
    room: {
      id: room.id,
      title: room.title,
      memberCount: room.memberCount,
      createdAt: room.createdAt,
    },
    totalMessages,
    recentMembers: members,
  };
}

export async function getRoomThreads(roomId: string) {
  const room = await prisma.room.findUnique({ where: { id: roomId }, select: { id: true } });
  if (!room) throw new AppError(404, 'NOT_FOUND', 'Room not found');

  const threads = await prisma.thread.findMany({
    where: { roomId, isArchived: false },
    select: {
      id: true,
      title: true,
      creatorId: true,
      messageCount: true,
      lastActiveAt: true,
      createdAt: true,
      isArchived: true,
    },
    orderBy: { lastActiveAt: 'desc' },
    take: 50,
  });

  return { threads };
}

export async function getRoomThreadMessages(threadId: string) {
  const thread = await prisma.thread.findUnique({ where: { id: threadId }, select: { id: true } });
  if (!thread) throw new AppError(404, 'NOT_FOUND', 'Thread not found');

  const messages = await prisma.threadMessage.findMany({
    where: { threadId, deletedAt: null },
    select: {
      id: true,
      senderNickname: true,
      userId: true,
      type: true,
      content: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
    take: 20,
  });

  // Anonymize userId
  const anonymized = messages.map((m) => ({
    ...m,
    senderUserId: m.userId.slice(0, 4) + '...',
    userId: undefined,
  }));

  return { messages: anonymized };
}

export async function exportRoomChatLog(roomId: string) {
  const room = await prisma.room.findUnique({ where: { id: roomId }, select: { id: true, title: true } });
  if (!room) throw new AppError(404, 'NOT_FOUND', 'Room not found');

  const messages = await prisma.message.findMany({
    where: { roomId },
    select: {
      userId: true,
      senderNickname: true,
      content: true,
      type: true,
      createdAt: true,
      user: {
        select: { uniqueTag: true },
      },
    },
    orderBy: { createdAt: 'asc' },
  });

  // CSV header
  const csvRows: string[] = ['user_unique_id,nickname,message_content,message_type,sent_at'];

  for (const msg of messages) {
    const uniqueId = msg.user?.uniqueTag || 'unknown';
    const nickname = escapeCsvField(msg.senderNickname);
    const content = escapeCsvField(msg.content);
    const type = msg.type;
    const sentAt = msg.createdAt.toISOString();
    csvRows.push(`${uniqueId},${nickname},${content},${type},${sentAt}`);
  }

  return {
    filename: `chat-log-${room.title}-${new Date().toISOString().slice(0, 10)}.csv`,
    csv: csvRows.join('\n'),
  };
}

function escapeCsvField(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n') || value.includes('\r')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

// ─── User Report History ─────────────────────────────

export async function getUserReportHistory(userId: string, page: number = 1, limit: number = 20) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  }

  const skip = (page - 1) * limit;

  const [reportsMade, reportsReceived, recentReports, total] = await Promise.all([
    prisma.report.count({ where: { reporterId: userId } }),
    prisma.report.count({ where: { targetId: userId, targetType: 'user' } }),
    prisma.report.findMany({
      where: {
        OR: [
          { reporterId: userId },
          { targetId: userId, targetType: 'user' },
        ],
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.report.count({
      where: {
        OR: [
          { reporterId: userId },
          { targetId: userId, targetType: 'user' },
        ],
      },
    }),
  ]);

  return {
    reportsMade,
    reportsReceived,
    recentReports,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

// ─── User Warning System ─────────────────────────────

export async function issueWarning(userId: string, adminId: string, reason: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  }

  if (!reason || reason.trim().length === 0) {
    throw new AppError(400, 'INVALID_REASON', 'Warning reason is required');
  }

  if (reason.trim().length > 500) {
    throw new AppError(400, 'REASON_TOO_LONG', 'Warning reason must be 500 characters or less');
  }

  const warning = await prisma.userWarning.create({
    data: {
      userId,
      adminId,
      reason: reason.trim(),
    },
    include: {
      admin: {
        select: { nickname: true },
      },
    },
  });

  return warning;
}

export async function getUserWarnings(userId: string, page: number = 1, limit: number = 20) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  }

  const skip = (page - 1) * limit;

  const [warnings, total] = await Promise.all([
    prisma.userWarning.findMany({
      where: { userId },
      include: {
        admin: {
          select: { nickname: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.userWarning.count({ where: { userId } }),
  ]);

  return {
    warnings,
    warningCount: total,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getWarningCount(userId: string) {
  return prisma.userWarning.count({ where: { userId } });
}

// ─── User Ban Management ─────────────────────────────────

interface BanDuration {
  amount: number;
  unit: 'hours' | 'days' | 'months' | 'years';
}

function calculateExpiresAt(duration: BanDuration): Date {
  const now = new Date();
  switch (duration.unit) {
    case 'hours':
      return new Date(now.getTime() + duration.amount * 60 * 60 * 1000);
    case 'days':
      return new Date(now.getTime() + duration.amount * 24 * 60 * 60 * 1000);
    case 'months': {
      const d = new Date(now);
      d.setMonth(d.getMonth() + duration.amount);
      return d;
    }
    case 'years': {
      const d = new Date(now);
      d.setFullYear(d.getFullYear() + duration.amount);
      return d;
    }
    default:
      throw new AppError(400, 'INVALID_DURATION', 'Invalid duration unit');
  }
}

export async function banUser(
  userId: string,
  adminId: string,
  banType: string,
  reason: string,
  duration?: BanDuration | null
) {
  const validBanTypes = ['mute', 'room_ban', 'full_ban'];
  if (!validBanTypes.includes(banType)) {
    throw new AppError(400, 'INVALID_BAN_TYPE', 'Ban type must be mute, room_ban, or full_ban');
  }

  if (!reason || reason.trim().length === 0) {
    throw new AppError(400, 'REASON_REQUIRED', 'Reason is required');
  }

  if (reason.length > 500) {
    throw new AppError(400, 'REASON_TOO_LONG', 'Reason must be 500 characters or less');
  }

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, isAdmin: true } });
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  }

  if (user.isAdmin) {
    throw new AppError(403, 'FORBIDDEN', 'Cannot ban an admin user');
  }

  if (userId === adminId) {
    throw new AppError(403, 'FORBIDDEN', 'Cannot ban yourself');
  }

  const isPermanent = !duration;
  const expiresAt = duration ? calculateExpiresAt(duration) : null;

  const ban = await prisma.userBan.create({
    data: {
      userId,
      adminId,
      banType,
      reason: reason.trim(),
      isPermanent,
      expiresAt,
      isActive: true,
    },
    include: {
      admin: { select: { nickname: true } },
    },
  });

  // Invalidate ban cache so subsequent checks see the new ban immediately
  await invalidateBanCache(userId);

  return ban;
}

export async function getUserBans(userId: string, activeOnly?: boolean) {
  const where: any = { userId };
  if (activeOnly) {
    where.isActive = true;
  }

  const bans = await prisma.userBan.findMany({
    where,
    include: {
      admin: { select: { nickname: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return bans;
}

export async function liftBan(banId: string, adminId: string) {
  const ban = await prisma.userBan.findUnique({ where: { id: banId } });

  if (!ban) {
    throw new AppError(404, 'NOT_FOUND', 'Ban not found');
  }

  if (!ban.isActive) {
    throw new AppError(400, 'ALREADY_LIFTED', 'This ban is already inactive');
  }

  const lifted = await prisma.userBan.update({
    where: { id: banId },
    data: {
      isActive: false,
      liftedBy: adminId,
      liftedAt: new Date(),
    },
    include: {
      admin: { select: { nickname: true } },
    },
  });

  // Invalidate ban cache so subsequent checks see the lifted ban immediately
  await invalidateBanCache(ban.userId);

  return lifted;
}

export async function getActiveBansForUser(userId: string) {
  // First, auto-expire any bans that have passed their expiresAt
  await prisma.userBan.updateMany({
    where: {
      userId,
      isActive: true,
      isPermanent: false,
      expiresAt: { lt: new Date() },
    },
    data: { isActive: false },
  });

  // Then return only truly active bans
  const bans = await prisma.userBan.findMany({
    where: {
      userId,
      isActive: true,
    },
    include: {
      admin: { select: { nickname: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return bans;
}

/** Cache TTL for ban lookups (30 seconds) */
const BAN_CACHE_TTL_MS = 30_000;

/** Sentinel wrapper so we can cache `null` DB results (no ban found) */
interface BanCacheEntry {
  value: Awaited<ReturnType<typeof _getActiveBanFromDb>>;
}

/**
 * Lightweight helper: check if a user has a specific type of active ban.
 * Auto-expires bans that have passed their expiresAt.
 * If banTypes is not provided, checks for any active ban.
 * Returns the first matching ban or null.
 *
 * Results are cached for 30 seconds to avoid repeated DB hits on every
 * authenticated request and every socket event.
 */
export async function getActiveBan(userId: string, banTypes?: string[]) {
  const sortedTypes = banTypes ? [...banTypes].sort().join(',') : '*';
  const cacheKey = `ban:${userId}:${sortedTypes}`;

  // Check cache first (wrapped in BanCacheEntry to distinguish cache miss from cached null)
  const cached = await getCached<BanCacheEntry>(cacheKey);
  if (cached !== null) {
    return cached.value;
  }

  const result = await _getActiveBanFromDb(userId, banTypes);

  // Cache even null results (means "no ban") to prevent repeated queries
  await setCache(cacheKey, { value: result } satisfies BanCacheEntry, BAN_CACHE_TTL_MS);

  return result;
}

/** Uncached DB implementation */
async function _getActiveBanFromDb(userId: string, banTypes?: string[]) {
  // Auto-expire stale bans
  await prisma.userBan.updateMany({
    where: {
      userId,
      isActive: true,
      isPermanent: false,
      expiresAt: { lt: new Date() },
    },
    data: { isActive: false },
  });

  const where: any = {
    userId,
    isActive: true,
  };

  if (banTypes && banTypes.length > 0) {
    where.banType = { in: banTypes };
  }

  const ban = await prisma.userBan.findFirst({
    where,
    select: {
      id: true,
      banType: true,
      reason: true,
      isPermanent: true,
      expiresAt: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
  });

  return ban;
}

/**
 * Invalidate all ban-related cache entries for a user.
 * Call this whenever a ban is created, lifted, or modified.
 */
export async function invalidateBanCache(userId: string): Promise<void> {
  await invalidateCache(`ban:${userId}:`);
}

// ─── App Notices (Admin announcements/updates) ─────────────

export async function getNotices(page = 1, limit = 20) {
  const skip = (page - 1) * limit;
  const [notices, total] = await Promise.all([
    prisma.appNotice.findMany({
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
      skip,
      take: limit,
      include: { author: { select: { id: true, nickname: true } } },
    }),
    prisma.appNotice.count(),
  ]);
  return { notices, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function getActiveNotices(page = 1, limit = 10) {
  const skip = (page - 1) * limit;
  const [notices, total] = await Promise.all([
    prisma.appNotice.findMany({
      where: { isActive: true },
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
      skip,
      take: limit,
    }),
    prisma.appNotice.count({ where: { isActive: true } }),
  ]);
  return { notices, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function getNoticeById(noticeId: string) {
  return prisma.appNotice.findFirst({
    where: { id: noticeId, isActive: true },
    include: { author: { select: { id: true, nickname: true } } },
  });
}

export async function getPinnedNotices() {
  const cached = await getCached<any[]>('pinned_notices');
  if (cached) return cached;

  const notices = await prisma.appNotice.findMany({
    where: { isActive: true, isPinned: true },
    orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
  });

  await setCache('pinned_notices', notices, 5 * 60 * 1000); // 5 minutes
  return notices;
}

export async function createNotice(authorId: string, data: {
  title: string;
  content: string;
  type?: string;
  isPinned?: boolean;
  priority?: number;
}) {
  const notice = await prisma.appNotice.create({
    data: {
      title: data.title,
      content: data.content,
      type: data.type || 'announcement',
      isPinned: data.isPinned ?? false,
      priority: data.priority ?? 0,
      authorId,
    },
  });
  await invalidateCache('pinned_notices');
  return notice;
}

export async function updateNotice(noticeId: string, data: Partial<{
  title: string;
  content: string;
  type: string;
  isPinned: boolean;
  isActive: boolean;
  priority: number;
}>) {
  const notice = await prisma.appNotice.findUnique({ where: { id: noticeId } });
  if (!notice) throw new AppError(404, 'NOT_FOUND', 'Notice not found');
  const updated = await prisma.appNotice.update({
    where: { id: noticeId },
    data,
  });
  await invalidateCache('pinned_notices');
  return updated;
}

export async function deleteNotice(noticeId: string) {
  const notice = await prisma.appNotice.findUnique({ where: { id: noticeId } });
  if (!notice) throw new AppError(404, 'NOT_FOUND', 'Notice not found');
  await prisma.appNotice.delete({ where: { id: noticeId } });
  await invalidateCache('pinned_notices');
}

export async function toggleNoticePin(noticeId: string) {
  const notice = await prisma.appNotice.findUnique({ where: { id: noticeId } });
  if (!notice) throw new AppError(404, 'NOT_FOUND', 'Notice not found');
  const updated = await prisma.appNotice.update({
    where: { id: noticeId },
    data: { isPinned: !notice.isPinned },
  });
  await invalidateCache('pinned_notices');
  return updated;
}

// ─── App Config (Key-Value Settings) ──────────────────

export async function getAppConfig(key: string): Promise<string | null> {
  const config = await prisma.appConfig.findUnique({ where: { key } });
  return config?.value ?? null;
}

export async function setAppConfig(key: string, value: string): Promise<{ key: string; value: string }> {
  const config = await prisma.appConfig.upsert({
    where: { key },
    update: { value },
    create: { key, value },
  });
  return { key: config.key, value: config.value };
}

export async function getAllAppConfig(): Promise<Record<string, string>> {
  const configs = await prisma.appConfig.findMany();
  const result: Record<string, string> = {};
  for (const c of configs) {
    result[c.key] = c.value;
  }
  return result;
}

export async function getBannerRotationInterval(): Promise<number> {
  const val = await getAppConfig('banner_rotation_interval');
  return val ? parseInt(val, 10) : 10; // default 10 seconds
}

export async function getMaxEmojisPerPack(): Promise<number> {
  const val = await getAppConfig('max_emojis_per_pack');
  return val ? parseInt(val, 10) : 50; // default 50
}

// ─── Popular Hashtags ─────────────────────────────

const POPULAR_HASHTAGS_KEY = 'popular_hashtags';

export async function getPopularHashtags(): Promise<string[]> {
  const val = await getAppConfig(POPULAR_HASHTAGS_KEY);
  if (!val) return [];
  try {
    return JSON.parse(val);
  } catch {
    return [];
  }
}

export async function setPopularHashtags(tags: string[]): Promise<string[]> {
  const cleaned = [...new Set(tags.map((t) => t.trim()).filter(Boolean))];
  await setAppConfig(POPULAR_HASHTAGS_KEY, JSON.stringify(cleaned));
  return cleaned;
}

export async function addPopularHashtag(tag: string): Promise<string[]> {
  const current = await getPopularHashtags();
  if (!current.includes(tag)) {
    current.push(tag);
  }
  return setPopularHashtags(current);
}

export async function removePopularHashtag(tag: string): Promise<string[]> {
  const current = await getPopularHashtags();
  return setPopularHashtags(current.filter((t) => t !== tag));
}
