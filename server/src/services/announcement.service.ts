import prisma from '../lib/prisma';
import { AppError } from '../middleware/error.middleware';

export async function createAnnouncement(roomId: string, authorId: string, content: string) {
  return prisma.announcement.create({
    data: { roomId, authorId, content },
  });
}

export async function getAnnouncements(roomId: string) {
  return prisma.announcement.findMany({
    where: { roomId },
    orderBy: { createdAt: 'desc' },
    take: 20,
  });
}

export async function deleteAnnouncement(id: string, userId: string, roomId: string) {
  const announcement = await prisma.announcement.findUnique({ where: { id } });
  if (!announcement) throw new AppError(404, 'NOT_FOUND', 'Announcement not found');
  if (announcement.roomId !== roomId) throw new AppError(403, 'PERMISSION_DENIED', 'Wrong room');
  await prisma.announcement.delete({ where: { id } });
}

export async function updateRoomAnnouncement(roomId: string, userId: string, content: string) {
  // Verify user is owner or admin
  const member = await prisma.roomMember.findUnique({
    where: { userId_roomId: { userId, roomId } },
  });
  if (!member || (member.role !== 'owner' && member.role !== 'admin')) {
    throw new AppError(403, 'PERMISSION_DENIED', 'Only room owner or admin can edit announcements');
  }

  return prisma.room.update({
    where: { id: roomId },
    data: { announcementContent: content },
    select: { id: true, announcementContent: true },
  });
}

export async function getRoomAnnouncement(roomId: string) {
  const room = await prisma.room.findUnique({
    where: { id: roomId },
    select: { announcementContent: true },
  });
  if (!room) throw new AppError(404, 'NOT_FOUND', 'Room not found');
  return room;
}
