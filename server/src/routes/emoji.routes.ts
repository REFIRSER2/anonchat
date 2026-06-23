import { Router, Response, NextFunction } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { requireRole } from '../middleware/role.middleware';
import { validate, validateQuery } from '../middleware/validate.middleware';
import {
  createEmojiPackSchema,
  emojiPackQuerySchema,
} from '../validators/emoji.schema';
import * as emojiService from '../services/emoji.service';

const router = Router();

// GET /api/emojis/packs - List emoji packs
router.get(
  '/packs',
  authenticate,
  validateQuery(emojiPackQuerySchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const result = await emojiService.getEmojiPacks(req.query as any);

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

// GET /api/emojis/packs/:id - Get emoji pack detail
router.get(
  '/packs/:id',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const pack = await emojiService.getEmojiPackById(req.params.id);

      res.json({
        success: true,
        data: pack,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/emojis/packs - Create emoji pack
router.post(
  '/packs',
  authenticate,
  validate(createEmojiPackSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const pack = await emojiService.createEmojiPack(req.userId!, req.body);

      res.status(201).json({
        success: true,
        data: pack,
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/emojis/packs/:id - Delete emoji pack
router.delete(
  '/packs/:id',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await emojiService.deleteEmojiPack(req.params.id, req.userId!);

      res.json({
        success: true,
        data: { message: 'Emoji pack deleted successfully' },
      });
    } catch (error) {
      next(error);
    }
  }
);

// ─── User Emoji Pack (Personal Collection) Routes ─────

// GET /api/emojis/my - Get my emoji packs
router.get(
  '/my',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const packs = await emojiService.getMyEmojiPacks(req.userId!);

      res.json({
        success: true,
        data: packs,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/emojis/my/:packId - Add pack to my collection
router.post(
  '/my/:packId',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const result = await emojiService.addEmojiPackToUser(req.userId!, req.params.packId);

      res.status(201).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/emojis/my/:packId - Remove pack from my collection
router.delete(
  '/my/:packId',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await emojiService.removeEmojiPackFromUser(req.userId!, req.params.packId);

      res.json({
        success: true,
        data: { message: 'Emoji pack removed from collection' },
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
