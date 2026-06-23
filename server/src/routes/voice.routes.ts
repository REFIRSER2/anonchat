import { Router, Response, NextFunction } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { requireRole } from '../middleware/role.middleware';
import * as voiceService from '../services/voice.service';
import { getIO } from '../socket/index';

const router = Router();

// GET /api/rooms/:roomId/voice-channels - List voice channels
router.get(
  '/rooms/:roomId/voice-channels',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const channels = await voiceService.getVoiceChannels(req.params.roomId);
      res.json({ success: true, data: channels });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/rooms/:roomId/voice-channels - Create voice channel (all members)
router.post(
  '/rooms/:roomId/voice-channels',
  authenticate,
  requireRole('member'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { name, maxParticipants } = req.body;
      if (!name || typeof name !== 'string' || name.trim().length === 0) {
        return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Channel name is required' } });
      }
      const channel = await voiceService.createVoiceChannel(
        req.params.roomId,
        name.trim(),
        req.userId!,
        maxParticipants,
      );

      // Broadcast to all room members via socket
      try {
        getIO().of('/chat').to(req.params.roomId).emit('voice:channel-created', channel);
      } catch { /* socket not initialized during tests */ }

      res.status(201).json({ success: true, data: channel });
    } catch (error) {
      next(error);
    }
  },
);

// PUT /api/voice-channels/:channelId - Update voice channel
router.put(
  '/voice-channels/:channelId',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { name, maxParticipants } = req.body;
      const channel = await voiceService.updateVoiceChannel(
        req.params.channelId,
        req.userId!,
        { name: name?.trim(), maxParticipants },
      );
      res.json({ success: true, data: channel });
    } catch (error) {
      next(error);
    }
  },
);

// DELETE /api/voice-channels/:channelId - Delete voice channel
router.delete(
  '/voice-channels/:channelId',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      // Get channel info before deletion for roomId
      const channel = await voiceService.getVoiceChannel(req.params.channelId);
      await voiceService.deleteVoiceChannel(req.params.channelId, req.userId!);

      // Broadcast deletion to room members
      if (channel) {
        try {
          getIO().of('/chat').to(channel.roomId).emit('voice:channel-deleted', { channelId: req.params.channelId });
        } catch { /* socket not initialized during tests */ }
      }

      res.json({ success: true, data: { message: 'Voice channel deleted' } });
    } catch (error) {
      next(error);
    }
  },
);

// GET /api/voice/ice-servers - Get ICE server config for WebRTC
router.get(
  '/voice/ice-servers',
  authenticate,
  async (req: AuthRequest, res: Response) => {
    const iceServers: { urls: string | string[]; username?: string; credential?: string }[] = [];

    // TURN first (relay fallback — critical for symmetric NAT)
    if (process.env.TURN_URL) {
      let turnUrl = process.env.TURN_URL; // e.g. turn:localhost:3478

      // Dynamic TURN host: when TURN_URL uses localhost, replace with the hostname
      // the client used to reach this server. This ensures:
      //   - Local clients (localhost:3001) → turn:localhost:3478  (fast loopback)
      //   - Remote clients (YOUR_PUBLIC_IP:3001) → turn:YOUR_PUBLIC_IP:3478  (reachable)
      if (turnUrl.includes('localhost') || turnUrl.includes('127.0.0.1')) {
        const reqHost = req.hostname; // hostname client used to reach this server
        if (reqHost && reqHost !== 'localhost' && reqHost !== '127.0.0.1') {
          turnUrl = turnUrl.replace(/localhost|127\.0\.0\.1/, reqHost);
        }
      }

      iceServers.push({
        urls: [
          turnUrl,                                  // UDP (default)
          turnUrl + '?transport=tcp',               // TCP fallback
        ],
        username: process.env.TURN_USERNAME || '',
        credential: process.env.TURN_CREDENTIAL || '',
      });
    }

    // Public STUN servers
    iceServers.push(
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    );

    res.json({ success: true, data: { iceServers } });
  },
);

export default router;
