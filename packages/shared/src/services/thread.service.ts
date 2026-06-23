import { apiClient } from './api.client';
import type { ApiSuccess, ApiSuccessMeta } from '../types/api';
import type { Thread, ThreadMessage, MentionCandidate, ThreadMemberPermission } from '../types/thread';

export async function getThreads(
  roomId: string
): Promise<ApiSuccess<Thread[]>> {
  const response = await apiClient.get<ApiSuccess<Thread[]>>(
    `/api/rooms/${roomId}/threads`
  );
  return response.data;
}

export async function getThread(
  threadId: string
): Promise<ApiSuccess<Thread>> {
  const response = await apiClient.get<ApiSuccess<Thread>>(
    `/api/threads/${threadId}`
  );
  return response.data;
}

export async function createThread(
  roomId: string,
  parentMessageId: string,
  title: string
): Promise<ApiSuccess<Thread>> {
  const response = await apiClient.post<ApiSuccess<Thread>>(
    `/api/rooms/${roomId}/threads`,
    { parentMessageId, title }
  );
  return response.data;
}

export async function createStandaloneThread(
  roomId: string,
  title: string
): Promise<ApiSuccess<Thread>> {
  const response = await apiClient.post<ApiSuccess<Thread>>(
    `/api/rooms/${roomId}/threads/create`,
    { title }
  );
  return response.data;
}

export async function getThreadMessages(
  threadId: string,
  params?: { cursor?: string; limit?: number }
): Promise<ApiSuccess<ThreadMessage[]> & { meta?: ApiSuccessMeta }> {
  const response = await apiClient.get<ApiSuccess<ThreadMessage[]>>(
    `/api/threads/${threadId}/messages`,
    { params }
  );
  return response.data;
}

export async function sendThreadMessage(
  threadId: string,
  data: { type: string; content: string; metadata?: Record<string, any>; replyToId?: string }
): Promise<ApiSuccess<ThreadMessage>> {
  const response = await apiClient.post<ApiSuccess<ThreadMessage>>(
    `/api/threads/${threadId}/messages`,
    data
  );
  return response.data;
}

export async function updateThread(
  threadId: string,
  data: { title?: string; isArchived?: boolean }
): Promise<ApiSuccess<Thread>> {
  const response = await apiClient.patch<ApiSuccess<Thread>>(
    `/api/threads/${threadId}`,
    data
  );
  return response.data;
}

export async function getMentionCandidates(
  roomId: string
): Promise<ApiSuccess<MentionCandidate>> {
  const response = await apiClient.get<ApiSuccess<MentionCandidate>>(
    `/api/rooms/${roomId}/mentions`
  );
  return response.data;
}

export async function getThreadMembers(
  threadId: string
): Promise<ApiSuccess<ThreadMemberPermission[]>> {
  const response = await apiClient.get<ApiSuccess<ThreadMemberPermission[]>>(
    `/api/threads/${threadId}/members`
  );
  return response.data;
}

export async function updateThreadMemberPermission(
  threadId: string,
  userId: string,
  permissions: { canView?: boolean; canJoin?: boolean; canSend?: boolean }
): Promise<ApiSuccess<any>> {
  const response = await apiClient.patch<ApiSuccess<any>>(
    `/api/threads/${threadId}/members/${userId}/permissions`,
    permissions
  );
  return response.data;
}

export async function addThreadMember(
  threadId: string,
  userId: string
): Promise<ApiSuccess<any>> {
  const response = await apiClient.post<ApiSuccess<any>>(
    `/api/threads/${threadId}/members`,
    { userId }
  );
  return response.data;
}

export async function removeThreadMember(
  threadId: string,
  userId: string
): Promise<ApiSuccess<any>> {
  const response = await apiClient.delete<ApiSuccess<any>>(
    `/api/threads/${threadId}/members/${userId}`
  );
  return response.data;
}
