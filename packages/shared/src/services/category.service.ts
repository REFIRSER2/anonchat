import { apiClient } from './api.client';
import type { ApiSuccess } from '../types/api';
import type { FriendCategory, RoomCategory } from '../types/category';

// ═══════════════════════════════════════════════════════
// Friend Categories
// ═══════════════════════════════════════════════════════

export const getFriendCategories = () =>
  apiClient.get<ApiSuccess<FriendCategory[]>>('/api/categories/friends').then(r => r.data);

export const createFriendCategory = (name: string) =>
  apiClient.post<ApiSuccess<FriendCategory>>('/api/categories/friends', { name }).then(r => r.data);

export const updateFriendCategory = (id: string, data: { name?: string; order?: number; isCollapsed?: boolean }) =>
  apiClient.patch<ApiSuccess<FriendCategory>>(`/api/categories/friends/${id}`, data).then(r => r.data);

export const deleteFriendCategory = (id: string) =>
  apiClient.delete<ApiSuccess<void>>(`/api/categories/friends/${id}`).then(r => r.data);

export const assignFriendToCategory = (categoryId: string, friendUserId: string) =>
  apiClient.post<ApiSuccess<void>>(`/api/categories/friends/${categoryId}/assign`, { friendUserId }).then(r => r.data);

export const removeFriendFromCategory = (categoryId: string, friendUserId: string) =>
  apiClient.delete<ApiSuccess<void>>(`/api/categories/friends/${categoryId}/friends/${friendUserId}`).then(r => r.data);

// ═══════════════════════════════════════════════════════
// Room Categories
// ═══════════════════════════════════════════════════════

export const getRoomCategories = () =>
  apiClient.get<ApiSuccess<RoomCategory[]>>('/api/categories/rooms').then(r => r.data);

export const createRoomCategory = (name: string) =>
  apiClient.post<ApiSuccess<RoomCategory>>('/api/categories/rooms', { name }).then(r => r.data);

export const updateRoomCategory = (id: string, data: { name?: string; order?: number; isCollapsed?: boolean }) =>
  apiClient.patch<ApiSuccess<RoomCategory>>(`/api/categories/rooms/${id}`, data).then(r => r.data);

export const deleteRoomCategory = (id: string) =>
  apiClient.delete<ApiSuccess<void>>(`/api/categories/rooms/${id}`).then(r => r.data);

export const assignRoomToCategory = (categoryId: string, roomId: string) =>
  apiClient.post<ApiSuccess<void>>(`/api/categories/rooms/${categoryId}/assign`, { roomId }).then(r => r.data);

export const removeRoomFromCategory = (categoryId: string, roomId: string) =>
  apiClient.delete<ApiSuccess<void>>(`/api/categories/rooms/${categoryId}/rooms/${roomId}`).then(r => r.data);
