import { v4 as uuidv4 } from 'uuid';
import { generateUploadUrl, getCdnUrl } from '../lib/s3';
import { AppError } from '../middleware/error.middleware';
import prisma from '../lib/prisma';

const ALLOWED_TYPES: Record<string, string[]> = {
  image: ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/svg+xml', 'image/bmp', 'image/tiff', 'image/avif'],
  video: ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-matroska', 'video/avi', 'video/x-msvideo'],
  audio: ['audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/webm', 'audio/mp4', 'audio/aac'],
  file: [
    'application/pdf', 'application/zip', 'application/x-rar-compressed', 'application/x-7z-compressed',
    'text/plain', 'text/csv', 'text/html',
    'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/json', 'application/xml',
    'application/octet-stream',
  ],
};

const MAX_FILE_SIZE = 100 * 1024 * 1024; // 100MB

export async function getPresignedUrl(
  userId: string,
  fileName: string,
  fileType: string,
  fileSize: number,
  purpose: string = 'chat',
  roomId?: string
): Promise<{ uploadUrl: string; fileUrl: string; key: string }> {
  let maxSize = MAX_FILE_SIZE; // 기본 100MB

  // If roomId is provided, use room-level upload limit
  if (roomId) {
    const room = await prisma.room.findUnique({
      where: { id: roomId },
      select: { level: true },
    });

    if (room) {
      const levelConfig = await prisma.roomLevelConfig.findUnique({
        where: { level: room.level },
      });

      if (levelConfig) {
        maxSize = Number(levelConfig.maxUploadBytes);
      }
    }
  }

  if (fileSize > maxSize) {
    const maxMB = Math.round(maxSize / (1024 * 1024));
    throw new AppError(413, 'FILE_TOO_LARGE', `파일 크기가 제한(${maxMB}MB)을 초과했습니다`);
  }

  const allAllowed = Object.values(ALLOWED_TYPES).flat();
  if (!allAllowed.includes(fileType)) {
    throw new AppError(400, 'INVALID_FILE_TYPE', `File type ${fileType} is not allowed`);
  }

  const ext = fileName.split('.').pop() || 'bin';
  const key = `${purpose}/${userId}/${uuidv4()}.${ext}`;

  const { uploadUrl } = await generateUploadUrl(key, fileType, fileSize);
  const fileUrl = getCdnUrl(key);

  // 채팅 목적 미디어 업로드 시 XP 적립
  if (roomId && purpose?.startsWith('chat-')) {
    import('./room-level.service').then(({ addXp }) => {
      addXp(roomId, userId, 'media_upload').catch(() => {});
    }).catch(() => {});
  }

  return { uploadUrl, fileUrl, key };
}

export async function getRoomMedia(
  roomId: string,
  type?: string,
  cursor?: string,
  limit: number = 20
) {
  // This queries messages with media metadata
  const { default: prisma } = await import('../lib/prisma');

  const where: any = {
    roomId,
    deletedAt: null,
    type: type ? { in: type === 'image' ? ['image'] : type === 'video' ? ['video'] : ['file'] } : { in: ['image', 'video', 'file'] },
  };

  const messages = await prisma.message.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: limit + 1,
    ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    select: {
      id: true,
      type: true,
      content: true,
      metadata: true,
      senderNickname: true,
      createdAt: true,
    },
  });

  const hasMore = messages.length > limit;
  const data = hasMore ? messages.slice(0, limit) : messages;
  const nextCursor = hasMore ? data[data.length - 1].id : null;

  return {
    data,
    meta: { cursor: nextCursor, hasMore },
  };
}
