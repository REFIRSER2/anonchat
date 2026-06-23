import { Response, NextFunction } from 'express';
import prisma from '../lib/prisma';
import { AuthRequest } from './auth.middleware';
import { AppError } from './error.middleware';

type RoleLevel = 'owner' | 'admin' | 'member';

const ROLE_HIERARCHY: Record<string, number> = {
  owner: 3,
  admin: 2,
  member: 1,
};

export function requireRole(requiredRole: RoleLevel) {
  return async (
    req: AuthRequest,
    _res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const userId = req.userId;
      const roomId = (req.params.id || req.params.roomId) as string;

      if (!userId) {
        next(new AppError(401, 'SESSION_EXPIRED', 'Authentication required'));
        return;
      }

      if (!roomId) {
        next(new AppError(400, 'VALIDATION_ERROR', 'Room ID is required'));
        return;
      }

      const member = await prisma.roomMember.findUnique({
        where: {
          userId_roomId: {
            userId,
            roomId,
          },
        },
      });

      if (!member) {
        next(new AppError(403, 'PERMISSION_DENIED', 'You are not a member of this room'));
        return;
      }

      if (member.isBanned) {
        next(new AppError(403, 'USER_BANNED', 'You are banned from this room'));
        return;
      }

      const memberLevel = ROLE_HIERARCHY[member.role] || 0;
      const requiredLevel = ROLE_HIERARCHY[requiredRole] || 0;

      if (memberLevel < requiredLevel) {
        next(
          new AppError(
            403,
            'PERMISSION_DENIED',
            `This action requires ${requiredRole} role or higher`
          )
        );
        return;
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}
