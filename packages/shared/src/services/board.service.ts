import { apiClient } from './api.client';
import type { ApiSuccess } from '../types/api';
import type { Board, BoardPost, BoardComment, BoardPostFilter, BoardBan, BoardAd, BoardAdStats, BoardCategory } from '../types/board';

// ═══════════════════════════════════════════════════════
// Board CRUD
// ═══════════════════════════════════════════════════════

export async function getBoards(
  params?: { page?: number; limit?: number; search?: string },
): Promise<ApiSuccess<Board[]>> {
  const response = await apiClient.get<ApiSuccess<Board[]>>('/api/boards', {
    params,
  });
  return response.data;
}

export async function getBoard(boardId: string): Promise<ApiSuccess<Board>> {
  const response = await apiClient.get<ApiSuccess<Board>>(
    `/api/boards/${boardId}`,
  );
  return response.data;
}

export async function getBoardStaff(
  boardId: string,
): Promise<ApiSuccess<{ id: string; userId: string; role: string; joinedAt: string; user?: { id: string; nickname: string; avatarUrl: string | null; uniqueTag: string } }[]>> {
  const response = await apiClient.get<ApiSuccess<{ id: string; userId: string; role: string; joinedAt: string; user?: { id: string; nickname: string; avatarUrl: string | null; uniqueTag: string } }[]>>(
    `/api/boards/${boardId}/staff`,
  );
  return response.data;
}

export async function requestBoard(
  data: { name: string; description?: string; iconUrl?: string; categoryId?: string },
): Promise<ApiSuccess<Board>> {
  const response = await apiClient.post<ApiSuccess<Board>>(
    '/api/boards',
    data,
  );
  return response.data;
}

export async function voteForBoardApproval(
  boardId: string,
): Promise<ApiSuccess<Board>> {
  const response = await apiClient.post<ApiSuccess<Board>>(
    `/api/boards/${boardId}/approval-vote`,
  );
  return response.data;
}

export async function getBoardApprovalStatus(
  boardId: string,
): Promise<ApiSuccess<{ approvalVotes: number; approvalThreshold: number; isApproved: boolean; hasVoted: boolean }>> {
  const response = await apiClient.get<ApiSuccess<any>>(
    `/api/boards/${boardId}/approval-status`,
  );
  return response.data;
}

export async function updateBoard(
  boardId: string,
  data: Partial<Pick<Board, 'name' | 'description' | 'iconUrl' | 'bannerUrl' | 'announcement' | 'hotThreshold'>>,
): Promise<ApiSuccess<Board>> {
  const response = await apiClient.patch<ApiSuccess<Board>>(
    `/api/boards/${boardId}`,
    data,
  );
  return response.data;
}

export async function deleteBoard(
  boardId: string,
): Promise<ApiSuccess<{ message: string }>> {
  const response = await apiClient.delete<ApiSuccess<{ message: string }>>(
    `/api/boards/${boardId}`,
  );
  return response.data;
}

// ═══════════════════════════════════════════════════════
// Board Bans
// ═══════════════════════════════════════════════════════

export async function banBoardUser(
  boardId: string,
  userId: string,
  reason?: string,
): Promise<ApiSuccess<BoardBan>> {
  const response = await apiClient.post<ApiSuccess<BoardBan>>(
    `/api/boards/${boardId}/ban`,
    { userId, reason },
  );
  return response.data;
}

export async function unbanBoardUser(
  boardId: string,
  userId: string,
): Promise<ApiSuccess<{ message: string }>> {
  const response = await apiClient.post<ApiSuccess<{ message: string }>>(
    `/api/boards/${boardId}/unban`,
    { userId },
  );
  return response.data;
}

export async function getBannedUsers(
  boardId: string,
  params?: { page?: number; limit?: number },
): Promise<ApiSuccess<BoardBan[]>> {
  const response = await apiClient.get<ApiSuccess<BoardBan[]>>(
    `/api/boards/${boardId}/bans`,
    { params },
  );
  return response.data;
}

// ═══════════════════════════════════════════════════════
// Board Ads
// ═══════════════════════════════════════════════════════

export async function getActiveAd(
  boardId: string,
): Promise<ApiSuccess<BoardAd | null>> {
  const response = await apiClient.get<ApiSuccess<BoardAd | null>>(
    `/api/boards/${boardId}/ads`,
  );
  return response.data;
}

export async function getAllAds(
  boardId: string,
): Promise<ApiSuccess<BoardAd[]>> {
  const response = await apiClient.get<ApiSuccess<BoardAd[]>>(
    `/api/boards/${boardId}/ads/all`,
  );
  return response.data;
}

export async function getAdStats(
  boardId: string,
): Promise<ApiSuccess<BoardAdStats>> {
  const response = await apiClient.get<ApiSuccess<BoardAdStats>>(
    `/api/boards/${boardId}/ads/stats`,
  );
  return response.data;
}

export async function createBoardAd(
  boardId: string,
  data: { imageUrl: string; linkUrl: string; title?: string },
): Promise<ApiSuccess<BoardAd>> {
  const response = await apiClient.post<ApiSuccess<BoardAd>>(
    `/api/boards/${boardId}/ads`,
    data,
  );
  return response.data;
}

export async function updateBoardAd(
  boardId: string,
  adId: string,
  data: { imageUrl?: string; linkUrl?: string; title?: string; isActive?: boolean },
): Promise<ApiSuccess<BoardAd>> {
  const response = await apiClient.patch<ApiSuccess<BoardAd>>(
    `/api/boards/${boardId}/ads/${adId}`,
    data,
  );
  return response.data;
}

export async function deleteBoardAd(
  boardId: string,
  adId: string,
): Promise<ApiSuccess<{ message: string }>> {
  const response = await apiClient.delete<ApiSuccess<{ message: string }>>(
    `/api/boards/${boardId}/ads/${adId}`,
  );
  return response.data;
}

export async function trackAdClick(
  adId: string,
): Promise<ApiSuccess<{ message: string }>> {
  const response = await apiClient.post<ApiSuccess<{ message: string }>>(
    `/api/boards/ads/${adId}/click`,
  );
  return response.data;
}

// ═══════════════════════════════════════════════════════
// Posts
// ═══════════════════════════════════════════════════════

export async function getBoardPosts(
  boardId: string,
  params?: { page?: number; limit?: number; filter?: BoardPostFilter },
): Promise<ApiSuccess<BoardPost[]>> {
  const response = await apiClient.get<ApiSuccess<BoardPost[]>>(
    `/api/boards/${boardId}/posts`,
    { params },
  );
  return response.data;
}

export async function getBoardPost(
  postId: string,
): Promise<ApiSuccess<BoardPost>> {
  const response = await apiClient.get<ApiSuccess<BoardPost>>(
    `/api/boards/posts/${postId}`,
  );
  return response.data;
}

export async function createBoardPost(
  boardId: string,
  data: { title: string; content: string; password?: string },
): Promise<ApiSuccess<BoardPost>> {
  const response = await apiClient.post<ApiSuccess<BoardPost>>(
    `/api/boards/${boardId}/posts`,
    data,
  );
  return response.data;
}

export async function updateBoardPost(
  postId: string,
  data: { title?: string; content?: string; password?: string },
): Promise<ApiSuccess<BoardPost>> {
  const response = await apiClient.patch<ApiSuccess<BoardPost>>(
    `/api/boards/posts/${postId}`,
    data,
  );
  return response.data;
}

export async function deleteBoardPost(
  postId: string,
  password?: string,
): Promise<ApiSuccess<{ message: string }>> {
  const response = await apiClient.delete<ApiSuccess<{ message: string }>>(
    `/api/boards/posts/${postId}`,
    password ? { data: { password } } : undefined,
  );
  return response.data;
}

export async function verifyPostPassword(
  postId: string,
  password: string,
): Promise<ApiSuccess<{ verified: boolean }>> {
  const response = await apiClient.post<ApiSuccess<{ verified: boolean }>>(
    `/api/boards/posts/${postId}/verify-password`,
    { password },
  );
  return response.data;
}

export async function togglePostPin(
  postId: string,
): Promise<ApiSuccess<BoardPost>> {
  const response = await apiClient.patch<ApiSuccess<BoardPost>>(
    `/api/boards/posts/${postId}/pin`,
  );
  return response.data;
}

export async function togglePostHidden(
  postId: string,
): Promise<ApiSuccess<BoardPost>> {
  const response = await apiClient.patch<ApiSuccess<BoardPost>>(
    `/api/boards/posts/${postId}/hidden`,
  );
  return response.data;
}

// ═══════════════════════════════════════════════════════
// Voting
// ═══════════════════════════════════════════════════════

export async function voteBoardPost(
  postId: string,
): Promise<ApiSuccess<{ voted: boolean; voteCount: number }>> {
  const response = await apiClient.post<ApiSuccess<{ voted: boolean; voteCount: number }>>(
    `/api/boards/posts/${postId}/vote`,
  );
  return response.data;
}

export async function getVoteStatus(
  postId: string,
): Promise<ApiSuccess<{ voted: boolean }>> {
  const response = await apiClient.get<ApiSuccess<{ voted: boolean }>>(
    `/api/boards/posts/${postId}/vote-status`,
  );
  return response.data;
}

// ═══════════════════════════════════════════════════════
// Comments
// ═══════════════════════════════════════════════════════

export async function getBoardComments(
  postId: string,
  params?: { page?: number; limit?: number },
): Promise<ApiSuccess<BoardComment[]>> {
  const response = await apiClient.get<ApiSuccess<BoardComment[]>>(
    `/api/boards/posts/${postId}/comments`,
    { params },
  );
  return response.data;
}

export async function addBoardComment(
  postId: string,
  content: string,
): Promise<ApiSuccess<BoardComment>> {
  const response = await apiClient.post<ApiSuccess<BoardComment>>(
    `/api/boards/posts/${postId}/comments`,
    { content },
  );
  return response.data;
}

export async function deleteBoardComment(
  commentId: string,
): Promise<ApiSuccess<{ message: string }>> {
  const response = await apiClient.delete<ApiSuccess<{ message: string }>>(
    `/api/boards/comments/${commentId}`,
  );
  return response.data;
}

// ═══════════════════════════════════════════════════════
// Search
// ═══════════════════════════════════════════════════════

export async function searchBoardPosts(
  params: { q: string; page?: number; limit?: number },
): Promise<ApiSuccess<(BoardPost & { boardName?: string; boardIconUrl?: string | null; board?: { id: string; name: string; iconUrl: string | null } })[]>> {
  const response = await apiClient.get<ApiSuccess<(BoardPost & { boardName?: string; boardIconUrl?: string | null; board?: { id: string; name: string; iconUrl: string | null } })[]>>(
    '/api/boards/search/posts',
    { params },
  );
  return response.data;
}

// ═══════════════════════════════════════════════════════
// Role Check
// ═══════════════════════════════════════════════════════

export async function checkIsAppAdmin(): Promise<ApiSuccess<{ isAppAdmin: boolean }>> {
  const response = await apiClient.get<ApiSuccess<{ isAppAdmin: boolean }>>(
    '/api/boards/me/is-admin',
  );
  return response.data;
}

// ═══════════════════════════════════════════════════════
// Admin
// ═══════════════════════════════════════════════════════

export async function getPendingBoards(
  params?: { page?: number; limit?: number },
): Promise<ApiSuccess<Board[]>> {
  const response = await apiClient.get<ApiSuccess<Board[]>>(
    '/api/boards/admin/pending',
    { params },
  );
  return response.data;
}

export async function approveBoard(
  boardId: string,
): Promise<ApiSuccess<Board>> {
  const response = await apiClient.post<ApiSuccess<Board>>(
    `/api/boards/admin/${boardId}/approve`,
  );
  return response.data;
}

export async function rejectBoard(
  boardId: string,
): Promise<ApiSuccess<{ message: string }>> {
  const response = await apiClient.post<ApiSuccess<{ message: string }>>(
    `/api/boards/admin/${boardId}/reject`,
  );
  return response.data;
}

// ═══════════════════════════════════════════════════════
// Board Categories
// ═══════════════════════════════════════════════════════

export async function getBoardCategories(): Promise<ApiSuccess<BoardCategory[]>> {
  const response = await apiClient.get<ApiSuccess<BoardCategory[]>>(
    '/api/boards/categories',
  );
  return response.data;
}

export async function createBoardCategory(
  data: { name: string; displayOrder?: number },
): Promise<ApiSuccess<BoardCategory>> {
  const response = await apiClient.post<ApiSuccess<BoardCategory>>(
    '/api/boards/categories',
    data,
  );
  return response.data;
}

export async function updateBoardCategory(
  categoryId: string,
  data: { name?: string; displayOrder?: number; isActive?: boolean },
): Promise<ApiSuccess<BoardCategory>> {
  const response = await apiClient.patch<ApiSuccess<BoardCategory>>(
    `/api/boards/categories/${categoryId}`,
    data,
  );
  return response.data;
}

export async function deleteBoardCategory(
  categoryId: string,
): Promise<ApiSuccess<{ message: string }>> {
  const response = await apiClient.delete<ApiSuccess<{ message: string }>>(
    `/api/boards/categories/${categoryId}`,
  );
  return response.data;
}

export async function assignBoardToCategory(
  boardId: string,
  categoryId: string,
): Promise<ApiSuccess<{ message: string }>> {
  const response = await apiClient.post<ApiSuccess<{ message: string }>>(
    `/api/boards/categories/${categoryId}/assign`,
    { boardId },
  );
  return response.data;
}

export async function removeBoardFromCategory(
  boardId: string,
): Promise<ApiSuccess<{ message: string }>> {
  const response = await apiClient.post<ApiSuccess<{ message: string }>>(
    '/api/boards/categories/unassign',
    { boardId },
  );
  return response.data;
}
