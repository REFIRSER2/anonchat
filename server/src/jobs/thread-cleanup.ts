import prisma from '../lib/prisma';

export async function cleanupInactiveThreads() {
  const rooms = await prisma.room.findMany({
    where: { threadAutoDeleteDays: { not: null } },
    select: { id: true, threadAutoDeleteDays: true },
  });

  for (const room of rooms) {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - room.threadAutoDeleteDays!);

    await prisma.thread.deleteMany({
      where: {
        roomId: room.id,
        lastActiveAt: { lt: cutoff },
        isArchived: false,
      },
    });
  }
}
