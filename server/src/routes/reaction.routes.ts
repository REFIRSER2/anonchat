import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import * as reactionService from '../services/reaction.service';

const router = Router();

const reactionSchema = z.object({
  emoji: z.string().min(1).max(512),
});

// POST /api/messages/:messageId/reactions - Add reaction
router.post(
  '/messages/:messageId/reactions',
  authenticate,
  validate(reactionSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const reaction = await reactionService.addReaction(
        req.params.messageId,
        req.userId!,
        req.body.emoji
      );
      res.status(201).json({ success: true, data: reaction });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/messages/:messageId/reactions/:emoji - Remove reaction
router.delete(
  '/messages/:messageId/reactions/:emoji',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await reactionService.removeReaction(
        req.params.messageId,
        req.userId!,
        decodeURIComponent(req.params.emoji)
      );
      res.json({ success: true, data: null });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/messages/:messageId/reactions - Get reactions
router.get(
  '/messages/:messageId/reactions',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const reactions = await reactionService.getReactions(req.params.messageId);
      res.json({ success: true, data: reactions });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
