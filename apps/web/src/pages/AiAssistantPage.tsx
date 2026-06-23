import { useState, useEffect, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Bot, Plus, Send, Settings, Trash2, MessageSquare, Loader2,
  ChevronLeft, X, Pencil, Check, Sparkles, Server, Key, LogIn,
  LinkIcon, Unlink, ExternalLink,
} from 'lucide-react';
import { useAiStore } from '@anon-chat/shared';
import type { AiState, AiConversation, AiMessage, AiProviderType, AiAuthMethod } from '@anon-chat/shared';

const EMPTY_MESSAGES: AiMessage[] = [];
const EMPTY_CONVERSATIONS: AiConversation[] = [];

export default function AiAssistantPage() {
  const providers = useAiStore((s: AiState) => s.providers);
  const conversations = useAiStore((s: AiState) => s.conversations) ?? EMPTY_CONVERSATIONS;
  const currentConversation = useAiStore((s: AiState) => s.currentConversation);
  const messages = useAiStore((s: AiState) => s.messages) ?? EMPTY_MESSAGES;
  const isGenerating = useAiStore((s: AiState) => s.isGenerating);
  const streamingContent = useAiStore((s: AiState) => s.streamingContent);
  const isLoadingMessages = useAiStore((s: AiState) => s.isLoadingMessages);
  const isLoadingConversations = useAiStore((s: AiState) => s.isLoadingConversations);
  const error = useAiStore((s: AiState) => s.error);

  const fetchProviders = useAiStore((s: AiState) => s.fetchProviders);
  const fetchConversations = useAiStore((s: AiState) => s.fetchConversations);
  const createConversation = useAiStore((s: AiState) => s.createConversation);
  const setCurrentConversation = useAiStore((s: AiState) => s.setCurrentConversation);
  const deleteConversation = useAiStore((s: AiState) => s.deleteConversation);
  const fetchMessages = useAiStore((s: AiState) => s.fetchMessages);
  const sendMessage = useAiStore((s: AiState) => s.sendMessage);
  const clearError = useAiStore((s: AiState) => s.clearError);
  const upsertProvider = useAiStore((s: AiState) => s.upsertProvider);

  const [showSettings, setShowSettings] = useState(false);
  const [showProviderPicker, setShowProviderPicker] = useState(false);
  const [input, setInput] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Initialize
  useEffect(() => {
    fetchProviders();
    fetchConversations();
  }, [fetchProviders, fetchConversations]);

  // Auto-scroll on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingContent]);

  // Load messages when conversation changes
  useEffect(() => {
    if (currentConversation) {
      fetchMessages(currentConversation.id);
    }
  }, [currentConversation?.id, fetchMessages]);

  const hasActiveProvider = providers.some((p) => p.isActive);

  const activeProviders = providers.filter((p) => p.isActive);

  const handleNewConversation = useCallback(async () => {
    if (activeProviders.length === 0) {
      setShowSettings(true);
      return;
    }
    if (activeProviders.length === 1) {
      // Only one active provider — create directly
      const p = activeProviders[0];
      try {
        await createConversation({
          provider: p.provider,
          title: '새 대화',
          model: (p.config as any)?.model || undefined,
        });
      } catch {}
      return;
    }
    // Multiple active providers — show picker
    setShowProviderPicker(true);
  }, [activeProviders, createConversation]);

  const handleCreateWithProvider = useCallback(async (providerKey: string) => {
    const p = providers.find((pr) => pr.provider === providerKey);
    if (!p) return;
    setShowProviderPicker(false);
    try {
      await createConversation({
        provider: p.provider,
        title: '새 대화',
        model: (p.config as any)?.model || undefined,
      });
    } catch {}
  }, [providers, createConversation]);

  const handleSend = useCallback(async () => {
    if (!input.trim() || !currentConversation || isGenerating) return;
    const msg = input.trim();
    setInput('');
    await sendMessage(currentConversation.id, msg);
  }, [input, currentConversation, isGenerating, sendMessage]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  // If no provider is configured, show setup screen
  if (!isLoadingConversations && providers.length === 0 && !showSettings) {
    return (
      <div className="flex flex-col items-center justify-center h-full px-4">
        <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-purple-500/20 to-blue-500/20 flex items-center justify-center mb-4">
          <Bot size={32} className="text-purple-400" />
        </div>
        <h2 className="text-xl font-bold text-dark-text mb-2">AI 비서</h2>
        <p className="text-dark-text-secondary text-sm text-center max-w-sm mb-6">
          OpenAI GPT 또는 OpenClaw 게이트웨이를 연동하여 AI 비서를 사용하세요.
        </p>
        <button
          onClick={() => setShowSettings(true)}
          className="px-6 py-2.5 bg-purple-500 hover:bg-purple-600 text-white rounded-xl text-sm font-medium transition-colors"
        >
          AI 제공자 설정하기
        </button>
      </div>
    );
  }

  // Settings modal
  if (showSettings) {
    return (
      <ProviderSettingsView
        providers={providers}
        onClose={() => setShowSettings(false)}
        onSave={upsertProvider}
        onRefresh={fetchProviders}
      />
    );
  }

  return (
    <div className="flex h-full">
      {/* Conversation list sidebar */}
      <div className="w-64 border-r border-dark-border flex flex-col flex-shrink-0 bg-dark-bg">
        <div className="flex items-center justify-between px-3 py-3 border-b border-dark-border">
          <h3 className="text-sm font-semibold text-dark-text flex items-center gap-2">
            <Bot size={16} className="text-purple-400" />
            AI 비서
          </h3>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setShowSettings(true)}
              className="p-1.5 rounded-lg hover:bg-dark-bg-tertiary text-dark-text-tertiary hover:text-dark-text transition-colors"
              title="설정"
            >
              <Settings size={14} />
            </button>
            <div className="relative">
              <button
                onClick={handleNewConversation}
                className="p-1.5 rounded-lg hover:bg-dark-bg-tertiary text-dark-text-tertiary hover:text-dark-text transition-colors"
                title="새 대화"
              >
                <Plus size={14} />
              </button>
              {showProviderPicker && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowProviderPicker(false)} />
                  <div className="absolute right-0 top-full mt-1 z-50 w-48 bg-dark-bg-elevated border border-dark-border rounded-lg shadow-xl overflow-hidden">
                    <div className="px-3 py-2 border-b border-dark-border">
                      <p className="text-[10px] font-medium text-dark-text-tertiary">AI 제공자 선택</p>
                    </div>
                    {activeProviders.map((p) => (
                      <button
                        key={p.provider}
                        onClick={() => handleCreateWithProvider(p.provider)}
                        className="w-full px-3 py-2.5 text-left text-xs text-dark-text hover:bg-dark-bg-tertiary transition-colors flex items-center gap-2"
                      >
                        {p.provider === 'openai' ? (
                          <div className="w-5 h-5 rounded bg-green-500/20 flex items-center justify-center flex-shrink-0">
                            <Sparkles size={10} className="text-green-400" />
                          </div>
                        ) : (
                          <div className="w-5 h-5 rounded bg-blue-500/20 flex items-center justify-center flex-shrink-0">
                            <Server size={10} className="text-blue-400" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-medium truncate">{p.name}</p>
                          <p className="text-[10px] text-dark-text-tertiary">
                            {(p.config as any)?.model || (p.provider === 'openai' ? 'GPT' : 'OpenClaw')}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {conversations.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-dark-text-tertiary text-xs">
              <MessageSquare size={24} className="mb-2 opacity-40" />
              <p>대화가 없습니다</p>
              <button
                onClick={handleNewConversation}
                className="mt-2 text-purple-400 hover:text-purple-300 text-xs"
              >
                새 대화 시작하기
              </button>
            </div>
          ) : (
            conversations.map((conv) => (
              <ConversationItem
                key={conv.id}
                conversation={conv}
                isActive={currentConversation?.id === conv.id}
                onClick={() => setCurrentConversation(conv)}
                onDelete={() => deleteConversation(conv.id)}
              />
            ))
          )}
        </div>
      </div>

      {/* Chat area */}
      <div className="flex-1 flex flex-col min-w-0">
        {!currentConversation ? (
          <div className="flex-1 flex flex-col items-center justify-center px-4">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-purple-500/15 to-blue-500/15 flex items-center justify-center mb-3">
              <Sparkles size={24} className="text-purple-400" />
            </div>
            <h3 className="text-base font-semibold text-dark-text mb-1">AI와 대화하기</h3>
            <p className="text-dark-text-tertiary text-xs text-center mb-4">
              새 대화를 시작하거나 기존 대화를 선택하세요
            </p>
            {activeProviders.length > 1 ? (
              <div className="flex gap-2">
                {activeProviders.map((p) => (
                  <button
                    key={p.provider}
                    onClick={() => handleCreateWithProvider(p.provider)}
                    className={`px-4 py-2.5 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 ${
                      p.provider === 'openai'
                        ? 'bg-green-500/20 text-green-400 hover:bg-green-500/30 border border-green-500/30'
                        : 'bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 border border-blue-500/30'
                    }`}
                  >
                    {p.provider === 'openai' ? <Sparkles size={14} /> : <Server size={14} />}
                    {p.name}
                  </button>
                ))}
              </div>
            ) : (
              <button
                onClick={handleNewConversation}
                className="px-4 py-2 bg-purple-500 hover:bg-purple-600 text-white rounded-lg text-sm font-medium transition-colors flex items-center gap-2"
              >
                <Plus size={14} />
                새 대화
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Chat header */}
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-dark-border bg-dark-bg-elevated/50">
              <div className="flex items-center gap-2 min-w-0">
                <Bot size={16} className="text-purple-400 flex-shrink-0" />
                <span className="text-sm font-medium text-dark-text truncate">
                  {currentConversation.title}
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-dark-bg-tertiary text-dark-text-tertiary uppercase">
                  {currentConversation.provider}
                </span>
              </div>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
              {isLoadingMessages && messages.length === 0 ? (
                <div className="flex justify-center py-8">
                  <Loader2 size={20} className="animate-spin text-dark-text-tertiary" />
                </div>
              ) : messages.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-dark-text-tertiary text-xs">
                  <Bot size={32} className="mb-2 opacity-30" />
                  <p>메시지를 보내 대화를 시작하세요</p>
                </div>
              ) : (
                messages.map((msg) => (
                  <AiMessageBubble key={msg.id} message={msg} />
                ))
              )}
              {/* Streaming response */}
              {isGenerating && streamingContent && (
                <div className="flex gap-3">
                  <div className="w-7 h-7 rounded-full bg-gradient-to-br from-purple-500/30 to-blue-500/30 flex items-center justify-center flex-shrink-0">
                    <Bot size={14} className="text-purple-400" />
                  </div>
                  <div className="bg-dark-bg-tertiary rounded-2xl rounded-tl-sm px-3 py-2 max-w-[75%]">
                    <p className="text-sm text-dark-text whitespace-pre-wrap">{streamingContent}</p>
                    <span className="inline-block w-1.5 h-4 bg-purple-400 animate-pulse ml-0.5" />
                  </div>
                </div>
              )}
              {isGenerating && !streamingContent && (
                <div className="flex gap-3">
                  <div className="w-7 h-7 rounded-full bg-gradient-to-br from-purple-500/30 to-blue-500/30 flex items-center justify-center flex-shrink-0">
                    <Bot size={14} className="text-purple-400" />
                  </div>
                  <div className="bg-dark-bg-tertiary rounded-2xl rounded-tl-sm px-3 py-2">
                    <div className="flex items-center gap-1">
                      <div className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                      <div className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                      <div className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                    </div>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Error banner */}
            {error && (
              <div className="px-4 py-2 bg-red-500/10 border-t border-red-500/20 flex items-center justify-between">
                <span className="text-xs text-red-400">{error}</span>
                <button onClick={clearError} className="text-red-400 hover:text-red-300">
                  <X size={12} />
                </button>
              </div>
            )}

            {/* Input area */}
            <div className="border-t border-dark-border px-4 py-3">
              <div className="flex items-end gap-2">
                <textarea
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="메시지를 입력하세요..."
                  className="flex-1 bg-dark-bg-tertiary text-dark-text rounded-xl px-3 py-2.5 text-sm resize-none min-h-[40px] max-h-[120px] focus:outline-none focus:ring-1 focus:ring-purple-500/50 placeholder:text-dark-text-tertiary"
                  rows={1}
                  disabled={isGenerating}
                />
                <button
                  onClick={handleSend}
                  disabled={!input.trim() || isGenerating}
                  className="p-2.5 rounded-xl bg-purple-500 hover:bg-purple-600 disabled:opacity-30 disabled:hover:bg-purple-500 text-white transition-colors flex-shrink-0"
                >
                  {isGenerating ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <Send size={16} />
                  )}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ─── Conversation Item ─────────────────────────────────

function ConversationItem({
  conversation,
  isActive,
  onClick,
  onDelete,
}: {
  conversation: AiConversation;
  isActive: boolean;
  onClick: () => void;
  onDelete: () => void;
}) {
  const providerIcon = conversation.provider === 'openai' ? (
    <Sparkles size={12} className="text-green-400" />
  ) : (
    <Server size={12} className="text-blue-400" />
  );

  return (
    <div
      onClick={onClick}
      className={`group flex items-center gap-2 px-3 py-2.5 cursor-pointer transition-colors ${
        isActive
          ? 'bg-purple-500/10 border-l-2 border-purple-500'
          : 'hover:bg-dark-bg-tertiary/50 border-l-2 border-transparent'
      }`}
    >
      {providerIcon}
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium text-dark-text truncate">
          {conversation.title}
        </p>
        <p className="text-[10px] text-dark-text-tertiary">
          {new Date(conversation.updatedAt).toLocaleDateString()}
        </p>
      </div>
      <button
        onClick={(e) => {
          e.stopPropagation();
          onDelete();
        }}
        className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-dark-bg-tertiary text-dark-text-tertiary hover:text-red-400 transition-all"
      >
        <Trash2 size={12} />
      </button>
    </div>
  );
}

// ─── Message Bubble ────────────────────────────────────

function AiMessageBubble({ message }: { message: AiMessage }) {
  const isUser = message.role === 'user';

  if (isUser) {
    return (
      <div className="flex justify-end">
        <div className="bg-purple-500 text-white rounded-2xl rounded-tr-sm px-3 py-2 max-w-[75%]">
          <p className="text-sm whitespace-pre-wrap">{message.content}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex gap-3">
      <div className="w-7 h-7 rounded-full bg-gradient-to-br from-purple-500/30 to-blue-500/30 flex items-center justify-center flex-shrink-0 mt-1">
        <Bot size={14} className="text-purple-400" />
      </div>
      <div className="bg-dark-bg-tertiary rounded-2xl rounded-tl-sm px-3 py-2 max-w-[75%]">
        <p className="text-sm text-dark-text whitespace-pre-wrap">{message.content}</p>
        {message.model && (
          <p className="text-[9px] text-dark-text-tertiary mt-1 opacity-60">{message.model}</p>
        )}
      </div>
    </div>
  );
}

// ─── Provider Settings View ────────────────────────────

function ProviderSettingsView({
  providers,
  onClose,
  onSave,
  onRefresh,
}: {
  providers: any[];
  onClose: () => void;
  onSave: (provider: string, data: any) => Promise<void>;
  onRefresh: () => Promise<void>;
}) {
  const [activeTab, setActiveTab] = useState<AiProviderType>('openai');
  const [isSaving, setIsSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');

  const startChatGPTOAuth = useAiStore((s: AiState) => s.startChatGPTOAuth);
  const completeChatGPTOAuth = useAiStore((s: AiState) => s.completeChatGPTOAuth);
  const disconnectChatGPT = useAiStore((s: AiState) => s.disconnectChatGPT);

  // OpenAI fields
  const existingOpenai = providers.find((p) => p.provider === 'openai');
  const existingAuthMethod: AiAuthMethod = (existingOpenai?.config as any)?.authMethod || 'api-key';
  const [authMethod, setAuthMethod] = useState<AiAuthMethod>(existingAuthMethod);
  const [openaiKey, setOpenaiKey] = useState('');
  const [openaiModel, setOpenaiModel] = useState(
    (existingOpenai?.config as any)?.model || 'gpt-4o-mini',
  );
  const [openaiBaseUrl, setOpenaiBaseUrl] = useState(
    (existingOpenai?.config as any)?.baseUrl || '',
  );

  // ChatGPT OAuth PKCE state
  const connectedEmail = (existingOpenai?.config as any)?.chatgptConnectedEmail || '';
  const isOAuthConnected = existingAuthMethod === 'chatgpt-oauth' && !!connectedEmail;
  const [showOAuthFlow, setShowOAuthFlow] = useState(false);
  const [oauthStep, setOauthStep] = useState<'idle' | 'waiting-code' | 'verifying'>('idle');
  const [oauthCode, setOauthCode] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);
  const [oauthError, setOauthError] = useState('');

  // OpenClaw fields
  const existingClaw = providers.find((p) => p.provider === 'openclaw');
  const [clawGatewayUrl, setClawGatewayUrl] = useState(
    (existingClaw?.config as any)?.gatewayUrl || 'http://localhost:18789',
  );
  const [clawModel, setClawModel] = useState(
    (existingClaw?.config as any)?.model || '',
  );

  const handleSaveOpenai = async () => {
    setIsSaving(true);
    setSaveMsg('');
    try {
      const existingConfig = (existingOpenai?.config as any) || {};
      const configData: Record<string, any> = {
        authMethod,
        model: openaiModel,
      };

      if (authMethod === 'api-key') {
        configData.apiKey = openaiKey || existingConfig.apiKey;
        configData.baseUrl = openaiBaseUrl || undefined;
      }
      // OAuth fields (refresh token etc.) are preserved server-side automatically

      await onSave('openai', {
        name: 'OpenAI GPT',
        config: configData,
        isActive: true,
      });
      await onRefresh();
      setSaveMsg('저장되었습니다');
    } catch {
      setSaveMsg('저장 실패');
    }
    setIsSaving(false);
  };

  const handleOAuthStart = async () => {
    setIsConnecting(true);
    setOauthError('');
    try {
      const { authUrl } = await startChatGPTOAuth();
      // Open OpenAI auth page in a new tab
      window.open(authUrl, '_blank');
      setOauthStep('waiting-code');
    } catch (err: any) {
      setOauthError(err.response?.data?.error?.message || 'OAuth 시작에 실패했습니다');
    }
    setIsConnecting(false);
  };

  const handleOAuthCodeSubmit = async () => {
    if (!oauthCode.trim()) return;
    setOauthStep('verifying');
    setOauthError('');
    try {
      await completeChatGPTOAuth(oauthCode.trim());
      setShowOAuthFlow(false);
      setOauthStep('idle');
      setOauthCode('');
      setSaveMsg('OpenAI 계정이 연결되었습니다');
    } catch (err: any) {
      setOauthError(err.response?.data?.error?.message || '인증 코드가 유효하지 않습니다');
      setOauthStep('waiting-code');
    }
  };

  const handleOAuthDisconnect = async () => {
    setIsSaving(true);
    try {
      await disconnectChatGPT();
      setSaveMsg('ChatGPT 계정 연결이 해제되었습니다');
    } catch {
      setSaveMsg('연결 해제 실패');
    }
    setIsSaving(false);
  };

  const handleSaveOpenClaw = async () => {
    setIsSaving(true);
    setSaveMsg('');
    try {
      await onSave('openclaw', {
        name: 'OpenClaw',
        config: {
          gatewayUrl: clawGatewayUrl,
          model: clawModel || undefined,
        },
        isActive: true,
      });
      await onRefresh();
      setSaveMsg('저장되었습니다');
    } catch {
      setSaveMsg('저장 실패');
    }
    setIsSaving(false);
  };

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-dark-border">
        <button
          onClick={onClose}
          className="p-1 rounded-lg hover:bg-dark-bg-tertiary text-dark-text-tertiary hover:text-dark-text transition-colors"
        >
          <ChevronLeft size={18} />
        </button>
        <h3 className="text-sm font-semibold text-dark-text">AI 제공자 설정</h3>
      </div>

      {/* Provider tabs */}
      <div className="flex border-b border-dark-border">
        <button
          onClick={() => setActiveTab('openai')}
          className={`flex-1 flex items-center justify-center gap-2 py-3 text-xs font-medium transition-colors ${
            activeTab === 'openai'
              ? 'border-b-2 border-green-400 text-green-400'
              : 'text-dark-text-tertiary hover:text-dark-text'
          }`}
        >
          <Sparkles size={14} />
          OpenAI GPT
          {existingOpenai && <span className="w-1.5 h-1.5 rounded-full bg-green-400" />}
        </button>
        <button
          onClick={() => setActiveTab('openclaw')}
          className={`flex-1 flex items-center justify-center gap-2 py-3 text-xs font-medium transition-colors ${
            activeTab === 'openclaw'
              ? 'border-b-2 border-blue-400 text-blue-400'
              : 'text-dark-text-tertiary hover:text-dark-text'
          }`}
        >
          <Server size={14} />
          OpenClaw
          {existingClaw && <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {activeTab === 'openai' ? (
          <>
            <div className="bg-dark-bg-tertiary/50 rounded-xl p-3 text-xs text-dark-text-secondary">
              <p className="font-medium text-dark-text mb-1">OpenAI GPT 연동</p>
              <p>API 키 또는 ChatGPT 구독 계정으로 GPT 모델을 사용할 수 있습니다.</p>
            </div>

            {/* Auth method toggle */}
            <div>
              <label className="block text-xs font-medium text-dark-text-secondary mb-2">인증 방법</label>
              <div className="flex rounded-lg overflow-hidden border border-dark-border">
                <button
                  onClick={() => setAuthMethod('api-key')}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-medium transition-colors ${
                    authMethod === 'api-key'
                      ? 'bg-green-500/20 text-green-400 border-r border-dark-border'
                      : 'bg-dark-bg-tertiary text-dark-text-tertiary hover:text-dark-text border-r border-dark-border'
                  }`}
                >
                  <Key size={12} />
                  API Key
                </button>
                <button
                  onClick={() => setAuthMethod('chatgpt-oauth')}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-medium transition-colors ${
                    authMethod === 'chatgpt-oauth'
                      ? 'bg-purple-500/20 text-purple-400'
                      : 'bg-dark-bg-tertiary text-dark-text-tertiary hover:text-dark-text'
                  }`}
                >
                  <LogIn size={12} />
                  구독 계정
                </button>
              </div>
            </div>

            {authMethod === 'api-key' ? (
              <>
                <div className="bg-dark-bg-tertiary/30 rounded-lg p-2.5 text-[10px] text-dark-text-tertiary">
                  API 키는 <a href="https://platform.openai.com/api-keys" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline">platform.openai.com</a>에서 생성할 수 있습니다. 사용량에 따라 과금됩니다.
                </div>

                <div>
                  <label className="block text-xs font-medium text-dark-text-secondary mb-1.5">
                    <Key size={12} className="inline mr-1" />
                    API Key {existingOpenai && existingAuthMethod === 'api-key' && <span className="text-green-400 text-[10px]">(설정됨)</span>}
                  </label>
                  <input
                    type="password"
                    value={openaiKey}
                    onChange={(e) => setOpenaiKey(e.target.value)}
                    placeholder={existingOpenai && existingAuthMethod === 'api-key' ? '변경하려면 새 키 입력' : 'sk-...'}
                    className="w-full bg-dark-bg-tertiary text-dark-text rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-green-500/50"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-dark-text-secondary mb-1.5">
                    Base URL (선택사항)
                  </label>
                  <input
                    value={openaiBaseUrl}
                    onChange={(e) => setOpenaiBaseUrl(e.target.value)}
                    placeholder="https://api.openai.com/v1"
                    className="w-full bg-dark-bg-tertiary text-dark-text rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-green-500/50"
                  />
                  <p className="text-[10px] text-dark-text-tertiary mt-1">
                    커스텀 API 엔드포인트 (Azure OpenAI 등)
                  </p>
                </div>
              </>
            ) : (
              <>
                <div className="bg-purple-500/10 border border-purple-500/20 rounded-lg p-2.5 text-[10px] text-dark-text-secondary space-y-1.5">
                  <p className="font-medium text-purple-300">ChatGPT Plus/Pro 구독 계정 연결</p>
                  <p>OpenAI 계정으로 로그인하면 API 크레딧 없이 구독 플랜의 모델을 사용할 수 있습니다.</p>
                  <p className="text-green-400/80">* 브라우저에서 OpenAI 로그인 후 인증 코드를 입력하면 연동됩니다.</p>
                </div>

                {/* OAuth Connection Status */}
                {isOAuthConnected && !showOAuthFlow ? (
                  <div className="bg-dark-bg-tertiary rounded-xl p-4 space-y-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-gradient-to-br from-green-500/30 to-emerald-500/30 flex items-center justify-center">
                        <LinkIcon size={18} className="text-green-400" />
                      </div>
                      <div className="flex-1">
                        <p className="text-xs font-medium text-green-400">계정 연결됨</p>
                        <p className="text-[11px] text-dark-text-secondary">{connectedEmail}</p>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => { setShowOAuthFlow(true); setOauthStep('idle'); setOauthError(''); }}
                        className="flex-1 py-2 text-[11px] font-medium text-dark-text-secondary bg-dark-bg rounded-lg hover:bg-dark-bg-elevated transition-colors"
                      >
                        다른 계정으로 변경
                      </button>
                      <button
                        onClick={handleOAuthDisconnect}
                        disabled={isSaving}
                        className="flex items-center gap-1 px-3 py-2 text-[11px] font-medium text-red-400 bg-red-500/10 rounded-lg hover:bg-red-500/20 transition-colors disabled:opacity-50"
                      >
                        <Unlink size={12} />
                        연결 해제
                      </button>
                    </div>
                  </div>
                ) : !showOAuthFlow ? (
                  <button
                    onClick={() => { setShowOAuthFlow(true); setOauthStep('idle'); setOauthError(''); }}
                    className="w-full flex items-center justify-center gap-2 py-3 bg-gradient-to-r from-purple-500/20 to-blue-500/20 border border-purple-500/30 rounded-xl text-sm font-medium text-purple-300 hover:from-purple-500/30 hover:to-blue-500/30 transition-all"
                  >
                    <LogIn size={16} />
                    OpenAI 계정 연결하기
                  </button>
                ) : null}

                {/* OAuth PKCE Flow */}
                {showOAuthFlow && (
                  <div className="bg-dark-bg-tertiary rounded-xl p-4 space-y-3 border border-purple-500/20">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold text-dark-text flex items-center gap-1.5">
                        <LogIn size={14} className="text-purple-400" />
                        OpenAI 계정 연결
                      </h4>
                      <button
                        onClick={() => { setShowOAuthFlow(false); setOauthStep('idle'); setOauthError(''); setOauthCode(''); }}
                        className="p-1 rounded hover:bg-dark-bg text-dark-text-tertiary hover:text-dark-text transition-colors"
                      >
                        <X size={14} />
                      </button>
                    </div>

                    {oauthError && (
                      <div className="bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2 text-[10px] text-red-400">
                        {oauthError}
                      </div>
                    )}

                    {oauthStep === 'idle' && (
                      <>
                        <div className="bg-purple-500/5 border border-purple-500/10 rounded-lg p-3 text-[10px] text-dark-text-secondary space-y-2">
                          <p className="font-medium text-purple-300">연결 방법</p>
                          <ol className="list-decimal list-inside space-y-1.5 text-dark-text-tertiary">
                            <li>아래 버튼을 누르면 OpenAI 로그인 페이지가 열립니다</li>
                            <li>OpenAI 계정으로 로그인합니다</li>
                            <li>Codex 연결 확인 화면에서 <strong className="text-dark-text-secondary">계속</strong>을 누릅니다</li>
                            <li>리다이렉트 된 페이지 URL에서 <strong className="text-dark-text-secondary">code=</strong> 뒤의 값을 복사합니다</li>
                            <li>복사한 코드를 아래에 붙여넣습니다</li>
                          </ol>
                        </div>

                        <button
                          onClick={handleOAuthStart}
                          disabled={isConnecting}
                          className="w-full py-2.5 bg-purple-500 hover:bg-purple-600 disabled:opacity-50 text-white rounded-xl text-sm font-medium transition-colors flex items-center justify-center gap-2"
                        >
                          {isConnecting ? (
                            <>
                              <Loader2 size={14} className="animate-spin" />
                              준비 중...
                            </>
                          ) : (
                            <>
                              <ExternalLink size={14} />
                              OpenAI 로그인 페이지 열기
                            </>
                          )}
                        </button>
                      </>
                    )}

                    {oauthStep === 'waiting-code' && (
                      <>
                        <div className="bg-blue-500/10 border border-blue-500/20 rounded-lg p-3 text-[10px] text-dark-text-secondary space-y-2">
                          <p className="font-medium text-blue-300">OpenAI 로그인 페이지가 열렸습니다</p>
                          <p>로그인 후 리다이렉트된 URL에서 <strong className="text-dark-text-secondary">code=</strong> 파라미터 값을 복사하세요.</p>
                          <p className="text-dark-text-tertiary">
                            예: <code className="text-[9px] bg-dark-bg px-1 py-0.5 rounded">http://localhost:1455/auth/callback?code=<strong className="text-blue-400">여기_코드값</strong>&state=...</code>
                          </p>
                        </div>

                        <div>
                          <label className="block text-[10px] font-medium text-dark-text-secondary mb-1">
                            <Key size={10} className="inline mr-1" />
                            인증 코드
                          </label>
                          <input
                            type="text"
                            value={oauthCode}
                            onChange={(e) => setOauthCode(e.target.value)}
                            placeholder="인증 코드를 붙여넣으세요"
                            className="w-full bg-dark-bg text-dark-text rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-1 focus:ring-purple-500/50"
                            onKeyDown={(e) => e.key === 'Enter' && handleOAuthCodeSubmit()}
                          />
                        </div>

                        <div className="flex gap-2">
                          <button
                            onClick={handleOAuthStart}
                            disabled={isConnecting}
                            className="flex-1 py-2 text-[11px] font-medium text-dark-text-secondary bg-dark-bg rounded-lg hover:bg-dark-bg-elevated transition-colors"
                          >
                            다시 로그인 페이지 열기
                          </button>
                          <button
                            onClick={handleOAuthCodeSubmit}
                            disabled={!oauthCode.trim()}
                            className="flex-1 py-2 bg-purple-500 hover:bg-purple-600 disabled:opacity-50 text-white rounded-lg text-[11px] font-medium transition-colors flex items-center justify-center gap-1"
                          >
                            <LinkIcon size={12} />
                            연결 완료
                          </button>
                        </div>
                      </>
                    )}

                    {oauthStep === 'verifying' && (
                      <div className="flex items-center justify-center gap-2 py-4 text-sm text-purple-400">
                        <Loader2 size={16} className="animate-spin" />
                        인증 코드 확인 중...
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-dark-text-secondary mb-1.5">모델</label>
              <select
                value={openaiModel}
                onChange={(e) => setOpenaiModel(e.target.value)}
                className="w-full bg-dark-bg-tertiary text-dark-text rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-green-500/50"
              >
                {authMethod === 'chatgpt-oauth' ? (
                  <>
                    <option value="auto">Auto (기본)</option>
                    <optgroup label="GPT-5.2">
                      <option value="gpt-5.2-pro">GPT-5.2 Pro</option>
                      <option value="gpt-5.2-auto">GPT-5.2 Auto</option>
                      <option value="gpt-5.2-thinking">GPT-5.2 Thinking</option>
                      <option value="gpt-5.2-instant">GPT-5.2 Instant</option>
                    </optgroup>
                    <optgroup label="GPT-5.1">
                      <option value="gpt-5.1-pro">GPT-5.1 Pro</option>
                      <option value="gpt-5.1-thinking">GPT-5.1 Thinking</option>
                      <option value="gpt-5.1-instant">GPT-5.1 Instant</option>
                    </optgroup>
                    <optgroup label="GPT-4o / o-series">
                      <option value="gpt-4o">GPT-4o</option>
                      <option value="gpt-4o-mini">GPT-4o Mini</option>
                      <option value="o3-mini">o3-mini</option>
                      <option value="o3-mini-high">o3-mini-high</option>
                    </optgroup>
                  </>
                ) : (
                  <>
                    <optgroup label="GPT-5.2">
                      <option value="gpt-5.2-pro">GPT-5.2 Pro</option>
                      <option value="gpt-5.2-auto">GPT-5.2 Auto</option>
                      <option value="gpt-5.2-thinking">GPT-5.2 Thinking</option>
                      <option value="gpt-5.2-instant">GPT-5.2 Instant (빠르고 저렴)</option>
                    </optgroup>
                    <optgroup label="GPT-5.1">
                      <option value="gpt-5.1-pro">GPT-5.1 Pro</option>
                      <option value="gpt-5.1-thinking">GPT-5.1 Thinking</option>
                      <option value="gpt-5.1-instant">GPT-5.1 Instant</option>
                    </optgroup>
                    <optgroup label="GPT-4o / o-series">
                      <option value="gpt-4o-mini">GPT-4o Mini (빠르고 저렴)</option>
                      <option value="gpt-4o">GPT-4o (고성능)</option>
                      <option value="gpt-4.1">GPT-4.1</option>
                      <option value="o3-mini">o3-mini (추론)</option>
                    </optgroup>
                  </>
                )}
              </select>
            </div>

            <button
              onClick={handleSaveOpenai}
              disabled={isSaving}
              className={`w-full py-2.5 text-white rounded-xl text-sm font-medium transition-colors disabled:opacity-50 ${
                authMethod === 'chatgpt-oauth'
                  ? 'bg-purple-500 hover:bg-purple-600'
                  : 'bg-green-500 hover:bg-green-600'
              }`}
            >
              {isSaving ? '저장 중...' : '저장'}
            </button>
          </>
        ) : (
          <>
            <div className="bg-dark-bg-tertiary/50 rounded-xl p-3 text-xs text-dark-text-secondary">
              <p className="font-medium text-dark-text mb-1">OpenClaw 연동</p>
              <p>자신의 OpenClaw 게이트웨이 서버 URL을 입력하세요.</p>
              <p className="mt-1 text-dark-text-tertiary">
                OpenClaw는 <a href="https://github.com/openclaw/openclaw" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline">github.com/openclaw</a>에서 설치할 수 있습니다.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-dark-text-secondary mb-1.5">
                <Server size={12} className="inline mr-1" />
                게이트웨이 URL {existingClaw && <span className="text-blue-400 text-[10px]">(설정됨)</span>}
              </label>
              <input
                value={clawGatewayUrl}
                onChange={(e) => setClawGatewayUrl(e.target.value)}
                placeholder="http://localhost:18789"
                className="w-full bg-dark-bg-tertiary text-dark-text rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500/50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-dark-text-secondary mb-1.5">
                모델 (선택사항)
              </label>
              <input
                value={clawModel}
                onChange={(e) => setClawModel(e.target.value)}
                placeholder="default"
                className="w-full bg-dark-bg-tertiary text-dark-text rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500/50"
              />
              <p className="text-[10px] text-dark-text-tertiary mt-1">
                OpenClaw에서 사용할 AI 모델 이름
              </p>
            </div>

            <button
              onClick={handleSaveOpenClaw}
              disabled={isSaving}
              className="w-full py-2.5 bg-blue-500 hover:bg-blue-600 disabled:opacity-50 text-white rounded-xl text-sm font-medium transition-colors"
            >
              {isSaving ? '저장 중...' : '저장'}
            </button>
          </>
        )}

        {saveMsg && (
          <p className={`text-xs text-center ${saveMsg.includes('실패') ? 'text-red-400' : 'text-green-400'}`}>
            {saveMsg}
          </p>
        )}
      </div>
    </div>
  );
}
