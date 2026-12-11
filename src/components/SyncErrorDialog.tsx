import { useTranslation } from 'react-i18next';
import { formatApiError } from '../i18n/index';
import type { SyncFailureNotice } from '../store/syncSlice';
import { BaseDialog } from './BaseDialog';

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
    <BaseDialog
      open={Boolean(current)}
      onClose={() => onDismiss(current.id)}
      role="alertdialog"
      size="sm"
      overlayClassName="dialog-nested"
      className="sync-error-modal"
      headerClassName="sync-error-header"
      ariaDescribedBy="sync-error-dialog-desc"
      title={
        <span className="sync-error-title-group">
          <span>{t('common:syncErrorTitle')}</span>
          {errors.length > 1 && (
            <span className="sync-error-queue-badge">
              {t('common:syncErrorQueueCount', { current: 1, total: errors.length })}
            </span>
          )}
        </span>
      }
    >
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
    </BaseDialog>
  );
}
