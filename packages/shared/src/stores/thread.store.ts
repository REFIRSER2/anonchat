import { create } from 'zustand';
import type { Thread, ThreadMessage } from '../types/thread';
import * as threadService from '../services/thread.service';

export interface ThreadState {
  threads: Thread[];
  currentThread: Thread | null;
  threadMessages: ThreadMessage[];
  isLoading: boolean;
  isSending: boolean;
  cursor: string | null;
  hasMore: boolean;
  error: string | null;

  fetchThreads: (roomId: string) => Promise<void>;
  fetchThread: (threadId: string) => Promise<void>;
  createThread: (roomId: string, parentMessageId: string, title: string) => Promise<Thread>;
  fetchThreadMessages: (threadId: string) => Promise<void>;
  fetchOlderThreadMessages: (threadId: string) => Promise<void>;
  updateThread: (threadId: string, data: { title?: string; isArchived?: boolean }) => Promise<void>;
  setCurrentThread: (thread: Thread | null) => void;
  onThreadMessageNew: (message: ThreadMessage) => void;
  onThreadCreated: (thread: Thread) => void;
  clearThread: () => void;
  clearError: () => void;
}

export const useThreadStore = create<ThreadState>((set, get) => ({
  threads: [],
  currentThread: null,
  threadMessages: [],
  isLoading: false,
  isSending: false,
  cursor: null,
  hasMore: true,
  error: null,

  fetchThreads: async (roomId: string) => {
    set({ isLoading: true, error: null });
    try {
      const result = await threadService.getThreads(roomId);
      set({
        threads: result.data,
        isLoading: false,
      });
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to fetch threads';
      set({ isLoading: false, error: message });
    }
  },

  fetchThread: async (threadId: string) => {
    set({ isLoading: true, error: null });
    try {
      const result = await threadService.getThread(threadId);
      set({ currentThread: result.data, isLoading: false });
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to fetch thread';
      set({ isLoading: false, error: message });
    }
  },

  createThread: async (roomId: string, parentMessageId: string, title: string) => {
    set({ isLoading: true, error: null });
    try {
      const result = await threadService.createThread(roomId, parentMessageId, title);
      set((state) => ({
        threads: [result.data, ...state.threads],
        isLoading: false,
      }));
      return result.data;
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to create thread';
      set({ isLoading: false, error: message });
      throw err;
    }
  },

  fetchThreadMessages: async (threadId: string) => {
    set({ isLoading: true, error: null });
    try {
      const result = await threadService.getThreadMessages(threadId);
      set({
        threadMessages: result.data,
        cursor: result.meta?.cursor ?? null,
        hasMore: result.meta?.hasMore ?? false,
        isLoading: false,
      });
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to fetch thread messages';
      set({ isLoading: false, error: message });
    }
  },

  fetchOlderThreadMessages: async (threadId: string) => {
    const { cursor, hasMore, isLoading } = get();
    if (!hasMore || isLoading || !cursor) return;

    set({ isLoading: true });
    try {
      const result = await threadService.getThreadMessages(threadId, { cursor });
      set((state) => ({
        threadMessages: [...result.data, ...state.threadMessages],
        cursor: result.meta?.cursor ?? null,
        hasMore: result.meta?.hasMore ?? false,
        isLoading: false,
      }));
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to fetch older thread messages';
      set({ isLoading: false, error: message });
    }
  },

  updateThread: async (threadId: string, data: { title?: string; isArchived?: boolean }) => {
    try {
      const result = await threadService.updateThread(threadId, data);
      set((state) => ({
        threads: state.threads.map((t) => (t.id === threadId ? result.data : t)),
        currentThread:
          state.currentThread?.id === threadId ? result.data : state.currentThread,
      }));
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to update thread';
      set({ error: message });
      throw err;
    }
  },

  setCurrentThread: (thread: Thread | null) => {
    set({ currentThread: thread });
  },

  onThreadMessageNew: (message: ThreadMessage) => {
    set((state) => {
      const alreadyExists = state.threadMessages.some((m) => m.id === message.id);
      if (alreadyExists) return state;

      return {
        threadMessages: [...state.threadMessages, message],
      };
    });
  },

  onThreadCreated: (thread: Thread) => {
    set((state) => {
      const alreadyExists = state.threads.some((t) => t.id === thread.id);
      if (alreadyExists) return state;

      return {
        threads: [thread, ...state.threads],
      };
    });
  },

  clearThread: () => {
    set({
      currentThread: null,
      threadMessages: [],
      cursor: null,
      hasMore: true,
    });
  },

  clearError: () => {
    set({ error: null });
  },
}));
