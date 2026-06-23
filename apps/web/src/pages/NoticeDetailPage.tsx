import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Megaphone, ArrowLeft, Pin, Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { getNoticeById, getActiveNotices } from '@anon-chat/shared';
import type { AppNotice, AppNoticeType } from '@anon-chat/shared';
import { useTranslation } from 'react-i18next';

function useTypeConfig(): Record<AppNoticeType, { label: string; accent: string; accentBg: string }> {
  const { t } = useTranslation();
  return {
    announcement: { label: t('notices.announcement'), accent: '#3b82f6', accentBg: 'rgba(59,130,246,0.12)' },
    update: { label: t('notices.update'), accent: '#22c55e', accentBg: 'rgba(34,197,94,0.12)' },
    event: { label: t('notices.event'), accent: '#a855f7', accentBg: 'rgba(168,85,247,0.12)' },
    maintenance: { label: t('notices.maintenance'), accent: '#f97316', accentBg: 'rgba(249,115,22,0.12)' },
  };
}

export default function NoticeDetailPage() {
  const { noticeId } = useParams<{ noticeId: string }>();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const TYPE_CONFIG = useTypeConfig();

  const [notice, setNotice] = useState<AppNotice | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  // Other notices for sidebar navigation
  const [otherNotices, setOtherNotices] = useState<AppNotice[]>([]);
  const [prevNotice, setPrevNotice] = useState<AppNotice | null>(null);
  const [nextNotice, setNextNotice] = useState<AppNotice | null>(null);

  const isKo = i18n.language === 'ko';

  const formatDateLong = (date: Date | string) => {
    const d = typeof date === 'string' ? new Date(date) : date;
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const day = d.getDate();
    const h = d.getHours().toString().padStart(2, '0');
    const min = d.getMinutes().toString().padStart(2, '0');
    if (isKo) {
      return `${y}년 ${m}월 ${day}일 ${h}:${min}`;
    }
    return `${m}/${day}/${y} ${h}:${min}`;
  };

  const formatDate = (date: Date | string) => {
    const d = typeof date === 'string' ? new Date(date) : date;
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const day = d.getDate();
    if (isKo) {
      return `${y}년 ${m}월 ${day}일`;
    }
    return `${y}.${m.toString().padStart(2, '0')}.${day.toString().padStart(2, '0')}`;
  };

  // Fetch the specific notice
  useEffect(() => {
    if (!noticeId) return;
    setLoading(true);
    setError(false);
    getNoticeById(noticeId)
      .then((res) => {
        setNotice(res.data);
      })
      .catch(() => {
        setError(true);
      })
      .finally(() => setLoading(false));
  }, [noticeId]);

  // Fetch other notices for sidebar and prev/next navigation
  useEffect(() => {
    getActiveNotices(1, 20)
      .then((res: any) => {
        const allNotices: AppNotice[] = res.data || [];
        setOtherNotices(allNotices);

        // Find prev/next based on position in the list
        if (noticeId) {
          const currentIdx = allNotices.findIndex((n) => n.id === noticeId);
          if (currentIdx > 0) {
            setPrevNotice(allNotices[currentIdx - 1]);
          } else {
            setPrevNotice(null);
          }
          if (currentIdx >= 0 && currentIdx < allNotices.length - 1) {
            setNextNotice(allNotices[currentIdx + 1]);
          } else {
            setNextNotice(null);
          }
        }
      })
      .catch(() => {});
  }, [noticeId]);

  if (loading) {
    return (
      <div className="flex flex-col h-full bg-[var(--color-bg-secondary)]">
        <div className="flex items-center gap-3 px-5 py-3.5 border-b border-[var(--color-border)] bg-[var(--color-bg)]">
          <button
            onClick={() => navigate('/notices')}
            className="p-1.5 -ml-1.5 hover:bg-[var(--color-bg-tertiary)] rounded-lg transition-colors"
          >
            <ArrowLeft size={20} className="text-[var(--color-text-secondary)]" />
          </button>
          <h1 className="text-base font-bold flex-1 text-[var(--color-text)]">{t('notices.title')}</h1>
        </div>
        <div className="flex items-center justify-center flex-1">
          <div className="animate-spin w-6 h-6 border-2 border-[var(--color-text-tertiary)] border-t-transparent rounded-full" />
        </div>
      </div>
    );
  }

  if (error || !notice) {
    return (
      <div className="flex flex-col h-full bg-[var(--color-bg-secondary)]">
        <div className="flex items-center gap-3 px-5 py-3.5 border-b border-[var(--color-border)] bg-[var(--color-bg)]">
          <button
            onClick={() => navigate('/notices')}
            className="p-1.5 -ml-1.5 hover:bg-[var(--color-bg-tertiary)] rounded-lg transition-colors"
          >
            <ArrowLeft size={20} className="text-[var(--color-text-secondary)]" />
          </button>
          <h1 className="text-base font-bold flex-1 text-[var(--color-text)]">{t('notices.title')}</h1>
        </div>
        <div className="flex flex-col items-center justify-center flex-1 text-[var(--color-text-tertiary)]">
          <Megaphone size={40} className="mb-4 opacity-15" />
          <p className="text-base font-semibold mb-1 text-[var(--color-text-secondary)]">{t('notices.noticeNotFound')}</p>
          <p className="text-sm mb-6">{t('notices.noticeNotFoundDesc')}</p>
          <button
            onClick={() => navigate('/notices')}
            className="px-5 py-2 text-sm font-medium rounded-lg bg-[var(--color-bg-tertiary)] text-[var(--color-text)] hover:bg-[var(--color-bg-elevated)] transition-colors"
          >
            {t('notices.backToList')}
          </button>
        </div>
      </div>
    );
  }

  const config = TYPE_CONFIG[notice.type as AppNoticeType] || TYPE_CONFIG.announcement;

  // Filter sidebar notices: exclude current notice, show up to 5
  const sidebarNotices = otherNotices.filter((n) => n.id !== noticeId).slice(0, 5);

  return (
    <div className="flex flex-col h-full bg-[var(--color-bg-secondary)]">
      {/* Header */}
      <div className="flex items-center gap-3 px-5 py-3.5 border-b border-[var(--color-border)] bg-[var(--color-bg)] flex-shrink-0">
        <button
          onClick={() => navigate('/notices')}
          className="p-1.5 -ml-1.5 hover:bg-[var(--color-bg-tertiary)] rounded-lg transition-colors"
          title={t('notices.backToList')}
        >
          <ArrowLeft size={20} className="text-[var(--color-text-secondary)]" />
        </button>
        <h1 className="text-base font-bold flex-1 text-[var(--color-text)] truncate">{t('notices.title')}</h1>
        <button
          onClick={() => navigate('/notices')}
          className="text-xs font-medium text-[var(--color-text-tertiary)] hover:text-[var(--color-text-secondary)] transition-colors px-2.5 py-1 rounded-md hover:bg-[var(--color-bg-tertiary)]"
        >
          {t('notices.backToList')}
        </button>
      </div>

      {/* Content area */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto px-5 md:px-8 py-7">
          {/* Type badge + Pin */}
          <div className="flex items-center gap-2.5 mb-4">
            <span
              className="text-xs font-bold px-3 py-1 rounded-full"
              style={{ backgroundColor: config.accentBg, color: config.accent }}
            >
              {config.label}
            </span>
            {notice.isPinned && (
              <span
                className="flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full font-medium"
                style={{ backgroundColor: 'rgba(234,179,8,0.12)', color: '#facc15' }}
              >
                <Pin size={11} /> {t('notices.pinned')}
              </span>
            )}
          </div>

          {/* Title */}
          <h2 className="text-2xl font-bold text-[var(--color-text)] leading-tight mb-4 tracking-tight">
            {notice.title}
          </h2>

          {/* Date */}
          <div className="flex items-center gap-2 mb-7 text-[var(--color-text-tertiary)]">
            <Calendar size={14} />
            <span className="text-sm">{formatDateLong(notice.createdAt)}</span>
          </div>

          {/* Divider */}
          <div
            className="w-full h-px mb-7"
            style={{ background: 'linear-gradient(to right, var(--color-border), transparent)' }}
          />

          {/* Content */}
          <div
            className="prose prose-invert max-w-none text-[var(--color-text)] leading-[1.8] text-[15px] [&_a]:text-blue-400 [&_a]:underline [&_p]:mb-4 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:mb-1.5 [&_h1]:text-xl [&_h1]:font-bold [&_h1]:mb-3 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:mb-2.5 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:mb-2"
            dangerouslySetInnerHTML={{ __html: notice.content }}
          />

          {/* Prev / Next navigation */}
          {(prevNotice || nextNotice) && (
            <>
              <div
                className="w-full h-px mt-10 mb-6"
                style={{ background: 'linear-gradient(to right, transparent, var(--color-border), transparent)' }}
              />
              <div className="flex gap-3">
                {prevNotice ? (
                  <button
                    onClick={() => navigate(`/notices/${prevNotice.id}`)}
                    className="flex-1 group flex items-center gap-3 p-4 rounded-xl bg-[var(--color-bg)] hover:bg-[var(--color-bg-elevated)] border border-transparent hover:border-[var(--color-border)] transition-all text-left"
                  >
                    <ChevronLeft size={18} className="text-[var(--color-text-tertiary)] group-hover:text-[var(--color-text-secondary)] transition-colors flex-shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-medium text-[var(--color-text-tertiary)] mb-1">{t('notices.prevNotice')}</p>
                      <p className="text-sm font-semibold text-[var(--color-text)] truncate">{prevNotice.title}</p>
                    </div>
                  </button>
                ) : (
                  <div className="flex-1" />
                )}
                {nextNotice ? (
                  <button
                    onClick={() => navigate(`/notices/${nextNotice.id}`)}
                    className="flex-1 group flex items-center gap-3 p-4 rounded-xl bg-[var(--color-bg)] hover:bg-[var(--color-bg-elevated)] border border-transparent hover:border-[var(--color-border)] transition-all text-right"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-medium text-[var(--color-text-tertiary)] mb-1">{t('notices.nextNotice')}</p>
                      <p className="text-sm font-semibold text-[var(--color-text)] truncate">{nextNotice.title}</p>
                    </div>
                    <ChevronRight size={18} className="text-[var(--color-text-tertiary)] group-hover:text-[var(--color-text-secondary)] transition-colors flex-shrink-0" />
                  </button>
                ) : (
                  <div className="flex-1" />
                )}
              </div>
            </>
          )}

          {/* Other notices mini-list */}
          {sidebarNotices.length > 0 && (
            <>
              <div
                className="w-full h-px mt-8 mb-5"
                style={{ background: 'linear-gradient(to right, transparent, var(--color-border), transparent)' }}
              />
              <h3 className="text-sm font-bold text-[var(--color-text-secondary)] mb-3">{t('notices.otherNotices')}</h3>
              <div className="space-y-1.5">
                {sidebarNotices.map((n) => {
                  const nConfig = TYPE_CONFIG[n.type as AppNoticeType] || TYPE_CONFIG.announcement;
                  return (
                    <button
                      key={n.id}
                      onClick={() => navigate(`/notices/${n.id}`)}
                      className="w-full flex items-center gap-3 px-4 py-3 rounded-lg bg-[var(--color-bg)] hover:bg-[var(--color-bg-elevated)] transition-all text-left group"
                    >
                      <span
                        className="text-[9px] font-bold tracking-wider px-1.5 py-0.5 rounded-full flex-shrink-0"
                        style={{ backgroundColor: nConfig.accentBg, color: nConfig.accent }}
                      >
                        {nConfig.label}
                      </span>
                      <span className="text-sm text-[var(--color-text)] truncate flex-1 font-medium group-hover:text-[var(--color-text-secondary)] transition-colors">
                        {n.title}
                      </span>
                      <span className="text-[11px] text-[var(--color-text-tertiary)] flex-shrink-0">{formatDate(n.createdAt)}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
