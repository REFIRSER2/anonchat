import { apiClient } from './api.client';
import type { ApiSuccess } from '../types/api';
import type { VoiceChannel, IceServerConfig } from '../types/voice';

/** Get all voice channels for a room */
export async function getVoiceChannels(roomId: string): Promise<ApiSuccess<VoiceChannel[]>> {
  const response = await apiClient.get<ApiSuccess<VoiceChannel[]>>(
    `/api/rooms/${roomId}/voice-channels`,
  );
  return response.data;
}

/** Create a new voice channel */
export async function createVoiceChannel(
  roomId: string,
  name: string,
  maxParticipants?: number,
): Promise<ApiSuccess<VoiceChannel>> {
  const response = await apiClient.post<ApiSuccess<VoiceChannel>>(
    `/api/rooms/${roomId}/voice-channels`,
    { name, maxParticipants },
  );
  return response.data;
}

/** Update a voice channel */
export async function updateVoiceChannel(
  channelId: string,
  updates: { name?: string; maxParticipants?: number },
): Promise<ApiSuccess<VoiceChannel>> {
  const response = await apiClient.put<ApiSuccess<VoiceChannel>>(
    `/api/voice-channels/${channelId}`,
    updates,
  );
  return response.data;
}

/** Delete a voice channel */
export async function deleteVoiceChannel(channelId: string): Promise<void> {
  await apiClient.delete(`/api/voice-channels/${channelId}`);
}

/** Get ICE server configuration */
export async function getIceServers(): Promise<ApiSuccess<{ iceServers: IceServerConfig[] }>> {
  const response = await apiClient.get<ApiSuccess<{ iceServers: IceServerConfig[] }>>(
    '/api/voice/ice-servers',
  );
  return response.data;
}
