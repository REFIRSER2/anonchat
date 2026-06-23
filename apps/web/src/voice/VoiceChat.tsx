import { useState, useRef, useEffect, useCallback } from 'react';
import { Send, X } from 'lucide-react';
import { useVoiceStore, getVoiceEmitter } from './voice.store';
import { useAuthStore } from '@anon-chat/shared';

interface VoiceChatProps {
  channelId: string;
  nickname: string;
}

export function VoiceChat({ channelId, nickname }: VoiceChatProps) {
  const messages = useVoiceStore((s) => s.voiceChatMessages);
  const toggleVoiceChat = useVoiceStore((s) => s.toggleVoiceChat);
  const currentUserId = useAuthStore((s) => s.user?.id);
  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages.length]);

  // Auto-resize textarea
  const adjustTextareaHeight = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, []);

  useEffect(() => {
    adjustTextareaHeight();
  }, [input, adjustTextareaHeight]);

  const handleSend = () => {
    const text = input.trim();
    if (!text) return;
    const emitter = getVoiceEmitter();
    emitter?.('voice:chat-message', { channelId, content: text, nickname });
    setInput('');
  };

  const formatTime = (ts: number) => {
    const d = new Date(ts);
    const h = d.getHours();
    const m = d.getMinutes().toString().padStart(2, '0');
    const ampm = h >= 12 ? '오후' : '오전';
    const hour12 = h % 12 || 12;
    return `${ampm} ${hour12}:${m}`;
  };

  return (
    <div className="flex flex-col h-full bg-dark-bg">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2">
        <span className="text-xs font-medium text-dark-text-secondary">채팅</span>
        <button
          onClick={(e) => { e.stopPropagation(); toggleVoiceChat(); }}
          className="p-1 rounded hover:bg-dark-bg-tertiary text-dark-text-tertiary hover:text-dark-text transition-colors"
          title="닫기"
        >
          <X size={14} />
        </button>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-2 space-y-2">
        {messages.length === 0 && (
          <div className="text-center text-xs text-dark-text-tertiary mt-8">
            채널 채팅을 시작하세요
          </div>
        )}
        {messages.map((msg) => {
          const isMe = msg.userId === currentUserId;
          if (isMe) {
            return (
              <div key={msg.id} className="flex items-end gap-1.5 justify-end">
                <span className="text-[10px] text-dark-text-tertiary/50 flex-shrink-0">
                  {formatTime(msg.timestamp)}
                </span>
                <div className="max-w-[80%] px-3 py-2 bg-white text-black rounded-2xl rounded-tr-sm text-sm break-words select-text">
                  {msg.content}
                </div>
              </div>
            );
          }
          return (
            <div key={msg.id} className="flex items-start gap-2">
              <div className="w-8 h-8 rounded-full bg-dark-bg-tertiary border border-dark-border flex items-center justify-center flex-shrink-0 mt-0.5">
                <span className="text-[11px] font-bold text-dark-text-secondary">
                  {msg.nickname?.[0]?.toUpperCase() || '?'}
                </span>
              </div>
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-[11px] text-dark-text-secondary font-medium">{msg.nickname}</span>
                <div className="flex items-end gap-1.5">
                  <div className="max-w-[80%] px-3 py-2 bg-dark-bg-tertiary text-dark-text rounded-2xl rounded-tl-sm text-sm break-words select-text">
                    {msg.content}
                  </div>
                  <span className="text-[10px] text-dark-text-tertiary/50 flex-shrink-0">
                    {formatTime(msg.timestamp)}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Input area - matches ChatPage style */}
      <div className="flex items-center">
        <div className="flex-1 relative">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder="메시지를 입력하세요"
            rows={1}
            maxLength={500}
            className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-none text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text resize-none max-h-[120px] overflow-y-auto transition-colors"
          />
        </div>
        <button
          onClick={handleSend}
          disabled={!input.trim()}
          className="px-3 py-2 bg-white text-black rounded-none border border-transparent hover:bg-gray-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors flex-shrink-0"
        >
          <Send size={18} />
        </button>
      </div>
    </div>
  );
}
