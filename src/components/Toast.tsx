import { useEffect, useRef, type FocusEvent } from 'react';
import { useTranslation } from 'react-i18next';

export interface ToastNotice {
  message: string;
  variant?: 'warning' | 'error' | 'info';
}

interface ToastProps {
  notice: ToastNotice;
  onDismiss: () => void;
  durationMs?: number;
}

export function Toast({ notice, onDismiss, durationMs = 5000 }: ToastProps) {
  const { t } = useTranslation();
  const variant = notice.variant ?? 'warning';
  const role = variant === 'info' ? 'status' : 'alert';

  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  const timerRef = useRef<number | null>(null);
  const remainingRef = useRef(durationMs);
  const startedAtRef = useRef(0);
  const pausedRef = useRef(false);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const startTimer = () => {
    clearTimer();
    startedAtRef.current = Date.now();
    timerRef.current = window.setTimeout(() => {
      onDismissRef.current();
    }, remainingRef.current);
  };

  useEffect(() => {
    remainingRef.current = durationMs;
    pausedRef.current = false;
    startTimer();
    return clearTimer;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notice, durationMs]);

  const pause = () => {
    if (pausedRef.current) return;
    pausedRef.current = true;
    const elapsed = Math.max(0, Date.now() - startedAtRef.current);
    remainingRef.current = Math.max(0, remainingRef.current - elapsed);
    clearTimer();
  };

  const resume = () => {
    if (!pausedRef.current) return;
    pausedRef.current = false;
    if (remainingRef.current <= 0) {
      onDismissRef.current();
      return;
    }
    startTimer();
  };

  const handleBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (e.relatedTarget && e.currentTarget.contains(e.relatedTarget as Node)) {
      return;
    }
    resume();
  };

  return (
    <div
      className={`toast-banner toast-${variant}`}
      role={role}
      onMouseEnter={pause}
      onMouseLeave={resume}
      onFocus={pause}
      onBlur={handleBlur}
    >
      <span className="toast-message">{notice.message}</span>
      <button
        type="button"
        className="toast-close"
        onClick={onDismiss}
        aria-label={t('common:dismiss')}
      >
        &times;
      </button>
    </div>
  );
}
