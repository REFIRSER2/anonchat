import { apiClient } from './api.client';
import type { ApiSuccess, ApiSuccessMeta } from '../types/api';
import type {
  AiProviderSetting,
  AiConversation,
  AiMessage,
} from '../types/ai';

// ─── Providers ─────────────────────────────────────────

export async function getAiProviders(): Promise<ApiSuccess<AiProviderSetting[]>> {
  const res = await apiClient.get<ApiSuccess<AiProviderSetting[]>>('/api/ai/providers');
  return res.data;
}

export async function upsertAiProvider(
  provider: string,
  data: { name: string; config: any; isActive?: boolean },
): Promise<ApiSuccess<AiProviderSetting>> {
  const res = await apiClient.put<ApiSuccess<AiProviderSetting>>(
    `/api/ai/providers/${provider}`,
    data,
  );
  return res.data;
}

export async function deleteAiProvider(provider: string): Promise<void> {
  await apiClient.delete(`/api/ai/providers/${provider}`);
}

// ─── ChatGPT OAuth (PKCE) ────────────────────────────────

export async function chatgptOAuthStart(): Promise<
  ApiSuccess<{ authUrl: string; state: string }>
> {
  const res = await apiClient.post<ApiSuccess<{ authUrl: string; state: string }>>(
    '/api/ai/oauth/chatgpt/start',
  );
  return res.data;
}

export async function chatgptOAuthCallback(
  code: string,
): Promise<ApiSuccess<{ email: string }>> {
  const res = await apiClient.post<ApiSuccess<{ email: string }>>(
    '/api/ai/oauth/chatgpt/callback',
    { code },
  );
  return res.data;
}

export async function chatgptOAuthStatus(): Promise<
  ApiSuccess<{ connected: boolean; email?: string }>
> {
  const res = await apiClient.get<ApiSuccess<{ connected: boolean; email?: string }>>(
    '/api/ai/oauth/chatgpt/status',
  );
  return res.data;
}

export async function chatgptOAuthDisconnect(): Promise<void> {
  await apiClient.delete('/api/ai/oauth/chatgpt/disconnect');
}

// ─── Conversations ─────────────────────────────────────

export async function getAiConversations(
  cursor?: string,
  limit?: number,
): Promise<{ data: AiConversation[]; meta: { cursor: string | null; hasMore: boolean } }> {
  const res = await apiClient.get('/api/ai/conversations', {
    params: { cursor, limit },
  });
  return res.data;
}

export async function createAiConversation(data: {
  provider: string;
  title: string;
  model?: string;
}): Promise<ApiSuccess<AiConversation>> {
  const res = await apiClient.post<ApiSuccess<AiConversation>>(
    '/api/ai/conversations',
    data,
  );
  return res.data;
}

export async function getAiConversation(
  id: string,
): Promise<ApiSuccess<AiConversation>> {
  const res = await apiClient.get<ApiSuccess<AiConversation>>(
    `/api/ai/conversations/${id}`,
  );
  return res.data;
}

export async function updateAiConversationTitle(
  id: string,
  title: string,
): Promise<ApiSuccess<AiConversation>> {
  const res = await apiClient.patch<ApiSuccess<AiConversation>>(
    `/api/ai/conversations/${id}`,
    { title },
  );
  return res.data;
}

export async function deleteAiConversation(id: string): Promise<void> {
  await apiClient.delete(`/api/ai/conversations/${id}`);
}

// ─── Messages ──────────────────────────────────────────

export async function getAiMessages(
  conversationId: string,
  cursor?: string,
  limit?: number,
): Promise<{ data: AiMessage[]; meta: { cursor: string | null; hasMore: boolean } }> {
  const res = await apiClient.get(
    `/api/ai/conversations/${conversationId}/messages`,
    { params: { cursor, limit } },
  );
  return res.data;
}

// ─── Chat ──────────────────────────────────────────────

export async function sendAiChat(
  conversationId: string,
  message: string,
): Promise<ApiSuccess<{ assistantMessage: AiMessage; conversation: AiConversation }>> {
  const res = await apiClient.post(
    `/api/ai/conversations/${conversationId}/chat`,
    { message },
  );
  return res.data;
}

/**
 * Stream AI chat response via SSE.
 * Returns an EventSource-like reader.
 */
export async function sendAiChatStream(
  conversationId: string,
  message: string,
  onChunk: (chunk: string) => void,
  onDone: (fullContent: string, model: string | null) => void,
  onError: (error: string) => void,
): Promise<void> {
  const response = await apiClient.post(
    `/api/ai/conversations/${conversationId}/chat/stream`,
    { message },
    {
      responseType: 'text',
      // Use fetch adapter for streaming
      adapter: 'fetch' as any,
      headers: { Accept: 'text/event-stream' },
    },
  );

  // Parse SSE response
  const text = typeof response.data === 'string' ? response.data : '';
  const lines = text.split('\n');

  for (const line of lines) {
    if (line.startsWith('data: ')) {
      try {
        const data = JSON.parse(line.slice(6));
        if (data.type === 'chunk') {
          onChunk(data.content || '');
        } else if (data.type === 'done') {
          onDone(data.content || '', data.model || null);
        } else if (data.type === 'error') {
          onError(data.error || 'Unknown error');
        }
      } catch {
        // Skip malformed lines
      }
    }
  }
}
