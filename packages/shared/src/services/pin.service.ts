import { apiClient } from './api.client';
import type { ApiSuccess } from '../types/api';
import type { PinnedMessage } from '../types/pin';

export async function getPinnedMessages(roomId: string): Promise<ApiSuccess<PinnedMessage[]>> {
  const response = await apiClient.get<ApiSuccess<PinnedMessage[]>>(
    `/api/rooms/${roomId}/pinned-messages`
  );
  return response.data;
}

export async function pinMessage(
  roomId: string,
  messageId: string
): Promise<ApiSuccess<PinnedMessage>> {
  const response = await apiClient.post<ApiSuccess<PinnedMessage>>(
    `/api/rooms/${roomId}/messages/${messageId}/pin`
  );
  return response.data;
}

export async function unpinMessage(
  roomId: string,
  messageId: string
): Promise<void> {
  await apiClient.delete(`/api/rooms/${roomId}/messages/${messageId}/pin`);
}
