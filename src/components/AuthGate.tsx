import { useEffect, useCallback, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatApiError } from '../i18n/index';
import { isGasRuntime } from '../services/apiClient';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import {
  clearAuthError,
  initAuthSession,
  loginUser,
  resetUserPassword,
  selectAuthError,
  selectAuthLoading,
  selectAuthStatus,
  signupUser,
} from '../store/authSlice';
import {
  AuthScreen,
  type LoginInput,
  type ResetPasswordInput,
  type SignupInput,
} from './AuthScreen';

export interface AuthGateProps {
  children: ReactNode;
  /** Optional override for tests; defaults to `isGasRuntime()`. */
  forceGasRuntime?: boolean;
}

export function AuthGate({ children, forceGasRuntime }: AuthGateProps) {
  const dispatch = useAppDispatch();
  const { t } = useTranslation();
  const status = useAppSelector(selectAuthStatus);
  const loading = useAppSelector(selectAuthLoading);
  const error = useAppSelector(selectAuthError);

  const gasEnv = forceGasRuntime ?? isGasRuntime();

  useEffect(() => {
    if (gasEnv && status === 'idle') {
      void dispatch(initAuthSession());
    }
  }, [dispatch, gasEnv, status]);

  useEffect(() => {
    if (!gasEnv || status !== 'authenticated') return;

    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    const resetScroll = () => {
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      try {
        window.scrollTo?.(0, 0);
      } catch {
        // jsdom may not implement window.scrollTo
      }
    };

    resetScroll();
    const frame =
      typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame(resetScroll)
        : null;

    return () => {
      if (frame !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(frame);
      }
    };
  }, [gasEnv, status]);

  const handleLogin = useCallback(
    async (input: LoginInput) => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      await dispatch(loginUser(input)).unwrap();
    },
    [dispatch],
  );

  const handleSignup = useCallback(
    async (input: SignupInput) => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      await dispatch(signupUser(input)).unwrap();
    },
    [dispatch],
  );

  const handleResetPassword = useCallback(
    async (input: ResetPasswordInput) => {
      await dispatch(resetUserPassword(input)).unwrap();
    },
    [dispatch],
  );

  const handleClearError = useCallback(() => {
    dispatch(clearAuthError());
  }, [dispatch]);

  if (!gasEnv) {
    return <>{children}</>;
  }

  if (status === 'idle' || status === 'checking') {
    return (
      <div className="auth-gate-loading" role="status" aria-live="polite">
        <div className="auth-spinner" aria-hidden="true" />
        <p>{t('auth:checkingSession')}</p>
      </div>
    );
  }

  if (status !== 'authenticated') {
    const authErrorText = error
      ? error.code === 'UNAUTHORIZED' && error.unsavedCount && error.unsavedCount > 0
        ? t('common:syncUnsavedExpired', { count: error.unsavedCount })
        : formatApiError(error, t)
      : null;

    return (
      <AuthScreen
        onLogin={handleLogin}
        onSignup={handleSignup}
        onResetPassword={handleResetPassword}
        loading={loading}
        error={authErrorText}
        onClearError={handleClearError}
      />
    );
  }

  return <>{children}</>;
}
