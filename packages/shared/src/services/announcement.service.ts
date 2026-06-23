import { apiClient } from './api.client';
import type { ApiSuccess } from '../types/api';
import type { Announcement } from '../types/announcement';

export async function getAnnouncements(roomId: string): Promise<ApiSuccess<Announcement[]>> {
  const response = await apiClient.get<ApiSuccess<Announcement[]>>(
    `/api/rooms/${roomId}/announcements`
  );
  return response.data;
}

export async function createAnnouncement(
  roomId: string,
  content: string
): Promise<ApiSuccess<Announcement>> {
  const response = await apiClient.post<ApiSuccess<Announcement>>(
    `/api/rooms/${roomId}/announcements`,
    { content }
  );
  return response.data;
}

export async function deleteAnnouncement(
  roomId: string,
  announcementId: string
): Promise<void> {
  await apiClient.delete(`/api/rooms/${roomId}/announcements/${announcementId}`);
}

export async function updateRoomAnnouncement(roomId: string, content: string) {
  const response = await apiClient.put(`/api/rooms/${roomId}/announcement`, { content });
  return response.data;
}

export async function getRoomAnnouncement(roomId: string) {
  const response = await apiClient.get(`/api/rooms/${roomId}/announcement`);
  return response.data;
}
