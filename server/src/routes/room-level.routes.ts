import { Router, Response, NextFunction } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import * as roomLevelService from '../services/room-level.service';

const router = Router();

// POST /api/rooms/:roomId/attendance - Check attendance for XP
router.post(
  '/:roomId/attendance',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const result = await roomLevelService.checkAttendance(
        req.params.roomId,
        req.userId!
      );

      res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/rooms/:roomId/level - Get room level info
router.get(
  '/:roomId/level',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const result = await roomLevelService.getRoomLevelInfo(req.params.roomId);

      res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/rooms/:roomId/activities - Get room activities with pagination
router.get(
  '/:roomId/activities',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { cursor, limit } = req.query;

      const result = await roomLevelService.getRoomActivities(
        req.params.roomId,
        cursor as string | undefined,
        limit ? parseInt(limit as string, 10) : undefined
      );

      res.json({
        success: true,
        data: result.data,
        meta: result.meta,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
