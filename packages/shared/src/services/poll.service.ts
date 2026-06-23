import { apiClient } from './api.client';
import type { ApiSuccess } from '../types/api';
import type { Poll, CreatePollParams } from '../types/poll';

export async function createPoll(
  roomId: string,
  params: CreatePollParams
): Promise<ApiSuccess<{ message: any; poll: Poll }>> {
  const response = await apiClient.post<ApiSuccess<{ message: any; poll: Poll }>>(
    `/api/rooms/${roomId}/polls`,
    params
  );
  return response.data;
}

export async function getPoll(pollId: string): Promise<ApiSuccess<Poll>> {
  const response = await apiClient.get<ApiSuccess<Poll>>(`/api/polls/${pollId}`);
  return response.data;
}

export async function getPollByMessageId(messageId: string): Promise<ApiSuccess<Poll>> {
  const response = await apiClient.get<ApiSuccess<Poll>>(`/api/polls/by-message/${messageId}`);
  return response.data;
}

export async function votePoll(
  pollId: string,
  optionIds: string[]
): Promise<ApiSuccess<Poll>> {
  const response = await apiClient.post<ApiSuccess<Poll>>(
    `/api/polls/${pollId}/vote`,
    { optionIds }
  );
  return response.data;
}
