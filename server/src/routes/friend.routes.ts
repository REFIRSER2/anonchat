import { Router, Response, NextFunction } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import * as friendService from '../services/friend.service';
import { getIO } from '../socket/index';
import prisma from '../lib/prisma';

const router = Router();

// All routes require authentication
router.use(authenticate);

// POST /friends/request — Send friend request
router.post(
  '/request',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const profileType = req.body.profileType || 'main';
      const friendship = await friendService.sendRequest(req.userId!, req.body.addresseeId, profileType);

      // Notify the addressee in real-time via socket (works across PM2 cluster workers via Redis adapter)
      try {
        const io = getIO();
        const chatNs = io.of('/chat');
        chatNs.to(`user:${req.body.addresseeId}`).emit('friend:request:received', {
          friendship,
        });
        console.log(`[Friend] Emitted friend:request:received to user:${req.body.addresseeId} (profileType: ${profileType})`);
      } catch (err: any) {
        console.error('[Friend] Failed to emit friend:request:received:', err?.message);
      }

      res.status(201).json({
        success: true,
        data: friendship,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /friends/accept — Accept friend request
router.post(
  '/accept',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const friendship = await friendService.acceptRequest(req.body.friendshipId, req.userId!);

      // Notify the original requester in real-time via socket (works across PM2 cluster workers via Redis adapter)
      try {
        const io = getIO();
        const chatNs = io.of('/chat');
        chatNs.to(`user:${friendship.requesterId}`).emit('friend:request:accepted', {
          friendship,
        });
        console.log(`[Friend] Emitted friend:request:accepted to user:${friendship.requesterId}`);
      } catch (err: any) {
        console.error('[Friend] Failed to emit friend:request:accepted:', err?.message);
      }

      res.json({
        success: true,
        data: friendship,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /friends/decline — Decline friend request
router.post(
  '/decline',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const friendship = await friendService.declineRequest(req.body.friendshipId, req.userId!);

      // Notify the original requester in real-time via socket (works across PM2 cluster workers via Redis adapter)
      try {
        const io = getIO();
        const chatNs = io.of('/chat');
        chatNs.to(`user:${friendship.requesterId}`).emit('friend:request:declined', {
          friendshipId: req.body.friendshipId,
        });
        console.log(`[Friend] Emitted friend:request:declined to user:${friendship.requesterId}`);
      } catch (err: any) {
        console.error('[Friend] Failed to emit friend:request:declined:', err?.message);
      }

      res.json({
        success: true,
        data: { message: 'Friend request declined' },
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /friends/:friendId — Remove friend
router.delete(
  '/:friendId',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const profileType = req.query.profileType as string | undefined;
      await friendService.removeFriend(req.userId!, req.params.friendId, profileType);

      // Notify the removed friend in real-time via socket (works across PM2 cluster workers via Redis adapter)
      try {
        const io = getIO();
        const chatNs = io.of('/chat');
        chatNs.to(`user:${req.params.friendId}`).emit('friend:removed', {
          friendId: req.userId,
        });
        console.log(`[Friend] Emitted friend:removed to user:${req.params.friendId}`);
      } catch (err: any) {
        console.error('[Friend] Failed to emit friend:removed:', err?.message);
      }

      res.json({
        success: true,
        data: { message: 'Friend removed' },
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /friends/contacts — Sync phone contacts to find registered users
router.post(
  '/contacts',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const phones: string[] = req.body.phones;
      if (!Array.isArray(phones)) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_INPUT', message: 'phones must be an array' },
        });
      }
      if (phones.length > 500) {
        return res.status(400).json({
          success: false,
          error: { code: 'TOO_MANY', message: 'Maximum 500 phone numbers per request' },
        });
      }

      const users = await friendService.syncContacts(req.userId!, phones);

      res.json({
        success: true,
        data: users,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /friends — List friends
router.get(
  '/',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const profileType = req.query.profileType as string | undefined;
      const friends = await friendService.getFriends(req.userId!, profileType);

      res.json({
        success: true,
        data: friends,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /friends/user/:userId — List another user's friends (respects privacy)
router.get(
  '/user/:userId',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const targetUserId = req.params.userId;
      const viewerId = req.userId!;
      const isSelf = viewerId === targetUserId;

      // Check privacy settings
      if (!isSelf) {
        const target = await prisma.user.findUnique({
          where: { id: targetUserId },
          select: { privacyFriends: true },
        });
        if (!target) return res.status(404).json({ success: false, error: { message: 'User not found' } });

        const level = target.privacyFriends as string;
        if (level === 'private') {
          return res.json({ success: true, data: [] });
        }
        if (level === 'friends_only') {
          const isFriend = await friendService.areFriends(viewerId, targetUserId);
          if (!isFriend) {
            return res.json({ success: true, data: [] });
          }
        }
      }

      const friends = await friendService.getFriends(targetUserId);
      res.json({ success: true, data: friends });
    } catch (error) {
      next(error);
    }
  }
);

// GET /friends/requests — Pending requests received
router.get(
  '/requests',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const requests = await friendService.getPendingRequests(req.userId!);

      res.json({
        success: true,
        data: requests,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /friends/sent — Pending requests sent
router.get(
  '/sent',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const requests = await friendService.getSentRequests(req.userId!);

      res.json({
        success: true,
        data: requests,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /friends/groups — Create friend group
router.post(
  '/groups',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const group = await friendService.createGroup(req.userId!, req.body.name);

      res.status(201).json({
        success: true,
        data: group,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /friends/groups — List friend groups
router.get(
  '/groups',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const groups = await friendService.getGroups(req.userId!);

      res.json({
        success: true,
        data: groups,
      });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /friends/groups/:groupId — Update friend group
router.patch(
  '/groups/:groupId',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const group = await friendService.updateGroup(
        req.params.groupId,
        req.userId!,
        req.body
      );

      res.json({
        success: true,
        data: group,
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /friends/groups/:groupId — Delete friend group
router.delete(
  '/groups/:groupId',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await friendService.deleteGroup(req.params.groupId, req.userId!);

      res.json({
        success: true,
        data: { message: 'Friend group deleted' },
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /friends/groups/:groupId/members — Add friend to group
router.post(
  '/groups/:groupId/members',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const member = await friendService.addToGroup(
        req.params.groupId,
        req.userId!,
        req.body.friendId
      );

      res.status(201).json({
        success: true,
        data: member,
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /friends/groups/:groupId/members/:friendId — Remove friend from group
router.delete(
  '/groups/:groupId/members/:friendId',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await friendService.removeFromGroup(
        req.params.groupId,
        req.userId!,
        req.params.friendId
      );

      res.json({
        success: true,
        data: { message: 'Friend removed from group' },
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
