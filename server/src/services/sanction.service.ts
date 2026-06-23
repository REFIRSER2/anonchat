import prisma from '../lib/prisma';

// ─── User-facing sanction views (NOT admin) ───────────────

/**
 * Get all warnings for the authenticated user.
 * No admin info is exposed.
 */
export async function getMyWarnings(userId: string) {
  const warnings = await prisma.userWarning.findMany({
    where: { userId },
    select: {
      id: true,
      reason: true,
      isRead: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
  });

  return warnings;
}

/**
 * Get all bans (active + past) for the authenticated user.
 * No admin info is exposed.
 */
export async function getMyBans(userId: string) {
  const bans = await prisma.userBan.findMany({
    where: { userId },
    select: {
      id: true,
      banType: true,
      reason: true,
      isPermanent: true,
      expiresAt: true,
      isActive: true,
      isRead: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
  });

  return bans;
}

/**
 * Mark all unread warnings as read for the user.
 */
export async function markWarningsRead(userId: string) {
  await prisma.userWarning.updateMany({
    where: { userId, isRead: false },
    data: { isRead: true },
  });
}

/**
 * Mark all unread bans as read for the user.
 */
export async function markBansRead(userId: string) {
  await prisma.userBan.updateMany({
    where: { userId, isRead: false },
    data: { isRead: true },
  });
}

/**
 * Get unread sanction counts for the user.
 */
export async function getUnreadSanctionCount(userId: string) {
  const [warnings, bans] = await Promise.all([
    prisma.userWarning.count({ where: { userId, isRead: false } }),
    prisma.userBan.count({ where: { userId, isRead: false } }),
  ]);

  return {
    warnings,
    bans,
    total: warnings + bans,
  };
}
