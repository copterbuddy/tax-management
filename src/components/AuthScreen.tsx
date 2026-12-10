import { useMemo, useState, useCallback } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslation } from 'react-i18next';
import i18next from 'i18next';
import { persistLanguage, type SupportedLang } from '../i18n/index';
import { useTheme } from '../context/ThemeContext';
import { IconInfo, IconMoon, IconSun } from './Icons';
import { DeployBadge } from './DeployBadge';

export type AuthMode = 'login' | 'signup' | 'forgot';

export interface LoginInput {
  email: string;
  password: string;
}

export interface SignupInput {
  email: string;
  displayName: string;
  password: string;
}

export interface ResetPasswordInput {
  email: string;
  newPassword: string;
}

export interface AuthScreenProps {
  onLogin: (input: LoginInput) => Promise<void> | void;
  onSignup: (input: SignupInput) => Promise<void> | void;
  onResetPassword: (input: ResetPasswordInput) => Promise<void> | void;
  loading?: boolean;
  error?: string | null;
  onClearError?: () => void;
  initialMode?: AuthMode;
}

const MIN_PASSWORD_LENGTH = 8;

function isValidEmail(value: string): boolean {
  return z.email().safeParse(value).success;
}

interface LoginFormProps {
  loading: boolean;
  onSubmit: (input: LoginInput) => Promise<void> | void;
  onForgotClick: () => void;
}

function LoginForm({ loading, onSubmit, onForgotClick }: LoginFormProps) {
  const { t } = useTranslation();

  const schema = useMemo(
    () =>
      z.object({
        email: z
          .string()
          .trim()
          .min(1, { message: t('auth:emailRequired') })
          .refine(isValidEmail, { message: t('auth:emailInvalid') }),
        password: z.string().min(1, { message: t('auth:passwordRequired') }),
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
    defaultValues: { email: '', password: '' },
  });

  const handleFormSubmit = async (data: FormValues) => {
    try {
      await onSubmit({
        email: data.email.trim().toLowerCase(),
        password: data.password,
      });
    } catch {
      // Errors are surfaced via the `error` prop managed by the caller.
    }
  };

  return (
    <form onSubmit={handleSubmit(handleFormSubmit)} className="auth-form" noValidate>
      <h2 className="auth-form-title">{t('auth:loginTitle')}</h2>

      <div className="form-group">
        <label htmlFor="auth-login-email">{t('auth:email')}</label>
        <input
          id="auth-login-email"
          type="email"
          autoComplete="email"
          placeholder={t('auth:emailPlaceholder')}
          disabled={loading}
          className={errors.email ? 'input-error' : ''}
          {...register('email')}
        />
        {errors.email && <span className="error-msg">{errors.email.message}</span>}
      </div>

      <div className="form-group">
        <label htmlFor="auth-login-password">{t('auth:password')}</label>
        <input
          id="auth-login-password"
          type="password"
          autoComplete="current-password"
          placeholder={t('auth:passwordPlaceholder')}
          disabled={loading}
          className={errors.password ? 'input-error' : ''}
          {...register('password')}
        />
        {errors.password && <span className="error-msg">{errors.password.message}</span>}
      </div>

      <div className="auth-inline-row">
        <button
          type="button"
          className="auth-link-btn"
          onClick={onForgotClick}
          disabled={loading}
        >
          {t('auth:forgotLink')}
        </button>
      </div>

      <button type="submit" className="btn btn-primary auth-submit-btn" disabled={loading}>
        {loading ? t('auth:submitting') : t('auth:loginSubmit')}
      </button>
    </form>
  );
}

interface SignupFormProps {
  loading: boolean;
  onSubmit: (input: SignupInput) => Promise<void> | void;
}

function SignupForm({ loading, onSubmit }: SignupFormProps) {
  const { t } = useTranslation();

  const schema = useMemo(
    () =>
      z
        .object({
          email: z
            .string()
            .trim()
            .min(1, { message: t('auth:emailRequired') })
            .refine(isValidEmail, { message: t('auth:emailInvalid') }),
          displayName: z
            .string()
            .trim()
            .min(1, { message: t('auth:displayNameRequired') }),
          password: z
            .string()
            .min(MIN_PASSWORD_LENGTH, { message: t('auth:passwordMinLength') }),
          confirmPassword: z
            .string()
            .min(1, { message: t('auth:confirmPasswordRequired') }),
        })
        .refine(data => data.password === data.confirmPassword, {
          message: t('auth:passwordMismatch'),
          path: ['confirmPassword'],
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
    defaultValues: { email: '', displayName: '', password: '', confirmPassword: '' },
  });

  const handleFormSubmit = async (data: FormValues) => {
    try {
      await onSubmit({
        email: data.email.trim().toLowerCase(),
        displayName: data.displayName.trim(),
        password: data.password,
      });
    } catch {
      // Errors are surfaced via the `error` prop managed by the caller.
    }
  };

  return (
    <form onSubmit={handleSubmit(handleFormSubmit)} className="auth-form" noValidate>
      <h2 className="auth-form-title">{t('auth:signupTitle')}</h2>

      <div className="form-group">
        <label htmlFor="auth-signup-email">{t('auth:email')}</label>
        <input
          id="auth-signup-email"
          type="email"
          autoComplete="email"
          placeholder={t('auth:emailPlaceholder')}
          disabled={loading}
          className={errors.email ? 'input-error' : ''}
          {...register('email')}
        />
        {errors.email && <span className="error-msg">{errors.email.message}</span>}
      </div>

      <div className="form-group">
        <label htmlFor="auth-signup-display-name">{t('auth:displayName')}</label>
        <input
          id="auth-signup-display-name"
          type="text"
          autoComplete="name"
          placeholder={t('auth:displayNamePlaceholder')}
          disabled={loading}
          className={errors.displayName ? 'input-error' : ''}
          {...register('displayName')}
        />
        {errors.displayName && <span className="error-msg">{errors.displayName.message}</span>}
      </div>

      <div className="form-group">
        <label htmlFor="auth-signup-password">{t('auth:password')}</label>
        <input
          id="auth-signup-password"
          type="password"
          autoComplete="new-password"
          placeholder={t('auth:passwordPlaceholder')}
          disabled={loading}
          className={errors.password ? 'input-error' : ''}
          {...register('password')}
        />
        {errors.password && <span className="error-msg">{errors.password.message}</span>}
      </div>

      <div className="form-group">
        <label htmlFor="auth-signup-confirm-password">{t('auth:confirmPassword')}</label>
        <input
          id="auth-signup-confirm-password"
          type="password"
          autoComplete="new-password"
          placeholder={t('auth:confirmPasswordPlaceholder')}
          disabled={loading}
          className={errors.confirmPassword ? 'input-error' : ''}
          {...register('confirmPassword')}
        />
        {errors.confirmPassword && (
          <span className="error-msg">{errors.confirmPassword.message}</span>
        )}
      </div>

      <button type="submit" className="btn btn-primary auth-submit-btn" disabled={loading}>
        {loading ? t('auth:submitting') : t('auth:signupSubmit')}
      </button>
    </form>
  );
}

interface ForgotPasswordFormProps {
  loading: boolean;
  onSubmit: (input: ResetPasswordInput) => Promise<void> | void;
  onSuccess: () => void;
  onBackToLogin: () => void;
}

function ForgotPasswordForm({
  loading,
  onSubmit,
  onSuccess,
  onBackToLogin,
}: ForgotPasswordFormProps) {
  const { t } = useTranslation();

  const schema = useMemo(
    () =>
      z
        .object({
          email: z
            .string()
            .trim()
            .min(1, { message: t('auth:emailRequired') })
            .refine(isValidEmail, { message: t('auth:emailInvalid') }),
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
    defaultValues: { email: '', newPassword: '', confirmNewPassword: '' },
  });

  const handleFormSubmit = async (data: FormValues) => {
    try {
      await onSubmit({
        email: data.email.trim().toLowerCase(),
        newPassword: data.newPassword,
      });
      onSuccess();
    } catch {
      // Errors are surfaced via the `error` prop managed by the caller.
    }
  };

  return (
    <form onSubmit={handleSubmit(handleFormSubmit)} className="auth-form" noValidate>
      <h2 className="auth-form-title">{t('auth:forgotTitle')}</h2>

      <div className="auth-dev-notice" role="note">
        <IconInfo size={16} className="auth-dev-notice-icon" />
        <div className="auth-dev-notice-body">
          <strong>{t('auth:devResetNoticeTitle')}</strong>
          <p>{t('auth:devResetNotice')}</p>
        </div>
      </div>

      <div className="form-group">
        <label htmlFor="auth-forgot-email">{t('auth:email')}</label>
        <input
          id="auth-forgot-email"
          type="email"
          autoComplete="email"
          placeholder={t('auth:emailPlaceholder')}
          disabled={loading}
          className={errors.email ? 'input-error' : ''}
          {...register('email')}
        />
        {errors.email && <span className="error-msg">{errors.email.message}</span>}
      </div>

      <div className="form-group">
        <label htmlFor="auth-forgot-new-password">{t('auth:newPassword')}</label>
        <input
          id="auth-forgot-new-password"
          type="password"
          autoComplete="new-password"
          placeholder={t('auth:newPasswordPlaceholder')}
          disabled={loading}
          className={errors.newPassword ? 'input-error' : ''}
          {...register('newPassword')}
        />
        {errors.newPassword && <span className="error-msg">{errors.newPassword.message}</span>}
      </div>

      <div className="form-group">
        <label htmlFor="auth-forgot-confirm-password">{t('auth:confirmNewPassword')}</label>
        <input
          id="auth-forgot-confirm-password"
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

      <button type="submit" className="btn btn-primary auth-submit-btn" disabled={loading}>
        {loading ? t('auth:submitting') : t('auth:forgotSubmit')}
      </button>

      <div className="auth-inline-row auth-inline-row-center">
        <button
          type="button"
          className="auth-link-btn"
          onClick={onBackToLogin}
          disabled={loading}
        >
          {t('auth:backToLogin')}
        </button>
      </div>
    </form>
  );
}

export function AuthScreen({
  onLogin,
  onSignup,
  onResetPassword,
  loading = false,
  error = null,
  onClearError,
  initialMode = 'login',
}: AuthScreenProps) {
  const { t, i18n } = useTranslation();
  const { theme, toggleTheme } = useTheme();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const currentLang = (i18n.language || 'th') as SupportedLang;

  const handleLangSwitch = useCallback((next: SupportedLang) => {
    i18next.changeLanguage(next);
    persistLanguage(next);
  }, []);

  const switchMode = useCallback(
    (next: AuthMode) => {
      setMode(next);
      setInfoMessage(null);
      onClearError?.();
    },
    [onClearError],
  );

  const handleResetSuccess = useCallback(() => {
    setMode('login');
    setInfoMessage(t('auth:resetPasswordSuccess'));
    onClearError?.();
  }, [onClearError, t]);

  return (
    <div className="auth-screen">
      <div className="auth-toolbar">
        <button
          type="button"
          className="theme-toggle"
          onClick={toggleTheme}
          title={theme === 'light' ? t('common:switchToDark') : t('common:switchToLight')}
          aria-label={theme === 'light' ? t('common:switchToDark') : t('common:switchToLight')}
        >
          {theme === 'light' ? <IconMoon size={18} /> : <IconSun size={18} />}
        </button>

        <div className="lang-switcher">
          <button
            type="button"
            className={`lang-btn${currentLang === 'th' ? ' active' : ''}`}
            onClick={() => handleLangSwitch('th')}
            title={t('common:thaiLabel')}
          >
            TH
          </button>
          <button
            type="button"
            className={`lang-btn${currentLang === 'en' ? ' active' : ''}`}
            onClick={() => handleLangSwitch('en')}
            title={t('common:englishLabel')}
          >
            EN
          </button>
        </div>

        <DeployBadge />
      </div>

      <div className="auth-card">
        <div className="auth-brand">
          <h1>{t('common:appTitle')}</h1>
          <p className="header-subtitle">{t('common:appSubtitle')}</p>
        </div>

        <div className="auth-mode-tabs" role="tablist" aria-label={t('auth:accountMenuLabel')}>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`auth-mode-tab${mode === 'login' ? ' active' : ''}`}
            onClick={() => switchMode('login')}
            disabled={loading}
          >
            {t('auth:loginTab')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            className={`auth-mode-tab${mode === 'signup' ? ' active' : ''}`}
            onClick={() => switchMode('signup')}
            disabled={loading}
          >
            {t('auth:signupTab')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'forgot'}
            className={`auth-mode-tab${mode === 'forgot' ? ' active' : ''}`}
            onClick={() => switchMode('forgot')}
            disabled={loading}
          >
            {t('auth:forgotTab')}
          </button>
        </div>

        {infoMessage && (
          <div className="auth-success-banner" role="status">
            {infoMessage}
          </div>
        )}

        {error && (
          <div className="validation-error" role="alert">
            {error}
          </div>
        )}

        {mode === 'login' && (
          <LoginForm
            loading={loading}
            onSubmit={onLogin}
            onForgotClick={() => switchMode('forgot')}
          />
        )}

        {mode === 'signup' && <SignupForm loading={loading} onSubmit={onSignup} />}

        {mode === 'forgot' && (
          <ForgotPasswordForm
            loading={loading}
            onSubmit={onResetPassword}
            onSuccess={handleResetSuccess}
            onBackToLogin={() => switchMode('login')}
          />
        )}
      </div>
    </div>
  );
}

