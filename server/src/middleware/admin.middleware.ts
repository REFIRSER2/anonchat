import { Response, NextFunction } from 'express';
import prisma from '../lib/prisma';
import { AuthRequest } from './auth.middleware';
import { AppError } from './error.middleware';

export async function requireAdmin(req: AuthRequest, _res: Response, next: NextFunction): Promise<void> {
  const userId = req.userId;
  if (!userId) {
    next(new AppError(401, 'UNAUTHENTICATED', 'Authentication required'));
    return;
  }

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { isAdmin: true } });
  if (!user?.isAdmin) {
    next(new AppError(403, 'FORBIDDEN', 'Admin access required'));
    return;
  }

  next();
}
