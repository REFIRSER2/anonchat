import { create } from 'zustand';
import type { User } from '../types/user';
import type { UserBlock } from '../types/block';
import { apiClient } from '../services/api.client';
import * as blockService from '../services/block.service';
import type { ApiSuccess } from '../types/api';
import { useAuthStore } from './auth.store';

export interface UserState {
  profile: User | null;
  blockedUsers: UserBlock[];
  isLoading: boolean;
  error: string | null;

  fetchProfile: () => Promise<void>;
  updateProfile: (params: { nickname?: string; avatarUrl?: string | null; bio?: string; bannerUrl?: string | null; statusText?: string; country?: string; anonNickname?: string; anonAvatarUrl?: string | null; anonBannerUrl?: string | null; anonBio?: string; anonStatusText?: string }) => Promise<void>;
  fetchBlocks: () => Promise<void>;
  blockUser: (blockedId: string, roomId: string) => Promise<UserBlock>;
  unblockUser: (blockId: string) => Promise<void>;
  isUserBlocked: (userId: string, roomId: string) => boolean;
  clearError: () => void;
}

export const useUserStore = create<UserState>((set, get) => ({
  profile: null,
  blockedUsers: [],
  isLoading: false,
  error: null,

  fetchProfile: async () => {
    set({ isLoading: true, error: null });
    try {
      const response = await apiClient.get<ApiSuccess<User>>('/api/users/me');
      set({ profile: response.data.data, isLoading: false });
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to fetch profile';
      set({ isLoading: false, error: message });
    }
  },

  updateProfile: async (params: {
    nickname?: string;
    avatarUrl?: string | null;
    bio?: string;
    bannerUrl?: string | null;
    statusText?: string;
    country?: string;
    anonNickname?: string;
    anonAvatarUrl?: string | null;
    anonBannerUrl?: string | null;
    anonBio?: string;
    anonStatusText?: string;
  }) => {
    set({ isLoading: true, error: null });
    try {
      const response = await apiClient.patch<ApiSuccess<User>>(
        '/api/users/me',
        params,
      );
      set({ profile: response.data.data, isLoading: false });
      useAuthStore.getState().setUser(response.data.data);
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to update profile';
      set({ isLoading: false, error: message });
      throw err;
    }
  },

  fetchBlocks: async () => {
    set({ isLoading: true, error: null });
    try {
      const result = await blockService.getBlocks();
      set({ blockedUsers: result.data, isLoading: false });
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to fetch blocks';
      set({ isLoading: false, error: message });
    }
  },

  blockUser: async (blockedId: string, roomId: string) => {
    try {
      const result = await blockService.blockUser({ blockedId, roomId });
      set((state) => ({
        blockedUsers: [...state.blockedUsers, result.data],
      }));
      return result.data;
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to block user';
      set({ error: message });
      throw err;
    }
  },

  unblockUser: async (blockId: string) => {
    try {
      await blockService.unblockUser(blockId);
      set((state) => ({
        blockedUsers: state.blockedUsers.filter((b) => b.id !== blockId),
      }));
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to unblock user';
      set({ error: message });
      throw err;
    }
  },

  isUserBlocked: (userId: string, roomId: string) => {
    return get().blockedUsers.some(
      (b) => b.blockedId === userId && b.roomId === roomId,
    );
  },

  clearError: () => {
    set({ error: null });
  },
}));
