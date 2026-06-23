import { create } from 'zustand';
import type { AiProviderSetting, AiConversation, AiMessage } from '../types/ai';
import * as aiService from '../services/ai.service';

export interface AiState {
  // Provider settings
  providers: AiProviderSetting[];
  isLoadingProviders: boolean;

  // Conversations
  conversations: AiConversation[];
  currentConversation: AiConversation | null;
  isLoadingConversations: boolean;
  conversationsCursor: string | null;
  hasMoreConversations: boolean;

  // Messages
  messages: AiMessage[];
  isLoadingMessages: boolean;
  messagesCursor: string | null;
  hasMoreMessages: boolean;

  // Chat
  isGenerating: boolean;
  streamingContent: string;

  error: string | null;

  // Actions - Providers
  fetchProviders: () => Promise<void>;
  upsertProvider: (
    provider: string,
    data: { name: string; config: any; isActive?: boolean },
  ) => Promise<void>;
  deleteProvider: (provider: string) => Promise<void>;

  // Actions - Conversations
  fetchConversations: () => Promise<void>;
  fetchMoreConversations: () => Promise<void>;
  createConversation: (data: {
    provider: string;
    title: string;
    model?: string;
  }) => Promise<AiConversation>;
  setCurrentConversation: (conv: AiConversation | null) => void;
  deleteConversation: (id: string) => Promise<void>;
  updateConversationTitle: (id: string, title: string) => Promise<void>;

  // Actions - Messages
  fetchMessages: (conversationId: string) => Promise<void>;
  fetchMoreMessages: (conversationId: string) => Promise<void>;

  // Actions - Chat
  sendMessage: (conversationId: string, message: string) => Promise<void>;
  sendMessageStream: (conversationId: string, message: string) => Promise<void>;

  // Actions - ChatGPT OAuth (PKCE)
  startChatGPTOAuth: () => Promise<{ authUrl: string; state: string }>;
  completeChatGPTOAuth: (code: string) => Promise<{ email: string }>;
  checkChatGPTStatus: () => Promise<{ connected: boolean; email?: string }>;
  disconnectChatGPT: () => Promise<void>;

  clearError: () => void;
  clearMessages: () => void;
}

export const useAiStore = create<AiState>((set, get) => ({
  providers: [],
  isLoadingProviders: false,

  conversations: [],
  currentConversation: null,
  isLoadingConversations: false,
  conversationsCursor: null,
  hasMoreConversations: false,

  messages: [],
  isLoadingMessages: false,
  messagesCursor: null,
  hasMoreMessages: false,

  isGenerating: false,
  streamingContent: '',

  error: null,

  // ─── Provider Actions ──────────────────────────────────

  fetchProviders: async () => {
    set({ isLoadingProviders: true });
    try {
      const result = await aiService.getAiProviders();
      set({ providers: result.data, isLoadingProviders: false });
    } catch (err: any) {
      set({
        isLoadingProviders: false,
        error: err.response?.data?.error?.message ?? 'Failed to fetch AI providers',
      });
    }
  },

  upsertProvider: async (provider, data) => {
    try {
      await aiService.upsertAiProvider(provider, data);
      await get().fetchProviders();
    } catch (err: any) {
      set({ error: err.response?.data?.error?.message ?? 'Failed to save provider setting' });
      throw err;
    }
  },

  deleteProvider: async (provider) => {
    try {
      await aiService.deleteAiProvider(provider);
      set((s) => ({
        providers: s.providers.filter((p) => p.provider !== provider),
      }));
    } catch (err: any) {
      set({ error: err.response?.data?.error?.message ?? 'Failed to delete provider' });
      throw err;
    }
  },

  // ─── Conversation Actions ──────────────────────────────

  fetchConversations: async () => {
    set({ isLoadingConversations: true, error: null });
    try {
      const result = await aiService.getAiConversations();
      set({
        conversations: result.data,
        conversationsCursor: result.meta.cursor,
        hasMoreConversations: result.meta.hasMore,
        isLoadingConversations: false,
      });
    } catch (err: any) {
      set({
        isLoadingConversations: false,
        error: err.response?.data?.error?.message ?? 'Failed to fetch conversations',
      });
    }
  },

  fetchMoreConversations: async () => {
    const { conversationsCursor, hasMoreConversations, isLoadingConversations } = get();
    if (!hasMoreConversations || isLoadingConversations || !conversationsCursor) return;

    set({ isLoadingConversations: true });
    try {
      const result = await aiService.getAiConversations(conversationsCursor);
      set((s) => ({
        conversations: [...s.conversations, ...result.data],
        conversationsCursor: result.meta.cursor,
        hasMoreConversations: result.meta.hasMore,
        isLoadingConversations: false,
      }));
    } catch (err: any) {
      set({ isLoadingConversations: false });
    }
  },

  createConversation: async (data) => {
    try {
      const result = await aiService.createAiConversation(data);
      set((s) => ({
        conversations: [result.data, ...s.conversations],
        currentConversation: result.data,
      }));
      return result.data;
    } catch (err: any) {
      set({ error: err.response?.data?.error?.message ?? 'Failed to create conversation' });
      throw err;
    }
  },

  setCurrentConversation: (conv) => {
    set({ currentConversation: conv, messages: [], messagesCursor: null, hasMoreMessages: false });
  },

  deleteConversation: async (id) => {
    try {
      await aiService.deleteAiConversation(id);
      set((s) => ({
        conversations: s.conversations.filter((c) => c.id !== id),
        currentConversation: s.currentConversation?.id === id ? null : s.currentConversation,
        messages: s.currentConversation?.id === id ? [] : s.messages,
      }));
    } catch (err: any) {
      set({ error: err.response?.data?.error?.message ?? 'Failed to delete conversation' });
      throw err;
    }
  },

  updateConversationTitle: async (id, title) => {
    try {
      await aiService.updateAiConversationTitle(id, title);
      set((s) => ({
        conversations: s.conversations.map((c) =>
          c.id === id ? { ...c, title } : c,
        ),
        currentConversation:
          s.currentConversation?.id === id
            ? { ...s.currentConversation, title }
            : s.currentConversation,
      }));
    } catch (err: any) {
      set({ error: err.response?.data?.error?.message ?? 'Failed to update title' });
    }
  },

  // ─── Message Actions ───────────────────────────────────

  fetchMessages: async (conversationId) => {
    set({ isLoadingMessages: true, error: null });
    try {
      const result = await aiService.getAiMessages(conversationId);
      set({
        messages: result.data,
        messagesCursor: result.meta.cursor,
        hasMoreMessages: result.meta.hasMore,
        isLoadingMessages: false,
      });
    } catch (err: any) {
      set({
        isLoadingMessages: false,
        error: err.response?.data?.error?.message ?? 'Failed to fetch messages',
      });
    }
  },

  fetchMoreMessages: async (conversationId) => {
    const { messagesCursor, hasMoreMessages, isLoadingMessages } = get();
    if (!hasMoreMessages || isLoadingMessages || !messagesCursor) return;

    set({ isLoadingMessages: true });
    try {
      const result = await aiService.getAiMessages(conversationId, messagesCursor);
      set((s) => ({
        messages: [...result.data, ...s.messages],
        messagesCursor: result.meta.cursor,
        hasMoreMessages: result.meta.hasMore,
        isLoadingMessages: false,
      }));
    } catch (err: any) {
      set({ isLoadingMessages: false });
    }
  },

  // ─── Chat Actions ──────────────────────────────────────

  sendMessage: async (conversationId, message) => {
    set({ isGenerating: true, error: null });

    // Optimistically add user message
    const tempUserMsg: AiMessage = {
      id: `temp-${Date.now()}`,
      conversationId,
      role: 'user',
      content: message,
      model: null,
      tokenCount: null,
      createdAt: new Date().toISOString(),
    };
    set((s) => ({ messages: [...s.messages, tempUserMsg] }));

    try {
      const result = await aiService.sendAiChat(conversationId, message);
      const assistantMsg = result.data.assistantMessage;

      set((s) => ({
        messages: [
          ...s.messages.filter((m) => m.id !== tempUserMsg.id),
          { ...tempUserMsg, id: `user-${Date.now()}` }, // Replace temp with actual
          assistantMsg,
        ],
        isGenerating: false,
        // Update conversation in list
        conversations: s.conversations.map((c) =>
          c.id === conversationId ? { ...c, updatedAt: new Date().toISOString() } : c,
        ),
      }));
    } catch (err: any) {
      set({
        isGenerating: false,
        error: err.response?.data?.error?.message ?? 'AI request failed',
      });
    }
  },

  sendMessageStream: async (conversationId, message) => {
    set({ isGenerating: true, streamingContent: '', error: null });

    // Optimistically add user message
    const tempUserMsg: AiMessage = {
      id: `temp-user-${Date.now()}`,
      conversationId,
      role: 'user',
      content: message,
      model: null,
      tokenCount: null,
      createdAt: new Date().toISOString(),
    };
    set((s) => ({ messages: [...s.messages, tempUserMsg] }));

    try {
      await aiService.sendAiChatStream(
        conversationId,
        message,
        (chunk) => {
          set((s) => ({ streamingContent: s.streamingContent + chunk }));
        },
        (fullContent, model) => {
          const assistantMsg: AiMessage = {
            id: `assistant-${Date.now()}`,
            conversationId,
            role: 'assistant',
            content: fullContent,
            model,
            tokenCount: null,
            createdAt: new Date().toISOString(),
          };
          set((s) => ({
            messages: [...s.messages, assistantMsg],
            isGenerating: false,
            streamingContent: '',
          }));
        },
        (error) => {
          set({ isGenerating: false, streamingContent: '', error });
        },
      );
    } catch (err: any) {
      set({
        isGenerating: false,
        streamingContent: '',
        error: err.response?.data?.error?.message ?? 'Streaming failed',
      });
    }
  },

  // ─── ChatGPT OAuth (PKCE) Actions ──────────────────────

  startChatGPTOAuth: async () => {
    try {
      const result = await aiService.chatgptOAuthStart();
      return result.data;
    } catch (err: any) {
      const message = err.response?.data?.error?.message ?? 'OAuth 시작에 실패했습니다';
      set({ error: message });
      throw err;
    }
  },

  completeChatGPTOAuth: async (code) => {
    try {
      const result = await aiService.chatgptOAuthCallback(code);
      await get().fetchProviders();
      return result.data;
    } catch (err: any) {
      const message = err.response?.data?.error?.message ?? 'OAuth 인증에 실패했습니다';
      set({ error: message });
      throw err;
    }
  },

  checkChatGPTStatus: async () => {
    try {
      const result = await aiService.chatgptOAuthStatus();
      return result.data;
    } catch {
      return { connected: false };
    }
  },

  disconnectChatGPT: async () => {
    try {
      await aiService.chatgptOAuthDisconnect();
      await get().fetchProviders();
    } catch (err: any) {
      set({ error: err.response?.data?.error?.message ?? 'ChatGPT 연결 해제에 실패했습니다' });
      throw err;
    }
  },

  clearError: () => set({ error: null }),
  clearMessages: () => set({ messages: [], messagesCursor: null, hasMoreMessages: false }),
}));
