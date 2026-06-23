import prisma from '../lib/prisma';
import { AppError } from '../middleware/error.middleware';

export const PERMISSIONS = {
  SEND_MESSAGES: 'send_messages',
  MANAGE_MESSAGES: 'manage_messages',
  MANAGE_MEMBERS: 'manage_members',
  KICK_MEMBERS: 'kick_members',
  BAN_MEMBERS: 'ban_members',
  MANAGE_ROLES: 'manage_roles',
  MANAGE_ROOM: 'manage_room',
  MANAGE_EMOJIS: 'manage_emojis',
  UPLOAD_FILES: 'upload_files',
} as const;

export const DEFAULT_PERMISSIONS: Record<string, Record<string, boolean>> = {
  owner: Object.fromEntries(Object.values(PERMISSIONS).map(p => [p, true])),
  admin: {
    send_messages: true,
    manage_messages: true,
    manage_members: true,
    kick_members: true,
    ban_members: true,
    manage_roles: false,
    manage_room: true,
    manage_emojis: true,
    upload_files: true,
  },
  member: {
    send_messages: true,
    manage_messages: false,
    manage_members: false,
    kick_members: false,
    ban_members: false,
    manage_roles: false,
    manage_room: false,
    manage_emojis: false,
    upload_files: true,
  },
};

export async function getRoomRoles(roomId: string) {
  const room = await prisma.room.findUnique({
    where: { id: roomId },
  });

  if (!room) {
    throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found');
  }

  const roles = await prisma.role.findMany({
    where: { roomId },
    orderBy: { position: 'asc' },
    include: {
      _count: {
        select: { memberRoles: true },
      },
    },
  });

  return roles;
}

export async function createRole(
  roomId: string,
  data: { name: string; color?: string; permissions?: Record<string, boolean> }
) {
  const room = await prisma.room.findUnique({
    where: { id: roomId },
  });

  if (!room) {
    throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found');
  }

  // Check for duplicate name
  const existing = await prisma.role.findUnique({
    where: {
      roomId_name: { roomId, name: data.name },
    },
  });

  if (existing) {
    throw new AppError(409, 'ROLE_EXISTS', 'A role with this name already exists in the room');
  }

  // Get the highest position to place the new role after existing ones
  const maxPosition = await prisma.role.findFirst({
    where: { roomId },
    orderBy: { position: 'desc' },
    select: { position: true },
  });

  const role = await prisma.role.create({
    data: {
      roomId,
      name: data.name,
      color: data.color || '#99AAB5',
      position: (maxPosition?.position ?? -1) + 1,
      permissions: data.permissions || DEFAULT_PERMISSIONS.member,
      isDefault: false,
    },
  });

  return role;
}

export async function updateRole(
  roleId: string,
  data: { name?: string; color?: string; permissions?: Record<string, boolean>; position?: number }
) {
  const role = await prisma.role.findUnique({
    where: { id: roleId },
  });

  if (!role) {
    throw new AppError(404, 'ROLE_NOT_FOUND', 'Role not found');
  }

  // If renaming, check for duplicate name
  if (data.name && data.name !== role.name) {
    const existing = await prisma.role.findUnique({
      where: {
        roomId_name: { roomId: role.roomId, name: data.name },
      },
    });

    if (existing) {
      throw new AppError(409, 'ROLE_EXISTS', 'A role with this name already exists in the room');
    }
  }

  const updatedRole = await prisma.role.update({
    where: { id: roleId },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.color !== undefined && { color: data.color }),
      ...(data.permissions !== undefined && { permissions: data.permissions }),
      ...(data.position !== undefined && { position: data.position }),
    },
  });

  return updatedRole;
}

export async function deleteRole(roleId: string) {
  const role = await prisma.role.findUnique({
    where: { id: roleId },
  });

  if (!role) {
    throw new AppError(404, 'ROLE_NOT_FOUND', 'Role not found');
  }

  if (role.isDefault) {
    throw new AppError(400, 'CANNOT_DELETE_DEFAULT', 'Cannot delete a default role');
  }

  // Delete the role; RoomMemberRole records cascade delete
  await prisma.role.delete({
    where: { id: roleId },
  });
}

export async function assignRole(roomId: string, userId: string, roleId: string) {
  // Verify the role exists and belongs to the room
  const role = await prisma.role.findUnique({
    where: { id: roleId },
  });

  if (!role || role.roomId !== roomId) {
    throw new AppError(404, 'ROLE_NOT_FOUND', 'Role not found in this room');
  }

  // Verify the member exists
  const member = await prisma.roomMember.findUnique({
    where: {
      userId_roomId: { userId, roomId },
    },
  });

  if (!member) {
    throw new AppError(404, 'MEMBER_NOT_FOUND', 'Member not found in this room');
  }

  // Use many-to-many junction table
  const memberRole = await prisma.roomMemberRole.upsert({
    where: {
      memberId_roleId: { memberId: member.id, roleId },
    },
    create: {
      memberId: member.id,
      roleId,
    },
    update: {},
  });

  return memberRole;
}

export async function removeRole(roomId: string, userId: string, roleId: string) {
  const member = await prisma.roomMember.findUnique({
    where: {
      userId_roomId: { userId, roomId },
    },
  });

  if (!member) {
    throw new AppError(404, 'MEMBER_NOT_FOUND', 'Member not found in this room');
  }

  await prisma.roomMemberRole.deleteMany({
    where: {
      memberId: member.id,
      roleId,
    },
  });
}

export async function initDefaultRoles(roomId: string) {
  const defaultRoles = [
    {
      roomId,
      name: 'Owner',
      color: '#E74C3C',
      position: 0,
      permissions: DEFAULT_PERMISSIONS.owner,
      isDefault: true,
    },
    {
      roomId,
      name: 'Admin',
      color: '#3498DB',
      position: 1,
      permissions: DEFAULT_PERMISSIONS.admin,
      isDefault: true,
    },
    {
      roomId,
      name: 'Member',
      color: '#99AAB5',
      position: 2,
      permissions: DEFAULT_PERMISSIONS.member,
      isDefault: true,
    },
  ];

  await prisma.role.createMany({
    data: defaultRoles,
  });
}
