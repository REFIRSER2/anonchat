import prisma from '../lib/prisma';
import { AppError } from '../middleware/error.middleware';
import { areFriends } from './friend.service';

type PrivacyLevel = 'public' | 'friends_only' | 'private';

interface PrivacySettings {
  privacyProfile: PrivacyLevel;
  privacyActivity: PrivacyLevel;
  privacyComments: PrivacyLevel;
  privacyFriends: PrivacyLevel;
  privacyStats: PrivacyLevel;
}

const PRIVACY_SELECT = {
  privacyProfile: true,
  privacyActivity: true,
  privacyComments: true,
  privacyFriends: true,
  privacyStats: true,
} as const;

/**
 * Check if viewer has access for a given privacy level.
 * - "public" → always
 * - "friends_only" → only if viewer is friend of target (or self)
 * - "private" → only self
 */
function hasAccess(level: PrivacyLevel, isSelf: boolean, isFriend: boolean): boolean {
  if (isSelf) return true;
  if (level === 'public') return true;
  if (level === 'friends_only') return isFriend;
  return false; // "private"
}

export async function getProfile(
  userId: string,
  profileType: string = 'main',
  viewerId?: string,
) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      uniqueTag: true,
      nickname: true,
      avatarUrl: true,
      bannerUrl: true,
      bio: true,
      level: true,
      statusText: true,
      createdAt: true,
      lastActiveAt: true,
      anonNickname: true,
      anonAvatarUrl: true,
      anonBio: true,
      anonBannerUrl: true,
      anonStatusText: true,
      country: true,
      ...PRIVACY_SELECT,
    },
  });

  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  }

  const isSelf = viewerId === userId;
  const isFriend = viewerId ? await areFriends(viewerId, userId) : false;

  const privacy: PrivacySettings = {
    privacyProfile: user.privacyProfile as PrivacyLevel,
    privacyActivity: user.privacyActivity as PrivacyLevel,
    privacyComments: user.privacyComments as PrivacyLevel,
    privacyFriends: user.privacyFriends as PrivacyLevel,
    privacyStats: user.privacyStats as PrivacyLevel,
  };

  // If profile is entirely private and viewer has no access, return minimal info
  const canViewProfile = hasAccess(privacy.privacyProfile, isSelf, isFriend);
  const canViewStats = hasAccess(privacy.privacyStats, isSelf, isFriend);
  const canViewActivity = hasAccess(privacy.privacyActivity, isSelf, isFriend);
  const canViewComments = hasAccess(privacy.privacyComments, isSelf, isFriend);
  const canViewFriends = hasAccess(privacy.privacyFriends, isSelf, isFriend);

  const [roomCount, messageCount] = canViewStats
    ? await Promise.all([
        prisma.roomMember.count({ where: { userId, isBanned: false } }),
        prisma.message.count({ where: { userId } }),
      ])
    : [0, 0];

  // Build privacy visibility flags for the client
  const privacyVisibility = {
    canViewProfile,
    canViewStats,
    canViewActivity,
    canViewComments,
    canViewFriends,
    // Send settings only to self for the settings UI
    ...(isSelf ? { settings: privacy } : {}),
  };

  if (profileType === 'anonymous') {
    return {
      id: user.id,
      uniqueTag: '',
      nickname: user.anonNickname || 'Anonymous',
      avatarUrl: user.anonAvatarUrl,
      bannerUrl: canViewProfile ? user.anonBannerUrl : null,
      bio: canViewProfile ? (user.anonBio || '') : '',
      level: user.level,
      statusText: canViewActivity ? (user.anonStatusText || '') : '',
      createdAt: user.createdAt,
      lastActiveAt: canViewActivity ? user.lastActiveAt : null,
      profileType: 'anonymous',
      roomCount: canViewStats ? roomCount : 0,
      messageCount: canViewStats ? messageCount : 0,
      privacy: privacyVisibility,
    };
  }

  return {
    id: user.id,
    uniqueTag: user.uniqueTag,
    nickname: user.nickname,
    avatarUrl: user.avatarUrl,
    bannerUrl: canViewProfile ? user.bannerUrl : null,
    bio: canViewProfile ? user.bio : '',
    level: user.level,
    statusText: canViewActivity ? user.statusText : '',
    country: canViewProfile ? user.country : null,
    createdAt: user.createdAt,
    lastActiveAt: canViewActivity ? user.lastActiveAt : null,
    profileType: 'main',
    roomCount: canViewStats ? roomCount : 0,
    messageCount: canViewStats ? messageCount : 0,
    privacy: privacyVisibility,
  };
}

export async function getPrivacySettings(userId: string): Promise<PrivacySettings> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: PRIVACY_SELECT,
  });
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  return user as PrivacySettings;
}

export async function updatePrivacySettings(
  userId: string,
  data: Partial<PrivacySettings>,
): Promise<PrivacySettings> {
  const valid: PrivacyLevel[] = ['public', 'friends_only', 'private'];
  const updateData: Record<string, string> = {};

  for (const [key, value] of Object.entries(data)) {
    if (valid.includes(value as PrivacyLevel)) {
      updateData[key] = value as string;
    }
  }

  const updated = await prisma.user.update({
    where: { id: userId },
    data: updateData,
    select: PRIVACY_SELECT,
  });
  return updated as PrivacySettings;
}

export async function updateProfile(
  userId: string,
  data: { bio?: string; bannerUrl?: string; statusText?: string; country?: string }
) {
  return prisma.user.update({
    where: { id: userId },
    data: {
      ...(data.bio !== undefined && { bio: data.bio }),
      ...(data.bannerUrl !== undefined && { bannerUrl: data.bannerUrl }),
      ...(data.statusText !== undefined && { statusText: data.statusText }),
      ...(data.country !== undefined && { country: data.country }),
    },
    select: {
      id: true,
      uniqueTag: true,
      nickname: true,
      avatarUrl: true,
      bannerUrl: true,
      bio: true,
      level: true,
      statusText: true,
      country: true,
      createdAt: true,
    },
  });
}

export async function getNicknameHistory(userId: string, limit = 20) {
  return prisma.nicknameHistory.findMany({
    where: { userId },
    orderBy: { changedAt: 'desc' },
    take: limit,
    select: {
      id: true,
      oldName: true,
      newName: true,
      changedAt: true,
    },
  });
}

export async function addProfileComment(
  profileId: string,
  authorId: string,
  content: string,
  authorNickname: string = '',
  authorProfileType: string = 'main',
  targetProfileType: string = 'main'
) {
  const target = await prisma.user.findUnique({
    where: { id: profileId },
    select: { id: true, privacyComments: true },
  });
  if (!target) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  }

  // Enforce comments privacy
  const isSelf = authorId === profileId;
  if (!isSelf) {
    const privacy = target.privacyComments as PrivacyLevel;
    if (privacy === 'private') {
      throw new AppError(403, 'COMMENTS_DISABLED', 'This user has disabled comments');
    }
    if (privacy === 'friends_only') {
      const friends = await areFriends(authorId, profileId);
      if (!friends) {
        throw new AppError(403, 'COMMENTS_FRIENDS_ONLY', 'Only friends can comment on this profile');
      }
    }
  }

  return prisma.profileComment.create({
    data: {
      profileId,
      authorId,
      content,
      authorNickname,
      authorProfileType,
      profileType: targetProfileType,
    },
    include: {
      author: {
        select: {
          id: true,
          nickname: true,
          avatarUrl: true,
        },
      },
    },
  });
}

export async function getProfileComments(
  profileId: string,
  cursor?: string,
  limit = 20,
  profileType: string = 'main'
) {
  const comments = await prisma.profileComment.findMany({
    where: { profileId, deletedAt: null, profileType },
    orderBy: { createdAt: 'desc' },
    take: limit + 1,
    ...(cursor && {
      cursor: { id: cursor },
      skip: 1,
    }),
    include: {
      author: {
        select: {
          id: true,
          nickname: true,
          avatarUrl: true,
        },
      },
    },
  });

  const hasMore = comments.length > limit;
  const data = hasMore ? comments.slice(0, limit) : comments;
  const nextCursor = hasMore ? data[data.length - 1].id : null;

  return { data, meta: { cursor: nextCursor, hasMore } };
}

export async function deleteProfileComment(
  commentId: string,
  requesterId: string
) {
  const comment = await prisma.profileComment.findUnique({
    where: { id: commentId },
  });

  if (!comment) {
    throw new AppError(404, 'COMMENT_NOT_FOUND', 'Comment not found');
  }

  if (comment.authorId !== requesterId && comment.profileId !== requesterId) {
    throw new AppError(403, 'PERMISSION_DENIED', 'You cannot delete this comment');
  }

  return prisma.profileComment.update({
    where: { id: commentId },
    data: { deletedAt: new Date() },
  });
}

export async function toggleProfileLike(profileId: string, userId: string, profileType: string = 'main') {
  const existing = await prisma.profileLike.findFirst({
    where: { profileId, userId, profileType },
  });

  if (existing) {
    await prisma.profileLike.delete({ where: { id: existing.id } });
    return { liked: false };
  }

  await prisma.profileLike.create({
    data: { profileId, userId, profileType },
  });
  return { liked: true };
}

export async function getProfileLikes(profileId: string, currentUserId: string, profileType: string = 'main') {
  const [count, userLike] = await Promise.all([
    prisma.profileLike.count({ where: { profileId, profileType } }),
    prisma.profileLike.findFirst({
      where: { profileId, userId: currentUserId, profileType },
    }),
  ]);
  return { count, liked: !!userLike };
}

// ─── Showcase Items ────────────────────────────────────

export async function getShowcaseItems(userId: string, viewerId: string): Promise<any[]> {
  const isSelf = userId === viewerId;
  if (!isSelf) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { privacyProfile: true } });
    if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    const isFriend = await areFriends(viewerId, userId);
    if (!hasAccess(user.privacyProfile as PrivacyLevel, false, isFriend)) return [];
  }

  return prisma.profileShowcaseItem.findMany({
    where: { userId },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
    take: 20,
  });
}

export async function addShowcaseItem(userId: string, data: { type: string; title?: string; description?: string; mediaUrl?: string; thumbnailUrl?: string }): Promise<any> {
  const count = await prisma.profileShowcaseItem.count({ where: { userId } });
  if (count >= 20) throw new AppError(400, 'SHOWCASE_LIMIT', 'Maximum 20 showcase items');

  return prisma.profileShowcaseItem.create({
    data: {
      userId,
      type: data.type,
      title: data.title,
      description: data.description,
      mediaUrl: data.mediaUrl,
      thumbnailUrl: data.thumbnailUrl,
      sortOrder: count,
    },
  });
}

export async function updateShowcaseItem(itemId: string, userId: string, data: { title?: string; description?: string; sortOrder?: number }): Promise<any> {
  const item = await prisma.profileShowcaseItem.findUnique({ where: { id: itemId } });
  if (!item) throw new AppError(404, 'ITEM_NOT_FOUND', 'Showcase item not found');
  if (item.userId !== userId) throw new AppError(403, 'PERMISSION_DENIED', 'Not your item');

  return prisma.profileShowcaseItem.update({
    where: { id: itemId },
    data,
  });
}

export async function deleteShowcaseItem(itemId: string, userId: string): Promise<void> {
  const item = await prisma.profileShowcaseItem.findUnique({ where: { id: itemId } });
  if (!item) throw new AppError(404, 'ITEM_NOT_FOUND', 'Showcase item not found');
  if (item.userId !== userId) throw new AppError(403, 'PERMISSION_DENIED', 'Not your item');

  await prisma.profileShowcaseItem.delete({ where: { id: itemId } });
}

export async function reorderShowcaseItems(userId: string, itemIds: string[]): Promise<void> {
  const updates = itemIds.map((id, index) =>
    prisma.profileShowcaseItem.updateMany({
      where: { id, userId },
      data: { sortOrder: index },
    })
  );
  await prisma.$transaction(updates);
}
