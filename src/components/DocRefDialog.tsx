import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BaseDialog } from './BaseDialog';
import { documentLinkSchema } from '../validation/schemas';

interface DocRefDialogProps {
  /** Remittance label shown in the title, e.g. "ALLW · 2026-04-07". */
  subject: string;
  value?: string;
  onSave: (docRef: string | null) => void;
  onClose: () => void;
}

const isWebUrl = (value: string): boolean => documentLinkSchema.safeParse(value.trim()).success;

/**
 * Attach, change or remove the link to a remittance's supporting document.
 * Knows nothing about trades or dividends — one dialog for both.
 */
export function DocRefDialog({ subject, value, onSave, onClose }: DocRefDialogProps) {
  const { t } = useTranslation();
  const [url, setUrl] = useState(value ?? '');
  const [error, setError] = useState<string | null>(null);
  const submittedRef = useRef(false);

  const submitOnce = (next: string | null) => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    onSave(next);
  };

  const handleSave = () => {
    const trimmed = url.trim();
    if (!trimmed) {
      submitOnce(null);
      return;
    }
    if (!isWebUrl(trimmed)) {
      setError(t('remittance:docInvalid'));
      return;
    }
    submitOnce(trimmed);
  };

  return (
    <BaseDialog
      open={true}
      onClose={onClose}
      title={t('remittance:docDialogTitle')}
      size="sm"
      className="doc-dialog"
    >
      <form
        onSubmit={e => {
          e.preventDefault();
          handleSave();
        }}
        className="trade-form"
        noValidate
      >
        <p className="filing-subtitle">{subject} — {t('remittance:docHint')}</p>

        {value && (
          <p className="doc-open-line">
            <a href={value} target="_blank" rel="noopener noreferrer">{t('remittance:docOpen')}</a>
          </p>
        )}

        <div className="form-group">
          <label htmlFor="doc-ref-url">{t('remittance:docUrlLabel')}</label>
          <input
            id="doc-ref-url"
            type="url"
            inputMode="url"
            placeholder="https://"
            value={url}
            onChange={e => { setUrl(e.target.value); setError(null); }}
            className={error ? 'input-error' : ''}
          />
          {error && <span className="error-msg">{error}</span>}
        </div>

        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            {t('common:cancel')}
          </button>
          {value && (
            <button type="button" className="btn btn-secondary" onClick={() => submitOnce(null)}>
              {t('remittance:docRemove')}
            </button>
          )}
          <button type="submit" className="btn btn-primary">
            {t('remittance:docSave')}
          </button>
        </div>
      </form>
    </BaseDialog>
  );
}
