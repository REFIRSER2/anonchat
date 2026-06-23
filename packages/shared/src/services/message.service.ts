import { apiClient } from './api.client';
import type { ApiSuccess } from '../types/api';
import type { Message } from '../types/message';

export interface GetMessagesParams {
  cursor?: string;
  limit?: number;
  direction?: 'before' | 'after';
}

export async function getMessages(
  roomId: string,
  params?: GetMessagesParams,
): Promise<ApiSuccess<Message[]>> {
  const response = await apiClient.get<ApiSuccess<Message[]>>(
    `/api/rooms/${roomId}/messages`,
    { params },
  );
  return response.data;
}

export async function getUserMessagesInRoom(
  roomId: string,
  userId: string,
): Promise<ApiSuccess<Message[]>> {
  const response = await apiClient.get<ApiSuccess<Message[]>>(
    `/api/rooms/${roomId}/messages/by-user/${userId}`,
  );
  return response.data;
}

export async function deleteMessage(
  messageId: string,
): Promise<ApiSuccess<null>> {
  const response = await apiClient.delete<ApiSuccess<null>>(
    `/api/messages/${messageId}`,
  );
  return response.data;
}

export async function hideMessage(
  messageId: string,
): Promise<ApiSuccess<null>> {
  const response = await apiClient.patch<ApiSuccess<null>>(
    `/api/messages/${messageId}/hide`,
  );
  return response.data;
}

export async function recallMessage(
  messageId: string,
): Promise<ApiSuccess<null>> {
  const response = await apiClient.patch<ApiSuccess<null>>(
    `/api/messages/${messageId}/recall`,
  );
  return response.data;
}

export async function editMessage(
  messageId: string,
  content: string,
): Promise<ApiSuccess<{ messageId: string; roomId: string; content: string; editedAt: string }>> {
  const response = await apiClient.patch<ApiSuccess<{ messageId: string; roomId: string; content: string; editedAt: string }>>(
    `/api/messages/${messageId}`,
    { content },
  );
  return response.data;
}

export async function getUserFilesInRoom(
  roomId: string,
  userId: string,
  cursor?: string,
  limit: number = 20,
): Promise<ApiSuccess<{ files: Array<{ id: string; type: string; content: string; metadata: any; createdAt: string }>; nextCursor: string | null }>> {
  const params = new URLSearchParams({ userId, limit: String(limit) });
  if (cursor) params.set('cursor', cursor);
  const response = await apiClient.get<ApiSuccess<any>>(`/api/rooms/${roomId}/files?${params}`);
  return response.data;
}
