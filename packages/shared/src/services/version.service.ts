import { apiClient } from './api.client';
import type { ApiSuccess } from '../types/api';

export interface AppVersionInfo {
  version: string;
  buildTime: string;
}

export async function getAppVersion(): Promise<ApiSuccess<AppVersionInfo>> {
  const res = await apiClient.get<ApiSuccess<AppVersionInfo>>('/api/version');
  return res.data;
}
