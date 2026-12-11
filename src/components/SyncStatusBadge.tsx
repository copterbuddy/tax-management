import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

export interface SyncStatusBadgeProps {
  pendingCount: number;
  bulkBusy?: boolean;
  lastSavedAt: number | null;
  errorCount?: number;
}

const SAVED_BANNER_DURATION_MS = 2000;

/**
 * Fixed-height header sync pill that transitions smoothly between
 * syncing -> calm green saved (2s) -> idle without shifting header layout.
 */
export function SyncStatusBadge({
  pendingCount,
  bulkBusy = false,
  lastSavedAt,
  errorCount = 0,
}: SyncStatusBadgeProps) {
  const { t } = useTranslation();
  const [showSaved, setShowSaved] = useState(false);

  const isSyncing = pendingCount > 0 || bulkBusy;

  useEffect(() => {
    if (isSyncing || !lastSavedAt || errorCount > 0) {
      setShowSaved(false);
      return;
    }
    setShowSaved(true);
    const timer = window.setTimeout(() => setShowSaved(false), SAVED_BANNER_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [isSyncing, lastSavedAt, errorCount]);

  const label = isSyncing
    ? pendingCount > 1
      ? t('common:syncingCount', { count: pendingCount })
      : t('common:syncing')
    : t('common:syncSaved');

  return (
    <span className="sync-status-slot" aria-hidden={!isSyncing && !showSaved}>
      {(isSyncing || showSaved) && (
        <span
          className={`sync-status-badge ${isSyncing ? 'sync-status-syncing' : 'sync-status-saved'}`}
          role="status"
          aria-live="polite"
        >
          {isSyncing ? (
            <svg
              className="sync-status-icon sync-status-spin"
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M21 12a9 9 0 1 1-6.22-8.56" />
            </svg>
          ) : (
            <svg
              className="sync-status-icon"
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="20 6 9 17 4 12" />
            </svg>
          )}
          <span className="sync-status-dot" aria-hidden="true" />
          <span className="sync-status-text">{label}</span>
        </span>
      )}
    </span>
  );
}
