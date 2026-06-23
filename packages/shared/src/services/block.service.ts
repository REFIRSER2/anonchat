import { apiClient } from './api.client';
import type { ApiSuccess } from '../types/api';
import type { UserBlock } from '../types/block';

export async function blockUser(params: {
  blockedId: string;
  roomId: string;
}): Promise<ApiSuccess<UserBlock>> {
  const response = await apiClient.post<ApiSuccess<UserBlock>>(
    '/api/blocks',
    params,
  );
  return response.data;
}

export async function unblockUser(
  blockId: string,
): Promise<ApiSuccess<null>> {
  const response = await apiClient.delete<ApiSuccess<null>>(
    `/api/blocks/${blockId}`,
  );
  return response.data;
}

export async function getBlocks(): Promise<ApiSuccess<UserBlock[]>> {
  const response = await apiClient.get<ApiSuccess<UserBlock[]>>(
    '/api/blocks',
  );
  return response.data;
}
