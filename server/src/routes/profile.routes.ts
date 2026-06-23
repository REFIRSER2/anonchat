import { Router, Response, NextFunction } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import { z } from 'zod';
import * as profileService from '../services/profile.service';
import { isBlocked } from '../services/block.service';

const router = Router();

const updateProfileSchema = z.object({
  bio: z.string().max(500).optional(),
  bannerUrl: z.string().url().optional().nullable(),
  statusText: z.string().max(100).optional(),
  country: z.string().length(2, 'Country code must be exactly 2 characters').toUpperCase().optional(),
});

const addCommentSchema = z.object({
  content: z.string().min(1).max(500),
  authorNickname: z.string().max(20).optional().default(''),
  authorProfileType: z.enum(['anonymous', 'main']).optional().default('main'),
  targetProfileType: z.enum(['anonymous', 'main']).optional().default('main'),
});

const privacyLevels = ['public', 'friends_only', 'private'] as const;
const updatePrivacySchema = z.object({
  privacyProfile: z.enum(privacyLevels).optional(),
  privacyActivity: z.enum(privacyLevels).optional(),
  privacyComments: z.enum(privacyLevels).optional(),
  privacyFriends: z.enum(privacyLevels).optional(),
  privacyStats: z.enum(privacyLevels).optional(),
});

// GET /api/profiles/privacy - Get own privacy settings
router.get(
  '/privacy',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const settings = await profileService.getPrivacySettings(req.userId!);
      res.json({ success: true, data: settings });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/profiles/privacy - Update own privacy settings
router.patch(
  '/privacy',
  authenticate,
  validate(updatePrivacySchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const settings = await profileService.updatePrivacySettings(req.userId!, req.body);
      res.json({ success: true, data: settings });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/profiles/showcase - Add showcase item
router.post(
  '/showcase',
  authenticate,
  validate(z.object({
    type: z.enum(['photo', 'post', 'achievement']),
    title: z.string().max(100).optional(),
    description: z.string().max(500).optional(),
    mediaUrl: z.string().optional(),
    thumbnailUrl: z.string().optional(),
  })),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const item = await profileService.addShowcaseItem(req.userId!, req.body);
      res.status(201).json({ success: true, data: item });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/profiles/showcase/reorder - Reorder showcase items
router.patch(
  '/showcase/reorder',
  authenticate,
  validate(z.object({
    itemIds: z.array(z.string().uuid()).min(1).max(20),
  })),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await profileService.reorderShowcaseItems(req.userId!, req.body.itemIds);
      res.json({ success: true, data: null });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/profiles/showcase/:itemId - Update showcase item
router.patch(
  '/showcase/:itemId',
  authenticate,
  validate(z.object({
    title: z.string().max(100).optional(),
    description: z.string().max(500).optional(),
    sortOrder: z.number().int().min(0).optional(),
  })),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const item = await profileService.updateShowcaseItem(req.params.itemId, req.userId!, req.body);
      res.json({ success: true, data: item });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/profiles/showcase/:itemId - Delete showcase item
router.delete(
  '/showcase/:itemId',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await profileService.deleteShowcaseItem(req.params.itemId, req.userId!);
      res.json({ success: true, data: null });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/profiles/:userId/showcase - Get showcase items
router.get(
  '/:userId/showcase',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const items = await profileService.getShowcaseItems(req.params.userId, req.userId!);
      res.json({ success: true, data: items });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/profiles/:userId - Get full profile
router.get(
  '/:userId',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const targetUserId = req.params.userId as string;
      // Check if blocked - blocked users cannot view each other's profiles
      if (req.userId && req.userId !== targetUserId && await isBlocked(req.userId, targetUserId)) {
        return res.status(403).json({
          success: false,
          error: { code: 'USER_BLOCKED', message: 'Cannot view this profile' },
        });
      }
      const profileType = (req.query.profileType as string) || 'main';
      const profile = await profileService.getProfile(targetUserId, profileType, req.userId);
      res.json({ success: true, data: profile });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/profiles/me - Update own profile
router.patch(
  '/me',
  authenticate,
  validate(updateProfileSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const profile = await profileService.updateProfile(req.userId!, req.body);
      res.json({ success: true, data: profile });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/profiles/:userId/nickname-history
router.get(
  '/:userId/nickname-history',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const history = await profileService.getNicknameHistory(req.params.userId as string);
      res.json({ success: true, data: history });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/profiles/:userId/comments - Add comment to profile
router.post(
  '/:userId/comments',
  authenticate,
  validate(addCommentSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const comment = await profileService.addProfileComment(
        req.params.userId as string,
        req.userId!,
        req.body.content,
        req.body.authorNickname || '',
        req.body.authorProfileType || 'main',
        req.body.targetProfileType || 'main'
      );
      res.status(201).json({ success: true, data: comment });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/profiles/me/comments - Get my own profile comments
router.get(
  '/me/comments',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const profileType = (req.query.profileType as string) || 'main';
      const cursor = req.query.cursor as string | undefined;
      const result = await profileService.getProfileComments(req.userId!, cursor, 20, profileType);
      res.json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/profiles/:userId/comments - Get profile comments
router.get(
  '/:userId/comments',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const profileType = (req.query.profileType as string) || 'main';
      const cursor = req.query.cursor as string | undefined;
      const comments = await profileService.getProfileComments(
        req.params.userId as string,
        cursor,
        20,
        profileType
      );
      res.json({ success: true, ...comments });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/profiles/comments/:commentId - Delete comment
router.delete(
  '/comments/:commentId',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await profileService.deleteProfileComment(
        req.params.commentId as string,
        req.userId!
      );
      res.json({ success: true, data: { message: 'Comment deleted' } });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/profiles/:userId/like - Toggle like on profile
router.post(
  '/:userId/like',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const profileType = (req.query.profileType as string) || 'main';
      const result = await profileService.toggleProfileLike(req.params.userId, req.userId!, profileType);
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/profiles/:userId/likes - Get like count and status
router.get(
  '/:userId/likes',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const profileType = (req.query.profileType as string) || 'main';
      const result = await profileService.getProfileLikes(req.params.userId, req.userId!, profileType);
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
