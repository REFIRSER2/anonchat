import { create } from 'zustand';
import type { Profile, NicknameHistoryItem, ProfileComment } from '../types/profile';
import * as profileApi from '../services/profile.service';

export interface ProfileState {
  profile: Profile | null;
  nicknameHistory: NicknameHistoryItem[];
  comments: ProfileComment[];
  commentsHasMore: boolean;
  commentsCursor: string | null;
  isLoading: boolean;
  error: string | null;

  fetchProfile: (userId: string) => Promise<void>;
  updateProfile: (data: { bio?: string; bannerUrl?: string | null; statusText?: string }) => Promise<void>;
  fetchNicknameHistory: (userId: string) => Promise<void>;
  fetchComments: (userId: string, loadMore?: boolean) => Promise<void>;
  addComment: (userId: string, content: string) => Promise<void>;
  deleteComment: (commentId: string) => Promise<void>;
  clearProfile: () => void;
}

export const useProfileStore = create<ProfileState>((set, get) => ({
  profile: null,
  nicknameHistory: [],
  comments: [],
  commentsHasMore: false,
  commentsCursor: null,
  isLoading: false,
  error: null,

  fetchProfile: async (userId: string) => {
    set({ isLoading: true, error: null });
    try {
      const result = await profileApi.getProfile(userId);
      set({ profile: result.data, isLoading: false });
    } catch (err: any) {
      set({ isLoading: false, error: err.response?.data?.error?.message ?? 'Failed to load profile' });
    }
  },

  updateProfile: async (data) => {
    set({ isLoading: true, error: null });
    try {
      const result = await profileApi.updateProfile(data);
      set({ profile: result.data, isLoading: false });
    } catch (err: any) {
      set({ isLoading: false, error: err.response?.data?.error?.message ?? 'Failed to update profile' });
      throw err;
    }
  },

  fetchNicknameHistory: async (userId: string) => {
    try {
      const result = await profileApi.getNicknameHistory(userId);
      set({ nicknameHistory: result.data });
    } catch {
      // silent
    }
  },

  fetchComments: async (userId: string, loadMore = false) => {
    const cursor = loadMore ? get().commentsCursor : undefined;
    try {
      const result = await profileApi.getProfileComments(userId, cursor ?? undefined);
      set((state) => ({
        comments: loadMore ? [...state.comments, ...result.data] : result.data,
        commentsHasMore: result.meta.hasMore,
        commentsCursor: result.meta.cursor,
      }));
    } catch {
      // silent
    }
  },

  addComment: async (userId: string, content: string) => {
    try {
      const result = await profileApi.addProfileComment(userId, content);
      set((state) => ({
        comments: [result.data, ...state.comments],
      }));
    } catch (err: any) {
      set({ error: err.response?.data?.error?.message ?? 'Failed to add comment' });
      throw err;
    }
  },

  deleteComment: async (commentId: string) => {
    try {
      await profileApi.deleteProfileComment(commentId);
      set((state) => ({
        comments: state.comments.filter((c) => c.id !== commentId),
      }));
    } catch (err: any) {
      set({ error: err.response?.data?.error?.message ?? 'Failed to delete comment' });
    }
  },

  clearProfile: () => {
    set({
      profile: null,
      nicknameHistory: [],
      comments: [],
      commentsHasMore: false,
      commentsCursor: null,
      error: null,
    });
  },
}));
