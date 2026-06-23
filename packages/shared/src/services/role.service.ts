import { apiClient } from './api.client';
import type { ApiSuccess } from '../types/api';
import type { Role } from '../types/role';

export interface CreateRoleParams {
  name: string;
  color?: string;
  permissions?: Record<string, boolean>;
}

export interface UpdateRoleParams {
  name?: string;
  color?: string;
  permissions?: Record<string, boolean>;
  position?: number;
}

export async function getRoomRoles(
  roomId: string,
): Promise<ApiSuccess<Role[]>> {
  const response = await apiClient.get<ApiSuccess<Role[]>>(
    `/api/rooms/${roomId}/roles`,
  );
  return response.data;
}

export async function createRole(
  roomId: string,
  params: CreateRoleParams,
): Promise<ApiSuccess<Role>> {
  const response = await apiClient.post<ApiSuccess<Role>>(
    `/api/rooms/${roomId}/roles`,
    params,
  );
  return response.data;
}

export async function updateRole(
  roomId: string,
  roleId: string,
  params: UpdateRoleParams,
): Promise<ApiSuccess<Role>> {
  const response = await apiClient.patch<ApiSuccess<Role>>(
    `/api/rooms/${roomId}/roles/${roleId}`,
    params,
  );
  return response.data;
}

export async function deleteRole(
  roomId: string,
  roleId: string,
): Promise<ApiSuccess<null>> {
  const response = await apiClient.delete<ApiSuccess<null>>(
    `/api/rooms/${roomId}/roles/${roleId}`,
  );
  return response.data;
}

export async function assignRole(
  roomId: string,
  roleId: string,
  userId: string,
): Promise<ApiSuccess<null>> {
  const response = await apiClient.post<ApiSuccess<null>>(
    `/api/rooms/${roomId}/roles/${roleId}/assign/${userId}`,
  );
  return response.data;
}

export async function removeRoleFromMember(
  roomId: string,
  userId: string,
): Promise<ApiSuccess<null>> {
  const response = await apiClient.delete<ApiSuccess<null>>(
    `/api/rooms/${roomId}/roles/assign/${userId}`,
  );
  return response.data;
}
