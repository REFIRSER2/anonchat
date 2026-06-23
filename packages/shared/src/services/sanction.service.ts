import { apiClient } from './api.client';
import type { ApiSuccess } from '../types/api';
import type { MySanctionWarning, MySanctionBan, UnreadSanctionCount } from '../types/sanction';

export const getMyWarnings = () =>
  apiClient.get<ApiSuccess<MySanctionWarning[]>>('/api/sanctions/warnings').then(r => r.data);

export const getMyBans = () =>
  apiClient.get<ApiSuccess<MySanctionBan[]>>('/api/sanctions/bans').then(r => r.data);

export const markWarningsRead = () =>
  apiClient.patch<ApiSuccess<void>>('/api/sanctions/warnings/read').then(r => r.data);

export const markBansRead = () =>
  apiClient.patch<ApiSuccess<void>>('/api/sanctions/bans/read').then(r => r.data);

export const getUnreadSanctionCount = () =>
  apiClient.get<ApiSuccess<UnreadSanctionCount>>('/api/sanctions/unread-count').then(r => r.data);

/** Fetch the current user's active bans (for inline ban display). */
export const getMyActiveBans = () =>
  apiClient.get<ApiSuccess<MySanctionBan[]>>('/api/users/me/active-bans').then(r => r.data);
