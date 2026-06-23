import prisma from '../lib/prisma';
import { AppError } from '../middleware/error.middleware';

// ═══════════════════════════════════════════════════════
// Friend Categories
// ═══════════════════════════════════════════════════════

export async function getFriendCategories(userId: string) {
  return prisma.friendCategory.findMany({
    where: { userId },
    include: {
      friends: true,
      _count: { select: { friends: true } },
    },
    orderBy: { order: 'asc' },
  });
}

export async function createFriendCategory(userId: string, name: string) {
  if (!name || name.trim().length === 0) {
    throw new AppError(400, 'INVALID_NAME', 'Category name is required');
  }

  const count = await prisma.friendCategory.count({ where: { userId } });

  try {
    return await prisma.friendCategory.create({
      data: {
        userId,
        name: name.trim(),
        order: count,
      },
      include: {
        friends: true,
        _count: { select: { friends: true } },
      },
    });
  } catch (err: any) {
    if (err.code === 'P2002') {
      throw new AppError(409, 'DUPLICATE_NAME', 'A category with this name already exists');
    }
    throw err;
  }
}

export async function updateFriendCategory(
  categoryId: string,
  userId: string,
  data: { name?: string; order?: number; isCollapsed?: boolean }
) {
  const category = await prisma.friendCategory.findUnique({ where: { id: categoryId } });

  if (!category) {
    throw new AppError(404, 'NOT_FOUND', 'Friend category not found');
  }
  if (category.userId !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only update your own categories');
  }

  try {
    return await prisma.friendCategory.update({
      where: { id: categoryId },
      data: {
        ...(data.name !== undefined && { name: data.name.trim() }),
        ...(data.order !== undefined && { order: data.order }),
        ...(data.isCollapsed !== undefined && { isCollapsed: data.isCollapsed }),
      },
      include: {
        friends: true,
        _count: { select: { friends: true } },
      },
    });
  } catch (err: any) {
    if (err.code === 'P2002') {
      throw new AppError(409, 'DUPLICATE_NAME', 'A category with this name already exists');
    }
    throw err;
  }
}

export async function deleteFriendCategory(categoryId: string, userId: string) {
  const category = await prisma.friendCategory.findUnique({ where: { id: categoryId } });

  if (!category) {
    throw new AppError(404, 'NOT_FOUND', 'Friend category not found');
  }
  if (category.userId !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only delete your own categories');
  }

  await prisma.friendCategory.delete({ where: { id: categoryId } });
}

export async function assignFriendToCategory(
  categoryId: string,
  userId: string,
  friendUserId: string
) {
  const category = await prisma.friendCategory.findUnique({ where: { id: categoryId } });

  if (!category) {
    throw new AppError(404, 'NOT_FOUND', 'Friend category not found');
  }
  if (category.userId !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only manage your own categories');
  }

  // Verify friendship exists and is accepted
  const friendship = await prisma.friendship.findFirst({
    where: {
      status: 'accepted',
      OR: [
        { requesterId: userId, addresseeId: friendUserId },
        { requesterId: friendUserId, addresseeId: userId },
      ],
    },
  });

  if (!friendship) {
    throw new AppError(400, 'NOT_FRIENDS', 'You must be friends with this user');
  }

  // Remove from any other categories of the same user first (a friend belongs to one category)
  await prisma.friendCategoryAssignment.deleteMany({
    where: {
      friendUserId,
      category: { userId },
    },
  });

  return prisma.friendCategoryAssignment.create({
    data: { categoryId, friendUserId },
  });
}

export async function removeFriendFromCategory(
  categoryId: string,
  userId: string,
  friendUserId: string
) {
  const category = await prisma.friendCategory.findUnique({ where: { id: categoryId } });

  if (!category) {
    throw new AppError(404, 'NOT_FOUND', 'Friend category not found');
  }
  if (category.userId !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only manage your own categories');
  }

  const assignment = await prisma.friendCategoryAssignment.findUnique({
    where: { categoryId_friendUserId: { categoryId, friendUserId } },
  });

  if (!assignment) {
    throw new AppError(404, 'NOT_FOUND', 'Friend is not in this category');
  }

  await prisma.friendCategoryAssignment.delete({ where: { id: assignment.id } });
}

// ═══════════════════════════════════════════════════════
// Room Categories
// ═══════════════════════════════════════════════════════

export async function getRoomCategories(userId: string) {
  return prisma.roomCategory.findMany({
    where: { userId },
    include: {
      rooms: true,
      _count: { select: { rooms: true } },
    },
    orderBy: { order: 'asc' },
  });
}

export async function createRoomCategory(userId: string, name: string) {
  if (!name || name.trim().length === 0) {
    throw new AppError(400, 'INVALID_NAME', 'Category name is required');
  }

  const count = await prisma.roomCategory.count({ where: { userId } });

  try {
    return await prisma.roomCategory.create({
      data: {
        userId,
        name: name.trim(),
        order: count,
      },
      include: {
        rooms: true,
        _count: { select: { rooms: true } },
      },
    });
  } catch (err: any) {
    if (err.code === 'P2002') {
      throw new AppError(409, 'DUPLICATE_NAME', 'A category with this name already exists');
    }
    throw err;
  }
}

export async function updateRoomCategory(
  categoryId: string,
  userId: string,
  data: { name?: string; order?: number; isCollapsed?: boolean }
) {
  const category = await prisma.roomCategory.findUnique({ where: { id: categoryId } });

  if (!category) {
    throw new AppError(404, 'NOT_FOUND', 'Room category not found');
  }
  if (category.userId !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only update your own categories');
  }

  try {
    return await prisma.roomCategory.update({
      where: { id: categoryId },
      data: {
        ...(data.name !== undefined && { name: data.name.trim() }),
        ...(data.order !== undefined && { order: data.order }),
        ...(data.isCollapsed !== undefined && { isCollapsed: data.isCollapsed }),
      },
      include: {
        rooms: true,
        _count: { select: { rooms: true } },
      },
    });
  } catch (err: any) {
    if (err.code === 'P2002') {
      throw new AppError(409, 'DUPLICATE_NAME', 'A category with this name already exists');
    }
    throw err;
  }
}

export async function deleteRoomCategory(categoryId: string, userId: string) {
  const category = await prisma.roomCategory.findUnique({ where: { id: categoryId } });

  if (!category) {
    throw new AppError(404, 'NOT_FOUND', 'Room category not found');
  }
  if (category.userId !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only delete your own categories');
  }

  await prisma.roomCategory.delete({ where: { id: categoryId } });
}

export async function assignRoomToCategory(
  categoryId: string,
  userId: string,
  roomId: string
) {
  const category = await prisma.roomCategory.findUnique({ where: { id: categoryId } });

  if (!category) {
    throw new AppError(404, 'NOT_FOUND', 'Room category not found');
  }
  if (category.userId !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only manage your own categories');
  }

  // Verify user is a member of the room
  const membership = await prisma.roomMember.findUnique({
    where: { userId_roomId: { userId, roomId } },
  });

  if (!membership) {
    throw new AppError(400, 'NOT_MEMBER', 'You must be a member of this room');
  }

  // Remove from any other categories of the same user first (a room belongs to one category)
  await prisma.roomCategoryAssignment.deleteMany({
    where: {
      roomId,
      category: { userId },
    },
  });

  return prisma.roomCategoryAssignment.create({
    data: { categoryId, roomId },
  });
}

export async function removeRoomFromCategory(
  categoryId: string,
  userId: string,
  roomId: string
) {
  const category = await prisma.roomCategory.findUnique({ where: { id: categoryId } });

  if (!category) {
    throw new AppError(404, 'NOT_FOUND', 'Room category not found');
  }
  if (category.userId !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only manage your own categories');
  }

  const assignment = await prisma.roomCategoryAssignment.findUnique({
    where: { categoryId_roomId: { categoryId, roomId } },
  });

  if (!assignment) {
    throw new AppError(404, 'NOT_FOUND', 'Room is not in this category');
  }

  await prisma.roomCategoryAssignment.delete({ where: { id: assignment.id } });
}
