import { apiClient } from './api.client';
import type { ApiSuccess } from '../types/api';
import type { User } from '../types/user';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface AuthResponse {
  user: User;
  tokens: TokenPair;
}

export async function sendCode(params: {
  phone: string;
  type: 'register' | 'login';
}): Promise<ApiSuccess<{ message: string }>> {
  const response = await apiClient.post<ApiSuccess<{ message: string }>>(
    '/api/auth/send-code',
    params,
  );
  return response.data;
}

export interface VerifyCodeResult {
  verified: boolean;
  existingAccount?: {
    uniqueTag: string;
    createdAt: string;
    nickname: string;
  };
}

export async function verifyCode(params: {
  phone: string;
  code: string;
  type: 'register' | 'login';
}): Promise<ApiSuccess<VerifyCodeResult>> {
  const response = await apiClient.post<ApiSuccess<VerifyCodeResult>>(
    '/api/auth/verify-code',
    params,
  );
  return response.data;
}

export async function deleteAccountByPhone(params: {
  phone: string;
}): Promise<ApiSuccess<{ message: string }>> {
  const response = await apiClient.delete<ApiSuccess<{ message: string }>>(
    '/api/auth/delete-account-by-phone',
    { data: params },
  );
  return response.data;
}

export async function register(params: {
  phone: string;
  password: string;
  nickname: string;
  gpsCountry?: string;
}): Promise<ApiSuccess<AuthResponse>> {
  const response = await apiClient.post<ApiSuccess<AuthResponse>>(
    '/api/auth/register',
    params,
  );
  return response.data;
}

export async function login(params: {
  phone: string;
  password: string;
}): Promise<ApiSuccess<AuthResponse>> {
  console.log(`[Auth] login → ${apiClient.defaults.baseURL}/api/auth/login`);
  const response = await apiClient.post<ApiSuccess<AuthResponse>>(
    '/api/auth/login',
    params,
  );
  return response.data;
}

export async function refreshSession(refreshToken: string): Promise<ApiSuccess<AuthResponse>> {
  const response = await apiClient.post<ApiSuccess<AuthResponse>>(
    '/api/auth/refresh',
    { refreshToken },
  );
  return response.data;
}
