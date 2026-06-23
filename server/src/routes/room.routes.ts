import { Router, Response, NextFunction } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { requireRole } from '../middleware/role.middleware';
import { validate, validateQuery } from '../middleware/validate.middleware';
import { z } from 'zod';
import {
  createRoomSchema,
  updateRoomSchema,
  joinRoomSchema,
  updateMemberSchema,
  roomQuerySchema,
  membersQuerySchema,
} from '../validators/room.schema';
import * as roomService from '../services/room.service';
import * as emojiService from '../services/emoji.service';
import * as mediaService from '../services/media.service';
import * as messageService from '../services/message.service';
import { getIO } from '../socket/index';
import prisma from '../lib/prisma';

const router = Router();

// GET /api/rooms - List rooms
router.get(
  '/',
  authenticate,
  validateQuery(roomQuerySchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { search, hashtag, cursor, limit } = req.query;

      const result = await roomService.getRooms({
        search: search as string | undefined,
        hashtag: hashtag as string | undefined,
        cursor: cursor as string | undefined,
        limit: limit ? parseInt(limit as string, 10) : undefined,
      });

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

// GET /api/rooms/my - Get rooms I'm a member of (including private/DM)
router.get(
  '/my',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const rooms = await roomService.getMyRooms(req.userId!);
      res.json({ success: true, data: rooms });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/rooms/unread-counts - Get unread message counts for all rooms
router.get(
  '/unread-counts',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const counts = await roomService.getUnreadCounts(req.userId!);
      res.json({ success: true, data: counts });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/rooms/:roomId/read - Mark room messages as read
router.patch(
  '/:roomId/read',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await roomService.markRoomAsRead(req.params.roomId, req.userId!);
      res.json({ success: true, data: { message: 'Marked as read' } });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/rooms/:id - Get room details
router.get(
  '/:id',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const room = await roomService.getRoomById(req.params.id, req.userId);

      res.json({
        success: true,
        data: room,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/rooms - Create room
router.post(
  '/',
  authenticate,
  validate(createRoomSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const room = await roomService.createRoom(req.userId!, req.body);

      res.status(201).json({
        success: true,
        data: room,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/rooms/dm - Create DM room (auto main profile, no nickname required)
router.post(
  '/dm',
  authenticate,
  validate(z.object({
    targetUserId: z.string().uuid(),
  })),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const room = await roomService.createDMRoom(
        req.userId!,
        req.body.targetUserId,
      );

      res.status(201).json({
        success: true,
        data: room,
      });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/rooms/:id - Update room (owner/admin)
router.patch(
  '/:id',
  authenticate,
  requireRole('admin'),
  validate(updateRoomSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const room = await roomService.updateRoom(req.params.id, req.body);

      // Emit room:updated to all members in the room
      try {
        getIO().of('/chat').to(req.params.id).emit('room:updated', {
          roomId: req.params.id,
          changes: req.body,
        });
      } catch {}

      res.json({
        success: true,
        data: room,
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/rooms/:id - Delete room (owner only)
router.delete(
  '/:id',
  authenticate,
  requireRole('owner'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const roomId = req.params.id;
      await roomService.deleteRoom(roomId, req.userId!);

      // Notify all connected clients in this room
      const io = getIO();
      io.of('/chat').to(roomId).emit('room:deleted', { roomId });

      res.json({
        success: true,
        data: { message: 'Room deleted successfully' },
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/rooms/:id/join - Join room
router.post(
  '/:id/join',
  authenticate,
  validate(joinRoomSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const member = await roomService.joinRoom(
        req.params.id,
        req.userId!,
        req.body.nickname,
        req.body.password,
        req.body.profileType
      );

      // Notify connected clients in the room about the new member
      try {
        getIO().of('/chat').to(req.params.id).emit('room:member:joined', {
          roomId: req.params.id,
          member,
        });
      } catch {}

      res.status(201).json({
        success: true,
        data: member,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/rooms/:id/leave - Leave room
router.post(
  '/:id/leave',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const roomId = req.params.id;
      await roomService.leaveRoom(roomId, req.userId!);

      // Notify connected clients: either room was deleted (owner left) or member left
      const io = getIO();
      const chatNs = io.of('/chat');
      // Check if room still exists (owner leaving deletes the room)
      const roomStillExists = await prisma.room.findUnique({ where: { id: roomId }, select: { id: true } });
      if (!roomStillExists) {
        // Room was deleted (owner left)
        chatNs.to(roomId).emit('room:deleted', { roomId });
      } else {
        // Regular member left
        chatNs.to(roomId).emit('room:member:left', { roomId, userId: req.userId });
      }

      res.json({
        success: true,
        data: { message: 'Left room successfully' },
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/rooms/:id/members - Get members (paginated)
router.get(
  '/:id/members',
  authenticate,
  validateQuery(membersQuerySchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { cursor, limit } = req.query;

      const result = await roomService.getMembers(req.params.id, {
        cursor: cursor as string | undefined,
        limit: limit ? parseInt(limit as string, 10) : undefined,
      });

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

// PATCH /api/rooms/:id/members/:userId - Update member (owner/admin)
router.patch(
  '/:id/members/:userId',
  authenticate,
  requireRole('admin'),
  validate(updateMemberSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const member = await roomService.updateMember(
        req.params.id as string,
        req.params.userId as string,
        req.body
      );

      // Emit room:member:updated to all members in the room
      try {
        getIO().of('/chat').to(req.params.id).emit('room:member:updated', {
          roomId: req.params.id,
          userId: req.params.userId,
          member,
        });
      } catch {}

      res.json({
        success: true,
        data: member,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/rooms/:id/transfer-ownership - Transfer room ownership
router.post(
  '/:id/transfer-ownership',
  authenticate,
  validate(z.object({ newOwnerId: z.string().uuid() })),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const result = await roomService.transferOwnership(
        req.params.id as string,
        req.userId!,
        req.body.newOwnerId
      );
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/rooms/:id/members/:userId - Kick member (owner/admin)
router.delete(
  '/:id/members/:userId',
  authenticate,
  requireRole('admin'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await roomService.kickMember(req.params.id as string, req.params.userId as string);

      // Emit room:member:kicked to all members in the room
      try {
        getIO().of('/chat').to(req.params.id as string).emit('room:member:kicked', {
          roomId: req.params.id as string,
          userId: req.params.userId as string,
        });
      } catch {}

      res.json({
        success: true,
        data: { message: 'Member kicked successfully' },
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/rooms/:id/emoji-packs - Get room emoji packs
router.get(
  '/:id/emoji-packs',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const packs = await emojiService.getRoomEmojiPacks(req.params.id as string);

      res.json({
        success: true,
        data: packs,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/rooms/:id/emoji-packs - Add emoji pack to room
router.post(
  '/:id/emoji-packs',
  authenticate,
  requireRole('admin'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const roomEmojiPack = await emojiService.addRoomEmojiPack(
        req.params.id as string,
        req.body.packId,
        req.userId!
      );

      // Emit room:emoji:added to room members
      try {
        getIO().of('/chat').to(req.params.id as string).emit('room:emoji:added', {
          roomId: req.params.id as string,
          pack: roomEmojiPack,
        });
      } catch {}

      res.status(201).json({
        success: true,
        data: roomEmojiPack,
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/rooms/:id/emoji-packs/:packId - Remove emoji pack from room
router.delete(
  '/:id/emoji-packs/:packId',
  authenticate,
  requireRole('admin'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await emojiService.removeRoomEmojiPack(req.params.id as string, req.params.packId as string);

      // Emit room:emoji:removed to room members
      try {
        getIO().of('/chat').to(req.params.id as string).emit('room:emoji:removed', {
          roomId: req.params.id as string,
          packId: req.params.packId as string,
        });
      } catch {}

      res.json({
        success: true,
        data: { message: 'Emoji pack removed from room successfully' },
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/rooms/:id/media - Get room media gallery
router.get(
  '/:id/media',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const result = await mediaService.getRoomMedia(
        req.params.id as string,
        req.query.type as string | undefined,
        req.query.cursor as string | undefined,
        req.query.limit ? Number(req.query.limit) : undefined
      );
      res.json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/rooms/:id/files - Get files uploaded by a specific user in a room
router.get(
  '/:id/files',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.query.userId as string;
      if (!userId) {
        return res.status(400).json({ success: false, error: { message: 'userId query param is required' } });
      }
      const result = await messageService.getUserFilesInRoom(
        req.params.id,
        userId,
        req.query.cursor as string | undefined,
        req.query.limit ? Number(req.query.limit) : undefined
      );
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/rooms/:roomId/invite - Invite friends to group/DM room
router.post(
  '/:roomId/invite',
  authenticate,
  validate(z.object({
    userIds: z.array(z.string().uuid()).min(1, 'At least one user ID required').max(20, 'Maximum 20 invitees at once'),
  })),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const members = await roomService.inviteToRoom(
        req.params.roomId,
        req.userId!,
        req.body.userIds
      );

      // Notify room members about new members joining
      try {
        const io = getIO();
        for (const member of members) {
          io.of('/chat').to(req.params.roomId).emit('room:member:joined', {
            roomId: req.params.roomId,
            member,
          });
        }
      } catch {}

      res.status(201).json({
        success: true,
        data: members,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/rooms/:roomId/like
router.post(
  '/:roomId/like',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const liked = await roomService.likeRoom(req.params.roomId, req.userId!);
      res.json({ success: true, data: { liked } });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/rooms/:roomId/like
router.delete(
  '/:roomId/like',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const unliked = await roomService.unlikeRoom(req.params.roomId, req.userId!);
      res.json({ success: true, data: { unliked } });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/rooms/:roomId/like - Check if user liked a room
router.get(
  '/:roomId/like',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const liked = await roomService.hasUserLikedRoom(req.params.roomId, req.userId!);
      res.json({ success: true, data: { liked } });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
