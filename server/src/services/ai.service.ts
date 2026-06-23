import prisma from '../lib/prisma';
import { AppError } from '../middleware/error.middleware';
import OpenAI from 'openai';
import { randomUUID, createHash, randomBytes } from 'crypto';

// ─── Provider Settings ─────────────────────────────────

export async function getProviderSettings(userId: string) {
  return prisma.aiProviderSetting.findMany({
    where: { userId },
    orderBy: { createdAt: 'asc' },
  });
}

export async function upsertProviderSetting(
  userId: string,
  provider: string,
  data: { name: string; config: any; isActive?: boolean },
) {
  return prisma.aiProviderSetting.upsert({
    where: { userId_provider: { userId, provider } },
    update: {
      name: data.name,
      config: data.config,
      isActive: data.isActive ?? true,
    },
    create: {
      userId,
      provider,
      name: data.name,
      config: data.config,
      isActive: data.isActive ?? true,
    },
  });
}

export async function deleteProviderSetting(userId: string, provider: string) {
  return prisma.aiProviderSetting.deleteMany({
    where: { userId, provider },
  });
}

// ─── Conversations ─────────────────────────────────────

export async function getConversations(userId: string, cursor?: string, limit = 20) {
  const conversations = await prisma.aiConversation.findMany({
    where: { userId },
    orderBy: { updatedAt: 'desc' },
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    select: {
      id: true,
      provider: true,
      title: true,
      model: true,
      createdAt: true,
      updatedAt: true,
      _count: { select: { messages: true } },
    },
  });

  const hasMore = conversations.length > limit;
  const data = hasMore ? conversations.slice(0, limit) : conversations;

  return {
    data: data.map((c) => ({
      ...c,
      messageCount: c._count.messages,
      _count: undefined,
    })),
    meta: {
      cursor: hasMore ? data[data.length - 1].id : null,
      hasMore,
    },
  };
}

export async function createConversation(
  userId: string,
  data: { provider: string; title: string; model?: string },
) {
  return prisma.aiConversation.create({
    data: {
      userId,
      provider: data.provider,
      title: data.title,
      model: data.model,
    },
  });
}

export async function getConversation(userId: string, conversationId: string) {
  const conversation = await prisma.aiConversation.findFirst({
    where: { id: conversationId, userId },
  });
  if (!conversation) throw new AppError(404, 'NOT_FOUND', 'Conversation not found');
  return conversation;
}

export async function deleteConversation(userId: string, conversationId: string) {
  const conversation = await prisma.aiConversation.findFirst({
    where: { id: conversationId, userId },
  });
  if (!conversation) throw new AppError(404, 'NOT_FOUND', 'Conversation not found');
  await prisma.aiConversation.delete({ where: { id: conversationId } });
}

export async function updateConversationTitle(
  userId: string,
  conversationId: string,
  title: string,
) {
  const conversation = await prisma.aiConversation.findFirst({
    where: { id: conversationId, userId },
  });
  if (!conversation) throw new AppError(404, 'NOT_FOUND', 'Conversation not found');
  return prisma.aiConversation.update({
    where: { id: conversationId },
    data: { title },
  });
}

// ─── Messages ──────────────────────────────────────────

export async function getMessages(
  userId: string,
  conversationId: string,
  cursor?: string,
  limit = 50,
) {
  // Verify ownership
  const conversation = await prisma.aiConversation.findFirst({
    where: { id: conversationId, userId },
  });
  if (!conversation) throw new AppError(404, 'NOT_FOUND', 'Conversation not found');

  const messages = await prisma.aiMessage.findMany({
    where: { conversationId },
    orderBy: { createdAt: 'asc' },
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });

  const hasMore = messages.length > limit;
  const data = hasMore ? messages.slice(0, limit) : messages;

  return {
    data,
    meta: {
      cursor: hasMore ? data[data.length - 1].id : null,
      hasMore,
    },
  };
}

// ─── Chat Completion ───────────────────────────────────

export async function chatCompletion(
  userId: string,
  conversationId: string,
  userMessage: string,
): Promise<{ assistantMessage: any; conversation: any }> {
  // Get conversation
  const conversation = await prisma.aiConversation.findFirst({
    where: { id: conversationId, userId },
  });
  if (!conversation) throw new AppError(404, 'NOT_FOUND', 'Conversation not found');

  // Get provider settings
  const providerSetting = await prisma.aiProviderSetting.findFirst({
    where: { userId, provider: conversation.provider, isActive: true },
  });
  if (!providerSetting) {
    throw new AppError(400, 'NO_PROVIDER', 'AI provider not configured. Please set up your AI provider in settings.');
  }

  // Save user message
  const savedUserMsg = await prisma.aiMessage.create({
    data: {
      conversationId,
      role: 'user',
      content: userMessage,
    },
  });

  // Get conversation history for context
  const history = await prisma.aiMessage.findMany({
    where: { conversationId },
    orderBy: { createdAt: 'asc' },
    take: 50, // Last 50 messages for context
  });

  const messages = history.map((m) => ({
    role: m.role as 'user' | 'assistant' | 'system',
    content: m.content,
  }));

  // Call provider
  let assistantContent: string;
  let modelUsed: string | null = null;

  const config = providerSetting.config as any;

  if (conversation.provider === 'openai') {
    if (config.authMethod === 'chatgpt-oauth') {
      // Try with cached token, on 401 invalidate and retry once via refresh_token
      let accessToken = await getChatGPTAccessToken(config, userId);
      try {
        const result = await callChatGPT({ accessToken }, messages, conversation.model);
        assistantContent = result.content;
        modelUsed = result.model;
      } catch (err: any) {
        if (err?.code === 'TOKEN_EXPIRED') {
          // Invalidate cache → getChatGPTAccessToken will use refresh_token
          invalidateChatGPTToken(userId);
          accessToken = await getChatGPTAccessToken(config, userId);
          const result = await callChatGPT({ accessToken }, messages, conversation.model);
          assistantContent = result.content;
          modelUsed = result.model;
        } else {
          throw err;
        }
      }
    } else {
      const result = await callOpenAI(config, messages, conversation.model);
      assistantContent = result.content;
      modelUsed = result.model;
    }
  } else if (conversation.provider === 'openclaw') {
    const result = await callOpenClaw(config, messages, conversation.model);
    assistantContent = result.content;
    modelUsed = result.model;
  } else {
    throw new AppError(400, 'UNSUPPORTED_PROVIDER', `Provider '${conversation.provider}' is not supported`);
  }

  // Save assistant message
  const savedAssistantMsg = await prisma.aiMessage.create({
    data: {
      conversationId,
      role: 'assistant',
      content: assistantContent,
      model: modelUsed,
    },
  });

  // Update conversation timestamp
  await prisma.aiConversation.update({
    where: { id: conversationId },
    data: { updatedAt: new Date() },
  });

  return {
    assistantMessage: savedAssistantMsg,
    conversation,
  };
}

// ─── Provider Implementations ──────────────────────────

async function callOpenAI(
  config: { apiKey: string; baseUrl?: string },
  messages: { role: string; content: string }[],
  model?: string | null,
): Promise<{ content: string; model: string }> {
  if (!config.apiKey) {
    throw new AppError(400, 'MISSING_API_KEY', 'OpenAI API key is not configured');
  }

  const client = new OpenAI({
    apiKey: config.apiKey,
    ...(config.baseUrl ? { baseURL: config.baseUrl } : {}),
  });

  const useModel = model || 'gpt-4o-mini';

  const completion = await client.chat.completions.create({
    model: useModel,
    messages: messages as any,
    max_tokens: 4096,
  });

  const content = completion.choices[0]?.message?.content || '';
  return { content, model: completion.model || useModel };
}

async function callOpenClaw(
  config: { gatewayUrl: string; apiKey?: string },
  messages: { role: string; content: string }[],
  model?: string | null,
): Promise<{ content: string; model: string }> {
  if (!config.gatewayUrl) {
    throw new AppError(400, 'MISSING_GATEWAY', 'OpenClaw gateway URL is not configured');
  }

  // OpenClaw exposes an OpenAI-compatible API endpoint
  // The gateway URL should be the base URL, e.g., http://localhost:18789
  const baseUrl = config.gatewayUrl.replace(/\/$/, '');

  const client = new OpenAI({
    apiKey: config.apiKey || 'openclaw', // OpenClaw may not require an API key
    baseURL: `${baseUrl}/v1`,
  });

  const useModel = model || 'default';

  try {
    const completion = await client.chat.completions.create({
      model: useModel,
      messages: messages as any,
      max_tokens: 4096,
    });

    const content = completion.choices[0]?.message?.content || '';
    return { content, model: completion.model || useModel };
  } catch (err: any) {
    if (err.code === 'ECONNREFUSED') {
      throw new AppError(502, 'GATEWAY_UNREACHABLE', 'Cannot connect to OpenClaw gateway. Make sure it is running.');
    }
    throw err;
  }
}

// ─── OpenAI OAuth PKCE ──────────────────────────────────

const CHATGPT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const CHATGPT_TOKEN_CACHE = new Map<string, { accessToken: string; expiresAt: number }>();

/** OpenAI Codex CLI OAuth client (public client, PKCE) */
const OPENAI_OAUTH = {
  authUrl: 'https://auth.openai.com/oauth/authorize',
  tokenUrl: 'https://auth.openai.com/oauth/token',
  clientId: 'app_EMoamEEZ73f0CkXaXp7hrann',
  redirectUri: 'http://localhost:1455/auth/callback',
  scope: 'openid profile email offline_access',
} as const;

/** Temporary PKCE verifier storage (userId → { verifier, state, expiresAt }) */
const PKCE_STORE = new Map<string, { codeVerifier: string; state: string; expiresAt: number }>();

/** Generate a random base64url string */
function base64url(buffer: Buffer): string {
  return buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Generate PKCE code_verifier (43-128 chars of unreserved characters) */
function generateCodeVerifier(): string {
  return base64url(randomBytes(32));
}

/** Compute PKCE code_challenge = base64url(sha256(verifier)) */
function generateCodeChallenge(verifier: string): string {
  return base64url(createHash('sha256').update(verifier).digest());
}

/**
 * Start OAuth PKCE flow: generate params and return the authorization URL.
 * The code_verifier is stored server-side per user for later exchange.
 */
export function chatgptOAuthStart(userId: string): { authUrl: string; state: string } {
  const codeVerifier = generateCodeVerifier();
  const codeChallenge = generateCodeChallenge(codeVerifier);
  const state = randomBytes(16).toString('hex');

  // Store verifier for 10 minutes
  PKCE_STORE.set(userId, {
    codeVerifier,
    state,
    expiresAt: Date.now() + 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: OPENAI_OAUTH.clientId,
    redirect_uri: OPENAI_OAUTH.redirectUri,
    scope: OPENAI_OAUTH.scope,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    state,
    id_token_add_organizations: 'true',
    codex_cli_simplified_flow: 'true',
    originator: 'pi',
  });

  return {
    authUrl: `${OPENAI_OAUTH.authUrl}?${params.toString()}`,
    state,
  };
}

/**
 * Complete OAuth PKCE flow: exchange authorization code for tokens.
 * Stores refresh_token + access_token in DB, caches access_token in memory.
 */
export async function chatgptOAuthCallback(
  userId: string,
  code: string,
): Promise<{ email: string }> {
  // Retrieve stored PKCE verifier
  const pkce = PKCE_STORE.get(userId);
  if (!pkce || pkce.expiresAt < Date.now()) {
    PKCE_STORE.delete(userId);
    throw new AppError(400, 'PKCE_EXPIRED', 'OAuth 인증 시간이 만료되었습니다. 다시 시작해주세요.');
  }
  PKCE_STORE.delete(userId);

  try {
    // Exchange code for tokens
    const tokenRes = await fetch(OPENAI_OAUTH.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: OPENAI_OAUTH.redirectUri,
        client_id: OPENAI_OAUTH.clientId,
        code_verifier: pkce.codeVerifier,
      }).toString(),
    });

    if (!tokenRes.ok) {
      const errBody = await tokenRes.text().catch(() => '');
      console.error('[OpenAI OAuth] Token exchange failed:', tokenRes.status, errBody.slice(0, 300));
      throw new AppError(401, 'OAUTH_FAILED',
        '인증 코드 교환에 실패했습니다. 코드가 만료되었을 수 있습니다. 다시 시도하세요.');
    }

    const tokens = (await tokenRes.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
      id_token?: string;
    };

    if (!tokens.access_token) {
      throw new AppError(502, 'OAUTH_NO_TOKEN', 'OpenAI에서 토큰을 받지 못했습니다.');
    }

    // Extract email from id_token (JWT) or /me endpoint
    let email = 'OpenAI User';
    if (tokens.id_token) {
      try {
        const payload = JSON.parse(Buffer.from(tokens.id_token.split('.')[1], 'base64').toString());
        email = payload.email || payload.name || email;
      } catch { /* skip */ }
    }

    // If no email from id_token, try /me endpoint
    if (email === 'OpenAI User') {
      try {
        const meRes = await fetch('https://chatgpt.com/backend-api/me', {
          headers: { Authorization: `Bearer ${tokens.access_token}` },
        });
        if (meRes.ok) {
          const me = (await meRes.json()) as { email?: string };
          email = me.email || email;
        }
      } catch { /* skip */ }
    }

    // Store tokens in DB
    const expiresIn = tokens.expires_in || 3600;
    await storeOAuthTokens(userId, {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresAt: Date.now() + expiresIn * 1000,
      email,
    });

    return { email };
  } catch (err: any) {
    if (err instanceof AppError) throw err;
    console.error('[OpenAI OAuth] Unexpected error:', err);
    throw new AppError(502, 'OAUTH_ERROR', `OpenAI OAuth 실패: ${err.message}`);
  }
}

/** Store OAuth tokens in DB and cache access_token */
async function storeOAuthTokens(
  userId: string,
  data: { accessToken: string; refreshToken?: string; expiresAt: number; email: string },
) {
  const existingSetting = await prisma.aiProviderSetting.findFirst({
    where: { userId, provider: 'openai' },
  });

  const existingConfig = (existingSetting?.config as any) || {};
  const updatedConfig = {
    ...existingConfig,
    authMethod: 'chatgpt-oauth',
    chatgptConnectedEmail: data.email,
    chatgptRefreshToken: data.refreshToken,
    chatgptTokenExpiresAt: data.expiresAt,
    // Remove legacy fields
    chatgptSessionCookies: undefined,
    chatgptManualToken: undefined,
    chatgptEmail: undefined,
    chatgptPassword: undefined,
  };

  await prisma.aiProviderSetting.upsert({
    where: { userId_provider: { userId, provider: 'openai' } },
    update: { config: updatedConfig },
    create: {
      userId,
      provider: 'openai',
      name: 'OpenAI GPT',
      config: updatedConfig,
      isActive: true,
    },
  });

  // Cache access_token
  CHATGPT_TOKEN_CACHE.set(userId, {
    accessToken: data.accessToken,
    expiresAt: data.expiresAt - 60_000, // 1 minute before actual expiry
  });
}

/**
 * Check ChatGPT OAuth connection status.
 */
export async function chatgptOAuthStatus(userId: string): Promise<{
  connected: boolean;
  email?: string;
}> {
  const setting = await prisma.aiProviderSetting.findFirst({
    where: { userId, provider: 'openai' },
  });
  if (!setting) return { connected: false };

  const config = setting.config as any;
  if (config.authMethod !== 'chatgpt-oauth' || !config.chatgptRefreshToken) {
    return { connected: false };
  }

  return { connected: true, email: config.chatgptConnectedEmail };
}

/**
 * Disconnect ChatGPT OAuth - removes tokens from provider config.
 */
export async function chatgptOAuthDisconnect(userId: string): Promise<void> {
  const setting = await prisma.aiProviderSetting.findFirst({
    where: { userId, provider: 'openai' },
  });
  if (!setting) return;

  const config = setting.config as any;
  delete config.chatgptRefreshToken;
  delete config.chatgptTokenExpiresAt;
  delete config.chatgptConnectedEmail;
  delete config.chatgptSessionCookies;
  delete config.chatgptManualToken;
  if (config.authMethod === 'chatgpt-oauth') {
    config.authMethod = 'api-key';
  }

  await prisma.aiProviderSetting.update({
    where: { id: setting.id },
    data: { config },
  });

  CHATGPT_TOKEN_CACHE.delete(userId);
}

/**
 * Get ChatGPT access token. Uses in-memory cache, falls back to refresh_token.
 */
async function getChatGPTAccessToken(
  config: { chatgptRefreshToken?: string },
  userId: string,
): Promise<string> {
  // Check cache first
  const cached = CHATGPT_TOKEN_CACHE.get(userId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.accessToken;
  }

  // Refresh via OAuth refresh_token
  if (!config.chatgptRefreshToken) {
    throw new AppError(401, 'CHATGPT_SESSION_EXPIRED',
      'ChatGPT 연결이 필요합니다. 설정에서 OpenAI 계정을 연결하세요.');
  }

  try {
    const tokenRes = await fetch(OPENAI_OAUTH.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: config.chatgptRefreshToken,
        client_id: OPENAI_OAUTH.clientId,
      }).toString(),
    });

    if (!tokenRes.ok) {
      const errBody = await tokenRes.text().catch(() => '');
      console.error('[OpenAI OAuth] Refresh failed:', tokenRes.status, errBody.slice(0, 200));
      throw new AppError(401, 'CHATGPT_SESSION_EXPIRED',
        'ChatGPT 세션이 만료되었습니다. 설정에서 다시 연결하세요.');
    }

    const tokens = (await tokenRes.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
    };

    if (!tokens.access_token) {
      throw new AppError(401, 'CHATGPT_SESSION_EXPIRED',
        'ChatGPT 토큰 갱신에 실패했습니다. 설정에서 다시 연결하세요.');
    }

    const expiresIn = tokens.expires_in || 3600;
    const expiresAt = Date.now() + expiresIn * 1000;

    // Cache new access_token
    CHATGPT_TOKEN_CACHE.set(userId, {
      accessToken: tokens.access_token,
      expiresAt: expiresAt - 60_000,
    });

    // If a new refresh_token was issued, update DB
    if (tokens.refresh_token && tokens.refresh_token !== config.chatgptRefreshToken) {
      const setting = await prisma.aiProviderSetting.findFirst({
        where: { userId, provider: 'openai' },
      });
      if (setting) {
        const cfg = setting.config as any;
        cfg.chatgptRefreshToken = tokens.refresh_token;
        cfg.chatgptTokenExpiresAt = expiresAt;
        await prisma.aiProviderSetting.update({
          where: { id: setting.id },
          data: { config: cfg },
        });
      }
    }

    return tokens.access_token;
  } catch (err: any) {
    if (err instanceof AppError) throw err;
    throw new AppError(502, 'CHATGPT_AUTH_ERROR', `ChatGPT 토큰 갱신 실패: ${err.message}`);
  }
}

/** Invalidate cached token (used on 401 to force refresh) */
function invalidateChatGPTToken(userId: string) {
  CHATGPT_TOKEN_CACHE.delete(userId);
}

// ─── ChatGPT Backend API ────────────────────────────────

async function callChatGPT(
  config: { accessToken: string },
  messages: { role: string; content: string }[],
  model?: string | null,
): Promise<{ content: string; model: string }> {
  const useModel = model || 'auto';
  const parentId = randomUUID();

  const chatgptMessages = messages.map((m) => ({
    id: randomUUID(),
    author: { role: m.role },
    content: { content_type: 'text', parts: [m.content] },
  }));

  const body = {
    action: 'next',
    messages: chatgptMessages,
    model: useModel,
    parent_message_id: parentId,
    timezone_offset_min: new Date().getTimezoneOffset(),
  };

  const response = await fetch('https://chatgpt.com/backend-api/conversation', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': CHATGPT_USER_AGENT,
      Authorization: `Bearer ${config.accessToken}`,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new AppError(401, 'TOKEN_EXPIRED', 'ChatGPT session expired. Will re-login automatically on next request.');
    }
    const errorText = await response.text().catch(() => '');
    throw new AppError(502, 'CHATGPT_ERROR', `ChatGPT API error (${response.status}): ${errorText.slice(0, 200)}`);
  }

  const text = await response.text();
  const lines = text.split('\n');
  let finalContent = '';
  let modelUsed = useModel;

  for (const line of lines) {
    if (!line.startsWith('data: ') || line === 'data: [DONE]') continue;
    try {
      const data = JSON.parse(line.slice(6));
      if (data.message?.content?.parts) {
        const parts = data.message.content.parts;
        if (parts.length > 0 && typeof parts[0] === 'string') {
          finalContent = parts[0];
        }
      }
      if (data.message?.metadata?.model_slug) {
        modelUsed = data.message.metadata.model_slug;
      }
    } catch {
      // Skip malformed lines
    }
  }

  if (!finalContent) {
    throw new AppError(502, 'CHATGPT_EMPTY', 'ChatGPT returned an empty response');
  }

  return { content: finalContent, model: modelUsed };
}

async function streamChatGPT(
  config: { accessToken: string },
  messages: { role: string; content: string }[],
  model: string | null,
  onChunk: (chunk: string) => void,
  onDone: (fullContent: string, model: string | null) => void,
  onError: (error: string) => void,
  conversationId: string,
) {
  const useModel = model || 'auto';
  const parentId = randomUUID();

  const chatgptMessages = messages.map((m) => ({
    id: randomUUID(),
    author: { role: m.role },
    content: { content_type: 'text', parts: [m.content] },
  }));

  const body = {
    action: 'next',
    messages: chatgptMessages,
    model: useModel,
    parent_message_id: parentId,
    timezone_offset_min: new Date().getTimezoneOffset(),
  };

  const response = await fetch('https://chatgpt.com/backend-api/conversation', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': CHATGPT_USER_AGENT,
      Authorization: `Bearer ${config.accessToken}`,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      onError('ChatGPT session expired. Please try again (will re-login automatically).');
    } else {
      onError(`ChatGPT API error: ${response.status}`);
    }
    return;
  }

  const reader = response.body?.getReader();
  if (!reader) {
    onError('No response body from ChatGPT');
    return;
  }

  const decoder = new TextDecoder();
  let buffer = '';
  let previousContent = '';
  let modelUsed = useModel;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (!line.startsWith('data: ') || line === 'data: [DONE]') continue;
        try {
          const data = JSON.parse(line.slice(6));
          if (data.message?.content?.parts) {
            const parts = data.message.content.parts;
            if (parts.length > 0 && typeof parts[0] === 'string') {
              const currentContent = parts[0];
              if (currentContent.length > previousContent.length) {
                const delta = currentContent.slice(previousContent.length);
                onChunk(delta);
              }
              previousContent = currentContent;
            }
          }
          if (data.message?.metadata?.model_slug) {
            modelUsed = data.message.metadata.model_slug;
          }
        } catch {
          // Skip malformed lines
        }
      }
    }

    // Save assistant message
    await prisma.aiMessage.create({
      data: {
        conversationId,
        role: 'assistant',
        content: previousContent,
        model: modelUsed,
      },
    });

    await prisma.aiConversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    });

    onDone(previousContent, modelUsed);
  } catch (err: any) {
    onError(err?.message || 'ChatGPT streaming failed');
  }
}

// ─── Streaming Chat Completion ─────────────────────────

export async function chatCompletionStream(
  userId: string,
  conversationId: string,
  userMessage: string,
  onChunk: (chunk: string) => void,
  onDone: (fullContent: string, model: string | null) => void,
  onError: (error: string) => void,
) {
  try {
    const conversation = await prisma.aiConversation.findFirst({
      where: { id: conversationId, userId },
    });
    if (!conversation) {
      onError('Conversation not found');
      return;
    }

    const providerSetting = await prisma.aiProviderSetting.findFirst({
      where: { userId, provider: conversation.provider, isActive: true },
    });
    if (!providerSetting) {
      onError('AI provider not configured');
      return;
    }

    // Save user message
    await prisma.aiMessage.create({
      data: { conversationId, role: 'user', content: userMessage },
    });

    // Get history
    const history = await prisma.aiMessage.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'asc' },
      take: 50,
    });

    const messages = history.map((m) => ({
      role: m.role as 'user' | 'assistant' | 'system',
      content: m.content,
    }));

    const config = providerSetting.config as any;
    const useModel = conversation.model;

    // Create OpenAI client (works for both OpenAI and OpenClaw since OpenClaw is compatible)
    let client: OpenAI;
    let modelStr: string;

    if (conversation.provider === 'openai' && config.authMethod === 'chatgpt-oauth') {
      // Use ChatGPT backend API for streaming with OAuth session
      try {
        const accessToken = await getChatGPTAccessToken(config, userId);
        await streamChatGPT({ accessToken }, messages, useModel, onChunk, onDone, onError, conversationId);
      } catch (err: any) {
        onError(err?.message || 'ChatGPT 토큰을 가져올 수 없습니다.');
      }
      return;
    }

    if (conversation.provider === 'openai') {
      client = new OpenAI({
        apiKey: config.apiKey,
        ...(config.baseUrl ? { baseURL: config.baseUrl } : {}),
      });
      modelStr = useModel || 'gpt-4o-mini';
    } else if (conversation.provider === 'openclaw') {
      const baseUrl = (config.gatewayUrl || '').replace(/\/$/, '');
      client = new OpenAI({
        apiKey: config.apiKey || 'openclaw',
        baseURL: `${baseUrl}/v1`,
      });
      modelStr = useModel || 'default';
    } else {
      onError(`Unsupported provider: ${conversation.provider}`);
      return;
    }

    const stream = await client.chat.completions.create({
      model: modelStr,
      messages: messages as any,
      max_tokens: 4096,
      stream: true,
    });

    let fullContent = '';
    let modelUsed = modelStr;

    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content;
      if (delta) {
        fullContent += delta;
        onChunk(delta);
      }
      if (chunk.model) modelUsed = chunk.model;
    }

    // Save assistant message
    await prisma.aiMessage.create({
      data: {
        conversationId,
        role: 'assistant',
        content: fullContent,
        model: modelUsed,
      },
    });

    await prisma.aiConversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    });

    onDone(fullContent, modelUsed);
  } catch (err: any) {
    const message = err?.message || 'AI request failed';
    onError(message);
  }
}
