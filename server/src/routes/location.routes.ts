import { Router, Response, NextFunction } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import prisma from '../lib/prisma';

const router = Router();

// GET /api/rooms/:roomId/location-sessions - Get active location sessions for a room
router.get(
  '/rooms/:roomId/location-sessions',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { roomId } = req.params;
      const userId = req.userId!;

      // Verify membership
      const member = await prisma.roomMember.findUnique({
        where: { userId_roomId: { userId, roomId } },
        select: { userId: true },
      });

      if (!member) {
        res.status(403).json({
          success: false,
          error: { code: 'PERMISSION_DENIED', message: 'You are not a member of this room' },
        });
        return;
      }

      const sessions = await prisma.locationSession.findMany({
        where: { roomId, isActive: true },
        orderBy: { createdAt: 'desc' },
      });

      res.json({ success: true, data: sessions });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/location-sessions/:id - Get location session details
router.get(
  '/location-sessions/:id',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const userId = req.userId!;

      const session = await prisma.locationSession.findUnique({
        where: { id },
      });

      if (!session) {
        res.status(404).json({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Location session not found' },
        });
        return;
      }

      // Verify membership in the room
      const member = await prisma.roomMember.findUnique({
        where: { userId_roomId: { userId, roomId: session.roomId } },
        select: { userId: true },
      });

      if (!member) {
        res.status(403).json({
          success: false,
          error: { code: 'PERMISSION_DENIED', message: 'You are not a member of this room' },
        });
        return;
      }

      res.json({ success: true, data: session });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
