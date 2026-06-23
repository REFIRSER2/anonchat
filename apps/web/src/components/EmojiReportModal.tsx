import { useState } from 'react';
import { X, Flag } from 'lucide-react';
import { createReport } from '@anon-chat/shared';

interface EmojiReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  emojiPackId: string;
  emojiPackName: string;
}

const REPORT_REASONS = [
  '부적절한 콘텐츠',
  '저작권 침해',
  '혐오/차별적 표현',
  '음란/선정적 콘텐츠',
  '폭력적 콘텐츠',
  '기타',
] as const;

export default function EmojiReportModal({
  isOpen,
  onClose,
  emojiPackId,
  emojiPackName,
}: EmojiReportModalProps) {
  const [selectedReason, setSelectedReason] = useState<string | null>(null);
  const [additionalDetails, setAdditionalDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async () => {
    if (!selectedReason) return;

    setSubmitting(true);
    setError('');

    try {
      const reason =
        selectedReason === '기타' && additionalDetails.trim()
          ? `기타: ${additionalDetails.trim()}`
          : additionalDetails.trim()
            ? `${selectedReason} - ${additionalDetails.trim()}`
            : selectedReason;

      await createReport('emoji', emojiPackId, reason);
      alert('신고가 접수되었습니다');
      handleClose();
    } catch {
      setError('신고 접수에 실패했습니다. 다시 시도해주세요.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    setSelectedReason(null);
    setAdditionalDetails('');
    setError('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-[60] p-4"
      onClick={handleClose}
    >
      <div
        className="bg-dark-bg-elevated border border-dark-border rounded-2xl w-full max-w-md max-h-[85vh] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-dark-border">
          <div className="flex items-center gap-2 min-w-0">
            <Flag size={18} className="text-red-400 flex-shrink-0" />
            <div className="min-w-0">
              <h3 className="text-base font-semibold">이모지 팩 신고</h3>
              <p className="text-xs text-dark-text-tertiary truncate">{emojiPackName}</p>
            </div>
          </div>
          <button
            onClick={handleClose}
            className="p-1 rounded-lg hover:bg-dark-bg-tertiary transition-colors text-dark-text-secondary hover:text-dark-text flex-shrink-0"
          >
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Reason chips */}
          <div>
            <label className="block text-xs font-medium text-dark-text-secondary mb-2">
              신고 사유 선택 <span className="text-red-400">*</span>
            </label>
            <div className="flex flex-wrap gap-2">
              {REPORT_REASONS.map((reason) => {
                const isSelected = selectedReason === reason;
                return (
                  <button
                    key={reason}
                    type="button"
                    onClick={() => {
                      setSelectedReason(reason);
                      if (reason !== '기타') {
                        // keep additionalDetails for non-기타 as optional extra info
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg text-sm border transition-colors ${
                      isSelected
                        ? 'bg-red-500/20 text-red-400 border-red-500/30'
                        : 'bg-dark-bg-tertiary text-dark-text-secondary border-dark-border hover:border-dark-text-tertiary'
                    }`}
                  >
                    {reason}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Additional details textarea */}
          <div>
            <label className="block text-xs font-medium text-dark-text-secondary mb-1.5">
              {selectedReason === '기타' ? '상세 사유' : '추가 설명'}{' '}
              {selectedReason === '기타' && <span className="text-red-400">*</span>}
            </label>
            <textarea
              value={additionalDetails}
              onChange={(e) => setAdditionalDetails(e.target.value.slice(0, 300))}
              placeholder="추가 설명을 입력하세요..."
              rows={3}
              className="w-full px-3 py-2 bg-dark-bg-tertiary border border-dark-border rounded-lg text-sm text-dark-text placeholder:text-dark-text-tertiary focus:outline-none focus:border-dark-text transition-colors resize-none"
            />
            <p className="text-[10px] text-dark-text-tertiary mt-1 text-right">
              {additionalDetails.length}/300
            </p>
          </div>

          {error && <p className="text-xs text-red-400">{error}</p>}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-dark-border flex gap-2">
          <button
            onClick={handleClose}
            className="flex-1 py-2.5 bg-dark-bg-tertiary text-dark-text-secondary rounded-lg text-sm font-medium hover:bg-dark-border transition-colors"
          >
            취소
          </button>
          <button
            onClick={handleSubmit}
            disabled={
              !selectedReason ||
              submitting ||
              (selectedReason === '기타' && !additionalDetails.trim())
            }
            className="flex-1 py-2.5 bg-red-500 text-white rounded-lg text-sm font-medium hover:bg-red-600 disabled:opacity-30 transition-colors"
          >
            {submitting ? '접수 중...' : '신고하기'}
          </button>
        </div>
      </div>
    </div>
  );
}
