export type AiProviderType = 'openai' | 'openclaw';

export interface AiProviderSetting {
  id: string;
  userId: string;
  provider: AiProviderType;
  name: string;
  config: AiProviderConfig;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type AiAuthMethod = 'api-key' | 'chatgpt-oauth';

export interface AiProviderConfig {
  authMethod?: AiAuthMethod;
  apiKey?: string;
  /** Stored after OAuth connect - used for display only */
  chatgptConnectedEmail?: string;
  /** Stored after OAuth connect - used for session refresh (not password) */
  chatgptSessionCookies?: string;
  baseUrl?: string;
  gatewayUrl?: string;
  model?: string;
}

export interface AiConversation {
  id: string;
  userId: string;
  provider: AiProviderType;
  title: string;
  model: string | null;
  createdAt: string;
  updatedAt: string;
  messageCount?: number;
}

export interface AiMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  model: string | null;
  tokenCount: number | null;
  createdAt: string;
}

export interface AiStreamChunk {
  type: 'chunk' | 'done' | 'error';
  content?: string;
  model?: string | null;
  error?: string;
}
