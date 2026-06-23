import { apiClient } from './api.client';
import type { ApiSuccess } from '../types/api';
import type { Profile, NicknameHistoryItem, ProfileComment, ProfileLikeInfo, PrivacySettings, ShowcaseItem } from '../types/profile';

export async function getProfile(userId: string, profileType?: string): Promise<ApiSuccess<Profile>> {
  const params = profileType ? `?profileType=${profileType}` : '';
  const response = await apiClient.get<ApiSuccess<Profile>>(`/api/profiles/${userId}${params}`);
  return response.data;
}

export async function updateProfile(data: {
  bio?: string;
  bannerUrl?: string | null;
  statusText?: string;
}): Promise<ApiSuccess<Profile>> {
  const response = await apiClient.patch<ApiSuccess<Profile>>('/api/profiles/me', data);
  return response.data;
}

export async function getNicknameHistory(userId: string): Promise<ApiSuccess<NicknameHistoryItem[]>> {
  const response = await apiClient.get<ApiSuccess<NicknameHistoryItem[]>>(
    `/api/profiles/${userId}/nickname-history`
  );
  return response.data;
}

export async function addProfileComment(
  userId: string,
  content: string,
  authorNickname?: string,
  authorProfileType?: string,
  targetProfileType?: string,
): Promise<ApiSuccess<ProfileComment>> {
  const response = await apiClient.post<ApiSuccess<ProfileComment>>(
    `/api/profiles/${userId}/comments`,
    { content, authorNickname, authorProfileType, targetProfileType }
  );
  return response.data;
}

export interface ProfileCommentsResponse {
  data: ProfileComment[];
  meta: { cursor: string | null; hasMore: boolean };
}

export async function getProfileComments(
  userId: string,
  cursor?: string,
  profileType?: string,
): Promise<ProfileCommentsResponse> {
  const searchParams = new URLSearchParams();
  if (cursor) searchParams.set('cursor', cursor);
  if (profileType) searchParams.set('profileType', profileType);
  const qs = searchParams.toString();
  const response = await apiClient.get<ProfileCommentsResponse>(
    `/api/profiles/${userId}/comments${qs ? `?${qs}` : ''}`
  );
  return response.data;
}

export async function deleteProfileComment(commentId: string): Promise<void> {
  await apiClient.delete(`/api/profiles/comments/${commentId}`);
}

export async function getMyProfileComments(
  cursor?: string,
  profileType?: string,
): Promise<ProfileCommentsResponse> {
  const searchParams = new URLSearchParams();
  if (cursor) searchParams.set('cursor', cursor);
  if (profileType) searchParams.set('profileType', profileType);
  const qs = searchParams.toString();
  const response = await apiClient.get<ProfileCommentsResponse>(
    `/api/profiles/me/comments${qs ? `?${qs}` : ''}`
  );
  return response.data;
}

export async function toggleProfileLike(
  userId: string,
  profileType?: string,
): Promise<ApiSuccess<{ liked: boolean }>> {
  const params = profileType ? `?profileType=${profileType}` : '';
  const response = await apiClient.post<ApiSuccess<{ liked: boolean }>>(
    `/api/profiles/${userId}/like${params}`
  );
  return response.data;
}

export async function getProfileLikes(
  userId: string,
  profileType?: string,
): Promise<ApiSuccess<ProfileLikeInfo>> {
  const params = profileType ? `?profileType=${profileType}` : '';
  const response = await apiClient.get<ApiSuccess<ProfileLikeInfo>>(
    `/api/profiles/${userId}/likes${params}`
  );
  return response.data;
}

export async function getPrivacySettings(): Promise<ApiSuccess<PrivacySettings>> {
  const response = await apiClient.get<ApiSuccess<PrivacySettings>>('/api/profiles/privacy');
  return response.data;
}

export async function updatePrivacySettings(
  data: Partial<PrivacySettings>,
): Promise<ApiSuccess<PrivacySettings>> {
  const response = await apiClient.patch<ApiSuccess<PrivacySettings>>('/api/profiles/privacy', data);
  return response.data;
}

export async function getShowcaseItems(userId: string): Promise<ApiSuccess<ShowcaseItem[]>> {
  const response = await apiClient.get<ApiSuccess<ShowcaseItem[]>>(`/api/profiles/${userId}/showcase`);
  return response.data;
}

export async function addShowcaseItem(data: {
  type: 'photo' | 'post' | 'achievement';
  title?: string;
  description?: string;
  mediaUrl?: string;
  thumbnailUrl?: string;
}): Promise<ApiSuccess<ShowcaseItem>> {
  const response = await apiClient.post<ApiSuccess<ShowcaseItem>>('/api/profiles/showcase', data);
  return response.data;
}

export async function updateShowcaseItem(itemId: string, data: {
  title?: string;
  description?: string;
  sortOrder?: number;
}): Promise<ApiSuccess<ShowcaseItem>> {
  const response = await apiClient.patch<ApiSuccess<ShowcaseItem>>(`/api/profiles/showcase/${itemId}`, data);
  return response.data;
}

export async function deleteShowcaseItem(itemId: string): Promise<ApiSuccess<null>> {
  const response = await apiClient.delete<ApiSuccess<null>>(`/api/profiles/showcase/${itemId}`);
  return response.data;
}

export async function reorderShowcaseItems(itemIds: string[]): Promise<ApiSuccess<null>> {
  const response = await apiClient.patch<ApiSuccess<null>>('/api/profiles/showcase/reorder', { itemIds });
  return response.data;
}
