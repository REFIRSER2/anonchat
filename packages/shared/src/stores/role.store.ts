import { create } from 'zustand';
import type { Role } from '../types/role';
import * as roleService from '../services/role.service';

export interface RoleState {
  roles: Record<string, Role[]>; // roomId -> roles
  isLoading: boolean;
  error: string | null;

  fetchRoles: (roomId: string) => Promise<void>;
  createRole: (roomId: string, params: roleService.CreateRoleParams) => Promise<Role>;
  updateRole: (roomId: string, roleId: string, params: roleService.UpdateRoleParams) => Promise<void>;
  deleteRole: (roomId: string, roleId: string) => Promise<void>;
  assignRole: (roomId: string, roleId: string, userId: string) => Promise<void>;
  removeRole: (roomId: string, userId: string) => Promise<void>;
}

export const useRoleStore = create<RoleState>((set, get) => ({
  roles: {},
  isLoading: false,
  error: null,

  fetchRoles: async (roomId: string) => {
    set({ isLoading: true, error: null });
    try {
      const result = await roleService.getRoomRoles(roomId);
      set((state) => ({
        roles: { ...state.roles, [roomId]: result.data },
        isLoading: false,
      }));
    } catch (err: any) {
      const message = err.response?.data?.error?.message ?? 'Failed to fetch roles';
      set({ isLoading: false, error: message });
    }
  },

  createRole: async (roomId: string, params: roleService.CreateRoleParams) => {
    try {
      const result = await roleService.createRole(roomId, params);
      await get().fetchRoles(roomId);
      return result.data;
    } catch (err: any) {
      const message = err.response?.data?.error?.message ?? 'Failed to create role';
      set({ error: message });
      throw err;
    }
  },

  updateRole: async (roomId: string, roleId: string, params: roleService.UpdateRoleParams) => {
    try {
      await roleService.updateRole(roomId, roleId, params);
      await get().fetchRoles(roomId);
    } catch (err: any) {
      const message = err.response?.data?.error?.message ?? 'Failed to update role';
      set({ error: message });
      throw err;
    }
  },

  deleteRole: async (roomId: string, roleId: string) => {
    try {
      await roleService.deleteRole(roomId, roleId);
      await get().fetchRoles(roomId);
    } catch (err: any) {
      const message = err.response?.data?.error?.message ?? 'Failed to delete role';
      set({ error: message });
      throw err;
    }
  },

  assignRole: async (roomId: string, roleId: string, userId: string) => {
    try {
      await roleService.assignRole(roomId, roleId, userId);
    } catch (err: any) {
      const message = err.response?.data?.error?.message ?? 'Failed to assign role';
      set({ error: message });
      throw err;
    }
  },

  removeRole: async (roomId: string, userId: string) => {
    try {
      await roleService.removeRoleFromMember(roomId, userId);
    } catch (err: any) {
      const message = err.response?.data?.error?.message ?? 'Failed to remove role';
      set({ error: message });
      throw err;
    }
  },
}));
