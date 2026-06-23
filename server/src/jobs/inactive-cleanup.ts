import prisma from '../lib/prisma';

/**
 * Remove inactive members from community (open) rooms.
 *
 * "Inactive" = lastReadAt is older than INACTIVE_CLEANUP_MONTHS (default 3) months,
 * or lastReadAt is null and joinedAt is older than the threshold.
 *
 * Owners and admins are never removed.
 */
export async function cleanupInactiveMembers(): Promise<{
  roomsChecked: number;
  membersRemoved: number;
}> {
  const months = parseInt(process.env.INACTIVE_CLEANUP_MONTHS || '3', 10);
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - months);

  console.log(
    `[InactiveCleanup] Starting cleanup — removing members inactive since ${cutoff.toISOString()} (${months} months)`
  );

  try {
    // Find all open (community) rooms
    const openRooms = await prisma.room.findMany({
      where: { roomType: 'open' },
      select: { id: true, title: true },
    });

    let totalRemoved = 0;

    for (const room of openRooms) {
      // Delete members who:
      // - are regular members (not owner or admin)
      // - have lastReadAt older than cutoff, OR have null lastReadAt with joinedAt older than cutoff
      const result = await prisma.roomMember.deleteMany({
        where: {
          roomId: room.id,
          role: { notIn: ['owner', 'admin'] },
          OR: [
            { lastReadAt: { lt: cutoff } },
            { lastReadAt: null, joinedAt: { lt: cutoff } },
          ],
        },
      });

      if (result.count > 0) {
        console.log(
          `[InactiveCleanup] Removed ${result.count} inactive member(s) from room "${room.title}" (${room.id})`
        );

        // Update the room's memberCount to stay in sync
        const currentCount = await prisma.roomMember.count({
          where: { roomId: room.id },
        });
        await prisma.room.update({
          where: { id: room.id },
          data: { memberCount: currentCount },
        });
      }

      totalRemoved += result.count;
    }

    console.log(
      `[InactiveCleanup] Done — checked ${openRooms.length} room(s), removed ${totalRemoved} member(s)`
    );

    return { roomsChecked: openRooms.length, membersRemoved: totalRemoved };
  } catch (error) {
    console.error('[InactiveCleanup] Error during cleanup:', error);
    throw error;
  }
}
