import { Router, Response, NextFunction } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validate, validateQuery } from '../middleware/validate.middleware';
import { z } from 'zod';
import * as invitationService from '../services/invitation.service';
import { getIO } from '../socket/index';
import prisma from '../lib/prisma';

const router = Router();

const createInvitationSchema = z.object({
  roomId: z.string().uuid(),
  inviteeId: z.string().uuid(),
});

const acceptInvitationSchema = z.object({
  nickname: z.string().min(2).max(20).trim(),
});

const searchUsersQuerySchema = z.object({
  q: z.string().min(2).max(50),
});



// POST /api/invitations - Create invitation
router.post(
  '/',
  authenticate,
  validate(createInvitationSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const invitation = await invitationService.createInvitation(
        req.body.roomId,
        req.userId!,
        req.body.inviteeId
      );

      // Push real-time notification to invitee via Socket.IO
      try {
        const fullInvitation = await prisma.roomInvitation.findUnique({
          where: { id: invitation.id },
          include: {
            room: {
              select: { id: true, title: true, description: true, logoImageUrl: true, memberCount: true, roomType: true },
            },
          },
        });
        if (fullInvitation) {
          const chatNs = getIO().of('/chat');
          chatNs.to(`user:${req.body.inviteeId}`).emit('invitation:new', fullInvitation);
        }
      } catch {
        // Socket notification is best-effort, don't fail the HTTP response
      }

      res.status(201).json({ success: true, data: invitation });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/invitations - Get my pending invitations
router.get(
  '/',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const invitations = await invitationService.getMyInvitations(req.userId!);
      res.json({ success: true, data: invitations });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/invitations/:id/accept - Accept invitation
router.post(
  '/:id/accept',
  authenticate,
  validate(acceptInvitationSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const member = await invitationService.acceptInvitation(
        req.params.id,
        req.userId!,
        req.body.nickname
      );
      res.json({ success: true, data: member });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/invitations/:id/decline - Decline invitation
router.post(
  '/:id/decline',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await invitationService.declineInvitation(req.params.id, req.userId!);
      res.json({ success: true, data: { message: 'Invitation declined' } });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/invitations/search-users - Search users by nickname or email
router.get(
  '/search-users',
  authenticate,
  validateQuery(searchUsersQuerySchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const users = await invitationService.searchUsers(
        req.query.q as string,
        req.userId!
      );
      res.json({ success: true, data: users });
    } catch (error) {
      next(error);
    }
  }
);


export default router;
