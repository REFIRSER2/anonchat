import { Router, Response, NextFunction } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import { updateUserProfileSchema } from '../validators/user.schema';
import * as userService from '../services/user.service';
import { getActiveBansForUser } from '../services/admin.service';
import { getIO } from '../socket/index';
import prisma from '../lib/prisma';

const router = Router();

// GET /api/users/me - Get current user profile
router.get(
  '/me',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const user = await userService.getUserProfile(req.userId!);

      res.json({
        success: true,
        data: user,
      });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/users/me - Update current user profile
router.patch(
  '/me',
  authenticate,
  validate(updateUserProfileSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const user = await userService.updateUserProfile(req.userId!, req.body);

      // Broadcast nickname change to all rooms the user is in
      if (req.body.nickname || req.body.anonNickname) {
        try {
          const memberships = await prisma.roomMember.findMany({
            where: { userId: req.userId! },
            select: { roomId: true, nickname: true, profileType: true },
          });
          const chatNs = getIO().of('/chat');
          for (const m of memberships) {
            chatNs.to(m.roomId).emit('room:member:updated', {
              roomId: m.roomId,
              userId: req.userId!,
              changes: { nickname: m.nickname },
            });
          }
        } catch { /* non-critical */ }
      }

      res.json({
        success: true,
        data: user,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/users/me/active-bans - Get current user's active bans
router.get(
  '/me/active-bans',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const bans = await getActiveBansForUser(req.userId!);

      // Strip admin info for client - only return what the user needs
      const sanitized = bans.map((ban) => ({
        id: ban.id,
        banType: ban.banType,
        reason: ban.reason,
        isPermanent: ban.isPermanent,
        expiresAt: ban.expiresAt,
        isActive: ban.isActive,
        createdAt: ban.createdAt,
      }));

      res.json({
        success: true,
        data: sanitized,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
