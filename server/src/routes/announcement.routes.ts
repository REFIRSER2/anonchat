import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { requireRole } from '../middleware/role.middleware';
import { validate } from '../middleware/validate.middleware';
import * as announcementService from '../services/announcement.service';

const router = Router();

const createAnnouncementSchema = z.object({
  content: z.string().min(1).max(2000),
});

// POST /api/rooms/:roomId/announcements - Create announcement (admin+)
router.post(
  '/:roomId/announcements',
  authenticate,
  requireRole('admin'),
  validate(createAnnouncementSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const announcement = await announcementService.createAnnouncement(
        req.params.roomId,
        req.userId!,
        req.body.content
      );

      res.status(201).json({
        success: true,
        data: announcement,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/rooms/:roomId/announcements - Get announcements
router.get(
  '/:roomId/announcements',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const announcements = await announcementService.getAnnouncements(req.params.roomId);

      res.json({
        success: true,
        data: announcements,
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/rooms/:roomId/announcements/:announcementId - Delete announcement (admin+)
router.delete(
  '/:roomId/announcements/:announcementId',
  authenticate,
  requireRole('admin'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await announcementService.deleteAnnouncement(
        req.params.announcementId,
        req.userId!,
        req.params.roomId
      );

      res.json({
        success: true,
        data: { message: 'Announcement deleted successfully' },
      });
    } catch (error) {
      next(error);
    }
  }
);

// PUT /api/rooms/:roomId/announcement - Update room announcement content
router.put(
  '/:roomId/announcement',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { roomId } = req.params;
      const { content } = req.body;
      const result = await announcementService.updateRoomAnnouncement(roomId, req.userId!, content || '');
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/rooms/:roomId/announcement - Get room announcement content
router.get(
  '/:roomId/announcement',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const result = await announcementService.getRoomAnnouncement(req.params.roomId);
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
