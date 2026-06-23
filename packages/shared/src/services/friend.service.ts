import { apiClient } from './api.client';
import type { ApiSuccess } from '../types/api';
import type { Friendship, FriendGroup, FriendProfileType } from '../types/friend';

export const sendFriendRequest = (addresseeId: string, profileType: FriendProfileType = 'main') =>
  apiClient.post<ApiSuccess<Friendship>>('/api/friends/request', { addresseeId, profileType }).then(r => r.data);

export const acceptFriendRequest = (friendshipId: string) =>
  apiClient.post<ApiSuccess<Friendship>>('/api/friends/accept', { friendshipId }).then(r => r.data);

export const declineFriendRequest = (friendshipId: string) =>
  apiClient.post<ApiSuccess<void>>('/api/friends/decline', { friendshipId }).then(r => r.data);

export const removeFriend = (friendId: string, profileType?: FriendProfileType) =>
  apiClient.delete<ApiSuccess<void>>(`/api/friends/${friendId}`, { params: profileType ? { profileType } : undefined }).then(r => r.data);

export const getFriends = (profileType?: FriendProfileType) =>
  apiClient.get<ApiSuccess<Friendship[]>>('/api/friends', { params: profileType ? { profileType } : undefined }).then(r => r.data);

export const getUserFriends = (userId: string) =>
  apiClient.get<ApiSuccess<Friendship[]>>(`/api/friends/user/${userId}`).then(r => r.data);

export const getFriendRequests = () =>
  apiClient.get<ApiSuccess<Friendship[]>>('/api/friends/requests').then(r => r.data);

export const getSentRequests = () =>
  apiClient.get<ApiSuccess<Friendship[]>>('/api/friends/sent').then(r => r.data);

export const getFriendGroups = () =>
  apiClient.get<ApiSuccess<FriendGroup[]>>('/api/friends/groups').then(r => r.data);

export const createFriendGroup = (name: string) =>
  apiClient.post<ApiSuccess<FriendGroup>>('/api/friends/groups', { name }).then(r => r.data);

export const updateFriendGroup = (groupId: string, data: { name?: string; order?: number }) =>
  apiClient.patch<ApiSuccess<FriendGroup>>(`/api/friends/groups/${groupId}`, data).then(r => r.data);

export const deleteFriendGroup = (groupId: string) =>
  apiClient.delete<ApiSuccess<void>>(`/api/friends/groups/${groupId}`).then(r => r.data);

export const addToFriendGroup = (groupId: string, friendId: string) =>
  apiClient.post<ApiSuccess<void>>(`/api/friends/groups/${groupId}/members`, { friendId }).then(r => r.data);

export const removeFromFriendGroup = (groupId: string, friendId: string) =>
  apiClient.delete<ApiSuccess<void>>(`/api/friends/groups/${groupId}/members/${friendId}`).then(r => r.data);

/** Sync phone contacts - returns registered users matching given phone numbers */
export interface ContactSyncUser {
  id: string;
  nickname: string;
  avatarUrl: string | null;
  uniqueTag: string;
  statusText: string;
  phone: string;
}

export const syncContacts = (phones: string[]) =>
  apiClient.post<ApiSuccess<ContactSyncUser[]>>('/api/friends/contacts', { phones }).then(r => r.data);
