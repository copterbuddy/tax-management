import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';

export type BaseDialogSize = 'sm' | 'md' | 'lg';

export interface BaseDialogProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  role?: 'dialog' | 'alertdialog';
  size?: BaseDialogSize;
  footer?: ReactNode;
  hideCloseButton?: boolean;
  dismissible?: boolean;
  className?: string;
  overlayClassName?: string;
  headerClassName?: string;
  bodyClassName?: string;
  ariaDescribedBy?: string;
  returnFocusRef?: RefObject<HTMLElement | null>;
  children: ReactNode;
}

const FOCUSABLE_SELECTOR =
  'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

export function BaseDialog({
  open,
  onClose,
  title,
  subtitle,
  role = 'dialog',
  size = 'md',
  footer,
  hideCloseButton = false,
  dismissible = true,
  className,
  overlayClassName,
  headerClassName,
  bodyClassName,
  ariaDescribedBy,
  returnFocusRef,
  children,
}: BaseDialogProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const surfaceRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const explicitReturnTarget = returnFocusRef?.current ?? null;
    const surface = surfaceRef.current;

    if (surface && !surface.contains(document.activeElement)) {
      const autoTarget = surface.querySelector<HTMLElement>('[autofocus]');
      const firstFocusable = surface.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      (autoTarget ?? firstFocusable ?? surface).focus();
    }

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissible) {
        onClose();
      }
    };

    const handleFocusTrap = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !surface) return;
      const focusables = Array.from(surface.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (e.shiftKey) {
        if (document.activeElement === first || !surface.contains(document.activeElement)) {
          e.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last || !surface.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleEscape);
    document.addEventListener('keydown', handleFocusTrap);

    return () => {
      window.removeEventListener('keydown', handleEscape);
      document.removeEventListener('keydown', handleFocusTrap);
      const restoreTarget = explicitReturnTarget ?? previouslyFocused;
      if (
        restoreTarget &&
        typeof restoreTarget.focus === 'function' &&
        document.contains(restoreTarget)
      ) {
        restoreTarget.focus();
      }
    };
  }, [open, dismissible, onClose, returnFocusRef]);

  if (!open) return null;

  const closeLabel = t('common:close') || 'Close';

  return (
    <div
      className={`dialog-overlay trade-form-overlay${overlayClassName ? ` ${overlayClassName}` : ''}`}
      onClick={() => {
        if (dismissible) onClose();
      }}
    >
      <div
        ref={surfaceRef}
        tabIndex={-1}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={ariaDescribedBy}
        className={`dialog-surface trade-form-modal dialog-size-${size}${className ? ` ${className}` : ''}`}
        onClick={e => e.stopPropagation()}
      >
        <div className={`dialog-header trade-form-header${headerClassName ? ` ${headerClassName}` : ''}`}>
          <div className="dialog-title-group">
            <h2 id={titleId} className="dialog-title">{title}</h2>
            {subtitle && <p className="dialog-subtitle">{subtitle}</p>}
          </div>
          {!hideCloseButton && (
            <button
              type="button"
              className="btn-close"
              onClick={onClose}
              aria-label={closeLabel}
              disabled={!dismissible}
            >
              &times;
            </button>
          )}
        </div>

        <div className={`dialog-body${bodyClassName ? ` ${bodyClassName}` : ''}`}>
          {children}
        </div>

        {footer && (
          <div className="dialog-footer">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
