import prisma from '../lib/prisma';
import { AppError } from '../middleware/error.middleware';

export async function pinMessage(roomId: string, messageId: string, pinnedBy: string) {
  // Verify message belongs to room
  const message = await prisma.message.findUnique({ where: { id: messageId } });
  if (!message || message.roomId !== roomId) throw new AppError(404, 'NOT_FOUND', 'Message not found in this room');

  // Check if already pinned
  const existing = await prisma.pinnedMessage.findUnique({ where: { messageId } });
  if (existing) throw new AppError(409, 'ALREADY_PINNED', 'Message is already pinned');

  return prisma.pinnedMessage.create({
    data: { roomId, messageId, pinnedBy },
    include: {
      message: {
        select: { id: true, senderNickname: true, content: true, type: true, createdAt: true },
      },
    },
  });
}

export async function unpinMessage(roomId: string, messageId: string) {
  const pin = await prisma.pinnedMessage.findUnique({ where: { messageId } });
  if (!pin || pin.roomId !== roomId) throw new AppError(404, 'NOT_FOUND', 'Pin not found');
  await prisma.pinnedMessage.delete({ where: { id: pin.id } });
}

export async function getPinnedMessages(roomId: string) {
  return prisma.pinnedMessage.findMany({
    where: { roomId },
    orderBy: { pinnedAt: 'desc' },
    include: {
      message: {
        select: { id: true, senderNickname: true, content: true, type: true, createdAt: true },
      },
    },
  });
}
