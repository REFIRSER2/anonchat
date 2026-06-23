import { create } from 'zustand';
import type { EmojiPack, Emoji, RoomEmojiPack } from '../types/emoji';
import * as emojiService from '../services/emoji.service';

export interface EmojiPackWithEmojis extends EmojiPack {
  emojis: Emoji[];
}

export interface EmojiState {
  /** All available packs from the marketplace */
  marketPacks: EmojiPack[];
  marketCursor: string | null;
  marketHasMore: boolean;

  /** Packs assigned to rooms: roomId -> RoomEmojiPack[] */
  roomEmojiPacks: Record<string, RoomEmojiPack[]>;

  /** Downloaded/cached full pack data: packId -> EmojiPackWithEmojis */
  downloadedPacks: Record<string, EmojiPackWithEmojis>;

  /** User's personal emoji packs (with emojis included) */
  myEmojiPacks: EmojiPackWithEmojis[];
  /** Set of pack IDs the user has added to their collection */
  myEmojiPackIds: Set<string>;

  isLoading: boolean;
  error: string | null;

  fetchMarketPacks: (params?: emojiService.GetEmojiPacksParams) => Promise<void>;
  fetchMoreMarketPacks: () => Promise<void>;
  fetchEmojiPack: (packId: string) => Promise<EmojiPackWithEmojis>;
  createEmojiPack: (params: emojiService.CreateEmojiPackParams) => Promise<EmojiPack>;
  deleteEmojiPack: (packId: string) => Promise<void>;
  fetchRoomEmojiPacks: (roomId: string) => Promise<void>;
  addRoomEmojiPack: (roomId: string, packId: string) => Promise<void>;
  removeRoomEmojiPack: (roomId: string, packId: string) => Promise<void>;
  downloadPackForRoom: (roomId: string) => Promise<void>;
  onRoomEmojiAdded: (roomId: string, pack: RoomEmojiPack) => void;
  onRoomEmojiRemoved: (roomId: string, packId: string) => void;

  /** Personal emoji pack management */
  fetchMyEmojiPacks: () => Promise<void>;
  addToMyCollection: (packId: string) => Promise<void>;
  removeFromMyCollection: (packId: string) => Promise<void>;

  clearError: () => void;
}

export const useEmojiStore = create<EmojiState>((set, get) => ({
  marketPacks: [],
  marketCursor: null,
  marketHasMore: true,
  roomEmojiPacks: {},
  downloadedPacks: {},
  myEmojiPacks: [],
  myEmojiPackIds: new Set<string>(),
  isLoading: false,
  error: null,

  fetchMarketPacks: async (params?: emojiService.GetEmojiPacksParams) => {
    set({ isLoading: true, error: null });
    try {
      const result = await emojiService.getEmojiPacks(params);
      set({
        marketPacks: result.data,
        marketCursor: result.meta?.cursor ?? null,
        marketHasMore: result.meta?.hasMore ?? false,
        isLoading: false,
      });
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to fetch emoji packs';
      set({ isLoading: false, error: message });
    }
  },

  fetchMoreMarketPacks: async () => {
    const { marketCursor, marketHasMore, isLoading } = get();
    if (!marketHasMore || isLoading || !marketCursor) return;

    set({ isLoading: true });
    try {
      const result = await emojiService.getEmojiPacks({
        cursor: marketCursor,
      });
      set((state) => ({
        marketPacks: [...state.marketPacks, ...result.data],
        marketCursor: result.meta?.cursor ?? null,
        marketHasMore: result.meta?.hasMore ?? false,
        isLoading: false,
      }));
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to fetch more packs';
      set({ isLoading: false, error: message });
    }
  },

  fetchEmojiPack: async (packId: string) => {
    const cached = get().downloadedPacks[packId];
    if (cached) return cached;

    set({ isLoading: true, error: null });
    try {
      const result = await emojiService.getEmojiPack(packId);
      const packWithEmojis = result.data;
      set((state) => ({
        downloadedPacks: {
          ...state.downloadedPacks,
          [packId]: packWithEmojis,
        },
        isLoading: false,
      }));
      return packWithEmojis;
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to fetch emoji pack';
      set({ isLoading: false, error: message });
      throw err;
    }
  },

  createEmojiPack: async (params: emojiService.CreateEmojiPackParams) => {
    set({ isLoading: true, error: null });
    try {
      const result = await emojiService.createEmojiPack(params);
      set((state) => ({
        marketPacks: [result.data, ...state.marketPacks],
        isLoading: false,
      }));
      return result.data;
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to create emoji pack';
      set({ isLoading: false, error: message });
      throw err;
    }
  },

  deleteEmojiPack: async (packId: string) => {
    try {
      await emojiService.deleteEmojiPack(packId);
      set((state) => {
        const { [packId]: _removed, ...restDownloaded } = state.downloadedPacks;
        return {
          marketPacks: state.marketPacks.filter((p) => p.id !== packId),
          downloadedPacks: restDownloaded,
        };
      });
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to delete emoji pack';
      set({ error: message });
      throw err;
    }
  },

  fetchRoomEmojiPacks: async (roomId: string) => {
    set({ isLoading: true, error: null });
    try {
      const result = await emojiService.getRoomEmojiPacks(roomId);
      set((state) => ({
        roomEmojiPacks: {
          ...state.roomEmojiPacks,
          [roomId]: result.data,
        },
        isLoading: false,
      }));
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ??
        'Failed to fetch room emoji packs';
      set({ isLoading: false, error: message });
    }
  },

  addRoomEmojiPack: async (roomId: string, packId: string) => {
    try {
      const result = await emojiService.addRoomEmojiPack(roomId, packId);
      set((state) => {
        const existing = state.roomEmojiPacks[roomId] ?? [];
        return {
          roomEmojiPacks: {
            ...state.roomEmojiPacks,
            [roomId]: [...existing, result.data],
          },
        };
      });
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to add emoji pack to room';
      set({ error: message });
      throw err;
    }
  },

  removeRoomEmojiPack: async (roomId: string, packId: string) => {
    try {
      await emojiService.removeRoomEmojiPack(roomId, packId);
      set((state) => {
        const existing = state.roomEmojiPacks[roomId] ?? [];
        return {
          roomEmojiPacks: {
            ...state.roomEmojiPacks,
            [roomId]: existing.filter((p) => p.packId !== packId),
          },
        };
      });
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ??
        'Failed to remove emoji pack from room';
      set({ error: message });
      throw err;
    }
  },

  downloadPackForRoom: async (roomId: string) => {
    const roomPacks = get().roomEmojiPacks[roomId] ?? [];
    const downloaded = get().downloadedPacks;

    const missingPackIds = roomPacks
      .map((rp) => rp.packId)
      .filter((packId) => !downloaded[packId]);

    if (missingPackIds.length === 0) return;

    const fetchPromises = missingPackIds.map(async (packId) => {
      try {
        const result = await emojiService.getEmojiPack(packId);
        return { packId, data: result.data };
      } catch {
        return null;
      }
    });

    const results = await Promise.all(fetchPromises);

    set((state) => {
      const newDownloaded = { ...state.downloadedPacks };
      for (const result of results) {
        if (result) {
          newDownloaded[result.packId] = result.data;
        }
      }
      return { downloadedPacks: newDownloaded };
    });
  },

  onRoomEmojiAdded: (roomId: string, pack: RoomEmojiPack) => {
    set((state) => {
      const existing = state.roomEmojiPacks[roomId] ?? [];
      const alreadyExists = existing.some((p) => p.packId === pack.packId);
      if (alreadyExists) return state;

      return {
        roomEmojiPacks: {
          ...state.roomEmojiPacks,
          [roomId]: [...existing, pack],
        },
      };
    });
  },

  onRoomEmojiRemoved: (roomId: string, packId: string) => {
    set((state) => {
      const existing = state.roomEmojiPacks[roomId] ?? [];
      return {
        roomEmojiPacks: {
          ...state.roomEmojiPacks,
          [roomId]: existing.filter((p) => p.packId !== packId),
        },
      };
    });
  },

  // ─── Personal Emoji Pack Management ──────────────────

  fetchMyEmojiPacks: async () => {
    set({ isLoading: true, error: null });
    try {
      const result = await emojiService.getMyEmojiPacks();
      const packs = result.data as EmojiPackWithEmojis[];
      const packIds = new Set(packs.map((p) => p.id));
      set({
        myEmojiPacks: packs,
        myEmojiPackIds: packIds,
        isLoading: false,
      });
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to fetch my emoji packs';
      set({ isLoading: false, error: message });
    }
  },

  addToMyCollection: async (packId: string) => {
    try {
      await emojiService.addEmojiPackToMyCollection(packId);
      // Refetch to get updated list with emojis
      await get().fetchMyEmojiPacks();
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to add emoji pack';
      set({ error: message });
      throw err;
    }
  },

  removeFromMyCollection: async (packId: string) => {
    try {
      await emojiService.removeEmojiPackFromMyCollection(packId);
      set((state) => {
        const newPacks = state.myEmojiPacks.filter((p) => p.id !== packId);
        const newIds = new Set(newPacks.map((p) => p.id));
        return {
          myEmojiPacks: newPacks,
          myEmojiPackIds: newIds,
        };
      });
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to remove emoji pack';
      set({ error: message });
      throw err;
    }
  },

  clearError: () => {
    set({ error: null });
  },
}));
