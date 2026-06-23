import { Router, Response, NextFunction } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import { createBlockSchema } from '../validators/block.schema';
import * as blockService from '../services/block.service';

const router = Router();

// POST /api/blocks - Block a user
router.post(
  '/',
  authenticate,
  validate(createBlockSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { blockedId, roomId } = req.body;

      const block = await blockService.blockUser(
        req.userId!,
        blockedId,
        roomId
      );

      res.status(201).json({
        success: true,
        data: block,
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/blocks/:id - Unblock a user
router.delete(
  '/:id',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await blockService.unblockUser(req.params.id, req.userId!);

      res.json({
        success: true,
        data: { message: 'User unblocked successfully' },
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/blocks - Get block list
router.get(
  '/',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const blocks = await blockService.getBlocks(req.userId!);

      res.json({
        success: true,
        data: blocks,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
