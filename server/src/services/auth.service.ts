import prisma from '../lib/prisma';
import { generateToken, verifyRefreshToken, TokenPair } from '../utils/jwt';
import { hashPassword, verifyPassword } from '../utils/password';
import { sendSms } from './sms';
import { AppError } from '../middleware/error.middleware';
import { getCountryFromIp, isVpnDetected } from '../utils/geo';

export interface AuthResponse {
  user: {
    id: string;
    uniqueTag: string;
    phone: string;
    email: string | null;
    nickname: string;
    avatarUrl: string | null;
    bannerUrl: string | null;
    bio: string;
    level: number;
    statusText: string;
    isPhoneVerified: boolean;
    isAdmin: boolean;
    anonNickname: string;
    anonAvatarUrl: string | null;
    anonBannerUrl: string | null;
    anonBio: string;
    anonStatusText: string;
    country: string | null;
  };
  tokens: TokenPair;
}

function generateCode(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

async function generateUniqueTag(): Promise<string> {
  // Steam-like complex tag: XXXX-XXXX format
  // Uses alphanumeric chars excluding ambiguous: 0/O, 1/I/l
  const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const TAG_LENGTH = 4;

  for (let attempt = 0; attempt < 20; attempt++) {
    let part1 = '';
    let part2 = '';
    for (let i = 0; i < TAG_LENGTH; i++) {
      part1 += CHARS[Math.floor(Math.random() * CHARS.length)];
      part2 += CHARS[Math.floor(Math.random() * CHARS.length)];
    }
    const tag = `${part1}-${part2}`;

    // Check uniqueness
    const existing = await prisma.user.findFirst({
      where: { uniqueTag: tag },
      select: { id: true },
    });

    if (!existing) return tag;
  }

  // Fallback: timestamp-based
  const ts = Date.now().toString(36).toUpperCase().slice(-8);
  return `${ts.slice(0, 4)}-${ts.slice(4)}`;
}

function formatUserResponse(user: any): AuthResponse['user'] {
  return {
    id: user.id,
    uniqueTag: user.uniqueTag,
    phone: user.phone,
    email: user.email,
    nickname: user.nickname,
    avatarUrl: user.avatarUrl,
    bannerUrl: user.bannerUrl,
    bio: user.bio,
    level: user.level,
    statusText: user.statusText,
    isPhoneVerified: user.isPhoneVerified,
    isAdmin: user.isAdmin,
    anonNickname: user.anonNickname || '',
    anonAvatarUrl: user.anonAvatarUrl || null,
    anonBannerUrl: user.anonBannerUrl || null,
    anonBio: user.anonBio || '',
    anonStatusText: user.anonStatusText || '',
    country: user.country || null,
  };
}

export async function sendVerificationCode(
  phone: string,
  type: 'register' | 'login',
): Promise<void> {
  // Note: We no longer block 'register' if phone exists.
  // The duplicate account check happens at the verify-code step,
  // allowing the user to choose to delete the old account and re-register.

  // Invalidate existing unused codes
  await prisma.phoneVerification.updateMany({
    where: { phone, type, usedAt: null },
    data: { usedAt: new Date() },
  });

  const code = generateCode();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await prisma.phoneVerification.create({
    data: { phone, code, type, expiresAt },
  });

  await sendSms(phone, code);
}

export interface VerifyCodeResult {
  verified: boolean;
  existingAccount?: {
    uniqueTag: string;
    createdAt: string;
    nickname: string;
  };
}

export async function verifyCode(
  phone: string,
  code: string,
  type: 'register' | 'login'
): Promise<VerifyCodeResult> {
  const verification = await prisma.phoneVerification.findFirst({
    where: {
      phone,
      code,
      type,
      usedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!verification) {
    throw new AppError(400, 'INVALID_CODE', '유효하지 않거나 만료된 인증번호입니다');
  }

  await prisma.phoneVerification.update({
    where: { id: verification.id },
    data: { usedAt: new Date() },
  });

  // For registration: check if there's an existing account with this phone
  if (type === 'register') {
    const existingUser = await prisma.user.findUnique({
      where: { phone },
      select: { uniqueTag: true, createdAt: true, nickname: true },
    });

    if (existingUser) {
      return {
        verified: true,
        existingAccount: {
          uniqueTag: existingUser.uniqueTag,
          createdAt: existingUser.createdAt.toISOString(),
          nickname: existingUser.nickname,
        },
      };
    }
  }

  return { verified: true };
}

export async function register(
  phone: string,
  password: string,
  nickname: string,
  clientIp?: string,
  gpsCountry?: string,
): Promise<AuthResponse> {
  const existing = await prisma.user.findUnique({ where: { phone } });
  if (existing) {
    throw new AppError(409, 'PHONE_EXISTS', '이미 등록된 전화번호입니다');
  }

  // IP-based country detection
  const ipCountry = clientIp ? getCountryFromIp(clientIp) : null;

  // VPN detection: compare IP country with GPS country
  if (isVpnDetected(ipCountry, gpsCountry ?? null)) {
    throw new AppError(403, 'VPN_DETECTED', 'VPN이 감지되었습니다. VPN을 끄고 다시 시도해주세요.');
  }

  // Determine country: prefer IP-based, fallback to GPS
  const countryCode = ipCountry || gpsCountry || null;

  const passwordHash = await hashPassword(password);
  const uniqueTag = await generateUniqueTag();

  const user = await prisma.user.create({
    data: {
      phone,
      passwordHash,
      nickname,
      uniqueTag,
      isPhoneVerified: true,
      country: countryCode?.toUpperCase() || undefined,
      registeredIp: clientIp || undefined,
    },
  });

  const tokens = generateToken(user.id);

  return {
    user: formatUserResponse(user),
    tokens,
  };
}

export async function login(
  phone: string,
  password: string
): Promise<AuthResponse> {
  const user = await prisma.user.findUnique({ where: { phone } });

  if (!user) {
    throw new AppError(401, 'USER_NOT_FOUND', '등록되지 않은 전화번호입니다');
  }

  if (user.isSuspended) {
    throw new AppError(403, 'ACCOUNT_SUSPENDED', '정지된 계정입니다. 관리자에게 문의하세요.');
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    throw new AppError(401, 'WRONG_PASSWORD', '비밀번호가 올바르지 않습니다');
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { lastActiveAt: new Date() },
  });

  const tokens = generateToken(user.id);

  return {
    user: formatUserResponse(user),
    tokens,
  };
}

/**
 * Delete all records referencing a user that lack onDelete: Cascade in schema.
 * Must be called before prisma.user.delete() to avoid FK constraint violations.
 */
async function deleteUserRelatedData(userId: string, phone: string): Promise<void> {
  // Delete verification codes
  await prisma.phoneVerification.deleteMany({ where: { phone } });

  // --- Models WITHOUT onDelete: Cascade that reference User ---
  // Messages (userId)
  await prisma.message.deleteMany({ where: { userId } });
  // Room memberships (userId)
  await prisma.roomMember.deleteMany({ where: { userId } });
  // Invitations (string IDs, no FK to User but clean up anyway)
  await prisma.roomInvitation.deleteMany({
    where: { OR: [{ inviterId: userId }, { inviteeId: userId }] },
  });
  // Friendships (requesterId, addresseeId)
  await prisma.friendship.deleteMany({
    where: { OR: [{ requesterId: userId }, { addresseeId: userId }] },
  });
  // Blocks (blockerId, blockedId)
  await prisma.userBlock.deleteMany({
    where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
  });
  // Profile comments authored by this user
  await prisma.profileComment.deleteMany({ where: { authorId: userId } });
  // Profile likes given by this user
  await prisma.profileLike.deleteMany({ where: { userId } });
  // Emoji packs created by this user
  await prisma.emojiPack.deleteMany({ where: { creatorId: userId } });
  // Location sessions created by this user
  await prisma.locationSession.deleteMany({ where: { creatorId: userId } });
  // Warnings issued by this user (as admin)
  await prisma.userWarning.deleteMany({ where: { adminId: userId } });
  // Bans issued by this user (as admin)
  await prisma.userBan.deleteMany({ where: { adminId: userId } });
}

/**
 * Delete an existing account by phone number after verifying phone ownership.
 * Requires that the phone was verified via SMS within the last 10 minutes.
 * Cascade deletes all user data.
 */
export async function deleteAccountByVerifiedPhone(phone: string): Promise<void> {
  // Verify that this phone was recently verified (within last 10 minutes)
  const recentVerification = await prisma.phoneVerification.findFirst({
    where: {
      phone,
      type: 'register',
      usedAt: { not: null, gte: new Date(Date.now() - 10 * 60 * 1000) },
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!recentVerification) {
    throw new AppError(403, 'PHONE_NOT_VERIFIED', '전화번호 인증이 필요합니다. 다시 인증해주세요.');
  }

  const user = await prisma.user.findUnique({ where: { phone } });
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', '해당 전화번호로 등록된 계정이 없습니다');
  }

  await deleteUserRelatedData(user.id, phone);
  // Delete the user (onDelete: Cascade handles remaining relations)
  await prisma.user.delete({ where: { id: user.id } });
}

export async function resetAccount(phone: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { phone } });
  if (user) {
    await deleteUserRelatedData(user.id, phone);
    await prisma.user.delete({ where: { id: user.id } });
  } else {
    // Clean up orphan verification codes even without a user
    await prisma.phoneVerification.deleteMany({ where: { phone } });
  }
}

export async function refreshSession(
  refreshToken: string
): Promise<AuthResponse> {
  let payload;
  try {
    payload = verifyRefreshToken(refreshToken);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid token';
    if (message === 'REFRESH_TOKEN_EXPIRED') {
      throw new AppError(401, 'SESSION_EXPIRED', '세션이 만료되었습니다. 다시 로그인해주세요.');
    }
    throw new AppError(401, 'INVALID_TOKEN', '유효하지 않은 토큰입니다');
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
  });

  if (!user) {
    throw new AppError(401, 'SESSION_EXPIRED', '사용자를 찾을 수 없습니다. 다시 로그인해주세요.');
  }

  if (user.isSuspended) {
    throw new AppError(403, 'ACCOUNT_SUSPENDED', '정지된 계정입니다');
  }

  // Only update lastActiveAt if more than 5 minutes since last update
  if (!user.lastActiveAt || Date.now() - new Date(user.lastActiveAt).getTime() > 5 * 60 * 1000) {
    await prisma.user.update({
      where: { id: user.id },
      data: { lastActiveAt: new Date() },
    });
  }

  const tokens = generateToken(user.id);

  return {
    user: formatUserResponse(user),
    tokens,
  };
}
