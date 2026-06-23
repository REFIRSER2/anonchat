import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import * as threadService from '../services/thread.service';
import { getIO } from '../socket/index';
import prisma from '../lib/prisma';

const router = Router();

const createThreadSchema = z.object({
  parentMessageId: z.string().uuid(),
  title: z.string().min(1).max(100),
});

const createThreadWithMessageSchema = z.object({
  title: z.string().min(1).max(100),
});

const createThreadMessageSchema = z.object({
  type: z.string().min(1).max(10),
  content: z.string().min(1),
  metadata: z.record(z.any()).optional(),
  replyToId: z.string().uuid().optional(),
});

const updateThreadSchema = z.object({
  title: z.string().min(1).max(100).optional(),
  isArchived: z.boolean().optional(),
});

// POST /api/rooms/:roomId/threads - Create thread from a message
router.post(
  '/rooms/:roomId/threads',
  authenticate,
  validate(createThreadSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const roomId = req.params.roomId as string;
      const { parentMessageId, title } = req.body;

      const thread = await threadService.createThread(
        roomId,
        parentMessageId,
        title,
        req.userId!
      );

      // Emit thread:created to room members
      try {
        getIO().of('/chat').to(roomId).emit('thread:created', thread);
      } catch {}

      // Post system message with thread link in chat
      if (thread) {
        try {
          const member = await prisma.roomMember.findUnique({
            where: { userId_roomId: { userId: req.userId!, roomId } },
            select: { nickname: true },
          });
          const nickname = member?.nickname || '알 수 없음';
          getIO().of('/chat').to(roomId).emit('chat:message:new', {
            id: `thread-link-${thread.id}`,
            roomId,
            userId: 'system',
            senderNickname: 'System',
            type: 'system',
            content: `${nickname}님이 세션을 생성했습니다: "${thread.title}"`,
            metadata: { threadId: thread.id },
            replyToId: null,
            replyTo: null,
            mentions: [],
            readCount: 0,
            createdAt: new Date().toISOString(),
          });
        } catch {}
      }

      res.status(201).json({
        success: true,
        data: thread,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/rooms/:roomId/threads/create - Create a standalone thread
router.post(
  '/rooms/:roomId/threads/create',
  authenticate,
  validate(createThreadWithMessageSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const roomId = req.params.roomId as string;
      const { title } = req.body;

      const thread = await threadService.createStandaloneThread(
        roomId,
        title,
        req.userId!
      );

      // Emit thread:created to room members
      try {
        getIO().of('/chat').to(roomId).emit('thread:created', thread);
      } catch {}

      // Post system message with thread link in chat
      if (thread) {
        try {
          const member = await prisma.roomMember.findUnique({
            where: { userId_roomId: { userId: req.userId!, roomId } },
            select: { nickname: true },
          });
          const nickname = member?.nickname || '알 수 없음';
          getIO().of('/chat').to(roomId).emit('chat:message:new', {
            id: `thread-link-${thread.id}`,
            roomId,
            userId: 'system',
            senderNickname: 'System',
            type: 'system',
            content: `${nickname}님이 세션을 생성했습니다: "${thread.title}"`,
            metadata: { threadId: thread.id },
            replyToId: null,
            replyTo: null,
            mentions: [],
            readCount: 0,
            createdAt: new Date().toISOString(),
          });
        } catch {}
      }

      res.status(201).json({
        success: true,
        data: thread,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/rooms/:roomId/threads - List threads in a room
router.get(
  '/rooms/:roomId/threads',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const threads = await threadService.getThreads(req.params.roomId as string);

      res.json({
        success: true,
        data: threads,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/threads/:threadId - Get a single thread
router.get(
  '/threads/:threadId',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const thread = await threadService.getThread(req.params.threadId as string);

      res.json({
        success: true,
        data: thread,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/threads/:threadId/messages - Get thread messages with pagination
router.get(
  '/threads/:threadId/messages',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const threadId = req.params.threadId as string;
      const { cursor, limit } = req.query;

      const result = await threadService.getThreadMessages(
        threadId,
        cursor as string | undefined,
        limit ? parseInt(limit as string, 10) : undefined
      );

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

// POST /api/threads/:threadId/messages - Create a thread message
router.post(
  '/threads/:threadId/messages',
  authenticate,
  validate(createThreadMessageSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const threadId = req.params.threadId as string;
      const { type, content, metadata, replyToId } = req.body;

      const message = await threadService.createThreadMessage(
        threadId,
        req.userId!,
        { type, content, metadata, replyToId }
      );

      // Emit thread:message:new to thread subscribers
      try {
        getIO().of('/chat').to(`thread:${threadId}`).emit('thread:message:new', message);
      } catch {}

      res.status(201).json({
        success: true,
        data: message,
      });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/threads/:threadId - Update thread (title, archive)
router.patch(
  '/threads/:threadId',
  authenticate,
  validate(updateThreadSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const threadId = req.params.threadId as string;
      const { title, isArchived } = req.body;

      const thread = await threadService.updateThread(
        threadId,
        req.userId!,
        { title, isArchived }
      );

      res.json({
        success: true,
        data: thread,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/threads/:threadId/members - Get thread members with permissions
router.get(
  '/threads/:threadId/members',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const members = await threadService.getThreadMembers(req.params.threadId as string);
      res.json({ success: true, data: members });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/threads/:threadId/members/:userId/permissions - Update member permissions
router.patch(
  '/threads/:threadId/members/:userId/permissions',
  authenticate,
  validate(z.object({
    canView: z.boolean().optional(),
    canJoin: z.boolean().optional(),
    canSend: z.boolean().optional(),
  })),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const threadId = req.params.threadId as string;
      const userId = req.params.userId as string;
      const result = await threadService.updateThreadMemberPermission(
        threadId, req.userId!, userId, req.body
      );
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/threads/:threadId/members - Add a member to thread
router.post(
  '/threads/:threadId/members',
  authenticate,
  validate(z.object({ userId: z.string().uuid() })),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const result = await threadService.addThreadMember(req.params.threadId as string, req.body.userId);
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/threads/:threadId/members/:userId - Remove a member from thread
router.delete(
  '/threads/:threadId/members/:userId',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await threadService.removeThreadMember(req.params.threadId as string, req.userId!, req.params.userId as string);
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
