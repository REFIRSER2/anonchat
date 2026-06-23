import { apiClient } from './api.client';
import type { ApiSuccess } from '../types/api';
import type { ReactionGroup } from '../types/reaction';

export async function addReaction(
  messageId: string,
  emoji: string
): Promise<ApiSuccess<any>> {
  const response = await apiClient.post<ApiSuccess<any>>(
    `/api/messages/${messageId}/reactions`,
    { emoji }
  );
  return response.data;
}

export async function removeReaction(
  messageId: string,
  emoji: string
): Promise<void> {
  await apiClient.delete(`/api/messages/${messageId}/reactions/${encodeURIComponent(emoji)}`);
}

export async function getReactions(
  messageId: string
): Promise<ApiSuccess<ReactionGroup[]>> {
  const response = await apiClient.get<ApiSuccess<ReactionGroup[]>>(
    `/api/messages/${messageId}/reactions`
  );
  return response.data;
}
