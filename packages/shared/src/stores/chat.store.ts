import { create } from 'zustand';
import type { Message, MessageType, MessageMetadata } from '../types/message';
import * as messageService from '../services/message.service';
import { getSocket, isSocketConnected } from '../services/socket.client';
import { apiClient } from '../services/api.client';
import { SOCKET_EVENTS, SERVER_EVENTS } from '../constants/socket-events';
import { useAuthStore } from './auth.store';
import { useRoomStore } from './room.store';

export interface TypingUser {
  userId: string;
  nickname: string;
}

/** Connection quality levels based on measured latency */
export type ConnectionQuality = 'good' | 'medium' | 'poor' | 'disconnected';

export interface ChatState {
  messagesByRoom: Record<string, Message[]>;
  typingByRoom: Record<string, TypingUser[]>;
  cursorByRoom: Record<string, string | null>;
  hasMoreByRoom: Record<string, boolean>;
  isLoading: boolean;
  isSending: boolean;
  error: string | null;

  /** Current connection latency in milliseconds */
  connectionLatency: number;
  /** Current connection quality indicator */
  connectionQuality: ConnectionQuality;

  fetchMessages: (
    roomId: string,
    params?: messageService.GetMessagesParams,
  ) => Promise<void>;
  fetchOlderMessages: (roomId: string) => Promise<void>;
  sendMessage: (
    roomId: string,
    type: MessageType,
    content: string,
    metadata?: MessageMetadata,
    replyToId?: string,
  ) => void;
  /** Retry sending a failed optimistic message */
  retryMessage: (roomId: string, tempId: string) => void;
  /** Remove a failed optimistic message from the list */
  removeFailedMessage: (roomId: string, tempId: string) => void;
  deleteMessage: (messageId: string, roomId: string) => Promise<void>;
  hideMessage: (messageId: string, roomId: string) => Promise<void>;
  recallMessage: (messageId: string, roomId: string) => Promise<void>;
  editMessage: (messageId: string, roomId: string, content: string) => Promise<void>;
  setTyping: (roomId: string, isTyping: boolean) => void;
  markAsRead: (roomId: string, messageId: string) => void;
  joinSocketRoom: (roomId: string) => void;
  leaveSocketRoom: (roomId: string) => void;
  onNewMessage: (message: Message) => void;
  onMessageDeleted: (messageId: string, roomId: string) => void;
  onMessageHidden: (messageId: string, roomId: string) => void;
  onMessageEdited: (messageId: string, roomId: string, content: string, editedAt: string) => void;
  onMessageRecalled: (messageId: string, roomId: string) => void;
  onTypingUpdate: (
    roomId: string,
    userId: string,
    nickname: string,
    isTyping: boolean,
  ) => void;
  onReadUpdate: (messageId: string, readCount: number) => void;
  onReadUpdateBatch: (updates: { messageId: string; readCount: number }[]) => void;
  clearRoom: (roomId: string) => void;
  clearError: () => void;
  /** Measure and update connection latency */
  measureLatency: () => void;
  /** Start periodic latency measurement */
  startLatencyMonitor: () => () => void;
}

// --- Typing indicator debounce state (module-level, outside store) ---
const _typingTimers: Record<string, ReturnType<typeof setTimeout>> = {};
const _typingState: Record<string, boolean> = {};

// --- Typing indicator DISPLAY debounce (prevents flicker on fast sends) ---
const _typingDisplayTimers: Record<string, ReturnType<typeof setTimeout>> = {};

/** Debounced typing indicator - only emits every 2 seconds per room */
function debouncedSetTyping(roomId: string, isTyping: boolean): void {
  const socket = getSocket();

  if (isTyping) {
    // If we already sent a typing=true recently, skip
    if (_typingState[roomId]) return;

    _typingState[roomId] = true;
    socket.emit(SOCKET_EVENTS.CHAT_TYPING, { roomId, isTyping: true });

    // Reset after 2 seconds so the next keystroke can send again
    if (_typingTimers[roomId]) clearTimeout(_typingTimers[roomId]);
    _typingTimers[roomId] = setTimeout(() => {
      _typingState[roomId] = false;
    }, 2000);
  } else {
    // Immediately send stop-typing and clear debounce
    if (_typingTimers[roomId]) clearTimeout(_typingTimers[roomId]);
    _typingState[roomId] = false;
    socket.emit(SOCKET_EVENTS.CHAT_TYPING, { roomId, isTyping: false });
  }
}

/** Generate a temporary ID for optimistic messages */
function generateTempId(): string {
  return `temp-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/** Compute connection quality from latency */
function latencyToQuality(latencyMs: number): ConnectionQuality {
  if (latencyMs < 0) return 'disconnected';
  if (latencyMs < 100) return 'good';
  if (latencyMs <= 300) return 'medium';
  return 'poor';
}

export const useChatStore = create<ChatState>((set, get) => ({
  messagesByRoom: {},
  typingByRoom: {},
  cursorByRoom: {},
  hasMoreByRoom: {},
  isLoading: false,
  isSending: false,
  error: null,
  connectionLatency: -1,
  connectionQuality: 'disconnected' as ConnectionQuality,

  fetchMessages: async (
    roomId: string,
    params?: messageService.GetMessagesParams,
  ) => {
    set({ isLoading: true, error: null });
    try {
      const result = await messageService.getMessages(roomId, params);
      // Server returns newest-first (desc); reverse to oldest-first for display
      const sorted = [...result.data].reverse();
      set((state) => ({
        messagesByRoom: {
          ...state.messagesByRoom,
          [roomId]: sorted,
        },
        cursorByRoom: {
          ...state.cursorByRoom,
          [roomId]: result.meta?.cursor ?? null,
        },
        hasMoreByRoom: {
          ...state.hasMoreByRoom,
          [roomId]: result.meta?.hasMore ?? false,
        },
        isLoading: false,
      }));
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to fetch messages';
      set({ isLoading: false, error: message });
    }
  },

  fetchOlderMessages: async (roomId: string) => {
    const { cursorByRoom, hasMoreByRoom, isLoading } = get();
    const cursor = cursorByRoom[roomId];
    const hasMore = hasMoreByRoom[roomId] ?? true;

    if (!hasMore || isLoading || !cursor) return;

    set({ isLoading: true });
    try {
      const result = await messageService.getMessages(roomId, {
        cursor,
        direction: 'before',
      });
      // Server returns newest-first (desc); reverse to oldest-first, then prepend
      const olderSorted = [...result.data].reverse();
      set((state) => {
        const existing = state.messagesByRoom[roomId] ?? [];
        return {
          messagesByRoom: {
            ...state.messagesByRoom,
            [roomId]: [...olderSorted, ...existing],
          },
          cursorByRoom: {
            ...state.cursorByRoom,
            [roomId]: result.meta?.cursor ?? null,
          },
          hasMoreByRoom: {
            ...state.hasMoreByRoom,
            [roomId]: result.meta?.hasMore ?? false,
          },
          isLoading: false,
        };
      });
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to fetch older messages';
      set({ isLoading: false, error: message });
    }
  },

  sendMessage: (
    roomId: string,
    type: MessageType,
    content: string,
    metadata?: MessageMetadata,
    replyToId?: string,
  ) => {
    const socket = getSocket();
    const tempId = generateTempId();

    // Get current user info from auth store and room membership for correct optimistic display
    const authState = useAuthStore.getState();
    const roomState = useRoomStore.getState();
    const currentUser = authState.user;
    const currentUserId = currentUser?.id ?? (socket as any).auth?.userId ?? '';

    // Find the current user's membership in this room to get their anonymous nickname
    const myMembership = roomState.members.find(
      (m) => m.userId === currentUserId && m.roomId === roomId,
    );

    // Use room membership nickname (anonymous identity), fall back to user's anon nickname, then account nickname
    const senderNickname = myMembership?.nickname
      ?? currentUser?.anonNickname
      ?? currentUser?.nickname
      ?? '';

    // Determine avatar and profile type based on membership profile type
    const profileType = myMembership?.profileType ?? 'anonymous';
    const senderAvatarUrl = profileType === 'main'
      ? (currentUser?.avatarUrl ?? null)
      : null;
    const senderAnonAvatarUrl = profileType === 'anonymous'
      ? (currentUser?.anonAvatarUrl ?? null)
      : null;

    // Optimistic update: add message to local state immediately with 'pending' status
    set((state) => {
      const existing = state.messagesByRoom[roomId] ?? [];
      const optimisticMessage: Message = {
        id: tempId,
        roomId,
        userId: currentUserId,
        senderNickname,
        senderAvatarUrl,
        senderAnonAvatarUrl,
        senderCountry: currentUser?.country ?? null,
        senderProfileType: profileType,
        type,
        content,
        metadata: metadata ?? null,
        replyToId: replyToId ?? null,
        replyTo: null,
        mentions: [],
        readCount: 0,
        createdAt: new Date(),
        editedAt: null,
        deletedAt: null,
        recalledAt: null,
        hiddenAt: null,
        hiddenBy: null,
        _status: 'pending',
        _tempId: tempId,
      };

      return {
        messagesByRoom: {
          ...state.messagesByRoom,
          [roomId]: [...existing, optimisticMessage],
        },
      };
    });

    // Helper to mark message as confirmed
    const confirmMessage = (ackId: string, ackCreatedAt?: string) => {
      set((state) => {
        const messages = state.messagesByRoom[roomId] ?? [];
        return {
          messagesByRoom: {
            ...state.messagesByRoom,
            [roomId]: messages.map((m) =>
              m.id === tempId
                ? {
                    ...m,
                    id: ackId,
                    createdAt: ackCreatedAt ? new Date(ackCreatedAt) : m.createdAt,
                    _status: undefined,
                    _tempId: tempId,
                  }
                : m,
            ),
          },
        };
      });
    };

    // Helper to mark message as failed
    const failMessage = () => {
      set((state) => {
        const messages = state.messagesByRoom[roomId] ?? [];
        return {
          messagesByRoom: {
            ...state.messagesByRoom,
            [roomId]: messages.map((m) =>
              m.id === tempId ? { ...m, _status: 'failed' as const } : m,
            ),
          },
        };
      });
    };

    const payload = {
      roomId,
      type,
      content,
      metadata,
      ...(replyToId && { replyToId }),
    };

    // Use socket when connected (fast, real-time), REST API as fallback
    if (isSocketConnected()) {
      // Timeout: mark as failed if no ack arrives within 15 seconds
      const ackTimeout = setTimeout(() => {
        const messages = get().messagesByRoom[roomId] ?? [];
        const msg = messages.find((m) => m.id === tempId);
        if (msg && msg._status === 'pending') failMessage();
      }, 15000);

      socket.emit(
        SOCKET_EVENTS.CHAT_MESSAGE,
        payload,
        (ack: { id?: string; createdAt?: string; error?: string }) => {
          clearTimeout(ackTimeout);
          if (ack?.error) {
            failMessage();
          } else if (ack?.id) {
            confirmMessage(ack.id, ack.createdAt);
          }
        },
      );
    } else {
      // REST API fallback when socket is not connected
      apiClient
        .post(`/api/rooms/${roomId}/messages`, payload)
        .then((res) => {
          const data = res.data?.data;
          if (data?.id) {
            confirmMessage(data.id, data.createdAt);
          }
        })
        .catch(() => {
          failMessage();
        });
    }
  },

  retryMessage: (roomId: string, tempId: string) => {
    const state = get();
    const messages = state.messagesByRoom[roomId] ?? [];
    const failedMsg = messages.find((m) => m.id === tempId && m._status === 'failed');

    if (!failedMsg) return;

    // Remove failed message and re-send
    set((s) => ({
      messagesByRoom: {
        ...s.messagesByRoom,
        [roomId]: s.messagesByRoom[roomId]?.filter((m) => m.id !== tempId) ?? [],
      },
    }));

    get().sendMessage(
      roomId,
      failedMsg.type,
      failedMsg.content,
      failedMsg.metadata ?? undefined,
      failedMsg.replyToId ?? undefined,
    );
  },

  removeFailedMessage: (roomId: string, tempId: string) => {
    set((state) => {
      const messages = state.messagesByRoom[roomId] ?? [];
      return {
        messagesByRoom: {
          ...state.messagesByRoom,
          [roomId]: messages.filter((m) => m.id !== tempId),
        },
      };
    });
  },

  deleteMessage: async (messageId: string, roomId: string) => {
    try {
      await messageService.deleteMessage(messageId);
      set((state) => {
        const messages = state.messagesByRoom[roomId] ?? [];
        return {
          messagesByRoom: {
            ...state.messagesByRoom,
            [roomId]: messages.map((m) =>
              m.id === messageId
                ? { ...m, deletedAt: new Date(), content: '' }
                : m,
            ),
          },
        };
      });
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to delete message';
      set({ error: message });
      throw err;
    }
  },

  hideMessage: async (messageId: string, roomId: string) => {
    try {
      await messageService.hideMessage(messageId);
      set((state) => {
        const messages = state.messagesByRoom[roomId] ?? [];
        return {
          messagesByRoom: {
            ...state.messagesByRoom,
            [roomId]: messages.map((m) =>
              m.id === messageId
                ? { ...m, hiddenAt: new Date() }
                : m,
            ),
          },
        };
      });
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to hide message';
      set({ error: message });
      throw err;
    }
  },

  recallMessage: async (messageId: string, roomId: string) => {
    try {
      await messageService.recallMessage(messageId);
      set((state) => {
        const messages = state.messagesByRoom[roomId] ?? [];
        return {
          messagesByRoom: {
            ...state.messagesByRoom,
            [roomId]: messages.map((m) =>
              m.id === messageId
                ? { ...m, recalledAt: new Date(), content: '' }
                : m,
            ),
          },
        };
      });
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? '메시지 회수에 실패했습니다';
      set({ error: message });
      throw err;
    }
  },

  editMessage: async (messageId: string, roomId: string, content: string) => {
    try {
      const result = await messageService.editMessage(messageId, content);
      // Optimistically update local state immediately (socket event may also arrive)
      const editedAt = result.data?.editedAt ?? new Date().toISOString();
      set((state) => {
        const messages = state.messagesByRoom[roomId] ?? [];
        return {
          messagesByRoom: {
            ...state.messagesByRoom,
            [roomId]: messages.map((m) =>
              m.id === messageId
                ? { ...m, content, editedAt: new Date(editedAt) }
                : m,
            ),
          },
        };
      });
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to edit message';
      set({ error: message });
      throw err;
    }
  },

  setTyping: (roomId: string, isTyping: boolean) => {
    debouncedSetTyping(roomId, isTyping);
  },

  markAsRead: (roomId: string, messageId: string) => {
    const socket = getSocket();
    socket.emit(SOCKET_EVENTS.CHAT_READ, { roomId, messageId });
  },

  joinSocketRoom: (roomId: string) => {
    const socket = getSocket();
    socket.emit(SOCKET_EVENTS.ROOM_JOIN, { roomId });
  },

  leaveSocketRoom: (roomId: string) => {
    const socket = getSocket();
    socket.emit(SOCKET_EVENTS.ROOM_LEAVE, { roomId });
  },

  onNewMessage: (message: Message) => {
    set((state) => {
      const existing = state.messagesByRoom[message.roomId] ?? [];

      // Check if this message already exists by ID (either confirmed or upgraded from optimistic)
      const existingIndex = existing.findIndex((m) => m.id === message.id);
      if (existingIndex !== -1) {
        // Message already exists (likely upgraded from optimistic via ack).
        // Update it with the full server data (preserves position, avoids flicker).
        const updated = [...existing];
        updated[existingIndex] = { ...message, _status: undefined, _tempId: undefined };
        return {
          messagesByRoom: {
            ...state.messagesByRoom,
            [message.roomId]: updated,
          },
        };
      }

      // Safety check: if broadcast arrives before ack, the optimistic message still has tempId.
      // Look for a pending optimistic message from the same user that hasn't been confirmed yet.
      const currentUserId = useAuthStore.getState().user?.id;
      if (message.userId === currentUserId) {
        const pendingIndex = existing.findIndex(
          (m) => m._status === 'pending' && m.userId === currentUserId && m.type === message.type,
        );
        if (pendingIndex !== -1) {
          // Replace the pending optimistic message with the real server message
          const updated = [...existing];
          updated[pendingIndex] = { ...message, _status: undefined, _tempId: undefined };
          return {
            messagesByRoom: {
              ...state.messagesByRoom,
              [message.roomId]: updated,
            },
          };
        }
      }

      // New message from another user or broadcast - append
      return {
        messagesByRoom: {
          ...state.messagesByRoom,
          [message.roomId]: [...existing, message],
        },
      };
    });
  },

  onMessageDeleted: (messageId: string, roomId: string) => {
    set((state) => {
      const messages = state.messagesByRoom[roomId] ?? [];
      return {
        messagesByRoom: {
          ...state.messagesByRoom,
          [roomId]: messages.map((m) =>
            m.id === messageId
              ? { ...m, deletedAt: new Date(), content: '' }
              : m,
          ),
        },
      };
    });
  },

  onMessageHidden: (messageId: string, roomId: string) => {
    set((state) => {
      const messages = state.messagesByRoom[roomId] ?? [];
      return {
        messagesByRoom: {
          ...state.messagesByRoom,
          [roomId]: messages.map((m) =>
            m.id === messageId
              ? { ...m, hiddenAt: new Date() }
              : m,
          ),
        },
      };
    });
  },

  onMessageEdited: (messageId: string, roomId: string, content: string, editedAt: string) => {
    set((state) => {
      const messages = state.messagesByRoom[roomId] ?? [];
      return {
        messagesByRoom: {
          ...state.messagesByRoom,
          [roomId]: messages.map((m) =>
            m.id === messageId
              ? { ...m, content, editedAt: new Date(editedAt) }
              : m,
          ),
        },
      };
    });
  },

  onMessageRecalled: (messageId: string, roomId: string) => {
    set((state) => {
      const messages = state.messagesByRoom[roomId] ?? [];
      return {
        messagesByRoom: {
          ...state.messagesByRoom,
          [roomId]: messages.map((m) =>
            m.id === messageId
              ? { ...m, recalledAt: new Date(), content: '' }
              : m,
          ),
        },
      };
    });
  },

  onTypingUpdate: (
    roomId: string,
    userId: string,
    nickname: string,
    isTyping: boolean,
  ) => {
    const timerKey = `${roomId}:${userId}`;

    if (isTyping) {
      // Cancel any pending removal for this user
      if (_typingDisplayTimers[timerKey]) {
        clearTimeout(_typingDisplayTimers[timerKey]);
        delete _typingDisplayTimers[timerKey];
      }
      set((state) => {
        const current = state.typingByRoom[roomId] ?? [];
        const alreadyTyping = current.some((t) => t.userId === userId);
        if (alreadyTyping) return state;
        return {
          typingByRoom: {
            ...state.typingByRoom,
            [roomId]: [...current, { userId, nickname }],
          },
        };
      });
    } else {
      // Debounce removal by 1.5s to prevent flicker from rapid send/type cycles
      if (_typingDisplayTimers[timerKey]) {
        clearTimeout(_typingDisplayTimers[timerKey]);
      }
      _typingDisplayTimers[timerKey] = setTimeout(() => {
        delete _typingDisplayTimers[timerKey];
        set((state) => {
          const current = state.typingByRoom[roomId] ?? [];
          const updated = current.filter((t) => t.userId !== userId);
          return {
            typingByRoom: {
              ...state.typingByRoom,
              [roomId]: updated,
            },
          };
        });
      }, 1500);
    }
  },

  onReadUpdate: (messageId: string, readCount: number) => {
    set((state) => {
      const updatedByRoom: Record<string, Message[]> = {};
      for (const [roomId, messages] of Object.entries(state.messagesByRoom)) {
        const idx = messages.findIndex((m) => m.id === messageId);
        if (idx !== -1) {
          // Equality guard: skip if readCount hasn't actually changed
          if (messages[idx].readCount === readCount) return state;
          updatedByRoom[roomId] = messages.map((m) =>
            m.id === messageId ? { ...m, readCount } : m,
          );
          break;
        }
      }

      if (Object.keys(updatedByRoom).length === 0) return state;

      return {
        messagesByRoom: {
          ...state.messagesByRoom,
          ...updatedByRoom,
        },
      };
    });
  },

  onReadUpdateBatch: (updates: { messageId: string; readCount: number }[]) => {
    if (updates.length === 0) return;
    set((state) => {
      const updateMap = new Map(updates.map((u) => [u.messageId, u.readCount]));
      const updatedByRoom: Record<string, Message[]> = {};

      for (const [roomId, messages] of Object.entries(state.messagesByRoom)) {
        let changed = false;
        const newMessages = messages.map((m) => {
          const newCount = updateMap.get(m.id);
          if (newCount !== undefined && newCount !== m.readCount) {
            changed = true;
            return { ...m, readCount: newCount };
          }
          return m;
        });
        if (changed) {
          updatedByRoom[roomId] = newMessages;
        }
      }

      if (Object.keys(updatedByRoom).length === 0) return state;

      return {
        messagesByRoom: {
          ...state.messagesByRoom,
          ...updatedByRoom,
        },
      };
    });
  },

  clearRoom: (roomId: string) => {
    set((state) => {
      const { [roomId]: _msgs, ...restMessages } = state.messagesByRoom;
      const { [roomId]: _typ, ...restTyping } = state.typingByRoom;
      const { [roomId]: _cur, ...restCursors } = state.cursorByRoom;
      const { [roomId]: _has, ...restHasMore } = state.hasMoreByRoom;

      return {
        messagesByRoom: restMessages,
        typingByRoom: restTyping,
        cursorByRoom: restCursors,
        hasMoreByRoom: restHasMore,
      };
    });
  },

  clearError: () => {
    set({ error: null });
  },

  measureLatency: () => {
    try {
      const socket = getSocket();
      if (!socket.connected) {
        set({ connectionLatency: -1, connectionQuality: 'disconnected' });
        return;
      }

      const start = Date.now();
      socket.emit('ping', () => {
        const latency = Date.now() - start;
        set({
          connectionLatency: latency,
          connectionQuality: latencyToQuality(latency),
        });
      });
    } catch {
      set({ connectionLatency: -1, connectionQuality: 'disconnected' });
    }
  },

  startLatencyMonitor: () => {
    // Measure immediately
    get().measureLatency();

    // Then measure every 30 seconds
    const interval = setInterval(() => {
      get().measureLatency();
    }, 30000);

    // Return cleanup function
    return () => clearInterval(interval);
  },
}));
