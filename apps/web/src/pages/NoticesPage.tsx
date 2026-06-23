import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Megaphone, ChevronLeft, ChevronRight, Pin } from 'lucide-react';
import { getActiveNotices } from '@anon-chat/shared';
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

interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export default function NoticesPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const TYPE_CONFIG = useTypeConfig();
  const [notices, setNotices] = useState<AppNotice[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<AppNoticeType | 'all'>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [pagination, setPagination] = useState<Pagination | null>(null);

  const fetchNotices = (page: number) => {
    setLoading(true);
    getActiveNotices(page, 10)
      .then((res: any) => {
        setNotices(res.data || []);
        setPagination(res.pagination || null);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchNotices(currentPage);
  }, [currentPage]);

  const filtered = filter === 'all' ? notices : notices.filter((n) => n.type === filter);

  const isKo = i18n.language === 'ko';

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

  // Generate visible page numbers with ellipsis for large page counts
  const visiblePages = useMemo(() => {
    if (!pagination) return [];
    const total = pagination.totalPages;
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);

    const pages: (number | 'ellipsis-start' | 'ellipsis-end')[] = [];
    pages.push(1);

    if (currentPage > 3) pages.push('ellipsis-start');

    const start = Math.max(2, currentPage - 1);
    const end = Math.min(total - 1, currentPage + 1);
    for (let i = start; i <= end; i++) pages.push(i);

    if (currentPage < total - 2) pages.push('ellipsis-end');

    pages.push(total);
    return pages;
  }, [pagination, currentPage]);

  // List view
  return (
    <div className="flex flex-col h-full bg-[var(--color-bg-secondary)]">
      {/* Header */}
      <div className="px-5 pt-6 pb-4 bg-[var(--color-bg)]">
        <div className="flex items-center gap-3.5 mb-1">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center"
            style={{ backgroundColor: 'rgba(59,130,246,0.12)' }}
          >
            <Megaphone size={20} style={{ color: '#3b82f6' }} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[var(--color-text)] tracking-tight">{t('notices.title')}</h1>
            <p className="text-xs text-[var(--color-text-tertiary)] mt-0.5">
              {pagination ? t('notices.totalNotices', { count: pagination.total }) : ''}
            </p>
          </div>
        </div>
      </div>

      {/* Filter tabs */}
      <div className="flex gap-1.5 px-5 py-3 border-b border-[var(--color-border)] bg-[var(--color-bg)] overflow-x-auto">
        {[
          { key: 'all' as const, label: t('notices.all') },
          ...Object.entries(TYPE_CONFIG).map(([key, val]) => ({ key: key as AppNoticeType, label: val.label })),
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => setFilter(tab.key)}
            className={`px-4 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
              filter === tab.key
                ? 'bg-[var(--color-text)] text-[var(--color-bg)] shadow-sm'
                : 'text-[var(--color-text-tertiary)] hover:bg-[var(--color-bg-tertiary)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="animate-spin w-6 h-6 border-2 border-[var(--color-text-tertiary)] border-t-transparent rounded-full" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-[var(--color-text-tertiary)]">
            <Megaphone size={40} className="mb-4 opacity-15" />
            <p className="text-sm font-medium">{t('notices.noNotices')}</p>
          </div>
        ) : (
          <div className="p-3 space-y-2">
            {filtered.map((notice) => {
              const config = TYPE_CONFIG[notice.type as AppNoticeType] || TYPE_CONFIG.announcement;

              return (
                <div
                  key={notice.id}
                  className="group cursor-pointer bg-[var(--color-bg)] hover:bg-[var(--color-bg-elevated)] p-4 transition-all border border-transparent hover:border-[var(--color-border)] hover:shadow-sm"
                  onClick={() => navigate(`/notices/${notice.id}`)}
                >
                  {/* Top row: badge + pin + date */}
                  <div className="flex items-center gap-2 mb-3">
                    <span
                      className="text-[10px] font-bold tracking-wider px-2 py-0.5 rounded-full"
                      style={{ backgroundColor: config.accentBg, color: config.accent }}
                    >
                      {config.label}
                    </span>
                    {notice.isPinned && (
                      <Pin size={11} style={{ color: '#facc15' }} />
                    )}
                    <span className="text-xs text-[var(--color-text-tertiary)] ml-auto">{formatDate(notice.createdAt)}</span>
                  </div>

                  {/* Title - larger and more prominent */}
                  <h3 className="text-base font-bold text-[var(--color-text)] leading-snug mb-1.5 tracking-tight transition-colors">
                    {notice.title}
                  </h3>

                  {/* Preview */}
                  <p className="text-[13px] text-[var(--color-text-tertiary)] line-clamp-2 leading-relaxed">
                    {notice.content.replace(/<[^>]*>/g, '').substring(0, 150)}
                  </p>

                  {/* Read more indicator */}
                  <div className="flex items-center gap-1 mt-2.5 text-[var(--color-text-tertiary)] opacity-0 group-hover:opacity-100 transition-opacity">
                    <span className="text-[11px] font-medium" style={{ color: config.accent }}>{t('notices.readMore')}</span>
                    <ChevronRight size={12} style={{ color: config.accent }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Pagination */}
      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between px-5 py-3 border-t border-[var(--color-border)] bg-[var(--color-bg)]">
          {/* Page info */}
          <span className="text-xs text-[var(--color-text-tertiary)] tabular-nums">
            {currentPage} / {pagination.totalPages}
          </span>

          {/* Page controls */}
          <div className="flex items-center gap-1">
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
              className="p-1.5 rounded-lg hover:bg-[var(--color-bg-tertiary)] disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronLeft size={16} className="text-[var(--color-text-secondary)]" />
            </button>
            {visiblePages.map((page, idx) => {
              if (page === 'ellipsis-start' || page === 'ellipsis-end') {
                return (
                  <span key={page} className="w-8 h-8 flex items-center justify-center text-xs text-[var(--color-text-tertiary)]">
                    ...
                  </span>
                );
              }
              return (
                <button
                  key={page}
                  onClick={() => setCurrentPage(page)}
                  className={`min-w-[32px] h-8 rounded-lg text-xs font-semibold transition-all ${
                    currentPage === page
                      ? 'bg-[var(--color-text)] text-[var(--color-bg)] shadow-sm'
                      : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-tertiary)]'
                  }`}
                >
                  {page}
                </button>
              );
            })}
            <button
              onClick={() => setCurrentPage((p) => Math.min(pagination.totalPages, p + 1))}
              disabled={currentPage >= pagination.totalPages}
              className="p-1.5 rounded-lg hover:bg-[var(--color-bg-tertiary)] disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronRight size={16} className="text-[var(--color-text-secondary)]" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
