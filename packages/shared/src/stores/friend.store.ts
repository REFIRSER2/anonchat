import { create } from 'zustand';
import type { Friendship, FriendGroup, FriendProfileType } from '../types/friend';
import * as friendService from '../services/friend.service';

export interface FriendState {
  friends: Friendship[];
  pendingRequests: Friendship[];
  sentRequests: Friendship[];
  groups: FriendGroup[];
  isLoading: boolean;
  error: string | null;

  fetchFriends: (profileType?: FriendProfileType) => Promise<void>;
  fetchPendingRequests: () => Promise<void>;
  fetchSentRequests: () => Promise<void>;
  sendRequest: (addresseeId: string, profileType?: FriendProfileType) => Promise<void>;
  acceptRequest: (friendshipId: string) => Promise<void>;
  declineRequest: (friendshipId: string) => Promise<void>;
  removeFriend: (friendId: string, profileType?: FriendProfileType) => Promise<void>;
  fetchGroups: () => Promise<void>;
  createGroup: (name: string) => Promise<FriendGroup>;
  updateGroup: (groupId: string, data: { name?: string; order?: number }) => Promise<void>;
  deleteGroup: (groupId: string) => Promise<void>;
  addToGroup: (groupId: string, friendId: string) => Promise<void>;
  removeFromGroup: (groupId: string, friendId: string) => Promise<void>;
  addPendingRequest: (friendship: Friendship) => void;
  onRequestAccepted: (friendship: Friendship) => void;
  onRequestDeclined: (friendshipId: string) => void;
  onFriendRemoved: (friendId: string) => void;
  onFriendStatusChanged: (userId: string, isOnline: boolean) => void;
  clearError: () => void;
}

export const useFriendStore = create<FriendState>((set, get) => ({
  friends: [],
  pendingRequests: [],
  sentRequests: [],
  groups: [],
  isLoading: false,
  error: null,

  fetchFriends: async (profileType?: FriendProfileType) => {
    set({ isLoading: true, error: null });
    try {
      const result = await friendService.getFriends(profileType);
      set({ friends: result.data, isLoading: false });
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to fetch friends';
      set({ isLoading: false, error: message });
    }
  },

  fetchPendingRequests: async () => {
    set({ isLoading: true, error: null });
    try {
      const result = await friendService.getFriendRequests();
      set({ pendingRequests: result.data, isLoading: false });
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to fetch friend requests';
      set({ isLoading: false, error: message });
    }
  },

  fetchSentRequests: async () => {
    set({ isLoading: true, error: null });
    try {
      const result = await friendService.getSentRequests();
      set({ sentRequests: result.data, isLoading: false });
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to fetch sent requests';
      set({ isLoading: false, error: message });
    }
  },

  sendRequest: async (addresseeId: string, profileType: FriendProfileType = 'main') => {
    set({ isLoading: true, error: null });
    try {
      const result = await friendService.sendFriendRequest(addresseeId, profileType);
      set((state) => ({
        sentRequests: [result.data, ...state.sentRequests],
        isLoading: false,
      }));
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to send friend request';
      set({ isLoading: false, error: message });
      throw err;
    }
  },

  acceptRequest: async (friendshipId: string) => {
    set({ isLoading: true, error: null });
    try {
      const result = await friendService.acceptFriendRequest(friendshipId);
      set((state) => ({
        pendingRequests: state.pendingRequests.filter((r) => r.id !== friendshipId),
        friends: [result.data, ...state.friends],
        isLoading: false,
      }));
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to accept friend request';
      set({ isLoading: false, error: message });
      throw err;
    }
  },

  declineRequest: async (friendshipId: string) => {
    set({ isLoading: true, error: null });
    try {
      await friendService.declineFriendRequest(friendshipId);
      set((state) => ({
        pendingRequests: state.pendingRequests.filter((r) => r.id !== friendshipId),
        isLoading: false,
      }));
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to decline friend request';
      set({ isLoading: false, error: message });
      throw err;
    }
  },

  removeFriend: async (friendId: string, profileType?: FriendProfileType) => {
    set({ isLoading: true, error: null });
    try {
      await friendService.removeFriend(friendId, profileType);
      set((state) => ({
        friends: profileType
          ? state.friends.filter(
              (f) =>
                !((f.requesterId === friendId || f.addresseeId === friendId) && f.profileType === profileType)
            )
          : state.friends.filter(
              (f) => f.requesterId !== friendId && f.addresseeId !== friendId
            ),
        isLoading: false,
      }));
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to remove friend';
      set({ isLoading: false, error: message });
      throw err;
    }
  },

  fetchGroups: async () => {
    set({ isLoading: true, error: null });
    try {
      const result = await friendService.getFriendGroups();
      set({ groups: result.data, isLoading: false });
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to fetch friend groups';
      set({ isLoading: false, error: message });
    }
  },

  createGroup: async (name: string) => {
    set({ isLoading: true, error: null });
    try {
      const result = await friendService.createFriendGroup(name);
      set((state) => ({
        groups: [...state.groups, result.data],
        isLoading: false,
      }));
      return result.data;
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to create friend group';
      set({ isLoading: false, error: message });
      throw err;
    }
  },

  updateGroup: async (groupId: string, data: { name?: string; order?: number }) => {
    try {
      const result = await friendService.updateFriendGroup(groupId, data);
      set((state) => ({
        groups: state.groups.map((g) => (g.id === groupId ? result.data : g)),
      }));
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to update friend group';
      set({ error: message });
      throw err;
    }
  },

  deleteGroup: async (groupId: string) => {
    try {
      await friendService.deleteFriendGroup(groupId);
      set((state) => ({
        groups: state.groups.filter((g) => g.id !== groupId),
      }));
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to delete friend group';
      set({ error: message });
      throw err;
    }
  },

  addToGroup: async (groupId: string, friendId: string) => {
    try {
      await friendService.addToFriendGroup(groupId, friendId);
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to add friend to group';
      set({ error: message });
      throw err;
    }
  },

  removeFromGroup: async (groupId: string, friendId: string) => {
    try {
      await friendService.removeFromFriendGroup(groupId, friendId);
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to remove friend from group';
      set({ error: message });
      throw err;
    }
  },

  addPendingRequest: (friendship: Friendship) => {
    set((state) => {
      if (state.pendingRequests.some((r) => r.id === friendship.id)) return state;
      return { pendingRequests: [friendship, ...state.pendingRequests] };
    });
  },

  onRequestAccepted: (friendship: Friendship) => {
    set((state) => ({
      sentRequests: state.sentRequests.filter((r) => r.id !== friendship.id),
      friends: state.friends.some((f) => f.id === friendship.id)
        ? state.friends
        : [friendship, ...state.friends],
    }));
    // Refetch to ensure complete data (socket payload may differ from API)
    get().fetchFriends();
  },

  onRequestDeclined: (friendshipId: string) => {
    set((state) => ({
      sentRequests: state.sentRequests.filter((r) => r.id !== friendshipId),
    }));
  },

  onFriendRemoved: (friendId: string) => {
    set((state) => ({
      friends: state.friends.filter(
        (f) => f.requesterId !== friendId && f.addresseeId !== friendId
      ),
    }));
  },

  onFriendStatusChanged: (userId: string, isOnline: boolean) => {
    set((state) => ({
      friends: state.friends.map((f) => {
        const target =
          f.requesterId === userId ? 'requester' : f.addresseeId === userId ? 'addressee' : null;
        if (!target || !f[target]) return f;
        return {
          ...f,
          [target]: {
            ...f[target],
            lastActiveAt: isOnline ? new Date().toISOString() : new Date(Date.now() - 6 * 60 * 1000).toISOString(),
          },
        };
      }),
    }));
  },

  clearError: () => {
    set({ error: null });
  },
}));
