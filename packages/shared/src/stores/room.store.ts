import { create } from 'zustand';
import type { Room, RoomMember } from '../types/room';
import * as roomService from '../services/room.service';
import * as roomLevelService from '../services/room-level.service';
import type { RoomLevelInfo } from '../services/room-level.service';

export interface RoomState {
  rooms: Room[];
  currentRoom: Room | null;
  members: RoomMember[];
  isLoading: boolean;
  isLoadingMembers: boolean;
  error: string | null;
  cursor: string | null;
  hasMore: boolean;
  membersCursor: string | null;
  hasMoreMembers: boolean;
  totalMembers: number;

  fetchRooms: (params?: roomService.GetRoomsParams) => Promise<void>;
  fetchMoreRooms: () => Promise<void>;
  fetchRoom: (roomId: string) => Promise<void>;
  createRoom: (params: roomService.CreateRoomParams) => Promise<Room>;
  updateRoom: (roomId: string, params: roomService.UpdateRoomParams) => Promise<void>;
  deleteRoom: (roomId: string) => Promise<void>;
  joinRoom: (roomId: string, nickname?: string, password?: string, profileType?: 'anonymous' | 'main') => Promise<RoomMember>;
  leaveRoom: (roomId: string) => Promise<void>;
  fetchMembers: (roomId: string) => Promise<void>;
  fetchMoreMembers: (roomId: string) => Promise<void>;
  updateMember: (
    roomId: string,
    userId: string,
    params: roomService.UpdateMemberParams,
  ) => Promise<void>;
  kickMember: (roomId: string, userId: string) => Promise<void>;
  setCurrentRoom: (room: Room | null) => void;
  onRoomUpdated: (roomId: string, changes: Partial<Room>) => void;
  onMemberJoined: (roomId: string, member: RoomMember) => void;
  onMemberLeft: (roomId: string, userId: string) => void;
  onMemberUpdated: (roomId: string, userId: string, changes: Partial<RoomMember>) => void;
  onMemberKicked: (roomId: string, userId: string) => void;
  onRoomDeleted: (roomId: string) => void;
  clearError: () => void;

  // Room level system
  roomLevelInfo: RoomLevelInfo | null;
  isLoadingLevelInfo: boolean;
  fetchRoomLevelInfo: (roomId: string) => Promise<void>;
  checkAttendance: (roomId: string) => Promise<{ xpEarned: number; leveledUp: boolean }>;
}

export const useRoomStore = create<RoomState>((set, get) => ({
  rooms: [],
  currentRoom: null,
  members: [],
  isLoading: false,
  isLoadingMembers: false,
  error: null,
  cursor: null,
  hasMore: true,
  membersCursor: null,
  hasMoreMembers: false,
  totalMembers: 0,

  fetchRooms: async (params?: roomService.GetRoomsParams) => {
    set({ isLoading: true, error: null });
    try {
      const result = await roomService.getRooms(params);
      set({
        rooms: result.data,
        cursor: result.meta?.cursor ?? null,
        hasMore: result.meta?.hasMore ?? false,
        isLoading: false,
      });
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to fetch rooms';
      set({ isLoading: false, error: message });
    }
  },

  fetchMoreRooms: async () => {
    const { cursor, hasMore, isLoading } = get();
    if (!hasMore || isLoading || !cursor) return;

    set({ isLoading: true });
    try {
      const result = await roomService.getRooms({ cursor });
      set((state) => ({
        rooms: [...state.rooms, ...result.data],
        cursor: result.meta?.cursor ?? null,
        hasMore: result.meta?.hasMore ?? false,
        isLoading: false,
      }));
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to fetch more rooms';
      set({ isLoading: false, error: message });
    }
  },

  fetchRoom: async (roomId: string) => {
    set({ isLoading: true, error: null });
    try {
      const result = await roomService.getRoom(roomId);
      const roomData = result.data;

      // For DM rooms, if the API response didn't include dmPartner* fields,
      // preserve them from the rooms list as fallback.
      if (roomData.roomType === 'dm') {
        const existing = get().rooms.find((r) => r.id === roomId);
        if (existing) {
          if (!roomData.dmPartnerNickname && existing.dmPartnerNickname) {
            roomData.dmPartnerNickname = existing.dmPartnerNickname;
          }
          if (!roomData.dmPartnerAvatarUrl && existing.dmPartnerAvatarUrl) {
            roomData.dmPartnerAvatarUrl = existing.dmPartnerAvatarUrl;
          }
        }
      }

      set({ currentRoom: roomData, isLoading: false });
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to fetch room';
      set({ isLoading: false, error: message });
    }
  },

  createRoom: async (params: roomService.CreateRoomParams) => {
    set({ isLoading: true, error: null });
    try {
      const result = await roomService.createRoom(params);
      set((state) => ({
        rooms: [result.data, ...state.rooms],
        isLoading: false,
      }));
      return result.data;
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to create room';
      set({ isLoading: false, error: message });
      throw err;
    }
  },

  updateRoom: async (roomId: string, params: roomService.UpdateRoomParams) => {
    try {
      const result = await roomService.updateRoom(roomId, params);
      set((state) => ({
        rooms: state.rooms.map((r) => (r.id === roomId ? result.data : r)),
        currentRoom:
          state.currentRoom?.id === roomId ? result.data : state.currentRoom,
      }));
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to update room';
      set({ error: message });
      throw err;
    }
  },

  deleteRoom: async (roomId: string) => {
    try {
      await roomService.deleteRoom(roomId);
      set((state) => ({
        rooms: state.rooms.filter((r) => r.id !== roomId),
        currentRoom:
          state.currentRoom?.id === roomId ? null : state.currentRoom,
      }));
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to delete room';
      set({ error: message });
      throw err;
    }
  },

  joinRoom: async (roomId: string, nickname?: string, password?: string, profileType?: 'anonymous' | 'main') => {
    try {
      const result = await roomService.joinRoom(roomId, nickname, password, profileType);
      set((state) => ({
        rooms: state.rooms.map((r) =>
          r.id === roomId ? { ...r, memberCount: r.memberCount + 1 } : r,
        ),
      }));
      return result.data;
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to join room';
      set({ error: message });
      throw err;
    }
  },

  leaveRoom: async (roomId: string) => {
    try {
      await roomService.leaveRoom(roomId);
      set((state) => ({
        rooms: state.rooms.map((r) =>
          r.id === roomId
            ? { ...r, memberCount: Math.max(0, r.memberCount - 1) }
            : r,
        ),
        currentRoom:
          state.currentRoom?.id === roomId ? null : state.currentRoom,
      }));
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to leave room';
      set({ error: message });
      throw err;
    }
  },

  fetchMembers: async (roomId: string) => {
    set({ isLoadingMembers: true });
    try {
      const result = await roomService.getMembers(roomId);
      set({
        members: result.data,
        membersCursor: result.meta?.cursor ?? null,
        hasMoreMembers: result.meta?.hasMore ?? false,
        totalMembers: result.meta?.total ?? result.data.length,
        isLoadingMembers: false,
      });
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to fetch members';
      set({ isLoadingMembers: false, error: message });
    }
  },

  fetchMoreMembers: async (roomId: string) => {
    const { membersCursor, hasMoreMembers, isLoadingMembers } = get();
    if (!hasMoreMembers || isLoadingMembers || !membersCursor) return;

    set({ isLoadingMembers: true });
    try {
      const result = await roomService.getMembers(roomId, { cursor: membersCursor });
      set((state) => ({
        members: [...state.members, ...result.data],
        membersCursor: result.meta?.cursor ?? null,
        hasMoreMembers: result.meta?.hasMore ?? false,
        totalMembers: result.meta?.total ?? state.totalMembers,
        isLoadingMembers: false,
      }));
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to fetch more members';
      set({ isLoadingMembers: false, error: message });
    }
  },

  updateMember: async (
    roomId: string,
    userId: string,
    params: roomService.UpdateMemberParams,
  ) => {
    try {
      const result = await roomService.updateMember(roomId, userId, params);
      set((state) => ({
        members: state.members.map((m) =>
          m.userId === userId ? result.data : m,
        ),
      }));
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to update member';
      set({ error: message });
      throw err;
    }
  },

  kickMember: async (roomId: string, userId: string) => {
    try {
      await roomService.kickMember(roomId, userId);
      set((state) => ({
        members: state.members.filter((m) => m.userId !== userId),
      }));
    } catch (err: any) {
      const message =
        err.response?.data?.error?.message ?? 'Failed to kick member';
      set({ error: message });
      throw err;
    }
  },

  setCurrentRoom: (room: Room | null) => {
    set({ currentRoom: room });
  },

  onRoomUpdated: (roomId: string, changes: Partial<Room>) => {
    set((state) => ({
      rooms: state.rooms.map((r) =>
        r.id === roomId ? { ...r, ...changes } : r,
      ),
      currentRoom:
        state.currentRoom?.id === roomId
          ? { ...state.currentRoom, ...changes }
          : state.currentRoom,
    }));
  },

  onMemberJoined: (roomId: string, member: RoomMember) => {
    set((state) => {
      const isCurrent = state.currentRoom?.id === roomId;
      return {
        members: isCurrent ? [...state.members, member] : state.members,
        rooms: state.rooms.map((r) =>
          r.id === roomId ? { ...r, memberCount: r.memberCount + 1 } : r,
        ),
        currentRoom: isCurrent && state.currentRoom
          ? { ...state.currentRoom, memberCount: state.currentRoom.memberCount + 1 }
          : state.currentRoom,
      };
    });
  },

  onMemberLeft: (roomId: string, userId: string) => {
    set((state) => {
      const isCurrent = state.currentRoom?.id === roomId;
      return {
        members: isCurrent
          ? state.members.filter((m) => m.userId !== userId)
          : state.members,
        rooms: state.rooms.map((r) =>
          r.id === roomId
            ? { ...r, memberCount: Math.max(0, r.memberCount - 1) }
            : r,
        ),
        currentRoom: isCurrent && state.currentRoom
          ? { ...state.currentRoom, memberCount: Math.max(0, state.currentRoom.memberCount - 1) }
          : state.currentRoom,
      };
    });
  },

  onMemberUpdated: (
    roomId: string,
    userId: string,
    changes: Partial<RoomMember>,
  ) => {
    set((state) => {
      if (state.currentRoom?.id !== roomId) return state;
      return {
        members: state.members.map((m) =>
          m.userId === userId ? { ...m, ...changes } : m,
        ),
      };
    });
  },

  onMemberKicked: (roomId: string, userId: string) => {
    set((state) => {
      const isCurrent = state.currentRoom?.id === roomId;
      return {
        members: isCurrent
          ? state.members.filter((m) => m.userId !== userId)
          : state.members,
        rooms: state.rooms.map((r) =>
          r.id === roomId
            ? { ...r, memberCount: Math.max(0, r.memberCount - 1) }
            : r,
        ),
        currentRoom: isCurrent && state.currentRoom
          ? { ...state.currentRoom, memberCount: Math.max(0, state.currentRoom.memberCount - 1) }
          : state.currentRoom,
      };
    });
  },

  onRoomDeleted: (roomId: string) => {
    set((state) => ({
      rooms: state.rooms.filter((r) => r.id !== roomId),
      currentRoom:
        state.currentRoom?.id === roomId ? null : state.currentRoom,
    }));
  },

  clearError: () => {
    set({ error: null });
  },

  // Room level system
  roomLevelInfo: null,
  isLoadingLevelInfo: false,

  fetchRoomLevelInfo: async (roomId: string) => {
    set({ isLoadingLevelInfo: true });
    try {
      const res = await roomLevelService.getRoomLevelInfo(roomId);
      set({ roomLevelInfo: res.data, isLoadingLevelInfo: false });
    } catch {
      set({ isLoadingLevelInfo: false });
    }
  },

  checkAttendance: async (roomId: string) => {
    const res = await roomLevelService.checkAttendance(roomId);
    const { data } = res;
    // Update local level info
    set((state) => ({
      roomLevelInfo: state.roomLevelInfo
        ? { ...state.roomLevelInfo, xp: data.totalXp, level: data.level }
        : state.roomLevelInfo,
    }));
    return { xpEarned: data.xpEarned, leveledUp: data.leveledUp };
  },
}));
