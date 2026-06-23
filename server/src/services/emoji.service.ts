import prisma from '../lib/prisma';
import { AppError } from '../middleware/error.middleware';
import { CreateEmojiPackInput } from '../validators/emoji.schema';
import { getAppConfig } from './admin.service';

export interface EmojiPackQuery {
  search?: string;
  cursor?: string;
  limit?: number;
  category?: 'reaction' | 'standard';
}

export interface PaginatedResult<T> {
  data: T[];
  meta: {
    cursor: string | null;
    hasMore: boolean;
    total: number;
  };
}

export async function getEmojiPacks(
  query: EmojiPackQuery
): Promise<PaginatedResult<any>> {
  const limit = Math.min(query.limit || 20, 50);

  const where: any = {
    isApproved: true,
  };

  if (query.category) {
    where.category = query.category;
  }

  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: 'insensitive' } },
      { hashtags: { has: query.search.toLowerCase() } },
    ];
  }

  const [total, packs] = await Promise.all([
    prisma.emojiPack.count({ where }),
    prisma.emojiPack.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit + 1,
      ...(query.cursor && {
        cursor: { id: query.cursor },
        skip: 1,
      }),
      select: {
        id: true,
        name: true,
        description: true,
        thumbnailUrl: true,
        emojiCount: true,
        downloadCount: true,
        creatorId: true,
        isApproved: true,
        hashtags: true,
        category: true,
        createdAt: true,
      },
    }),
  ]);

  const hasMore = packs.length > limit;
  const data = hasMore ? packs.slice(0, limit) : packs;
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

export async function getEmojiPackById(id: string): Promise<any> {
  const pack = await prisma.emojiPack.findUnique({
    where: { id },
    include: {
      emojis: {
        orderBy: { order: 'asc' },
      },
    },
  });

  if (!pack) {
    throw new AppError(404, 'EMOJI_PACK_NOT_FOUND', 'Emoji pack not found');
  }

  return pack;
}

export async function createEmojiPack(
  userId: string,
  data: CreateEmojiPackInput
): Promise<any> {
  // Check configurable emoji limit per pack
  const maxEmojisConfig = await getAppConfig('max_emojis_per_pack');
  const maxEmojis = maxEmojisConfig ? parseInt(maxEmojisConfig, 10) : 50;
  if (data.emojis.length > maxEmojis) {
    throw new AppError(400, 'TOO_MANY_EMOJIS', `이모티콘 팩당 최대 ${maxEmojis}개까지 추가할 수 있습니다`);
  }

  const pack = await prisma.$transaction(async (tx) => {
    const newPack = await tx.emojiPack.create({
      data: {
        name: data.name,
        description: data.description || '',
        thumbnailUrl: data.thumbnailUrl,
        creatorId: userId,
        emojiCount: data.emojis.length,
        hashtags: data.hashtags ?? [],
        category: data.category ?? 'standard',
        emojis: {
          create: data.emojis.map((emoji, index) => ({
            name: emoji.name,
            imageUrl: emoji.imageUrl,
            order: emoji.order ?? index,
          })),
        },
      },
      include: {
        emojis: {
          orderBy: { order: 'asc' },
        },
      },
    });

    return newPack;
  });

  return pack;
}

export async function deleteEmojiPack(
  id: string,
  userId: string
): Promise<void> {
  const pack = await prisma.emojiPack.findUnique({
    where: { id },
  });

  if (!pack) {
    throw new AppError(404, 'EMOJI_PACK_NOT_FOUND', 'Emoji pack not found');
  }

  if (pack.creatorId !== userId) {
    throw new AppError(403, 'PERMISSION_DENIED', 'Only the creator can delete the emoji pack');
  }

  await prisma.emojiPack.delete({
    where: { id },
  });
}

export async function getRoomEmojiPacks(roomId: string): Promise<any[]> {
  const roomEmojiPacks = await prisma.roomEmojiPack.findMany({
    where: { roomId },
    orderBy: { addedAt: 'desc' },
    include: {
      pack: {
        include: {
          emojis: {
            orderBy: { order: 'asc' },
          },
        },
      },
    },
  });

  return roomEmojiPacks;
}

export async function addRoomEmojiPack(
  roomId: string,
  packId: string,
  userId: string
): Promise<any> {
  // Check if already added
  const existing = await prisma.roomEmojiPack.findUnique({
    where: {
      roomId_packId: { roomId, packId },
    },
  });

  if (existing) {
    throw new AppError(409, 'ALREADY_EXISTS', 'Emoji pack is already added to this room');
  }

  const [roomEmojiPack] = await prisma.$transaction([
    prisma.roomEmojiPack.create({
      data: {
        roomId,
        packId,
        addedBy: userId,
      },
      include: {
        pack: {
          include: {
            emojis: {
              orderBy: { order: 'asc' },
            },
          },
        },
      },
    }),
    prisma.emojiPack.update({
      where: { id: packId },
      data: { downloadCount: { increment: 1 } },
    }),
  ]);

  return roomEmojiPack;
}

export async function removeRoomEmojiPack(
  roomId: string,
  packId: string
): Promise<void> {
  const existing = await prisma.roomEmojiPack.findUnique({
    where: {
      roomId_packId: { roomId, packId },
    },
  });

  if (!existing) {
    throw new AppError(404, 'EMOJI_PACK_NOT_FOUND', 'Emoji pack not found in this room');
  }

  await prisma.roomEmojiPack.delete({
    where: { id: existing.id },
  });
}

// ─── User Emoji Packs (Personal Collection) ────────────

export async function getMyEmojiPacks(userId: string): Promise<any[]> {
  const userPacks = await prisma.userEmojiPack.findMany({
    where: { userId },
    orderBy: { addedAt: 'desc' },
    include: {
      pack: {
        include: {
          emojis: {
            orderBy: { order: 'asc' },
          },
        },
      },
    },
  });

  return userPacks.map((up) => up.pack);
}

export async function addEmojiPackToUser(
  userId: string,
  packId: string
): Promise<any> {
  // Verify pack exists
  const pack = await prisma.emojiPack.findUnique({ where: { id: packId } });
  if (!pack) {
    throw new AppError(404, 'EMOJI_PACK_NOT_FOUND', 'Emoji pack not found');
  }

  // Check if already added
  const existing = await prisma.userEmojiPack.findUnique({
    where: {
      userId_packId: { userId, packId },
    },
  });

  if (existing) {
    throw new AppError(409, 'ALREADY_EXISTS', 'Emoji pack is already in your collection');
  }

  const [userEmojiPack] = await prisma.$transaction([
    prisma.userEmojiPack.create({
      data: {
        userId,
        packId,
      },
      include: {
        pack: {
          include: {
            emojis: {
              orderBy: { order: 'asc' },
            },
          },
        },
      },
    }),
    prisma.emojiPack.update({
      where: { id: packId },
      data: { downloadCount: { increment: 1 } },
    }),
  ]);

  return userEmojiPack;
}

export async function removeEmojiPackFromUser(
  userId: string,
  packId: string
): Promise<void> {
  const existing = await prisma.userEmojiPack.findUnique({
    where: {
      userId_packId: { userId, packId },
    },
  });

  if (!existing) {
    throw new AppError(404, 'EMOJI_PACK_NOT_FOUND', 'Emoji pack not found in your collection');
  }

  await prisma.userEmojiPack.delete({
    where: { id: existing.id },
  });
}
