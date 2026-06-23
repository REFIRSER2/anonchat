import prisma from '../lib/prisma';
import { AppError } from '../middleware/error.middleware';

const USER_SELECT = {
  id: true,
  uniqueTag: true,
  phone: true,
  email: true,
  nickname: true,
  avatarUrl: true,
  bannerUrl: true,
  bio: true,
  level: true,
  statusText: true,
  anonNickname: true,
  anonAvatarUrl: true,
  anonBio: true,
  anonBannerUrl: true,
  anonStatusText: true,
  country: true,
  isPhoneVerified: true,
  isAdmin: true,
  createdAt: true,
  lastActiveAt: true,
};

export async function getUserProfile(userId: string): Promise<any> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: USER_SELECT,
  });

  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  }

  return user;
}

export async function updateUserProfile(
  userId: string,
  data: { nickname?: string; avatarUrl?: string; bio?: string; bannerUrl?: string; statusText?: string; anonNickname?: string; anonAvatarUrl?: string | null; anonBio?: string; anonBannerUrl?: string | null; anonStatusText?: string; country?: string }
): Promise<any> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
  });

  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  }

  // Record nickname change history
  if (data.nickname !== undefined && data.nickname !== user.nickname) {
    await prisma.nicknameHistory.create({
      data: {
        userId,
        oldName: user.nickname,
        newName: data.nickname,
      },
    });
  }

  const updatedUser = await prisma.user.update({
    where: { id: userId },
    data: {
      ...(data.nickname !== undefined && { nickname: data.nickname }),
      ...(data.avatarUrl !== undefined && { avatarUrl: data.avatarUrl }),
      ...(data.bio !== undefined && { bio: data.bio }),
      ...(data.bannerUrl !== undefined && { bannerUrl: data.bannerUrl }),
      ...(data.statusText !== undefined && { statusText: data.statusText }),
      ...(data.anonNickname !== undefined && { anonNickname: data.anonNickname }),
      ...(data.anonAvatarUrl !== undefined && { anonAvatarUrl: data.anonAvatarUrl }),
      ...(data.anonBio !== undefined && { anonBio: data.anonBio }),
      ...(data.anonBannerUrl !== undefined && { anonBannerUrl: data.anonBannerUrl }),
      ...(data.anonStatusText !== undefined && { anonStatusText: data.anonStatusText }),
      ...(data.country !== undefined && { country: data.country }),
    },
    select: USER_SELECT,
  });

  // When main nickname changes, propagate to all rooms using 'main' profileType
  // and update board post/comment author names
  if (data.nickname !== undefined && data.nickname !== user.nickname) {
    // Update RoomMember.nickname for rooms where user uses main profile
    await prisma.roomMember.updateMany({
      where: { userId, profileType: 'main' },
      data: { nickname: data.nickname },
    });

    // Update board post authorName
    await prisma.boardPost.updateMany({
      where: { authorId: userId, deletedAt: null },
      data: { authorName: data.nickname },
    });

    // Update board comment authorName
    await prisma.boardComment.updateMany({
      where: { authorId: userId, deletedAt: null },
      data: { authorName: data.nickname },
    });
  }

  // When anonymous nickname changes, propagate to rooms using 'anonymous' profileType
  if (data.anonNickname !== undefined && data.anonNickname !== user.anonNickname) {
    await prisma.roomMember.updateMany({
      where: { userId, profileType: 'anonymous' },
      data: { nickname: data.anonNickname },
    });
  }

  return updatedUser;
}
