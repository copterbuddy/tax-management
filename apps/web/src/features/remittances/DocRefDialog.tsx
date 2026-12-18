import { useRef } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslation } from 'react-i18next';
import { documentLinkSchema } from '@/shared/validation/schemas';
import { BaseDialog } from '@/shared/ui/BaseDialog';

interface DocRefDialogProps {
  subject: string;
  value?: string;
  onSave: (url: string | null) => void;
  onClose: () => void;
}

const docRefFormSchema = z.object({
  url: z
    .string()
    .transform((v) => v.trim())
    .refine((v) => v === '' || documentLinkSchema.safeParse(v).success, {
      message: 'remittance:docInvalid',
    }),
});

type DocRefFormValues = z.infer<typeof docRefFormSchema>;

export function DocRefDialog({ subject, value, onSave, onClose }: DocRefDialogProps) {
  const { t } = useTranslation(['remittance', 'common']);
  const submittedRef = useRef(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<DocRefFormValues>({
    resolver: zodResolver(docRefFormSchema),
    defaultValues: { url: value ?? '' },
  });

  const submitOnce = (next: string | null) => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    onSave(next);
  };

  const onValidSubmit = (data: DocRefFormValues) => {
    submitOnce(data.url ? data.url : null);
  };

  const urlError = errors.url?.message ? t('remittance:docInvalid') : null;

  return (
    <BaseDialog
      open
      onClose={onClose}
      title={t('remittance:docDialogTitle')}
      className="doc-dialog"
    >
      <form className="trade-form" onSubmit={handleSubmit(onValidSubmit)} noValidate>
        <p className="field-hint">
          {subject} — {t('remittance:docHint')}
        </p>

        {value && (
          <p className="field-hint">
            <a href={value} target="_blank" rel="noopener noreferrer">
              {t('remittance:docOpen')}
            </a>
          </p>
        )}

        <div className="form-group">
          <label htmlFor="doc-ref-url">{t('remittance:docUrlLabel')}</label>
          <input
            id="doc-ref-url"
            type="url"
            placeholder="https://..."
            autoFocus
            {...register('url')}
            className={urlError ? 'input-error' : ''}
          />
          {urlError && <span className="error-msg">{urlError}</span>}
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
