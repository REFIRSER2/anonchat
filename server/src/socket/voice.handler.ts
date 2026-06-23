import { Namespace, Socket } from 'socket.io';
import * as voiceService from '../services/voice.service';

// --- Collab state caching ---
interface CollabStroke {
  points: { x: number; y: number }[];
  color: string;
  width: number;
  tool: string;
  penType?: string;
  opacity?: number;
  userId: string;
  timestamp: number;
}

interface CollabChannelState {
  strokes: CollabStroke[];
  document: { content: string; lastAuthorId: string; updatedAt: number };
}

const collabCache = new Map<string, CollabChannelState>();

function getOrCreateChannelState(channelId: string): CollabChannelState {
  if (!collabCache.has(channelId)) {
    collabCache.set(channelId, {
      strokes: [],
      document: { content: '', lastAuthorId: '', updatedAt: 0 },
    });
  }
  return collabCache.get(channelId)!;
}

const MAX_STROKES_PER_CHANNEL = 5000;

interface VoiceJoinPayload {
  channelId: string;
  nickname: string;
}

interface VoiceLeavePayload {
  channelId: string;
}

interface VoiceMutePayload {
  channelId: string;
  isMuted: boolean;
}

interface VoiceDeafenPayload {
  channelId: string;
  isDeafened: boolean;
}

interface VoiceSignalPayload {
  targetUserId: string;
  channelId: string;
  type: 'offer' | 'answer' | 'ice-candidate';
  data: unknown;
}

export function registerVoiceHandlers(namespace: Namespace, socket: Socket) {
  const userId = socket.data.userId;

  // --- voice:join - Join a voice channel ---
  socket.on('voice:join', async (payload: VoiceJoinPayload, callback?: Function) => {
    try {
      const { channelId, nickname } = payload;
      console.log(`[Voice] voice:join from ${userId}:`, { channelId, nickname, hasCallback: typeof callback === 'function' });

      if (!channelId || !nickname) {
        console.warn(`[Voice] voice:join rejected: missing channelId or nickname`);
        if (typeof callback === 'function') callback({ success: false, error: 'Missing channelId or nickname' });
        return;
      }

      const participant = await voiceService.joinVoiceChannel(channelId, userId, nickname);
      console.log(`[Voice] User ${userId} joined channel ${channelId}, participant id: ${participant.id}`);

      const channel = await voiceService.getVoiceChannel(channelId);
      if (!channel) {
        console.error(`[Voice] Channel ${channelId} not found after join (race condition?)`);
        if (typeof callback === 'function') callback({ success: false, error: 'Channel not found' });
        return;
      }

      // Join a socket room for this voice channel
      socket.join(`voice:${channelId}`);

      // Find the joiner's avatar from the enriched channel data
      const joinedP = channel.participants.find((p) => p.userId === userId);
      const participantData = {
        id: participant.id,
        userId,
        nickname,
        avatarUrl: (joinedP as any)?.avatarUrl ?? null,
        isMuted: participant.isMuted,
        isDeafened: participant.isDeafened,
        joinedAt: participant.joinedAt,
      };

      // Broadcast to other room members (exclude sender to prevent self-offer)
      socket.to(channel.roomId).emit('voice:user-joined', {
        channelId,
        participant: participantData,
      });

      // Return existing participants to joiner via ack callback (already enriched with avatars)
      const existingParticipants = channel.participants
        .filter((p) => p.userId !== userId)
        .map((p) => ({
          id: p.id,
          userId: p.userId,
          nickname: p.nickname,
          avatarUrl: (p as any).avatarUrl ?? null,
          isMuted: p.isMuted,
          isDeafened: p.isDeafened,
          joinedAt: p.joinedAt,
        }));

      // Include joiner's own participant data for local state update
      const selfParticipant = {
        id: participant.id,
        userId,
        nickname,
        avatarUrl: (joinedP as any)?.avatarUrl ?? null,
        isMuted: participant.isMuted,
        isDeafened: participant.isDeafened,
        joinedAt: participant.joinedAt,
      };

      if (typeof callback === 'function') {
        console.log(`[Voice] Sending join ack to ${userId}: success, ${existingParticipants.length} existing participant(s)`);
        callback({ success: true, participants: existingParticipants, self: selfParticipant });
      } else {
        console.warn(`[Voice] No callback for voice:join from ${userId} (client may not receive ack)`);
      }
    } catch (error: any) {
      console.error(`[Voice] voice:join error for ${userId}:`, error.message || error);
      if (typeof callback === 'function') {
        callback({ success: false, error: error.message || 'Failed to join voice channel' });
      } else {
        socket.emit('error', {
          code: error.code || 'VOICE_JOIN_ERROR',
          message: error.message || 'Failed to join voice channel',
        });
      }
    }
  });

  // --- voice:leave - Leave a voice channel ---
  socket.on('voice:leave', async (payload: VoiceLeavePayload) => {
    try {
      const { channelId } = payload;
      if (!channelId) return;

      console.log(`[Voice] voice:leave from ${userId}: channel ${channelId}`);

      const channel = await voiceService.getVoiceChannel(channelId);
      await voiceService.leaveVoiceChannel(channelId, userId);

      socket.leave(`voice:${channelId}`);

      if (channel) {
        namespace.to(channel.roomId).emit('voice:user-left', {
          channelId,
          userId,
        });

        // Auto-delete channel if empty
        const deleted = await voiceService.deleteEmptyChannel(channelId);
        if (deleted) {
          console.log(`[Voice] Channel ${channelId} auto-deleted (empty after leave)`);
          namespace.to(channel.roomId).emit('voice:channel-deleted', { channelId });
          collabCache.delete(channelId);
        }
      }
    } catch (error) {
      console.error('voice:leave error:', error);
    }
  });

  // --- voice:mute - Toggle mute ---
  socket.on('voice:mute', async (payload: VoiceMutePayload) => {
    try {
      const { channelId, isMuted } = payload;
      if (!channelId || typeof isMuted !== 'boolean') return;

      await voiceService.updateParticipantState(channelId, userId, { isMuted });

      const channel = await voiceService.getVoiceChannel(channelId);
      if (channel) {
        namespace.to(channel.roomId).emit('voice:state-updated', {
          channelId,
          userId,
          isMuted,
        });
      }
    } catch (error) {
      console.error('voice:mute error:', error);
    }
  });

  // --- voice:deafen - Toggle deafen ---
  socket.on('voice:deafen', async (payload: VoiceDeafenPayload) => {
    try {
      const { channelId, isDeafened } = payload;
      if (!channelId || typeof isDeafened !== 'boolean') return;

      await voiceService.updateParticipantState(channelId, userId, { isDeafened });

      const channel = await voiceService.getVoiceChannel(channelId);
      if (channel) {
        namespace.to(channel.roomId).emit('voice:state-updated', {
          channelId,
          userId,
          isDeafened,
        });
      }
    } catch (error) {
      console.error('voice:deafen error:', error);
    }
  });

  // --- voice:signal - WebRTC signaling (offer/answer/ice-candidate) ---
  socket.on('voice:signal', (payload: VoiceSignalPayload) => {
    try {
      const { targetUserId, channelId, type, data } = payload;
      if (!targetUserId || !channelId || !type || !data) return;

      // Send signaling data directly to target user's personal room
      namespace.to(`user:${targetUserId}`).emit('voice:signal', {
        fromUserId: userId,
        channelId,
        type,
        data,
      });
    } catch (error) {
      console.error('voice:signal error:', error);
    }
  });

  // --- voice:camera-toggle - Broadcast camera state change ---
  socket.on('voice:camera-toggle', async (payload: { channelId: string; isCameraOn: boolean }) => {
    try {
      const { channelId, isCameraOn } = payload;
      if (!channelId || typeof isCameraOn !== 'boolean') return;

      const channel = await voiceService.getVoiceChannel(channelId);
      if (channel) {
        namespace.to(channel.roomId).emit('voice:camera-toggled', {
          channelId,
          userId,
          isCameraOn,
        });
      }
    } catch (error) {
      console.error('voice:camera-toggle error:', error);
    }
  });

  // --- voice:screen-toggle - Broadcast screen share state change ---
  socket.on('voice:screen-toggle', async (payload: { channelId: string; isScreenSharing: boolean }) => {
    try {
      const { channelId, isScreenSharing } = payload;
      if (!channelId || typeof isScreenSharing !== 'boolean') return;

      console.log(`[Voice] voice:screen-toggle from ${userId}:`, { channelId, isScreenSharing });

      const channel = await voiceService.getVoiceChannel(channelId);
      if (channel) {
        console.log(`[Voice] Broadcasting voice:screen-toggled to room ${channel.roomId}`);
        namespace.to(channel.roomId).emit('voice:screen-toggled', {
          channelId,
          userId,
          isScreenSharing,
        });
      } else {
        console.warn(`[Voice] Channel ${channelId} not found for screen-toggle`);
      }
    } catch (error) {
      console.error('voice:screen-toggle error:', error);
    }
  });

  // --- voice:chat-message - In-channel text chat ---
  socket.on('voice:chat-message', (payload: { channelId: string; content: string; nickname: string }) => {
    try {
      const { channelId, content, nickname: senderNickname } = payload;
      if (!channelId || !content || !senderNickname) return;

      const message = {
        id: `vcm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        userId,
        nickname: senderNickname,
        content: content.slice(0, 500),
        timestamp: Date.now(),
      };

      namespace.to(`voice:${channelId}`).emit('voice:chat-message', {
        channelId,
        message,
      });
    } catch (error) {
      console.error('voice:chat-message error:', error);
    }
  });

  // --- collab:whiteboard - Broadcast drawing strokes to channel ---
  socket.on('collab:whiteboard', (payload: { channelId: string; action: string; data: unknown }) => {
    try {
      const { channelId, action, data } = payload;
      if (!channelId || !action) return;
      socket.to(`voice:${channelId}`).emit('collab:whiteboard', {
        fromUserId: userId,
        channelId,
        action,
        data,
      });

      // Cache whiteboard state
      const state = getOrCreateChannelState(channelId);
      if (action === 'reset') {
        state.strokes = [];
      } else if (action === 'draw' && data) {
        const stroke = data as CollabStroke;
        state.strokes.push({ ...stroke, userId, timestamp: Date.now() });
        if (state.strokes.length > MAX_STROKES_PER_CHANNEL) {
          state.strokes.shift();
        }
      }
    } catch (error) {
      console.error('collab:whiteboard error:', error);
    }
  });

  // --- collab:whiteboard-progress - Broadcast in-progress drawing strokes (NO caching) ---
  socket.on('collab:whiteboard-progress', (data: { channelId: string; action: string; strokeId: string; [key: string]: unknown }) => {
    try {
      const { channelId } = data;
      if (!channelId) return;
      socket.to(`voice:${channelId}`).emit('collab:whiteboard-progress', {
        fromUserId: userId,
        ...data,
      });
    } catch (error) {
      console.error('collab:whiteboard-progress error:', error);
    }
  });

  // --- collab:observe - Join voice channel room for overlay windows (no participant management) ---
  socket.on('collab:observe', (payload: { channelId: string }) => {
    try {
      const { channelId } = payload;
      if (!channelId) return;
      socket.join(`voice:${channelId}`);
    } catch (error) {
      console.error('collab:observe error:', error);
    }
  });

  // --- collab:document - Broadcast document edits to channel ---
  socket.on('collab:document', (payload: { channelId: string; action: string; data: unknown }) => {
    try {
      const { channelId, action, data } = payload;
      if (!channelId || !action) return;
      socket.to(`voice:${channelId}`).emit('collab:document', {
        fromUserId: userId,
        channelId,
        action,
        data,
      });

      // Cache document state
      if (action === 'edit' && data) {
        const state = getOrCreateChannelState(channelId);
        const docData = data as { content?: string };
        if (docData.content !== undefined) {
          state.document = {
            content: docData.content,
            lastAuthorId: userId,
            updatedAt: Date.now(),
          };
        }
      }
    } catch (error) {
      console.error('collab:document error:', error);
    }
  });

  // --- collab:sync-request - Send cached collab state to requester ---
  socket.on('collab:sync-request', ({ channelId }: { channelId: string }) => {
    const state = collabCache.get(channelId);
    socket.emit('collab:sync-response', {
      channelId,
      strokes: state?.strokes ?? [],
      document: state?.document ?? { content: '', lastAuthorId: '', updatedAt: 0 },
    });
  });
}

/** Cleanup all voice channel participations on disconnect.
 *  Uses a grace period to allow reconnection (prevents race condition where
 *  a reconnecting user's voice:join is immediately undone by the old socket's cleanup). */
export async function cleanupVoiceOnDisconnect(namespace: Namespace, userId: string) {
  try {
    // Check if user has any voice participations before waiting
    const participations = await voiceService.getUserVoiceParticipations(userId);
    if (participations.length === 0) return; // Nothing to clean up

    console.log(`[Voice] Disconnect cleanup for ${userId}: ${participations.length} channel(s), waiting grace period...`);

    // Grace period: wait 5 seconds to allow socket reconnection
    await new Promise((r) => setTimeout(r, 5000));

    // Check if user has reconnected (has active sockets in the namespace)
    const sockets = await namespace.in(`user:${userId}`).fetchSockets();
    if (sockets.length > 0) {
      console.log(`[Voice] User ${userId} reconnected (${sockets.length} socket(s)), skipping voice cleanup`);
      return;
    }

    console.log(`[Voice] User ${userId} did not reconnect, proceeding with voice cleanup`);

    const deleted = await voiceService.removeFromAllChannels(userId);
    for (const d of deleted) {
      namespace.to(d.channel.roomId).emit('voice:user-left', {
        channelId: d.channelId,
        userId,
      });

      // Auto-delete channel if empty after disconnect
      const wasDeleted = await voiceService.deleteEmptyChannel(d.channelId);
      if (wasDeleted) {
        namespace.to(d.channel.roomId).emit('voice:channel-deleted', { channelId: d.channelId });
        collabCache.delete(d.channelId);
      }
    }
  } catch (error) {
    console.error(`Failed to cleanup voice for ${userId}:`, error);
  }
}
