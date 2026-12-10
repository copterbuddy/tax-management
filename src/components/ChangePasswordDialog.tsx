import { useEffect, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslation } from 'react-i18next';

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}

export interface ChangePasswordDialogProps {
  onSubmit: (input: ChangePasswordInput) => Promise<void> | void;
  onCancel: () => void;
  loading?: boolean;
  error?: string | null;
}

const MIN_PASSWORD_LENGTH = 8;

export function ChangePasswordDialog({
  onSubmit,
  onCancel,
  loading = false,
  error = null,
}: ChangePasswordDialogProps) {
  const { t } = useTranslation();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [loading, onCancel]);

  const schema = useMemo(
    () =>
      z
        .object({
          currentPassword: z
            .string()
            .min(1, { message: t('auth:currentPasswordRequired') }),
          newPassword: z
            .string()
            .min(MIN_PASSWORD_LENGTH, { message: t('auth:passwordMinLength') }),
          confirmNewPassword: z
            .string()
            .min(1, { message: t('auth:confirmPasswordRequired') }),
        })
        .refine(data => data.newPassword === data.confirmNewPassword, {
          message: t('auth:passwordMismatch'),
          path: ['confirmNewPassword'],
        }),
    [t],
  );

  type FormValues = z.infer<typeof schema>;

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmNewPassword: '',
    },
  });

  const handleFormSubmit = async (data: FormValues) => {
    try {
      await onSubmit({
        currentPassword: data.currentPassword,
        newPassword: data.newPassword,
      });
    } catch {
      // Errors are surfaced via the `error` prop managed by the caller.
    }
  };

  return (
    <div
      className="trade-form-overlay"
      onClick={() => {
        if (!loading) onCancel();
      }}
    >
      <div
        className="trade-form-modal auth-dialog"
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={t('auth:changePasswordTitle')}
      >
        <div className="trade-form-header">
          <h2>{t('auth:changePasswordTitle')}</h2>
          <button
            type="button"
            className="btn-close"
            onClick={onCancel}
            disabled={loading}
            aria-label={t('common:close')}
          >
            &times;
          </button>
        </div>

        <form onSubmit={handleSubmit(handleFormSubmit)} className="trade-form" noValidate>
          {error && (
            <div className="validation-error" role="alert">
              {error}
            </div>
          )}

          <div className="form-group">
            <label htmlFor="change-current-password">{t('auth:currentPassword')}</label>
            <input
              id="change-current-password"
              type="password"
              autoComplete="current-password"
              placeholder={t('auth:currentPasswordPlaceholder')}
              disabled={loading}
              className={errors.currentPassword ? 'input-error' : ''}
              {...register('currentPassword')}
            />
            {errors.currentPassword && (
              <span className="error-msg">{errors.currentPassword.message}</span>
            )}
          </div>

          <div className="form-group">
            <label htmlFor="change-new-password">{t('auth:newPassword')}</label>
            <input
              id="change-new-password"
              type="password"
              autoComplete="new-password"
              placeholder={t('auth:newPasswordPlaceholder')}
              disabled={loading}
              className={errors.newPassword ? 'input-error' : ''}
              {...register('newPassword')}
            />
            {errors.newPassword && (
              <span className="error-msg">{errors.newPassword.message}</span>
            )}
          </div>

          <div className="form-group">
            <label htmlFor="change-confirm-password">{t('auth:confirmNewPassword')}</label>
            <input
              id="change-confirm-password"
              type="password"
              autoComplete="new-password"
              placeholder={t('auth:confirmNewPasswordPlaceholder')}
              disabled={loading}
              className={errors.confirmNewPassword ? 'input-error' : ''}
              {...register('confirmNewPassword')}
            />
            {errors.confirmNewPassword && (
              <span className="error-msg">{errors.confirmNewPassword.message}</span>
            )}
          </div>

          <div className="form-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onCancel}
              disabled={loading}
            >
              {t('common:cancel')}
            </button>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? t('auth:submitting') : t('auth:changePasswordSubmit')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

