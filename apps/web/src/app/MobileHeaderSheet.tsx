import { useEffect, useId, useRef, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import type { DisplayDensity } from '@/shared/hooks/useDensity';
import type { SupportedLang } from '@/shared/i18n';
import type { AuthUser } from '@/shared/api/apiTypes';
import { DeployBadge } from '@/shared/ui/DeployBadge';
import { IconMoon, IconSun } from '@/shared/ui/Icons';

export interface HeaderMenuProps {
  authUser: AuthUser | null;
  authLoading: boolean;
  theme: 'light' | 'dark';
  density: DisplayDensity;
  currentLang: SupportedLang;
  onToggleTheme: () => void;
  onToggleDensity: () => void;
  onLangChange: (lang: SupportedLang) => void;
  onChangePassword: () => void;
  onSignOut: () => void;
  onClose: () => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
}

export type MobileHeaderSheetProps = HeaderMenuProps;

const FOCUSABLE_SELECTOR =
  'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/**
 * Unified popover / mobile bottom-sheet menu for header preferences,
 * account actions, and deployment metadata.
 */
export function HeaderMenu({
  authUser,
  authLoading,
  theme,
  density,
  currentLang,
  onToggleTheme,
  onToggleDensity,
  onLangChange,
  onChangePassword,
  onSignOut,
  onClose,
  returnFocusRef,
}: HeaderMenuProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const explicitReturnTarget = returnFocusRef?.current ?? null;
    const panel = panelRef.current;

    if (panel) {
      const initial = panel.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      (initial ?? panel).focus();
    }

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };

    const handleFocusTrap = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !panel) return;
      const focusables = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (e.shiftKey) {
        if (document.activeElement === first || !panel.contains(document.activeElement)) {
          e.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last || !panel.contains(document.activeElement)) {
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
  }, [onClose, returnFocusRef]);

  return (
    <div
      className="modal-overlay mobile-sheet-overlay header-menu-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="mobile-header-sheet header-menu-panel"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mobile-sheet-handle" aria-hidden="true" />

        <div className="mobile-sheet-header">
          <h2 id={titleId} className="mobile-sheet-title">
            {authUser ? authUser.displayName : t('common:mobileMenuTitle')}
          </h2>
          <button
            type="button"
            className="btn-close"
            onClick={onClose}
            aria-label={t('common:close')}
          >
            &times;
          </button>
        </div>

        <section className="mobile-sheet-section" aria-label={t('common:preferencesSection')}>
          <h3 className="mobile-sheet-section-title">{t('common:preferencesSection')}</h3>

          <div className="mobile-sheet-row">
            <span className="mobile-sheet-row-label">{t('common:themeLabel')}</span>
            <div
              className="mobile-sheet-segmented"
              role="group"
              aria-label={t('common:themeLabel')}
            >
              <button
                type="button"
                className={`mobile-sheet-seg-btn${theme === 'light' ? ' active' : ''}`}
                aria-pressed={theme === 'light'}
                onClick={() => {
                  if (theme !== 'light') onToggleTheme();
                }}
              >
                <IconSun size={15} />
                <span>{t('common:themeLight')}</span>
              </button>
              <button
                type="button"
                className={`mobile-sheet-seg-btn${theme === 'dark' ? ' active' : ''}`}
                aria-pressed={theme === 'dark'}
                onClick={() => {
                  if (theme !== 'dark') onToggleTheme();
                }}
              >
                <IconMoon size={15} />
                <span>{t('common:themeDark')}</span>
              </button>
            </div>
          </div>

          <div className="mobile-sheet-row">
            <span className="mobile-sheet-row-label">{t('common:langLabel')}</span>
            <div className="mobile-sheet-segmented" role="group" aria-label={t('common:langLabel')}>
              <button
                type="button"
                className={`mobile-sheet-seg-btn${currentLang === 'th' ? ' active' : ''}`}
                aria-pressed={currentLang === 'th'}
                onClick={() => onLangChange('th')}
                title={t('common:thaiLabel')}
              >
                TH
              </button>
              <button
                type="button"
                className={`mobile-sheet-seg-btn${currentLang === 'en' ? ' active' : ''}`}
                aria-pressed={currentLang === 'en'}
                onClick={() => onLangChange('en')}
                title={t('common:englishLabel')}
              >
                EN
              </button>
            </div>
          </div>

          <div className="mobile-sheet-row">
            <span className="mobile-sheet-row-label">{t('common:densityLabel')}</span>
            <div
              className="mobile-sheet-segmented"
              role="group"
              aria-label={t('common:densityLabel')}
            >
              <button
                type="button"
                className={`mobile-sheet-seg-btn${density === 'comfortable' ? ' active' : ''}`}
                aria-pressed={density === 'comfortable'}
                onClick={() => {
                  if (density !== 'comfortable') onToggleDensity();
                }}
              >
                {t('common:densityComfortable')}
              </button>
              <button
                type="button"
                className={`mobile-sheet-seg-btn${density === 'compact' ? ' active' : ''}`}
                aria-pressed={density === 'compact'}
                onClick={() => {
                  if (density !== 'compact') onToggleDensity();
                }}
              >
                {t('common:densityCompact')}
              </button>
            </div>
          </div>
        </section>

        {authUser && (
          <section className="mobile-sheet-section" aria-label={t('common:accountSection')}>
            <h3 className="mobile-sheet-section-title">{t('common:accountSection')}</h3>
            <div className="mobile-sheet-account-actions">
              <button
                type="button"
                className="btn btn-secondary mobile-sheet-action-btn"
                onClick={onChangePassword}
                disabled={authLoading}
              >
                {t('auth:changePassword')}
              </button>
              <button
                type="button"
                className="btn btn-ghost mobile-sheet-action-btn"
                onClick={onSignOut}
                disabled={authLoading}
              >
                {authLoading ? t('auth:signingOut') : t('auth:signOut')}
              </button>
            </div>
          </section>
        )}

        <footer className="mobile-sheet-footer">
          <DeployBadge />
        </footer>
      </div>
    </div>
  );
}

export const MobileHeaderSheet = HeaderMenu;
