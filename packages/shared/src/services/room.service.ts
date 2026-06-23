import { apiClient } from './api.client';
import type { ApiSuccess } from '../types/api';
import type { Room, RoomMember } from '../types/room';
import type { MemberRole } from '../types/user';

export interface GetRoomsParams {
  search?: string;
  hashtag?: string;
  cursor?: string;
  limit?: number;
}

export interface CreateRoomParams {
  title: string;
  description?: string;
  hashtags?: string[];
  maxMembers?: number;
  isPublic?: boolean;
  roomType?: 'open' | 'private' | 'dm' | 'group';
  nickname: string;
  profileType?: 'anonymous' | 'main';
  logoImageUrl?: string | null;
  coverImageUrl?: string | null;
  password?: string;
}

export interface UpdateRoomParams {
  title?: string;
  description?: string;
  coverImageUrl?: string | null;
  logoImageUrl?: string | null;
  hashtags?: string[];
  maxMembers?: number;
  isPublic?: boolean;
  welcomeMessage?: string | null;
  threadAutoDeleteDays?: number | null;
  slowModeSeconds?: number | null;
  memberApproval?: boolean;
  chatTheme?: string | null;
  chatBgColor?: string | null;
  chatMsgBoxColor?: string | null;
  chatTextColor?: string | null;
  chatNicknameColor?: string | null;
  chatTimestampColor?: string | null;
  chatDateDividerColor?: string | null;
  chatSystemMsgColor?: string | null;
}

export interface UpdateMemberParams {
  role?: MemberRole;
  isMuted?: boolean;
  mutedUntil?: string | null;
  isBanned?: boolean;
}

export async function getRooms(
  params?: GetRoomsParams,
): Promise<ApiSuccess<Room[]>> {
  const response = await apiClient.get<ApiSuccess<Room[]>>('/api/rooms', {
    params,
  });
  return response.data;
}

export async function getPopularHashtags(): Promise<string[]> {
  try {
    const response = await apiClient.get<ApiSuccess<string[]>>('/api/config/popular-hashtags');
    return response.data.data;
  } catch {
    return [];
  }
}

export async function getRoom(roomId: string): Promise<ApiSuccess<Room>> {
  const response = await apiClient.get<ApiSuccess<Room>>(
    `/api/rooms/${roomId}`,
  );
  return response.data;
}

export async function createRoom(
  params: CreateRoomParams,
): Promise<ApiSuccess<Room>> {
  const response = await apiClient.post<ApiSuccess<Room>>(
    '/api/rooms',
    params,
  );
  return response.data;
}

export async function updateRoom(
  roomId: string,
  params: UpdateRoomParams,
): Promise<ApiSuccess<Room>> {
  const response = await apiClient.patch<ApiSuccess<Room>>(
    `/api/rooms/${roomId}`,
    params,
  );
  return response.data;
}

export async function deleteRoom(roomId: string): Promise<ApiSuccess<null>> {
  const response = await apiClient.delete<ApiSuccess<null>>(
    `/api/rooms/${roomId}`,
  );
  return response.data;
}

export async function joinRoom(
  roomId: string,
  nickname?: string,
  password?: string,
  profileType?: 'anonymous' | 'main',
): Promise<ApiSuccess<RoomMember>> {
  const body: Record<string, string> = {};
  if (nickname) body.nickname = nickname;
  if (password) body.password = password;
  if (profileType) body.profileType = profileType;
  const response = await apiClient.post<ApiSuccess<RoomMember>>(
    `/api/rooms/${roomId}/join`,
    Object.keys(body).length > 0 ? body : undefined,
  );
  return response.data;
}

export async function leaveRoom(roomId: string): Promise<ApiSuccess<null>> {
  const response = await apiClient.post<ApiSuccess<null>>(
    `/api/rooms/${roomId}/leave`,
  );
  return response.data;
}

export interface GetMembersParams {
  cursor?: string;
  limit?: number;
}

export async function getMembers(
  roomId: string,
  params?: GetMembersParams,
): Promise<ApiSuccess<RoomMember[]>> {
  const response = await apiClient.get<ApiSuccess<RoomMember[]>>(
    `/api/rooms/${roomId}/members`,
    { params },
  );
  return response.data;
}

export async function updateMember(
  roomId: string,
  userId: string,
  params: UpdateMemberParams,
): Promise<ApiSuccess<RoomMember>> {
  const response = await apiClient.patch<ApiSuccess<RoomMember>>(
    `/api/rooms/${roomId}/members/${userId}`,
    params,
  );
  return response.data;
}

export async function kickMember(
  roomId: string,
  userId: string,
): Promise<ApiSuccess<null>> {
  const response = await apiClient.delete<ApiSuccess<null>>(
    `/api/rooms/${roomId}/members/${userId}`,
  );
  return response.data;
}

export async function createDMRoom(
  targetUserId: string,
): Promise<ApiSuccess<Room>> {
  const response = await apiClient.post<ApiSuccess<Room>>(
    '/api/rooms/dm',
    { targetUserId },
  );
  return response.data;
}

export async function transferOwnership(roomId: string, newOwnerId: string) {
  const response = await apiClient.post(`/api/rooms/${roomId}/transfer-ownership`, { newOwnerId });
  return response.data;
}

export async function likeRoom(roomId: string): Promise<ApiSuccess<{ liked: boolean }>> {
  const response = await apiClient.post<ApiSuccess<{ liked: boolean }>>(`/api/rooms/${roomId}/like`);
  return response.data;
}

export async function unlikeRoom(roomId: string): Promise<ApiSuccess<{ unliked: boolean }>> {
  const response = await apiClient.delete<ApiSuccess<{ unliked: boolean }>>(`/api/rooms/${roomId}/like`);
  return response.data;
}

export async function hasLikedRoom(roomId: string): Promise<ApiSuccess<{ liked: boolean }>> {
  const response = await apiClient.get<ApiSuccess<{ liked: boolean }>>(`/api/rooms/${roomId}/like`);
  return response.data;
}

export async function markRoomAsRead(roomId: string): Promise<ApiSuccess<{ message: string }>> {
  const response = await apiClient.patch<ApiSuccess<{ message: string }>>(`/api/rooms/${roomId}/read`);
  return response.data;
}

export async function getUnreadCounts(): Promise<ApiSuccess<Record<string, number>>> {
  const response = await apiClient.get<ApiSuccess<Record<string, number>>>('/api/rooms/unread-counts');
  return response.data;
}

export async function inviteToGroupRoom(
  roomId: string,
  userIds: string[]
): Promise<ApiSuccess<any>> {
  const response = await apiClient.post<ApiSuccess<any>>(
    `/api/rooms/${roomId}/invite`,
    { userIds }
  );
  return response.data;
}
