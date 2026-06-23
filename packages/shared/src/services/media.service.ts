import { apiClient } from './api.client';
import type { ApiSuccess } from '../types/api';

export interface PresignedUrlRequest {
  fileName: string;
  fileType: string;
  fileSize: number;
  purpose: 'chat-image' | 'chat-video' | 'chat-file' | 'avatar' | 'room-cover' | 'room-logo' | 'emoji';
  roomId?: string;
}

export interface PresignedUrlResponse {
  uploadUrl: string;
  fileUrl: string;
  expiresAt: string;
}

export interface MediaItem {
  id: string;
  messageId: string;
  type: 'image' | 'video' | 'file';
  url: string;
  thumbnailUrl: string | null;
  fileName: string | null;
  fileSize: number | null;
  createdAt: Date;
}

export interface GetRoomMediaParams {
  type?: 'image' | 'video' | 'file';
  cursor?: string;
  limit?: number;
}

export async function getPresignedUrl(
  params: PresignedUrlRequest,
): Promise<ApiSuccess<PresignedUrlResponse>> {
  const response = await apiClient.post<ApiSuccess<PresignedUrlResponse>>(
    '/api/media/presigned-url',
    params,
  );
  return response.data;
}

export async function getRoomMedia(
  roomId: string,
  params?: GetRoomMediaParams,
): Promise<ApiSuccess<MediaItem[]>> {
  const response = await apiClient.get<ApiSuccess<MediaItem[]>>(
    `/api/rooms/${roomId}/media`,
    { params },
  );
  return response.data;
}
