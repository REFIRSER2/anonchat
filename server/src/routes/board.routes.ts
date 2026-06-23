import { Router, Response, NextFunction } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { requireAdmin } from '../middleware/admin.middleware';
import { validate, validateQuery } from '../middleware/validate.middleware';
import {
  createBoardSchema,
  updateBoardSchema,
  boardQuerySchema,
  createPostSchema,
  updatePostSchema,
  postQuerySchema,
  verifyPasswordSchema,
  createCommentSchema,
  paginationQuerySchema,
} from '../validators/board.schema';
import * as boardService from '../services/board.service';

const router = Router();

// ═══════════════════════════════════════════════════════════
// IMPORTANT: Static prefix routes (/posts/*, /comments/*, /admin/*)
// MUST be defined BEFORE the /:boardId wildcard routes to avoid
// Express matching "posts", "comments", "admin" as a boardId.
// ═══════════════════════════════════════════════════════════

// ─── Admin Board Approval ──────────────────────────────────

// GET /api/boards/admin/pending - List pending board requests
router.get(
  '/admin/pending',
  authenticate,
  requireAdmin,
  validateQuery(paginationQuerySchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 20;

      const result = await boardService.getPendingBoards(page, limit);

      res.json({
        success: true,
        data: result.boards,
        pagination: result.pagination,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/boards/admin/:boardId/approve - Approve board
router.post(
  '/admin/:boardId/approve',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const board = await boardService.approveBoard(req.params.boardId, req.userId!);

      res.json({
        success: true,
        data: board,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/boards/admin/:boardId/reject - Reject board
router.post(
  '/admin/:boardId/reject',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await boardService.rejectBoard(req.params.boardId, req.userId!);

      res.json({
        success: true,
        data: { message: 'Board rejected and deleted' },
      });
    } catch (error) {
      next(error);
    }
  }
);

// ─── User role check ──────────────────────────────────────────────────────

// GET /api/boards/me/is-admin - Check if current user is app admin
router.get(
  '/me/is-admin',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const admin = await boardService.isAppAdmin(req.userId!);
      res.json({ success: true, data: { isAppAdmin: admin } });
    } catch (error) { next(error); }
  }
);

// ─── Board Categories (static /categories prefix) ──────────────────────────

// GET /api/boards/categories - List active categories
router.get(
  '/categories',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const categories = await boardService.getBoardCategories();
      res.json({ success: true, data: categories });
    } catch (error) { next(error); }
  }
);

// GET /api/boards/categories/grouped - Get boards grouped by category
router.get(
  '/categories/grouped',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const grouped = await boardService.getBoardsGroupedByCategory();
      res.json({ success: true, data: grouped });
    } catch (error) { next(error); }
  }
);

// POST /api/boards/categories - Create category (admin only)
router.post(
  '/categories',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { name, displayOrder } = req.body;
      if (!name || typeof name !== 'string' || name.trim().length === 0) {
        return res.status(400).json({ success: false, error: { code: 'INVALID_NAME', message: 'Category name is required' } });
      }
      const category = await boardService.createBoardCategory(name.trim(), displayOrder ?? 0);
      res.status(201).json({ success: true, data: category });
    } catch (error) { next(error); }
  }
);

// PATCH /api/boards/categories/:categoryId - Update category (admin only)
router.patch(
  '/categories/:categoryId',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const category = await boardService.updateBoardCategory(req.params.categoryId, req.body);
      res.json({ success: true, data: category });
    } catch (error) { next(error); }
  }
);

// DELETE /api/boards/categories/:categoryId - Delete category (admin only)
router.delete(
  '/categories/:categoryId',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await boardService.deleteBoardCategory(req.params.categoryId);
      res.json({ success: true, data: { message: 'Category deleted successfully' } });
    } catch (error) { next(error); }
  }
);

// POST /api/boards/categories/:categoryId/assign - Assign board to category (admin only)
router.post(
  '/categories/:categoryId/assign',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { boardId } = req.body;
      if (!boardId) return res.status(400).json({ success: false, error: { code: 'MISSING_BOARD_ID', message: 'boardId is required' } });
      await boardService.assignBoardToCategory(boardId, req.params.categoryId);
      res.json({ success: true, data: { message: 'Board assigned to category' } });
    } catch (error) { next(error); }
  }
);

// POST /api/boards/categories/unassign - Remove board from category (admin only)
router.post(
  '/categories/unassign',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { boardId } = req.body;
      if (!boardId) return res.status(400).json({ success: false, error: { code: 'MISSING_BOARD_ID', message: 'boardId is required' } });
      await boardService.removeBoardFromCategory(boardId);
      res.json({ success: true, data: { message: 'Board removed from category' } });
    } catch (error) { next(error); }
  }
);

// ─── Post Search (static /search prefix) ──────────────────────────────────

// GET /api/boards/search/posts - Search posts across all boards
router.get(
  '/search/posts',
  authenticate,
  validateQuery(paginationQuerySchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const query = req.query.q as string;
      if (!query || query.trim().length < 2) {
        return res.json({ success: true, data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } });
      }
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 20;
      const result = await boardService.searchBoardPosts(query.trim(), page, limit);
      res.json({ success: true, data: result.posts, pagination: result.pagination });
    } catch (error) { next(error); }
  }
);

// ─── Post Routes (static /posts/* prefix) ──────────────────────────────────

// GET /api/boards/posts/:postId - Get single post
router.get(
  '/posts/:postId',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const viewerIp = req.ip || req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim() || 'unknown';
      const post = await boardService.getPost(req.params.postId, viewerIp);

      // Check if user has voted
      const voted = await boardService.hasVoted(req.params.postId, req.userId!);

      res.json({
        success: true,
        data: {
          ...post,
          hasVoted: voted,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/boards/posts/:postId - Update post (author or board admin/owner)
router.patch(
  '/posts/:postId',
  authenticate,
  validate(updatePostSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const existingPost = await boardService.getPost(req.params.postId); // no IP = no view increment

      // Author can always edit their own posts (no password needed)
      if (existingPost.authorId !== req.userId!) {
        // Not author - check if board admin/owner
        const member = await boardService.getBoardMember(existingPost.boardId, req.userId!);
        if (!member || (member.role !== 'owner' && member.role !== 'admin')) {
          return res.status(403).json({
            success: false,
            error: { code: 'PERMISSION_DENIED', message: 'You do not have permission to edit this post' },
          });
        }
      }

      const { password: _pw, ...updateData } = req.body;
      const post = await boardService.updatePost(req.params.postId, updateData);

      res.json({
        success: true,
        data: post,
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/boards/posts/:postId - Delete post
router.delete(
  '/posts/:postId',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const post = await boardService.getPost(req.params.postId);

      // Check if user is author or board admin/owner
      if (post.authorId === req.userId!) {
        // Author can always delete their own posts (no password needed)
      } else {
        // Not author - check if board admin/owner
        const member = await boardService.getBoardMember(post.boardId, req.userId!);
        if (!member || (member.role !== 'owner' && member.role !== 'admin')) {
          return res.status(403).json({
            success: false,
            error: { code: 'PERMISSION_DENIED', message: 'You do not have permission to delete this post' },
          });
        }
      }

      await boardService.deletePost(req.params.postId);

      res.json({
        success: true,
        data: { message: 'Post deleted successfully' },
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/boards/posts/:postId/verify-password - Verify post password
router.post(
  '/posts/:postId/verify-password',
  authenticate,
  validate(verifyPasswordSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const valid = await boardService.verifyPostPassword(req.params.postId, req.body.password);

      res.json({
        success: true,
        data: { verified: valid },
      });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/boards/posts/:postId/pin - Toggle pin (board admin only)
router.patch(
  '/posts/:postId/pin',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      // Get the post to find the board
      const post = await boardService.getPost(req.params.postId);
      const member = await boardService.getBoardMember(post.boardId, req.userId!);

      if (!member || (member.role !== 'owner' && member.role !== 'admin')) {
        return res.status(403).json({
          success: false,
          error: { code: 'PERMISSION_DENIED', message: 'Only board admin or owner can pin posts' },
        });
      }

      const updated = await boardService.togglePostPin(req.params.postId);

      res.json({
        success: true,
        data: { isPinned: updated.isPinned },
      });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/boards/posts/:postId/hidden - Toggle hide (author or board admin/owner)
router.patch(
  '/posts/:postId/hidden',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const post = await boardService.getPost(req.params.postId);

      // Author can hide their own posts, or board admin/owner
      if (post.authorId !== req.userId!) {
        const member = await boardService.getBoardMember(post.boardId, req.userId!);
        if (!member || (member.role !== 'owner' && member.role !== 'admin')) {
          return res.status(403).json({
            success: false,
            error: { code: 'PERMISSION_DENIED', message: 'Only the author or board admin can hide posts' },
          });
        }
      }

      const updated = await boardService.togglePostHidden(req.params.postId);

      res.json({
        success: true,
        data: { isHidden: updated.isHidden },
      });
    } catch (error) {
      next(error);
    }
  }
);

// ─── Voting (static /posts/* prefix) ──────────────────────────────────

// POST /api/boards/posts/:postId/vote - Toggle vote
router.post(
  '/posts/:postId/vote',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const result = await boardService.votePost(req.params.postId, req.userId!);

      res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/boards/posts/:postId/vote-status - Check if user voted
router.get(
  '/posts/:postId/vote-status',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const voted = await boardService.hasVoted(req.params.postId, req.userId!);

      res.json({
        success: true,
        data: { voted },
      });
    } catch (error) {
      next(error);
    }
  }
);

// ─── Comments (static /posts/* and /comments/* prefix) ──────────────────────────────────

// GET /api/boards/posts/:postId/comments - List comments
router.get(
  '/posts/:postId/comments',
  authenticate,
  validateQuery(paginationQuerySchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 20;

      const result = await boardService.getComments(req.params.postId, page, limit);

      res.json({
        success: true,
        data: result.comments,
        pagination: result.pagination,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/boards/posts/:postId/comments - Add comment
router.post(
  '/posts/:postId/comments',
  authenticate,
  validate(createCommentSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const comment = await boardService.addComment(
        req.params.postId,
        req.userId!,
        req.body.content,
      );

      res.status(201).json({
        success: true,
        data: comment,
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/boards/comments/:commentId - Delete comment
router.delete(
  '/comments/:commentId',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await boardService.deleteComment(req.params.commentId, req.userId!);

      res.json({
        success: true,
        data: { message: 'Comment deleted successfully' },
      });
    } catch (error) {
      next(error);
    }
  }
);

// ─── Ad Click Tracking (static /ads/* prefix) ──────────────────────────────────

// POST /api/boards/ads/:adId/click - Track ad click
router.post(
  '/ads/:adId/click',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await boardService.trackAdClick(req.params.adId);
      res.json({ success: true, data: { message: 'Click tracked' } });
    } catch (error) { next(error); }
  }
);

// ═══════════════════════════════════════════════════════════
// Dynamic /:boardId routes below. These MUST come after all
// static prefix routes to avoid matching "posts", "comments",
// "admin", "ads" as a boardId parameter.
// ═══════════════════════════════════════════════════════════

// ─── Board CRUD ──────────────────────────────────

// GET /api/boards - List approved boards
router.get(
  '/',
  authenticate,
  validateQuery(boardQuerySchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 20;
      const search = req.query.search as string | undefined;

      const result = await boardService.getBoards(page, limit, search);

      res.json({
        success: true,
        data: result.boards,
        pagination: result.pagination,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/boards - Request new board
router.post(
  '/',
  authenticate,
  validate(createBoardSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { name, description, iconUrl, categoryId } = req.body;
      const board = await boardService.requestBoard(
        req.userId!,
        name,
        description || '',
        iconUrl,
        categoryId,
      );

      res.status(201).json({
        success: true,
        data: board,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/boards/:boardId/approval-vote - Vote for board approval
router.post(
  '/:boardId/approval-vote',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const result = await boardService.voteForBoardApproval(req.params.boardId, req.userId!);
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/boards/:boardId/approval-status - Get approval vote status
router.get(
  '/:boardId/approval-status',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const status = await boardService.getBoardApprovalStatus(req.params.boardId, req.userId!);
      res.json({ success: true, data: status });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/boards/:boardId/staff - Get board owner and admin members
router.get(
  '/:boardId/staff',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const members = await boardService.getBoardStaff(req.params.boardId);
      res.json({ success: true, data: members });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/boards/:boardId - Get board details
router.get(
  '/:boardId',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const board = await boardService.getBoard(req.params.boardId);

      res.json({
        success: true,
        data: board,
      });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/boards/:boardId - Update board (owner/admin only)
router.patch(
  '/:boardId',
  authenticate,
  validate(updateBoardSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      // Check if user is board owner or admin
      const member = await boardService.getBoardMember(req.params.boardId, req.userId!);
      if (!member || (member.role !== 'owner' && member.role !== 'admin')) {
        return res.status(403).json({
          success: false,
          error: { code: 'PERMISSION_DENIED', message: 'Only board owner or admin can update the board' },
        });
      }

      const board = await boardService.updateBoard(req.params.boardId, req.body);

      res.json({
        success: true,
        data: board,
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/boards/:boardId - Delete board (owner only)
router.delete(
  '/:boardId',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const member = await boardService.getBoardMember(req.params.boardId, req.userId!);
      if (!member || member.role !== 'owner') {
        return res.status(403).json({
          success: false,
          error: { code: 'PERMISSION_DENIED', message: 'Only the board owner can delete the board' },
        });
      }

      await boardService.deleteBoard(req.params.boardId);

      res.json({
        success: true,
        data: { message: 'Board deleted successfully' },
      });
    } catch (error) {
      next(error);
    }
  }
);

// ─── Ban routes (owner/admin only) ──────────────────────────────────

// POST /api/boards/:boardId/ban - Ban user from board
router.post(
  '/:boardId/ban',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const appAdmin = await boardService.isAppAdmin(req.userId!);
      const member = !appAdmin ? await boardService.getBoardMember(req.params.boardId, req.userId!) : null;
      if (!appAdmin && (!member || (member.role !== 'owner' && member.role !== 'admin'))) {
        return res.status(403).json({ success: false, error: { code: 'PERMISSION_DENIED', message: 'Only board owner, admin, or app admin can ban users' } });
      }
      const { userId, reason } = req.body;
      if (!userId) return res.status(400).json({ success: false, error: { code: 'MISSING_USER_ID', message: 'userId is required' } });
      const ban = await boardService.banUser(req.params.boardId, userId, req.userId!, reason);
      res.status(201).json({ success: true, data: ban });
    } catch (error) { next(error); }
  }
);

// POST /api/boards/:boardId/unban - Unban user
router.post(
  '/:boardId/unban',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const appAdmin = await boardService.isAppAdmin(req.userId!);
      const member = !appAdmin ? await boardService.getBoardMember(req.params.boardId, req.userId!) : null;
      if (!appAdmin && (!member || (member.role !== 'owner' && member.role !== 'admin'))) {
        return res.status(403).json({ success: false, error: { code: 'PERMISSION_DENIED', message: 'Only board owner or admin can unban users' } });
      }
      const { userId } = req.body;
      if (!userId) return res.status(400).json({ success: false, error: { code: 'MISSING_USER_ID', message: 'userId is required' } });
      await boardService.unbanUser(req.params.boardId, userId);
      res.json({ success: true, data: { message: 'User unbanned successfully' } });
    } catch (error) { next(error); }
  }
);

// GET /api/boards/:boardId/bans - Get banned users list
router.get(
  '/:boardId/bans',
  authenticate,
  validateQuery(paginationQuerySchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const appAdmin = await boardService.isAppAdmin(req.userId!);
      const member = !appAdmin ? await boardService.getBoardMember(req.params.boardId, req.userId!) : null;
      if (!appAdmin && (!member || (member.role !== 'owner' && member.role !== 'admin'))) {
        return res.status(403).json({ success: false, error: { code: 'PERMISSION_DENIED', message: 'Only board owner or admin can view bans' } });
      }
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 20;
      const result = await boardService.getBannedUsers(req.params.boardId, page, limit);
      res.json({ success: true, data: result.bans, pagination: result.pagination });
    } catch (error) { next(error); }
  }
);

// ─── Ad routes ──────────────────────────────────

// GET /api/boards/:boardId/ads - Get active ads for board (public)
router.get(
  '/:boardId/ads',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const ad = await boardService.getActiveAd(req.params.boardId);
      res.json({ success: true, data: ad });
    } catch (error) { next(error); }
  }
);

// GET /api/boards/:boardId/ads/all - Get ALL ads (app admin only)
router.get(
  '/:boardId/ads/all',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const admin = await boardService.isAppAdmin(req.userId!);
      if (!admin) {
        return res.status(403).json({ success: false, error: { code: 'PERMISSION_DENIED', message: 'Only app admins can manage ads' } });
      }
      const ads = await boardService.getAds(req.params.boardId, true);
      res.json({ success: true, data: ads });
    } catch (error) { next(error); }
  }
);

// GET /api/boards/:boardId/ads/stats - Get ad stats (app admin only)
router.get(
  '/:boardId/ads/stats',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const admin = await boardService.isAppAdmin(req.userId!);
      if (!admin) {
        return res.status(403).json({ success: false, error: { code: 'PERMISSION_DENIED', message: 'Only app admins can view ad stats' } });
      }
      const stats = await boardService.getAdStats(req.params.boardId);
      res.json({ success: true, data: stats });
    } catch (error) { next(error); }
  }
);

// POST /api/boards/:boardId/ads - Create ad (app admin only)
router.post(
  '/:boardId/ads',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const admin = await boardService.isAppAdmin(req.userId!);
      if (!admin) {
        return res.status(403).json({ success: false, error: { code: 'PERMISSION_DENIED', message: 'Only app admins can create ads' } });
      }
      const { imageUrl, linkUrl, title } = req.body;
      if (!imageUrl || !linkUrl) {
        return res.status(400).json({ success: false, error: { code: 'MISSING_FIELDS', message: 'imageUrl and linkUrl are required' } });
      }
      const ad = await boardService.createAd(req.params.boardId, { imageUrl, linkUrl, title });
      res.status(201).json({ success: true, data: ad });
    } catch (error) { next(error); }
  }
);

// PATCH /api/boards/:boardId/ads/:adId - Update ad (app admin only)
router.patch(
  '/:boardId/ads/:adId',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const admin = await boardService.isAppAdmin(req.userId!);
      if (!admin) {
        return res.status(403).json({ success: false, error: { code: 'PERMISSION_DENIED', message: 'Only app admins can update ads' } });
      }
      const ad = await boardService.updateAd(req.params.adId, req.body);
      res.json({ success: true, data: ad });
    } catch (error) { next(error); }
  }
);

// DELETE /api/boards/:boardId/ads/:adId - Delete ad (app admin only)
router.delete(
  '/:boardId/ads/:adId',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const admin = await boardService.isAppAdmin(req.userId!);
      if (!admin) {
        return res.status(403).json({ success: false, error: { code: 'PERMISSION_DENIED', message: 'Only app admins can delete ads' } });
      }
      await boardService.deleteAd(req.params.adId);
      res.json({ success: true, data: { message: 'Ad deleted successfully' } });
    } catch (error) { next(error); }
  }
);

// ─── Posts (under /:boardId) ──────────────────────────────────

// GET /api/boards/:boardId/posts - List posts
router.get(
  '/:boardId/posts',
  authenticate,
  validateQuery(postQuerySchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 20;
      const filter = (req.query.filter as 'all' | 'hot' | 'pinned') || 'all';

      const result = await boardService.getPosts(req.params.boardId, page, limit, filter);

      res.json({
        success: true,
        data: result.posts,
        pagination: result.pagination,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/boards/:boardId/posts - Create post
router.post(
  '/:boardId/posts',
  authenticate,
  validate(createPostSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { title, content, password } = req.body;
      const post = await boardService.createPost(
        req.params.boardId,
        req.userId!,
        title,
        content,
        password,
      );

      res.status(201).json({
        success: true,
        data: post,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
