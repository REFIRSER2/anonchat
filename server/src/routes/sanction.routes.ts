import { Router, Response, NextFunction } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import * as sanctionService from '../services/sanction.service';

const router = Router();

// ─── User Sanction Routes (auth required, no admin required) ─

// GET /sanctions/warnings — Get my warnings
router.get(
  '/sanctions/warnings',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const warnings = await sanctionService.getMyWarnings(req.userId!);
      res.json({ success: true, data: warnings });
    } catch (error) {
      next(error);
    }
  }
);

// GET /sanctions/bans — Get my bans
router.get(
  '/sanctions/bans',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const bans = await sanctionService.getMyBans(req.userId!);
      res.json({ success: true, data: bans });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /sanctions/warnings/read — Mark all warnings as read
router.patch(
  '/sanctions/warnings/read',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await sanctionService.markWarningsRead(req.userId!);
      res.json({ success: true, data: { message: 'Warnings marked as read' } });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /sanctions/bans/read — Mark all bans as read
router.patch(
  '/sanctions/bans/read',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await sanctionService.markBansRead(req.userId!);
      res.json({ success: true, data: { message: 'Bans marked as read' } });
    } catch (error) {
      next(error);
    }
  }
);

// GET /sanctions/unread-count — Get unread sanction count
router.get(
  '/sanctions/unread-count',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const counts = await sanctionService.getUnreadSanctionCount(req.userId!);
      res.json({ success: true, data: counts });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
