import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validate, validateQuery } from '../middleware/validate.middleware';
import { messageQuerySchema } from '../validators/message.schema';
import * as messageService from '../services/message.service';
import * as mentionService from '../services/mention.service';
import { getIO } from '../socket/index';

const router = Router();

// POST /api/rooms/:roomId/messages - Send a message (REST fallback for socket)
router.post(
  '/rooms/:roomId/messages',
  authenticate,
  validate(z.object({
    type: z.string(),
    content: z.string().min(1).max(5000),
    metadata: z.any().optional(),
    replyToId: z.string().optional(),
  })),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { roomId } = req.params;
      const { type, content, metadata, replyToId } = req.body;

      const message = await messageService.createMessage(roomId, req.userId!, {
        type,
        content,
        metadata,
        replyToId,
      });

      // Process mentions
      const mentions = await mentionService.processMentions(message.id, roomId, content);

      // Build broadcast payload
      const broadcastMessage: Record<string, any> = {
        id: message.id,
        roomId: message.roomId,
        userId: message.userId,
        senderNickname: message.senderNickname,
        senderAvatarUrl: message.senderAvatarUrl,
        senderAnonAvatarUrl: message.senderAnonAvatarUrl,
        senderCountry: message.senderCountry ?? null,
        senderProfileType: message.senderProfileType,
        type: message.type,
        content: message.content,
        replyToId: message.replyToId,
        replyTo: message.replyTo ?? null,
        readCount: message.readCount,
        createdAt: message.createdAt,
        mentions,
      };
      if (message.metadata) broadcastMessage.metadata = message.metadata;

      // Broadcast via socket to all room members
      try {
        getIO().of('/chat').to(roomId).emit('chat:message:new', broadcastMessage);
      } catch {}

      res.json({
        success: true,
        data: { id: message.id, createdAt: message.createdAt },
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/rooms/:roomId/messages - Get messages with cursor pagination
router.get(
  '/rooms/:roomId/messages',
  authenticate,
  validateQuery(messageQuerySchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { roomId } = req.params;
      const { cursor, limit } = req.query;

      const result = await messageService.getMessages(
        roomId,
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

// GET /api/rooms/:roomId/messages/by-user/:userId - Get messages by a specific user in a room
router.get(
  '/rooms/:roomId/messages/by-user/:userId',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { roomId, userId } = req.params;

      const messages = await messageService.getMessagesByUser(roomId, userId);

      res.json({
        success: true,
        data: messages,
      });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/messages/:id - Edit message
router.patch(
  '/messages/:id',
  authenticate,
  validate(z.object({ content: z.string().min(1).max(5000) })),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const result = await messageService.editMessage(req.params.id, req.userId!, req.body.content);

      // Emit chat:message:edited to room members
      try {
        getIO().of('/chat').to(result.roomId).emit('chat:message:edited', {
          messageId: result.messageId,
          roomId: result.roomId,
          content: result.content,
          editedAt: result.editedAt,
        });
      } catch {}

      res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/messages/:id/hide - Hide message (moderator action)
router.patch(
  '/messages/:id/hide',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const result = await messageService.hideMessage(req.params.id, req.userId!);

      // Emit chat:message:hidden to room members
      try {
        getIO().of('/chat').to(result.roomId).emit('chat:message:hidden', {
          messageId: result.messageId,
          roomId: result.roomId,
        });
      } catch {}

      res.json({
        success: true,
        data: { message: 'Message hidden successfully' },
      });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /messages/:id/recall - Recall own message (within 5 minutes)
router.patch(
  '/messages/:id/recall',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const result = await messageService.recallMessage(req.params.id, req.userId!);

      try {
        getIO().of('/chat').to(result.roomId).emit('chat:message:recalled', {
          messageId: result.messageId,
          roomId: result.roomId,
        });
      } catch {}

      res.json({
        success: true,
        data: { message: 'Message recalled successfully' },
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/messages/:id - Delete message (soft delete)
router.delete(
  '/messages/:id',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const result = await messageService.deleteMessage(req.params.id, req.userId!);

      // Emit chat:message:deleted to room members
      try {
        getIO().of('/chat').to(result.roomId).emit('chat:message:deleted', {
          messageId: result.messageId,
          roomId: result.roomId,
        });
      } catch {}

      res.json({
        success: true,
        data: { message: 'Message deleted successfully' },
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
