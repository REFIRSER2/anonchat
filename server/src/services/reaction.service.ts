import prisma from '../lib/prisma';
import { AppError } from '../middleware/error.middleware';

export async function addReaction(messageId: string, userId: string, emoji: string) {
  const message = await prisma.message.findUnique({ where: { id: messageId } });
  if (!message) throw new AppError(404, 'NOT_FOUND', 'Message not found');

  // Check membership
  const member = await prisma.roomMember.findUnique({
    where: { userId_roomId: { userId, roomId: message.roomId } },
  });
  if (!member) throw new AppError(403, 'PERMISSION_DENIED', 'Not a member');

  const reaction = await prisma.messageReaction.upsert({
    where: { messageId_userId_emoji: { messageId, userId, emoji } },
    update: {},
    create: { messageId, userId, emoji },
  });

  return reaction;
}

export async function removeReaction(messageId: string, userId: string, emoji: string) {
  await prisma.messageReaction.deleteMany({
    where: { messageId, userId, emoji },
  });
}

export async function getReactions(messageId: string) {
  const reactions = await prisma.messageReaction.findMany({
    where: { messageId },
    orderBy: { createdAt: 'asc' },
  });

  // Group by emoji
  const grouped: Record<string, { emoji: string; count: number; userIds: string[] }> = {};
  for (const r of reactions) {
    if (!grouped[r.emoji]) {
      grouped[r.emoji] = { emoji: r.emoji, count: 0, userIds: [] };
    }
    grouped[r.emoji].count++;
    grouped[r.emoji].userIds.push(r.userId);
  }

  return Object.values(grouped);
}
