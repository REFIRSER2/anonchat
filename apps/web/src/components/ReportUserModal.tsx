import { useState, useEffect } from 'react';
import { X, AlertTriangle, Check, Loader2 } from 'lucide-react';
import { getUserMessagesInRoom, createReport } from '@anon-chat/shared';
import type { Message } from '@anon-chat/shared';

interface ReportUserModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomId: string;
  targetUserId: string;
  targetNickname: string;
}

export default function ReportUserModal({
  isOpen,
  onClose,
  roomId,
  targetUserId,
  targetNickname,
}: ReportUserModalProps) {
  const [reason, setReason] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [selectedMessageIds, setSelectedMessageIds] = useState<Set<string>>(new Set());
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setReason('');
      setMessages([]);
      setSelectedMessageIds(new Set());
      setSubmitted(false);
      return;
    }

    setIsLoadingMessages(true);
    getUserMessagesInRoom(roomId, targetUserId)
      .then((res) => {
        setMessages(res.data || []);
      })
      .catch(() => {
        setMessages([]);
      })
      .finally(() => {
        setIsLoadingMessages(false);
      });
  }, [isOpen, roomId, targetUserId]);

  const toggleMessage = (messageId: string) => {
    setSelectedMessageIds((prev) => {
      const next = new Set(prev);
      if (next.has(messageId)) {
        next.delete(messageId);
      } else {
        next.add(messageId);
      }
      return next;
    });
  };

  const handleSubmit = async () => {
    if (!reason.trim()) return;
    setIsSubmitting(true);

    try {
      // Build report reason with selected messages
      const selectedMessages = messages.filter((m) => selectedMessageIds.has(m.id));
      let fullReason = reason.trim();

      if (selectedMessages.length > 0) {
        const messageSummary = selectedMessages
          .map((m) => `[${formatTime(m.createdAt)}] ${m.content.substring(0, 100)}`)
          .join('\n');
        fullReason += `\n\n--- 첨부된 메시지 (${selectedMessages.length}개) ---\n${messageSummary}`;

        // Also append message IDs for admin reference
        const messageIds = selectedMessages.map((m) => m.id).join(',');
        fullReason += `\n\n[message_ids:${messageIds}]`;
      }

      await createReport('user', targetUserId, fullReason);
      setSubmitted(true);

      // Auto-close after showing success
      setTimeout(() => {
        onClose();
      }, 1500);
    } catch {
      alert('신고 접수에 실패했습니다. 다시 시도해주세요.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatTime = (date: Date | string) => {
    const d = typeof date === 'string' ? new Date(date) : date;
    const month = d.getMonth() + 1;
    const day = d.getDate();
    const hours = d.getHours();
    const minutes = d.getMinutes().toString().padStart(2, '0');
    const ampm = hours >= 12 ? '오후' : '오전';
    const displayHours = hours % 12 || 12;
    return `${month}/${day} ${ampm} ${displayHours}:${minutes}`;
  };

  if (!isOpen) return null;

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/60 z-[200]" onClick={onClose} />

      {/* Modal */}
      <div className="fixed inset-0 flex items-center justify-center z-[201] p-4 pointer-events-none">
        <div
          className="w-full max-w-md max-h-[85vh] flex flex-col bg-dark-bg-elevated border border-dark-border rounded-2xl shadow-2xl overflow-hidden pointer-events-auto"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-dark-border">
            <div className="flex items-center gap-2">
              <AlertTriangle size={18} className="text-red-400" />
              <h2 className="text-base font-semibold">유저 신고</h2>
            </div>
            <button
              onClick={onClose}
              className="p-1 rounded-lg hover:bg-dark-bg-tertiary transition-colors"
            >
              <X size={18} className="text-dark-text-tertiary" />
            </button>
          </div>

          {submitted ? (
            /* Success State */
            <div className="p-8 text-center">
              <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-green-500/20 flex items-center justify-center">
                <Check size={24} className="text-green-400" />
              </div>
              <p className="text-sm font-medium">신고가 접수되었습니다</p>
              <p className="text-xs text-dark-text-tertiary mt-1">관리자가 검토 후 조치합니다</p>
            </div>
          ) : (
            <>
            <div className="flex-1 overflow-y-auto min-h-0">
              {/* Target Info */}
              <div className="px-5 pt-4 pb-2">
                <p className="text-xs text-dark-text-tertiary">
                  신고 대상: <span className="text-dark-text-secondary font-medium">{targetNickname}</span>
                </p>
              </div>

              {/* Reason Input */}
              <div className="px-5 pb-3">
                <label className="block text-xs text-dark-text-secondary mb-1.5">신고 사유</label>
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value.slice(0, 500))}
                  placeholder="신고 사유를 입력하세요..."
                  rows={3}
                  className="w-full px-3 py-2.5 bg-dark-bg-tertiary border border-dark-border rounded-xl text-sm text-dark-text placeholder-gray-600 focus:outline-none focus:border-gray-500 resize-none"
                />
                <p className="text-[10px] text-dark-text-tertiary text-right mt-1">
                  {reason.length}/500
                </p>
              </div>

              {/* Message Selection */}
              <div className="px-5 pb-3">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs text-dark-text-secondary">
                    메시지 선택 <span className="text-dark-text-tertiary">(선택사항, 총 {messages.length}개)</span>
                  </label>
                  {selectedMessageIds.size > 0 && (
                    <button
                      onClick={() => setSelectedMessageIds(new Set())}
                      className="text-[10px] text-blue-400 font-medium hover:text-blue-300 transition-colors"
                    >
                      {selectedMessageIds.size}개 선택됨 (해제)
                    </button>
                  )}
                </div>

                <div className="max-h-64 overflow-y-auto bg-dark-bg-tertiary border border-dark-border rounded-xl">
                  {isLoadingMessages ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 size={20} className="animate-spin text-dark-text-tertiary" />
                      <span className="text-xs text-dark-text-tertiary ml-2">메시지 불러오는 중...</span>
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="py-6 text-center">
                      <p className="text-xs text-dark-text-tertiary">이 방에서 해당 유저의 메시지가 없습니다</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-dark-border/50">
                      {messages.map((msg) => (
                        <div
                          key={msg.id}
                          onClick={() => toggleMessage(msg.id)}
                          className={`flex items-start gap-2.5 px-3 py-2.5 cursor-pointer hover:bg-dark-bg-secondary/50 transition-colors ${
                            selectedMessageIds.has(msg.id) ? 'bg-blue-500/10' : ''
                          }`}
                        >
                          <div className="flex-shrink-0 mt-0.5">
                            <div
                              className={`w-4 h-4 rounded border-2 flex items-center justify-center transition-colors ${
                                selectedMessageIds.has(msg.id)
                                  ? 'bg-blue-500 border-blue-500'
                                  : 'border-dark-border'
                              }`}
                            >
                              {selectedMessageIds.has(msg.id) && (
                                <Check size={10} className="text-white" />
                              )}
                            </div>
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs text-dark-text break-words line-clamp-3">
                              {msg.type === 'image' ? '[이미지]' : msg.type === 'file' ? '[파일]' : msg.content}
                            </p>
                            <p className="text-[10px] text-dark-text-tertiary mt-0.5">
                              {formatTime(msg.createdAt)}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

            </div>

              {/* Footer Buttons */}
              <div className="flex gap-2 px-5 py-4 border-t border-dark-border flex-shrink-0">
                <button
                  onClick={onClose}
                  className="flex-1 py-2.5 text-sm border border-dark-border rounded-xl hover:bg-dark-bg-tertiary transition-colors text-dark-text-secondary"
                >
                  취소
                </button>
                <button
                  onClick={handleSubmit}
                  disabled={!reason.trim() || isSubmitting}
                  className="flex-1 py-2.5 text-sm bg-red-500 text-white rounded-xl hover:bg-red-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed font-medium flex items-center justify-center gap-1.5"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      처리 중...
                    </>
                  ) : (
                    '신고하기'
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}
