import { Router, Response, NextFunction } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import * as mentionService from '../services/mention.service';

const router = Router();

// GET /api/rooms/:roomId/mentions - Get mention candidates for autocomplete
router.get(
  '/rooms/:roomId/mentions',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const candidates = await mentionService.getMentionCandidates(req.params.roomId);

      res.json({
        success: true,
        data: candidates,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
