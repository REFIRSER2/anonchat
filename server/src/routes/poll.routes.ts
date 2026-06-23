import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import * as pollService from '../services/poll.service';
import { getIO } from '../socket/index';

const router = Router();

const createPollSchema = z.object({
  question: z.string().min(1).max(500),
  options: z.array(z.string().min(1).max(200)).min(2).max(10),
  isMultiple: z.boolean().optional(),
  isAnonymous: z.boolean().optional(),
  endsAt: z.string().datetime().optional(),
});

const votePollSchema = z.object({
  optionIds: z.array(z.string().uuid()).min(1),
});

// POST /api/rooms/:roomId/polls - Create poll
router.post(
  '/rooms/:roomId/polls',
  authenticate,
  validate(createPollSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const result = await pollService.createPoll({
        roomId: req.params.roomId,
        userId: req.userId!,
        question: req.body.question,
        options: req.body.options,
        isMultiple: req.body.isMultiple,
        isAnonymous: req.body.isAnonymous,
        endsAt: req.body.endsAt,
      });

      // Emit the poll message to the room so it appears in real-time
      try {
        getIO().of('/chat').to(req.params.roomId).emit('chat:message:new', result.message);
      } catch {}

      res.status(201).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/polls/by-message/:messageId - Get poll by message ID
router.get(
  '/polls/by-message/:messageId',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const poll = await pollService.getPollByMessageId(req.params.messageId);

      res.json({
        success: true,
        data: poll,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/polls/:pollId - Get poll
router.get(
  '/polls/:pollId',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const poll = await pollService.getPoll(req.params.pollId);

      res.json({
        success: true,
        data: poll,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/polls/:pollId/vote - Vote on poll
router.post(
  '/polls/:pollId/vote',
  authenticate,
  validate(votePollSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const poll = await pollService.votePoll(
        req.params.pollId,
        req.userId!,
        req.body.optionIds
      );

      // Broadcast vote update to room in real-time
      try {
        getIO().of('/chat').to(poll.roomId).emit('poll:vote:updated', {
          pollId: poll.id,
          messageId: poll.messageId,
          options: poll.options,
        });
      } catch {}

      res.json({
        success: true,
        data: poll,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
