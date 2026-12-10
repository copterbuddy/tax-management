import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { formatApiError } from '../i18n/index';
import type { SyncFailureNotice } from '../store/syncSlice';

export interface SyncErrorDialogProps {
  errors: SyncFailureNotice[];
  onRetry: (noticeId: string) => void;
  onDismiss: (noticeId: string) => void;
}

/**
 * Global blocking alertdialog for rolled-back background sync operations.
 * Displays failures in a FIFO queue so sequential errors never overwrite each other.
 */
export function SyncErrorDialog({ errors, onRetry, onDismiss }: SyncErrorDialogProps) {
  const { t } = useTranslation();
  const current = errors[0];

  useEffect(() => {
    if (!current) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss(current.id);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [current, onDismiss]);

  if (!current) return null;

  const rollbackText =
    current.rollbackKind === 'removed'
      ? t('common:syncRollbackRemoved', { item: current.op.label })
      : current.rollbackKind === 'restoredDelete'
        ? t('common:syncRollbackRestoredDelete', { item: current.op.label })
        : current.rollbackKind === 'restoredLock'
          ? t('common:syncRollbackRestoredLock', { item: current.op.label })
          : t('common:syncRollbackRestoredEdit', { item: current.op.label });

  const reasonText = formatApiError(current.error, t);

  return (
    <div
      className="trade-form-overlay"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="sync-error-dialog-title"
      aria-describedby="sync-error-dialog-desc"
      onClick={() => onDismiss(current.id)}
    >
      <div
        className="trade-form-modal sync-error-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="trade-form-header sync-error-header">
          <div className="sync-error-title-group">
            <h2 id="sync-error-dialog-title">{t('common:syncErrorTitle')}</h2>
            {errors.length > 1 && (
              <span className="sync-error-queue-badge">
                {t('common:syncErrorQueueCount', { current: 1, total: errors.length })}
              </span>
            )}
          </div>
          <button
            type="button"
            className="btn-close"
            onClick={() => onDismiss(current.id)}
            aria-label={t('common:close')}
          >
            &times;
          </button>
        </div>

        <div className="trade-form sync-error-body">
          <p id="sync-error-dialog-desc" className="sync-error-summary">
            {rollbackText}
          </p>

          <p className="sync-error-reason">
            {t('common:syncErrorReason', { reason: reasonText })}
          </p>

          {current.cascadedLabels.length > 0 && (
            <div className="sync-error-cascaded">
              <p className="sync-error-cascaded-title">{t('common:syncErrorCascadedTitle')}</p>
              <ul>
                {current.cascadedLabels.map((lbl, idx) => (
                  <li key={`${lbl}-${idx}`}>{lbl}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="form-actions sync-error-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onDismiss(current.id)}
            >
              {t('common:close')}
            </button>
            {current.retryable && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onRetry(current.id)}
                autoFocus
              >
                {t('common:syncErrorRetry')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
