import { Router, Response, NextFunction } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import * as categoryService from '../services/category.service';

const router = Router();

// All routes require authentication
router.use(authenticate);

// ═══════════════════════════════════════════════════════
// Friend Categories
// ═══════════════════════════════════════════════════════

// GET /categories/friends — List friend categories
router.get(
  '/friends',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const categories = await categoryService.getFriendCategories(req.userId!);
      res.json({ success: true, data: categories });
    } catch (error) {
      next(error);
    }
  }
);

// POST /categories/friends — Create friend category
router.post(
  '/friends',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const category = await categoryService.createFriendCategory(req.userId!, req.body.name);
      res.status(201).json({ success: true, data: category });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /categories/friends/:id — Update friend category
router.patch(
  '/friends/:id',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const category = await categoryService.updateFriendCategory(
        req.params.id,
        req.userId!,
        req.body
      );
      res.json({ success: true, data: category });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /categories/friends/:id — Delete friend category
router.delete(
  '/friends/:id',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await categoryService.deleteFriendCategory(req.params.id, req.userId!);
      res.json({ success: true, data: { message: 'Friend category deleted' } });
    } catch (error) {
      next(error);
    }
  }
);

// POST /categories/friends/:id/assign — Assign friend to category
router.post(
  '/friends/:id/assign',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const assignment = await categoryService.assignFriendToCategory(
        req.params.id,
        req.userId!,
        req.body.friendUserId
      );
      res.status(201).json({ success: true, data: assignment });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /categories/friends/:id/friends/:friendUserId — Remove friend from category
router.delete(
  '/friends/:id/friends/:friendUserId',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await categoryService.removeFriendFromCategory(
        req.params.id,
        req.userId!,
        req.params.friendUserId
      );
      res.json({ success: true, data: { message: 'Friend removed from category' } });
    } catch (error) {
      next(error);
    }
  }
);

// ═══════════════════════════════════════════════════════
// Room Categories
// ═══════════════════════════════════════════════════════

// GET /categories/rooms — List room categories
router.get(
  '/rooms',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const categories = await categoryService.getRoomCategories(req.userId!);
      res.json({ success: true, data: categories });
    } catch (error) {
      next(error);
    }
  }
);

// POST /categories/rooms — Create room category
router.post(
  '/rooms',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const category = await categoryService.createRoomCategory(req.userId!, req.body.name);
      res.status(201).json({ success: true, data: category });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /categories/rooms/:id — Update room category
router.patch(
  '/rooms/:id',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const category = await categoryService.updateRoomCategory(
        req.params.id,
        req.userId!,
        req.body
      );
      res.json({ success: true, data: category });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /categories/rooms/:id — Delete room category
router.delete(
  '/rooms/:id',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await categoryService.deleteRoomCategory(req.params.id, req.userId!);
      res.json({ success: true, data: { message: 'Room category deleted' } });
    } catch (error) {
      next(error);
    }
  }
);

// POST /categories/rooms/:id/assign — Assign room to category
router.post(
  '/rooms/:id/assign',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const assignment = await categoryService.assignRoomToCategory(
        req.params.id,
        req.userId!,
        req.body.roomId
      );
      res.status(201).json({ success: true, data: assignment });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /categories/rooms/:id/rooms/:roomId — Remove room from category
router.delete(
  '/rooms/:id/rooms/:roomId',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await categoryService.removeRoomFromCategory(
        req.params.id,
        req.userId!,
        req.params.roomId
      );
      res.json({ success: true, data: { message: 'Room removed from category' } });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
