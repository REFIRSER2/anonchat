import { apiClient } from './api.client';
import type { ApiSuccess } from '../types/api';
import type { EmojiPack, Emoji, RoomEmojiPack } from '../types/emoji';

export interface GetEmojiPacksParams {
  search?: string;
  cursor?: string;
  limit?: number;
  category?: 'reaction' | 'standard';
}

export interface EmojiPackWithEmojis extends EmojiPack {
  emojis: Emoji[];
}

export interface CreateEmojiPackParams {
  name: string;
  description?: string;
  thumbnailUrl: string;
  hashtags?: string[];
  category?: 'reaction' | 'standard';
  emojis: Array<{
    name: string;
    imageUrl: string;
    order: number;
  }>;
}

export async function getEmojiPacks(
  params?: GetEmojiPacksParams,
): Promise<ApiSuccess<EmojiPack[]>> {
  const response = await apiClient.get<ApiSuccess<EmojiPack[]>>(
    '/api/emoji/packs',
    { params },
  );
  return response.data;
}

export async function getEmojiPack(
  packId: string,
): Promise<ApiSuccess<EmojiPackWithEmojis>> {
  const response = await apiClient.get<ApiSuccess<EmojiPackWithEmojis>>(
    `/api/emoji/packs/${packId}`,
  );
  return response.data;
}

export async function createEmojiPack(
  params: CreateEmojiPackParams,
): Promise<ApiSuccess<EmojiPack>> {
  const response = await apiClient.post<ApiSuccess<EmojiPack>>(
    '/api/emoji/packs',
    params,
  );
  return response.data;
}

export async function deleteEmojiPack(
  packId: string,
): Promise<ApiSuccess<null>> {
  const response = await apiClient.delete<ApiSuccess<null>>(
    `/api/emoji/packs/${packId}`,
  );
  return response.data;
}

export async function getRoomEmojiPacks(
  roomId: string,
): Promise<ApiSuccess<RoomEmojiPack[]>> {
  const response = await apiClient.get<ApiSuccess<RoomEmojiPack[]>>(
    `/api/rooms/${roomId}/emoji-packs`,
  );
  return response.data;
}

export async function addRoomEmojiPack(
  roomId: string,
  packId: string,
): Promise<ApiSuccess<RoomEmojiPack>> {
  const response = await apiClient.post<ApiSuccess<RoomEmojiPack>>(
    `/api/rooms/${roomId}/emoji-packs`,
    { packId },
  );
  return response.data;
}

export async function removeRoomEmojiPack(
  roomId: string,
  packId: string,
): Promise<ApiSuccess<null>> {
  const response = await apiClient.delete<ApiSuccess<null>>(
    `/api/rooms/${roomId}/emoji-packs/${packId}`,
  );
  return response.data;
}

// ─── User Emoji Packs (Personal Collection) ────────────

export async function getMyEmojiPacks(): Promise<ApiSuccess<EmojiPackWithEmojis[]>> {
  const response = await apiClient.get<ApiSuccess<EmojiPackWithEmojis[]>>(
    '/api/emoji/my',
  );
  return response.data;
}

export async function addEmojiPackToMyCollection(
  packId: string,
): Promise<ApiSuccess<any>> {
  const response = await apiClient.post<ApiSuccess<any>>(
    `/api/emoji/my/${packId}`,
  );
  return response.data;
}

export async function removeEmojiPackFromMyCollection(
  packId: string,
): Promise<ApiSuccess<null>> {
  const response = await apiClient.delete<ApiSuccess<null>>(
    `/api/emoji/my/${packId}`,
  );
  return response.data;
}
