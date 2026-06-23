import { apiClient } from './api.client';
import type { ApiSuccess } from '../types/api';
import type { RoomInvitation, Room, RoomMember } from '../types/room';

export interface SearchedUser {
  id: string;
  uniqueTag: string;
  nickname: string;
  avatarUrl: string | null;
  statusText?: string;
}

export async function createInvitation(
  roomId: string,
  inviteeId: string,
): Promise<ApiSuccess<RoomInvitation>> {
  const response = await apiClient.post<ApiSuccess<RoomInvitation>>(
    '/api/invitations',
    { roomId, inviteeId },
  );
  return response.data;
}

export async function getMyInvitations(): Promise<ApiSuccess<RoomInvitation[]>> {
  const response = await apiClient.get<ApiSuccess<RoomInvitation[]>>(
    '/api/invitations',
  );
  return response.data;
}

export async function acceptInvitation(
  invitationId: string,
  nickname: string,
): Promise<ApiSuccess<RoomMember>> {
  const response = await apiClient.post<ApiSuccess<RoomMember>>(
    `/api/invitations/${invitationId}/accept`,
    { nickname },
  );
  return response.data;
}

export async function declineInvitation(
  invitationId: string,
): Promise<ApiSuccess<null>> {
  const response = await apiClient.post<ApiSuccess<null>>(
    `/api/invitations/${invitationId}/decline`,
  );
  return response.data;
}

export async function searchUsers(
  query: string,
): Promise<ApiSuccess<SearchedUser[]>> {
  const response = await apiClient.get<ApiSuccess<SearchedUser[]>>(
    '/api/invitations/search-users',
    { params: { q: query } },
  );
  return response.data;
}


export async function getMyRooms(): Promise<ApiSuccess<Room[]>> {
  const response = await apiClient.get<ApiSuccess<Room[]>>('/api/rooms/my');
  return response.data;
}
