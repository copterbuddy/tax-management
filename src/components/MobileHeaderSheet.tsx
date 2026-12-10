import { useEffect, useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { DisplayDensity } from '../hooks/useDensity';
import type { SupportedLang } from '../i18n/index';
import type { AuthUser } from '../services/apiTypes';
import { DeployBadge } from './DeployBadge';
import { IconMoon, IconSun } from './Icons';

export interface MobileHeaderSheetProps {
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
}

/**
 * Pure presentational bottom-sheet modal for mobile header preferences,
 * account actions, and deployment metadata.
 */
export function MobileHeaderSheet({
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
}: MobileHeaderSheetProps) {
  const { t } = useTranslation();
  const titleId = useId();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="modal-overlay mobile-sheet-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
    >
      <div className="mobile-header-sheet" onClick={(e) => e.stopPropagation()}>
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
            <div
              className="mobile-sheet-segmented"
              role="group"
              aria-label={t('common:langLabel')}
            >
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
