import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import i18next from 'i18next';
import { useAppDispatch, useAppSelector } from '../../../../src/store/hooks';
import { useActiveTab } from '../../../../src/hooks/useActiveTab';
import { useDensity } from '../../../../src/hooks/useDensity';
import { useTheme } from '../../../../src/hooks/useTheme';
import { setSelectedTaxYear } from '../../../../src/store/tradeSlice';
import { setDividendDisplayYear } from '../../../../src/store/dividendSlice';
import {
  dismissSyncError,
  selectBulkBusy,
  selectLastSavedAt,
  selectPendingCount,
  selectSyncErrorQueue,
} from '../../../../src/store/syncSlice';
import {
  changeUserPassword,
  clearAuthError,
  logoutUser,
  selectAuthError,
  selectAuthLoading,
  selectAuthUser,
} from '../../../../src/store/authSlice';
import { persistLanguage, formatApiError, type SupportedLang } from '../../../../src/i18n/index';
import { getBuildInfo } from '../../../../src/buildInfo';
import { TabNav } from '../../../../src/components/TabNav';
import { IconMenu } from '../../../../src/components/Icons';
import { Toast, type ToastNotice } from '../../../../src/components/Toast';
import { SyncStatusBadge } from '../../../../src/components/SyncStatusBadge';
import { SyncErrorDialog } from '../../../../src/components/SyncErrorDialog';
import { HeaderMenu } from '../../../../src/components/MobileHeaderSheet';
import {
  ChangePasswordDialog,
  type ChangePasswordInput,
} from '../../../../src/components/ChangePasswordDialog';
import { drainSyncQueue, retryFailedSyncOp } from '../features/sync';
import { TradesPage } from '../features/trades';
import { DividendsPage } from '../features/dividends';
import { RemittancesPage } from '../features/remittances';
import { FilingTrigger } from '../features/filing';

export function AppShell() {
  const dispatch = useAppDispatch();
  const { t } = useTranslation();
  const { theme, toggleTheme } = useTheme();
  const [density, toggleDensity] = useDensity();
  const [activeTab, selectTab] = useActiveTab();

  const { gains, selectedTaxYear, taxSummaries } = useAppSelector((state) => state.trade);
  const dividendAvailableYears = useAppSelector((state) => state.dividend.availableYears);
  const authUser = useAppSelector(selectAuthUser);
  const authLoading = useAppSelector(selectAuthLoading);
  const authError = useAppSelector(selectAuthError);
  const pendingCount = useAppSelector(selectPendingCount);
  const bulkBusy = useAppSelector(selectBulkBusy);
  const lastSavedAt = useAppSelector(selectLastSavedAt);
  const syncErrorQueue = useAppSelector(selectSyncErrorQueue);

  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);

  const showToast = useCallback((message: string, variant: ToastNotice['variant'] = 'warning') => {
    setToast({ message, variant });
  }, []);

  useEffect(() => {
    if (pendingCount === 0 && !bulkBusy) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [pendingCount, bulkBusy]);

  const allYears = useMemo(() => {
    const years = new Set<number>([new Date().getFullYear(), selectedTaxYear]);
    for (const y of Object.keys(taxSummaries)) years.add(Number(y));
    for (const g of gains) {
      for (const r of g.remittances) {
        const y = Number.parseInt(r.remitDate.slice(0, 4), 10);
        if (Number.isFinite(y)) years.add(y);
      }
    }
    for (const y of dividendAvailableYears) years.add(y);
    return Array.from(years).sort((a, b) => b - a);
  }, [taxSummaries, gains, dividendAvailableYears, selectedTaxYear]);

  const handleGlobalYearChange = useCallback(
    (year: number) => {
      dispatch(setSelectedTaxYear(year));
      dispatch(setDividendDisplayYear(year));
    },
    [dispatch],
  );

  const handleOpenChangePassword = useCallback(() => {
    dispatch(clearAuthError());
    setShowChangePassword(true);
  }, [dispatch]);

  const handleCloseChangePassword = useCallback(() => {
    dispatch(clearAuthError());
    setShowChangePassword(false);
  }, [dispatch]);

  const handleChangePassword = useCallback(
    async (input: ChangePasswordInput) => {
      await dispatch(changeUserPassword(input)).unwrap();
      setShowChangePassword(false);
      showToast(t('auth:changePasswordSuccess'), 'info');
    },
    [dispatch, showToast, t],
  );

  const handleSignOut = useCallback(async () => {
    const canSignOut = await dispatch(drainSyncQueue());
    if (canSignOut) void dispatch(logoutUser());
  }, [dispatch]);

  const handleLangSwitch = useCallback((next: SupportedLang) => {
    i18next.changeLanguage(next);
    persistLanguage(next);
  }, []);

  const currentLang = i18next.language as SupportedLang;
  const buildInfo = getBuildInfo();

  return (
    <div className="dashboard">
      <header className="dashboard-header">
        <div className="header-left">
          <h1>{t('common:appTitle')}</h1>
          {buildInfo.env !== 'PRD' && (
            <span
              className={`header-env-pill header-env-${buildInfo.env.toLowerCase()}`}
              title={
                buildInfo.formattedTime
                  ? t('common:deployBadgeTitle', {
                      env: buildInfo.env,
                      time: buildInfo.formattedTime,
                    })
                  : t('common:deployBadgeNoTime', { env: buildInfo.env })
              }
            >
              {buildInfo.env}
            </span>
          )}
        </div>
        <div className="header-right">
          <div className="header-year-control">
            <label htmlFor="global-tax-year" className="header-year-label">
              {t('common:taxYear')}:
            </label>
            <select
              id="global-tax-year"
              className="header-year-select"
              value={selectedTaxYear}
              onChange={(e) => handleGlobalYearChange(Number(e.target.value))}
            >
              {allYears.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </div>

          <SyncStatusBadge
            pendingCount={pendingCount}
            bulkBusy={bulkBusy}
            lastSavedAt={lastSavedAt}
            errorCount={syncErrorQueue.length}
          />

          <FilingTrigger taxYear={selectedTaxYear} />

          <button
            ref={menuBtnRef}
            type="button"
            className="theme-toggle header-menu-btn"
            onClick={() => setShowMobileMenu(true)}
            aria-label={t('common:openMenu')}
            aria-haspopup="dialog"
            aria-expanded={showMobileMenu}
          >
            <IconMenu size={18} />
          </button>
        </div>
      </header>

      <TabNav activeTab={activeTab} onSelect={selectTab} />

      <main className="dashboard-main">
        {activeTab === 'trades' ? (
          <TradesPage onShowToast={showToast} onGoToRemittances={() => selectTab('remittances')} />
        ) : activeTab === 'dividends' ? (
          <DividendsPage onShowToast={showToast} />
        ) : (
          <RemittancesPage />
        )}
      </main>

      {showMobileMenu && (
        <HeaderMenu
          authUser={authUser}
          authLoading={authLoading}
          theme={theme}
          density={density}
          currentLang={currentLang}
          onToggleTheme={toggleTheme}
          onToggleDensity={toggleDensity}
          onLangChange={handleLangSwitch}
          onChangePassword={() => {
            setShowMobileMenu(false);
            handleOpenChangePassword();
          }}
          onSignOut={() => {
            setShowMobileMenu(false);
            void handleSignOut();
          }}
          onClose={() => setShowMobileMenu(false)}
          returnFocusRef={menuBtnRef}
        />
      )}

      {showChangePassword && (
        <ChangePasswordDialog
          onSubmit={handleChangePassword}
          onCancel={handleCloseChangePassword}
          loading={authLoading}
          error={authError ? formatApiError(authError, t) : null}
        />
      )}

      <SyncErrorDialog
        errors={syncErrorQueue}
        onRetry={(id) => {
          void dispatch(retryFailedSyncOp(id));
        }}
        onDismiss={(id) => dispatch(dismissSyncError(id))}
      />

      {toast && <Toast notice={toast} onDismiss={() => setToast(null)} />}
    </div>
  );
}
