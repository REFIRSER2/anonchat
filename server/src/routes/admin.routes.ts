import { Router, Response, NextFunction } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { requireAdmin } from '../middleware/admin.middleware';
import * as adminService from '../services/admin.service';
import prisma from '../lib/prisma';

const router = Router();

// ─── Admin Routes (require authenticate + requireAdmin) ─

// GET /admin/stats — Dashboard stats
router.get(
  '/admin/stats',
  authenticate,
  requireAdmin,
  async (_req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const stats = await adminService.getStats();

      res.json({
        success: true,
        data: stats,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /admin/users — List users
router.get(
  '/admin/users',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 20;
      const search = req.query.search as string | undefined;

      const result = await adminService.getUsers(page, limit, search);

      res.json({
        success: true,
        data: result.users,
        pagination: result.pagination,
      });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /admin/users/:userId/admin — Toggle admin status
router.patch(
  '/admin/users/:userId/admin',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const user = await adminService.toggleAdmin(req.params.userId, req.userId!, req.body.isAdmin);
      res.json({ success: true, data: user });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /admin/users/:userId/suspend — Suspend user
router.patch(
  '/admin/users/:userId/suspend',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const user = await adminService.suspendUser(req.params.userId, req.userId!);

      res.json({
        success: true,
        data: user,
      });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /admin/users/:userId/unsuspend — Unsuspend user
router.patch(
  '/admin/users/:userId/unsuspend',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const user = await adminService.unsuspendUser(req.params.userId, req.userId!);

      res.json({
        success: true,
        data: user,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /admin/rooms — List rooms
router.get(
  '/admin/rooms',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 20;
      const search = req.query.search as string | undefined;

      const result = await adminService.getRooms(page, limit, search);

      res.json({
        success: true,
        data: result.rooms,
        pagination: result.pagination,
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /admin/rooms/:roomId — Force delete room
router.delete(
  '/admin/rooms/:roomId',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await adminService.forceDeleteRoom(req.params.roomId);

      res.json({
        success: true,
        data: { message: 'Room deleted' },
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /admin/reports — List reports
router.get(
  '/admin/reports',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 20;
      const status = req.query.status as string | undefined;

      const result = await adminService.getReports(page, limit, status);

      res.json({
        success: true,
        data: result.reports,
        pagination: result.pagination,
      });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /admin/reports/:reportId — Resolve/dismiss report
router.patch(
  '/admin/reports/:reportId',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const report = await adminService.resolveReport(
        req.params.reportId,
        req.userId!,
        req.body.status
      );

      res.json({
        success: true,
        data: report,
      });
    } catch (error) {
      next(error);
    }
  }
);

// ─── Public Report Route (any authenticated user) ──────

// POST /reports — Create a report
router.post(
  '/reports',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { targetType, targetId, reason } = req.body;

      const report = await adminService.createReport(
        req.userId!,
        targetType,
        targetId,
        reason
      );

      res.status(201).json({
        success: true,
        data: report,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /reports/my — Get my own submitted reports
router.get(
  '/reports/my',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 20;
      const result = await adminService.getMyReports(req.userId!, page, limit);
      res.json({
        success: true,
        data: result.reports,
        pagination: result.pagination,
      });
    } catch (error) {
      next(error);
    }
  }
);

// ─── App Banner Routes ──────────────────────────────

// GET /admin/banners — List all banners (admin)
router.get('/admin/banners', authenticate, requireAdmin, async (_req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const banners = await adminService.getBanners();
    res.json({ success: true, data: banners });
  } catch (error) { next(error); }
});

// GET /banners/active — Get active banners (public, auth only)
router.get('/banners/active', authenticate, async (_req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const banners = await adminService.getActiveBanners();
    res.json({ success: true, data: banners });
  } catch (error) { next(error); }
});

// POST /banners/:bannerId/click — Track banner click (authenticated user)
router.post('/banners/:bannerId/click', authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    await adminService.trackBannerClick(req.params.bannerId, req.userId!);
    res.json({ success: true });
  } catch (error) { next(error); }
});

// GET /admin/banners/:bannerId/clicks — Get banner click stats (admin)
router.get('/admin/banners/:bannerId/clicks', authenticate, requireAdmin, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const stats = await adminService.getBannerClickStats(req.params.bannerId);
    res.json({ success: true, data: stats });
  } catch (error) { next(error); }
});

// POST /admin/banners — Create banner
router.post('/admin/banners', authenticate, requireAdmin, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const banner = await adminService.createBanner(req.body);
    res.status(201).json({ success: true, data: banner });
  } catch (error) { next(error); }
});

// PATCH /admin/banners/:bannerId — Update banner
router.patch('/admin/banners/:bannerId', authenticate, requireAdmin, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const banner = await adminService.updateBanner(req.params.bannerId, req.body);
    res.json({ success: true, data: banner });
  } catch (error) { next(error); }
});

// DELETE /admin/banners/:bannerId — Delete banner
router.delete('/admin/banners/:bannerId', authenticate, requireAdmin, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    await adminService.deleteBanner(req.params.bannerId);
    res.json({ success: true, data: { message: 'Banner deleted' } });
  } catch (error) { next(error); }
});

// ─── Admin Emoji Pack Routes ────────────────────────

// GET /admin/emoji-packs — List emoji packs
router.get('/admin/emoji-packs', authenticate, requireAdmin, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const page = parseInt(req.query.page as string, 10) || 1;
    const limit = parseInt(req.query.limit as string, 10) || 20;
    const search = req.query.search as string | undefined;
    const result = await adminService.getEmojiPacks(page, limit, search);
    res.json({ success: true, data: result.packs, pagination: result.pagination });
  } catch (error) { next(error); }
});

// PATCH /admin/emoji-packs/:packId — Toggle approval
router.patch('/admin/emoji-packs/:packId', authenticate, requireAdmin, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    await adminService.togglePackApproval(req.params.packId, req.body.isApproved);
    res.json({ success: true, data: { message: 'Updated' } });
  } catch (error) { next(error); }
});

// DELETE /admin/emoji-packs/:packId — Delete emoji pack
router.delete('/admin/emoji-packs/:packId', authenticate, requireAdmin, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    await adminService.deleteEmojiPack(req.params.packId);
    res.json({ success: true, data: { message: 'Emoji pack deleted' } });
  } catch (error) { next(error); }
});

// ─── Admin Room Monitoring Routes ─────────────────────

// GET /admin/rooms/:roomId/messages — Get room messages (privacy-limited)
router.get(
  '/admin/rooms/:roomId/messages',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 20;
      const result = await adminService.getRoomMessages(req.params.roomId, page, limit);
      res.json({ success: true, data: result.messages, pagination: result.pagination });
    } catch (error) {
      next(error);
    }
  }
);

// GET /admin/rooms/:roomId/sessions — Get room session info
router.get(
  '/admin/rooms/:roomId/sessions',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const result = await adminService.getRoomSessions(req.params.roomId);
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }
);

// GET /admin/rooms/:roomId/threads — Get room threads
router.get(
  '/admin/rooms/:roomId/threads',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const result = await adminService.getRoomThreads(req.params.roomId);
      res.json({ success: true, data: result.threads });
    } catch (error) {
      next(error);
    }
  }
);

// GET /admin/threads/:threadId/messages — Get thread messages for monitoring
router.get(
  '/admin/threads/:threadId/messages',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const result = await adminService.getRoomThreadMessages(req.params.threadId);
      res.json({ success: true, data: result.messages });
    } catch (error) {
      next(error);
    }
  }
);

// GET /admin/rooms/:roomId/chat-log-export — Police log export (CSV)
router.get(
  '/admin/rooms/:roomId/chat-log-export',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const result = await adminService.exportRoomChatLog(req.params.roomId);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(result.filename)}"`);
      // BOM for Excel UTF-8 compatibility
      res.send('\uFEFF' + result.csv);
    } catch (error) {
      next(error);
    }
  }
);

// ─── User Report History ─────────────────────────────

// GET /admin/users/:userId/report-history — Get report history for a user
router.get(
  '/admin/users/:userId/report-history',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 20;
      const result = await adminService.getUserReportHistory(req.params.userId, page, limit);
      res.json({
        success: true,
        data: {
          reportsMade: result.reportsMade,
          reportsReceived: result.reportsReceived,
          recentReports: result.recentReports,
        },
        pagination: result.pagination,
      });
    } catch (error) {
      next(error);
    }
  }
);

// ─── User Warning System ─────────────────────────────

// POST /admin/users/:userId/warnings — Issue a warning to a user
router.post(
  '/admin/users/:userId/warnings',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const warning = await adminService.issueWarning(
        req.params.userId,
        req.userId!,
        req.body.reason
      );
      res.status(201).json({ success: true, data: warning });
    } catch (error) {
      next(error);
    }
  }
);

// GET /admin/users/:userId/warnings — Get warnings for a user
router.get(
  '/admin/users/:userId/warnings',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const page = parseInt(req.query.page as string, 10) || 1;
      const limit = parseInt(req.query.limit as string, 10) || 20;
      const result = await adminService.getUserWarnings(req.params.userId, page, limit);
      res.json({
        success: true,
        data: {
          warnings: result.warnings,
          warningCount: result.warningCount,
        },
        pagination: result.pagination,
      });
    } catch (error) {
      next(error);
    }
  }
);

// ─── User Ban Management ─────────────────────────────

// POST /admin/users/:userId/bans — Create a ban
router.post(
  '/admin/users/:userId/bans',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { banType, reason, duration } = req.body;
      const ban = await adminService.banUser(
        req.params.userId,
        req.userId!,
        banType,
        reason,
        duration || null
      );
      res.status(201).json({ success: true, data: ban });
    } catch (error) {
      next(error);
    }
  }
);

// GET /admin/users/:userId/bans — Get user's ban history
router.get(
  '/admin/users/:userId/bans',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const activeOnly = req.query.activeOnly === 'true';
      const bans = await adminService.getUserBans(req.params.userId, activeOnly || undefined);
      res.json({ success: true, data: bans });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /admin/bans/:banId/lift — Lift a ban
router.patch(
  '/admin/bans/:banId/lift',
  authenticate,
  requireAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const ban = await adminService.liftBan(req.params.banId, req.userId!);
      res.json({ success: true, data: ban });
    } catch (error) {
      next(error);
    }
  }
);

// ─── App Notice Routes ──────────────────────────────

// GET /notices — Get active notices (any authenticated user, with pagination)
router.get('/notices', authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const page = parseInt(req.query.page as string, 10) || 1;
    const limit = parseInt(req.query.limit as string, 10) || 10;
    const result = await adminService.getActiveNotices(page, limit);
    res.json({ success: true, data: result.notices, pagination: result.pagination });
  } catch (error) { next(error); }
});

// GET /notices/pinned — Get pinned notices (any authenticated user)
router.get('/notices/pinned', authenticate, async (_req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const notices = await adminService.getPinnedNotices();
    res.json({ success: true, data: notices });
  } catch (error) { next(error); }
});

// GET /notices/:noticeId — Get a single notice by ID (any authenticated user)
router.get('/notices/:noticeId', authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const notice = await adminService.getNoticeById(req.params.noticeId);
    if (!notice) {
      return res.status(404).json({ success: false, error: { message: 'Notice not found' } });
    }
    res.json({ success: true, data: notice });
  } catch (error) { next(error); }
});

// GET /admin/notices — List all notices (admin)
router.get('/admin/notices', authenticate, requireAdmin, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const page = parseInt(req.query.page as string, 10) || 1;
    const limit = parseInt(req.query.limit as string, 10) || 20;
    const result = await adminService.getNotices(page, limit);
    res.json({ success: true, data: result.notices, pagination: result.pagination });
  } catch (error) { next(error); }
});

// POST /admin/notices — Create notice (admin)
router.post('/admin/notices', authenticate, requireAdmin, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const notice = await adminService.createNotice(req.userId!, req.body);
    res.status(201).json({ success: true, data: notice });
  } catch (error) { next(error); }
});

// PATCH /admin/notices/:noticeId — Update notice (admin)
router.patch('/admin/notices/:noticeId', authenticate, requireAdmin, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const notice = await adminService.updateNotice(req.params.noticeId, req.body);
    res.json({ success: true, data: notice });
  } catch (error) { next(error); }
});

// DELETE /admin/notices/:noticeId — Delete notice (admin)
router.delete('/admin/notices/:noticeId', authenticate, requireAdmin, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    await adminService.deleteNotice(req.params.noticeId);
    res.json({ success: true, data: { message: 'Notice deleted' } });
  } catch (error) { next(error); }
});

// PATCH /admin/notices/:noticeId/pin — Toggle pin status (admin)
router.patch('/admin/notices/:noticeId/pin', authenticate, requireAdmin, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const notice = await adminService.toggleNoticePin(req.params.noticeId);
    res.json({ success: true, data: notice });
  } catch (error) { next(error); }
});

// ─── App Config Routes ──────────────────────────────

// GET /admin/config — Get all app config (admin)
router.get('/admin/config', authenticate, requireAdmin, async (_req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const config = await adminService.getAllAppConfig();
    res.json({ success: true, data: config });
  } catch (error) { next(error); }
});

// PATCH /admin/config — Update app config key-value (admin)
router.patch('/admin/config', authenticate, requireAdmin, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { key, value } = req.body;
    if (!key || value === undefined) {
      return res.status(400).json({ success: false, error: { message: 'key and value are required' } });
    }
    const config = await adminService.setAppConfig(key, String(value));
    res.json({ success: true, data: config });
  } catch (error) { next(error); }
});

// GET /config/banner-rotation — Get banner rotation interval (any authenticated user)
router.get('/config/banner-rotation', authenticate, async (_req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const interval = await adminService.getBannerRotationInterval();
    res.json({ success: true, data: { interval } });
  } catch (error) { next(error); }
});

// ─── Popular Hashtags ─────────────────────────────

// GET /config/popular-hashtags — Get popular hashtags (any authenticated user)
router.get('/config/popular-hashtags', authenticate, async (_req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const tags = await adminService.getPopularHashtags();
    res.json({ success: true, data: tags });
  } catch (error) { next(error); }
});

// PUT /admin/popular-hashtags — Set popular hashtags list (admin)
router.put('/admin/popular-hashtags', authenticate, requireAdmin, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { tags } = req.body;
    if (!Array.isArray(tags)) {
      return res.status(400).json({ success: false, error: { message: 'tags must be an array of strings' } });
    }
    const result = await adminService.setPopularHashtags(tags);
    res.json({ success: true, data: result });
  } catch (error) { next(error); }
});

// POST /admin/popular-hashtags — Add a single popular hashtag (admin)
router.post('/admin/popular-hashtags', authenticate, requireAdmin, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { tag } = req.body;
    if (!tag || typeof tag !== 'string') {
      return res.status(400).json({ success: false, error: { message: 'tag is required' } });
    }
    const result = await adminService.addPopularHashtag(tag.trim());
    res.json({ success: true, data: result });
  } catch (error) { next(error); }
});

// DELETE /admin/popular-hashtags/:tag — Remove a popular hashtag (admin)
router.delete('/admin/popular-hashtags/:tag', authenticate, requireAdmin, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const result = await adminService.removePopularHashtag(req.params.tag);
    res.json({ success: true, data: result });
  } catch (error) { next(error); }
});

// ─── Room Level Config Admin Routes ─────────────────

// GET /admin/level-configs — List all level configs
router.get('/admin/level-configs', authenticate, requireAdmin, async (_req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const configs = await prisma.roomLevelConfig.findMany({
      orderBy: { level: 'asc' },
    });
    const data = configs.map((c) => ({
      level: c.level,
      requiredXp: c.requiredXp,
      maxUploadBytes: Number(c.maxUploadBytes),
      maxMembers: c.maxMembers,
      description: c.description,
    }));
    res.json({ success: true, data });
  } catch (error) { next(error); }
});

// PUT /admin/level-configs/:level — Update a level config
router.put('/admin/level-configs/:level', authenticate, requireAdmin, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const level = parseInt(req.params.level, 10);
    const { requiredXp, maxUploadBytes, maxMembers, description } = req.body;

    const config = await prisma.roomLevelConfig.update({
      where: { level },
      data: {
        ...(requiredXp !== undefined && { requiredXp }),
        ...(maxUploadBytes !== undefined && { maxUploadBytes: BigInt(maxUploadBytes) }),
        ...(maxMembers !== undefined && { maxMembers }),
        ...(description !== undefined && { description }),
      },
    });

    res.json({
      success: true,
      data: {
        level: config.level,
        requiredXp: config.requiredXp,
        maxUploadBytes: Number(config.maxUploadBytes),
        maxMembers: config.maxMembers,
        description: config.description,
      },
    });
  } catch (error) { next(error); }
});

// GET /admin/activity-configs — List all activity XP configs
router.get('/admin/activity-configs', authenticate, requireAdmin, async (_req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const configs = await prisma.activityXpConfig.findMany({
      orderBy: { activityType: 'asc' },
    });
    res.json({ success: true, data: configs });
  } catch (error) { next(error); }
});

// PUT /admin/activity-configs/:id — Update an activity XP config
router.put('/admin/activity-configs/:id', authenticate, requireAdmin, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { xpAmount, cooldownSec, dailyLimit } = req.body;

    const config = await prisma.activityXpConfig.update({
      where: { id: req.params.id },
      data: {
        ...(xpAmount !== undefined && { xpAmount }),
        ...(cooldownSec !== undefined && { cooldownSec }),
        ...(dailyLimit !== undefined && { dailyLimit }),
      },
    });

    res.json({ success: true, data: config });
  } catch (error) { next(error); }
});

export default router;
