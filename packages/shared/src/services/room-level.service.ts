import { apiClient } from './api.client';
import type { ApiSuccess } from '../types/api';

export interface RoomLevelInfo {
  xp: number;
  level: number;
  currentLevelConfig: {
    level: number;
    requiredXp: number;
    maxUploadBytes: number;
    maxMembers: number;
    description: string | null;
  } | null;
  nextLevelConfig: {
    level: number;
    requiredXp: number;
    maxUploadBytes: number;
    maxMembers: number;
    description: string | null;
  } | null;
  xpToNextLevel: number | null;
}

export interface AttendanceResult {
  success: boolean;
  xpEarned: number;
  totalXp: number;
  level: number;
  leveledUp: boolean;
}

export interface RoomActivity {
  id: string;
  userId: string;
  type: string;
  xpEarned: number;
  createdAt: string;
}

export async function getRoomLevelInfo(
  roomId: string,
): Promise<ApiSuccess<RoomLevelInfo>> {
  const response = await apiClient.get<ApiSuccess<RoomLevelInfo>>(
    `/api/rooms/${roomId}/level`,
  );
  return response.data;
}

export async function checkAttendance(
  roomId: string,
): Promise<ApiSuccess<AttendanceResult>> {
  const response = await apiClient.post<ApiSuccess<AttendanceResult>>(
    `/api/rooms/${roomId}/attendance`,
  );
  return response.data;
}

export async function getRoomActivities(
  roomId: string,
  cursor?: string,
  limit?: number,
): Promise<{ success: boolean; data: RoomActivity[]; meta: { cursor: string | null; hasMore: boolean } }> {
  const params = new URLSearchParams();
  if (cursor) params.set('cursor', cursor);
  if (limit) params.set('limit', String(limit));
  const qs = params.toString();
  const response = await apiClient.get(
    `/api/rooms/${roomId}/activities${qs ? `?${qs}` : ''}`,
  );
  return response.data;
}
