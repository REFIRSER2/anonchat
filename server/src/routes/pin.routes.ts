import { Router, Response, NextFunction } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { requireRole } from '../middleware/role.middleware';
import * as pinService from '../services/pin.service';

const router = Router();

// POST /api/rooms/:roomId/messages/:messageId/pin - Pin message (admin+)
router.post(
  '/rooms/:roomId/messages/:messageId/pin',
  authenticate,
  requireRole('admin'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const pin = await pinService.pinMessage(
        req.params.roomId,
        req.params.messageId,
        req.userId!
      );

      res.status(201).json({
        success: true,
        data: pin,
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/rooms/:roomId/messages/:messageId/pin - Unpin message (admin+)
router.delete(
  '/rooms/:roomId/messages/:messageId/pin',
  authenticate,
  requireRole('admin'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await pinService.unpinMessage(req.params.roomId, req.params.messageId);

      res.json({
        success: true,
        data: { message: 'Message unpinned successfully' },
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/rooms/:roomId/pinned-messages - Get pinned messages
router.get(
  '/rooms/:roomId/pinned-messages',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const pinnedMessages = await pinService.getPinnedMessages(req.params.roomId);

      res.json({
        success: true,
        data: pinnedMessages,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
