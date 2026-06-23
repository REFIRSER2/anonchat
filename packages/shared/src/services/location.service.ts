import { apiClient } from './api.client';
import type { ApiSuccess } from '../types/api';
import type { LocationSession } from '../types/location';

export const getLocationSessions = (roomId: string) =>
  apiClient.get<ApiSuccess<LocationSession[]>>(`/api/rooms/${roomId}/location-sessions`).then(r => r.data);

export const getLocationSession = (sessionId: string) =>
  apiClient.get<ApiSuccess<LocationSession>>(`/api/location-sessions/${sessionId}`).then(r => r.data);
