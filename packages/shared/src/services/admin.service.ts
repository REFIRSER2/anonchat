import { apiClient } from './api.client';
import type { ApiSuccess } from '../types/api';
import type { AdminStats, AdminUser, AdminRoom, Report, AppBanner, AdminEmojiPack, UserBanRecord, BanDuration, UserReportHistory, UserWarning, UserWarningsResponse, AppNotice } from '../types/admin';

export const getAdminStats = () =>
  apiClient.get<ApiSuccess<AdminStats>>('/api/admin/stats').then(r => r.data);

export const getAdminUsers = (params?: { page?: number; limit?: number; search?: string }) =>
  apiClient.get<ApiSuccess<AdminUser[]>>('/api/admin/users', { params }).then(r => r.data);

export const toggleAdminStatus = (userId: string, isAdmin: boolean) =>
  apiClient.patch<ApiSuccess<void>>(`/api/admin/users/${userId}/admin`, { isAdmin }).then(r => r.data);

export const suspendUser = (userId: string) =>
  apiClient.patch<ApiSuccess<void>>(`/api/admin/users/${userId}/suspend`).then(r => r.data);

export const unsuspendUser = (userId: string) =>
  apiClient.patch<ApiSuccess<void>>(`/api/admin/users/${userId}/unsuspend`).then(r => r.data);

export const getAdminRooms = (params?: { page?: number; limit?: number; search?: string }) =>
  apiClient.get<ApiSuccess<AdminRoom[]>>('/api/admin/rooms', { params }).then(r => r.data);

export const forceDeleteRoom = (roomId: string) =>
  apiClient.delete<ApiSuccess<void>>(`/api/admin/rooms/${roomId}`).then(r => r.data);

export const getReports = (params?: { page?: number; limit?: number; status?: string }) =>
  apiClient.get<ApiSuccess<Report[]>>('/api/admin/reports', { params }).then(r => r.data);

export const resolveReport = (reportId: string, status: 'resolved' | 'dismissed') =>
  apiClient.patch<ApiSuccess<Report>>(`/api/admin/reports/${reportId}`, { status }).then(r => r.data);

export const createReport = (targetType: string, targetId: string, reason: string) =>
  apiClient.post<ApiSuccess<Report>>('/api/reports', { targetType, targetId, reason }).then(r => r.data);

export const getMyReports = (page?: number, limit?: number) =>
  apiClient.get<ApiSuccess<Report[]>>('/api/reports/my', {
    params: { page: page ?? 1, limit: limit ?? 20 },
  }).then(r => r.data);

// ─── App Banners ──────────────────────────────────────

export const getAppBanners = () =>
  apiClient.get<ApiSuccess<AppBanner[]>>('/api/admin/banners').then(r => r.data);

export const getActiveBanners = () =>
  apiClient.get<ApiSuccess<AppBanner[]>>('/api/banners/active').then(r => r.data);

export const createAppBanner = (data: { title: string; imageUrl: string; linkUrl?: string; order?: number; expiresAt?: string }) =>
  apiClient.post<ApiSuccess<AppBanner>>('/api/admin/banners', data).then(r => r.data);

export const updateAppBanner = (bannerId: string, data: Partial<{ title: string; imageUrl: string; linkUrl: string | null; isActive: boolean; order: number; expiresAt: string | null }>) =>
  apiClient.patch<ApiSuccess<AppBanner>>(`/api/admin/banners/${bannerId}`, data).then(r => r.data);

export const deleteAppBanner = (bannerId: string) =>
  apiClient.delete<ApiSuccess<void>>(`/api/admin/banners/${bannerId}`).then(r => r.data);

export const trackBannerClick = (bannerId: string) =>
  apiClient.post<{ success: boolean }>(`/api/banners/${bannerId}/click`).then(r => r.data);

export const getBannerClickStats = (bannerId: string) =>
  apiClient.get<ApiSuccess<{ totalClicks: number; uniqueClicks: number }>>(`/api/admin/banners/${bannerId}/clicks`).then(r => r.data);

// ─── Admin Emoji Packs ────────────────────────────────

export const getAdminEmojiPacks = (params?: { page?: number; limit?: number; search?: string }) =>
  apiClient.get<ApiSuccess<AdminEmojiPack[]>>('/api/admin/emoji-packs', { params }).then(r => r.data);

export const toggleEmojiPackApproval = (packId: string, isApproved: boolean) =>
  apiClient.patch<ApiSuccess<void>>(`/api/admin/emoji-packs/${packId}`, { isApproved }).then(r => r.data);

export const adminDeleteEmojiPack = (packId: string) =>
  apiClient.delete<ApiSuccess<void>>(`/api/admin/emoji-packs/${packId}`).then(r => r.data);

// ─── Admin Room Monitoring ──────────────────────────────

export interface MonitorMessage {
  id: string;
  content: string;
  senderNickname: string;
  senderUserId: string;
  type: string;
  createdAt: string;
}

export interface RoomSessionInfo {
  room: {
    id: string;
    title: string;
    memberCount: number;
    createdAt: string;
  };
  totalMessages: number;
  recentMembers: {
    nickname: string;
    role: string;
    joinedAt: string;
    isBanned: boolean;
  }[];
}

export const getRoomMonitorMessages = (roomId: string, page?: number, limit?: number) =>
  apiClient.get<ApiSuccess<MonitorMessage[]>>(`/api/admin/rooms/${roomId}/messages`, {
    params: { page: page ?? 1, limit: limit ?? 20 },
  }).then(r => r.data);

export const getRoomSessions = (roomId: string) =>
  apiClient.get<ApiSuccess<RoomSessionInfo>>(`/api/admin/rooms/${roomId}/sessions`).then(r => r.data);

export const exportRoomChatLog = (roomId: string) =>
  apiClient.get(`/api/admin/rooms/${roomId}/chat-log-export`, { responseType: 'blob' }).then(r => r.data);

// ─── Admin Room Thread Monitoring ──────────────────────

export interface AdminThreadItem {
  id: string;
  title: string;
  creatorId: string;
  messageCount: number;
  lastActiveAt: string;
  createdAt: string;
  isArchived: boolean;
}

export interface AdminThreadMessageItem {
  id: string;
  senderNickname: string;
  senderUserId: string;
  type: string;
  content: string;
  createdAt: string;
}

export const getRoomThreads = (roomId: string) =>
  apiClient.get<ApiSuccess<AdminThreadItem[]>>(`/api/admin/rooms/${roomId}/threads`).then(r => r.data);

export const getAdminThreadMessages = (threadId: string) =>
  apiClient.get<ApiSuccess<AdminThreadMessageItem[]>>(`/api/admin/threads/${threadId}/messages`).then(r => r.data);

// ─── Admin Ban Management ──────────────────────────────

export const banUser = (userId: string, banType: string, reason: string, duration?: BanDuration) =>
  apiClient.post<ApiSuccess<UserBanRecord>>(`/api/admin/users/${userId}/bans`, { banType, reason, duration }).then(r => r.data);

export const getUserBans = (userId: string, activeOnly?: boolean) =>
  apiClient.get<ApiSuccess<UserBanRecord[]>>(`/api/admin/users/${userId}/bans`, { params: { activeOnly } }).then(r => r.data);

export const liftBan = (banId: string) =>
  apiClient.patch<ApiSuccess<UserBanRecord>>(`/api/admin/bans/${banId}/lift`).then(r => r.data);

// ─── User Report History ──────────────────────────────

export const getUserReportHistory = (userId: string, page?: number, limit?: number) =>
  apiClient.get<ApiSuccess<UserReportHistory>>(`/api/admin/users/${userId}/report-history`, {
    params: { page: page ?? 1, limit: limit ?? 20 },
  }).then(r => r.data);

// ─── User Warning System ──────────────────────────────

export const issueWarning = (userId: string, reason: string) =>
  apiClient.post<ApiSuccess<UserWarning>>(`/api/admin/users/${userId}/warnings`, { reason }).then(r => r.data);

export const getUserWarnings = (userId: string, page?: number, limit?: number) =>
  apiClient.get<ApiSuccess<UserWarningsResponse>>(`/api/admin/users/${userId}/warnings`, {
    params: { page: page ?? 1, limit: limit ?? 20 },
  }).then(r => r.data);

// ─── App Notices ─────────────────────────────────────

export const getActiveNotices = (page?: number, limit?: number) =>
  apiClient.get<ApiSuccess<AppNotice[]>>('/api/notices', {
    params: { page: page ?? 1, limit: limit ?? 10 },
  }).then(r => r.data);

export const getPinnedNotices = () =>
  apiClient.get<ApiSuccess<AppNotice[]>>('/api/notices/pinned').then(r => r.data);

export const getNoticeById = (noticeId: string) =>
  apiClient.get<ApiSuccess<AppNotice>>(`/api/notices/${noticeId}`).then(r => r.data);

export const getAdminNotices = (page?: number, limit?: number) =>
  apiClient.get<ApiSuccess<AppNotice[]>>('/api/admin/notices', {
    params: { page: page ?? 1, limit: limit ?? 20 },
  }).then(r => r.data);

export const createNotice = (data: { title: string; content: string; type?: string; isPinned?: boolean; priority?: number }) =>
  apiClient.post<ApiSuccess<AppNotice>>('/api/admin/notices', data).then(r => r.data);

export const updateNotice = (noticeId: string, data: Partial<{ title: string; content: string; type: string; isPinned: boolean; isActive: boolean; priority: number }>) =>
  apiClient.patch<ApiSuccess<AppNotice>>(`/api/admin/notices/${noticeId}`, data).then(r => r.data);

export const deleteNotice = (noticeId: string) =>
  apiClient.delete<ApiSuccess<{ message: string }>>(`/api/admin/notices/${noticeId}`).then(r => r.data);

export const toggleNoticePin = (noticeId: string) =>
  apiClient.patch<ApiSuccess<AppNotice>>(`/api/admin/notices/${noticeId}/pin`).then(r => r.data);

// ─── App Config ─────────────────────────────────────

export const getAppConfig = () =>
  apiClient.get<ApiSuccess<Record<string, string>>>('/api/admin/config').then(r => r.data);

export const updateAppConfig = (key: string, value: string) =>
  apiClient.patch<ApiSuccess<{ key: string; value: string }>>('/api/admin/config', { key, value }).then(r => r.data);

export const getBannerRotationInterval = () =>
  apiClient.get<ApiSuccess<{ interval: number }>>('/api/config/banner-rotation').then(r => r.data);
