import { Router } from 'express';
import authRoutes from './auth.routes';
import roomRoutes from './room.routes';
import roleRoutes from './role.routes';
import messageRoutes from './message.routes';
import blockRoutes from './block.routes';
import emojiRoutes from './emoji.routes';
import mediaRoutes from './media.routes';
import userRoutes from './user.routes';
import invitationRoutes from './invitation.routes';
import profileRoutes from './profile.routes';
import announcementRoutes from './announcement.routes';
import pinRoutes from './pin.routes';
import pollRoutes from './poll.routes';
import threadRoutes from './thread.routes';
import mentionRoutes from './mention.routes';
import reactionRoutes from './reaction.routes';
import friendRoutes from './friend.routes';
import categoryRoutes from './category.routes';
import locationRoutes from './location.routes';
import adminRoutes from './admin.routes';
import sanctionRoutes from './sanction.routes';
import boardRoutes from './board.routes';
import aiRoutes from './ai.routes';
import voiceRoutes from './voice.routes';
import roomLevelRoutes from './room-level.routes';

const router = Router();

router.use('/auth', authRoutes);
router.use('/profiles', profileRoutes);
router.use('/rooms', roomRoutes);
router.use('/rooms', roleRoutes);
router.use('/rooms', announcementRoutes);
router.use('/', messageRoutes);
router.use('/', pinRoutes);
router.use('/', pollRoutes);
router.use('/', threadRoutes);
router.use('/', mentionRoutes);
router.use('/', reactionRoutes);
router.use('/blocks', blockRoutes);
router.use('/emoji', emojiRoutes);
router.use('/media', mediaRoutes);
router.use('/users', userRoutes);
router.use('/invitations', invitationRoutes);
router.use('/friends', friendRoutes);
router.use('/categories', categoryRoutes);
router.use('/', locationRoutes);
router.use('/', adminRoutes);
router.use('/', sanctionRoutes);
router.use('/boards', boardRoutes);
router.use('/ai', aiRoutes);
router.use('/', voiceRoutes);
router.use('/rooms', roomLevelRoutes);

// Health check
router.get('/health', (_req, res) => {
  res.json({
    success: true,
    data: {
      status: 'ok',
      timestamp: new Date().toISOString(),
    },
  });
});

// App version endpoint (used for web/mobile auto-update checks)
router.get('/version', (_req, res) => {
  const pkg = require('../../package.json');
  res.json({
    success: true,
    data: {
      version: pkg.version,
      buildTime: process.env.BUILD_TIME || new Date().toISOString(),
    },
  });
});

export default router;
