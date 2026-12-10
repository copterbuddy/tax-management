import { useState, useCallback, useMemo, useEffect } from 'react';
import type { TradeTransaction, RemittanceRecord, DividendRecord, DividendRemittance, OutstandingProceedsRow } from '../types/trade';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { useActiveTab } from '../hooks/useActiveTab';
import { useDensity } from '../hooks/useDensity';
import { TabNav } from './TabNav';
import { FilingSummarySheet } from './FilingSummarySheet';
import { lockYearAsync, unlockYearAsync } from '../store/filingSlice';
import {
  addTradeAsync,
  updateTradeAsync,
  deleteTradeAsync,
  addRemittanceAsync,
  setRemittanceDocRefAsync,
  updateRemittanceAsync,
  deleteRemittanceAsync,
  setReinvestedAmountAsync,
  clearLedgerError,
  setSelectedTaxYear,
} from '../store/tradeSlice';
import {
  addDividendAsync,
  updateDividendAsync,
  deleteDividendAsync,
  addDividendRemittanceAsync,
  removeDividendRemittanceAsync,
  setDividendRemittanceDocRefAsync,
  setDividendDisplayYear,
} from '../store/dividendSlice';
import {
  changeUserPassword,
  clearAuthError,
  logoutUser,
  selectAuthError,
  selectAuthLoading,
  selectAuthUser,
} from '../store/authSlice';
import { validateSellLots, computeAllRealizedGains, validateRemittance } from '../engine/fifoEngine';
import { computeDividendSummary, getAvailableSymbols, validateRemittance as validateDividendRemittance } from '../engine/dividendEngine';
import { buildFilingCsv, buildFilingFigures, findFilingIssues } from '../engine/filingSummary';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../context/ThemeContext';
import type { SupportedLang } from '../i18n/index';
import i18next from 'i18next';
import { persistLanguage, formatApiError } from '../i18n/index';
import { TradeForm } from './TradeForm';
import { TradesTab } from './TradesTab';
import { RemitForm } from './RemitForm';
import { MarkReinvestedDialog } from './MarkReinvestedDialog';
import type { ReinvestedAmountInput } from './MarkReinvestedDialog';
import { ConfirmDialog } from './ConfirmDialog';
import { RemittanceLog } from './RemittanceLog';
import { DividendTab } from './DividendTab';
import { DividendForm } from './DividendForm';
import { DividendRemitForm } from './DividendRemitForm';
import { ChangePasswordDialog, type ChangePasswordInput } from './ChangePasswordDialog';
import { IconMoon, IconSliders, IconSun } from './Icons';
import { Toast, type ToastNotice } from './Toast';
import { DeployBadge } from './DeployBadge';

export function Dashboard() {
  const dispatch = useAppDispatch();
  const { t } = useTranslation();
  const { theme, toggleTheme } = useTheme();
  const [density, toggleDensity] = useDensity();
  const {
    trades,
    gains,
    remainingLots,
    selectedTaxYear,
    taxSummaries,
    ledgerError,
    saving: tradeSaving,
  } = useAppSelector(state => state.trade);

  const authUser = useAppSelector(selectAuthUser);
  const authLoading = useAppSelector(selectAuthLoading);
  const authError = useAppSelector(selectAuthError);
  const dividendSaving = useAppSelector(state => state.dividend.saving);
  const filingSaving = useAppSelector(state => state.filing.saving);
  const isSaving = tradeSaving || dividendSaving || filingSaving;

  const [showFiling, setShowFiling] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [showRemitForm, setShowRemitForm] = useState(false);
  const [remittingGainId, setRemittingGainId] = useState<string | null>(null);
  const [reinvestedTarget, setReinvestedTarget] = useState<OutstandingProceedsRow | null>(null);
  const [editingTrade, setEditingTrade] = useState<TradeTransaction | null>(null);
  const [editingRemittance, setEditingRemittance] = useState<RemittanceRecord | null>(null);
  // Tab state lives in the URL fragment (hooks/useActiveTab), so F5 keeps the tab.
  const [activeTab, selectTab] = useActiveTab();
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [deleteRemitConfirm, setDeleteRemitConfirm] = useState<RemittanceRecord | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const showToast = useCallback((message: string, variant: ToastNotice['variant'] = 'warning') => {
    setToast({ message, variant });
  }, []);

  const handleMutationError = useCallback((err: unknown) => {
    const apiErr = err as { code?: string; message?: string } | null | undefined;
    if (apiErr?.code === 'UNAUTHORIZED') return;
    showToast(formatApiError(apiErr, t), 'error');
  }, [showToast, t]);

  const handleOpenChangePassword = useCallback(() => {
    dispatch(clearAuthError());
    setShowChangePassword(true);
  }, [dispatch]);

  const handleCloseChangePassword = useCallback(() => {
    dispatch(clearAuthError());
    setShowChangePassword(false);
  }, [dispatch]);

  const handleChangePassword = useCallback(async (input: ChangePasswordInput) => {
    await dispatch(changeUserPassword(input)).unwrap();
    setShowChangePassword(false);
    showToast(t('auth:changePasswordSuccess'), 'info');
  }, [dispatch, showToast, t]);

  const handleSignOut = useCallback(() => {
    void dispatch(logoutUser());
  }, [dispatch]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Dividend state
  const dividendRecords = useAppSelector(state => state.dividend.records);
  const dividendDisplayYear = useAppSelector(state => state.dividend.displayYear);
  const dividendAvailableYears = useAppSelector(state => state.dividend.availableYears);
  const [showDividendForm, setShowDividendForm] = useState(false);
  const [editingDividend, setEditingDividend] = useState<DividendRecord | null>(null);
  const [showDividendRemitForm, setShowDividendRemitForm] = useState(false);
  const [remittingDividend, setRemittingDividend] = useState<DividendRecord | null>(null);
  const [dividendDeleteConfirm, setDividendDeleteConfirm] = useState<string | null>(null);

  const summary = taxSummaries[selectedTaxYear];
  const yearLock = useAppSelector(state => state.filing.locks[selectedTaxYear]);

  const availableYears = Object.keys(taxSummaries)
    .map(Number)
    .sort((a, b) => b - a);

  const allYears = availableYears.includes(selectedTaxYear)
    ? availableYears
    : [...availableYears, selectedTaxYear].sort((a, b) => b - a);

  const handleAddTrade = useCallback((trade: TradeTransaction) => {
    void dispatch(addTradeAsync(trade))
      .unwrap()
      .then(() => {
        setShowForm(false);
      })
      .catch(handleMutationError);
  }, [dispatch, handleMutationError]);

  const handleUpdateTrade = useCallback((trade: TradeTransaction) => {
    void dispatch(updateTradeAsync(trade))
      .unwrap()
      .then(() => {
        setEditingTrade(null);
      })
      .catch(handleMutationError);
  }, [dispatch, handleMutationError]);

  const handleDeleteTrade = useCallback((id: string) => {
    setDeleteConfirmId(id);
  }, []);

  const confirmDelete = useCallback(() => {
    if (deleteConfirmId) {
      const targetId = deleteConfirmId;
      void dispatch(deleteTradeAsync(targetId))
        .unwrap()
        .then(() => {
          setDeleteConfirmId(null);
        })
        .catch(handleMutationError);
    }
  }, [dispatch, deleteConfirmId, handleMutationError]);

  const handleEditTrade = useCallback((trade: TradeTransaction) => {
    // R1: Remittance guard — SELL ที่มี remittance ต้องลบก่อนถึงจะแก้ได้
    if (trade.type === 'SELL') {
      const sellGain = gains.find(g => g.sellTradeId === trade.id);
      if (sellGain && sellGain.remittances.length > 0) {
        showToast(t('trade:remitBeforeEdit'), 'warning');
        return;
      }
    }
    setEditingTrade(trade);
  }, [gains, showToast, t]);

  const handleValidate = useCallback((trade: TradeTransaction): string | null => {
      if (trade.type === 'SELL') {
        // R4: exclude tradeId ที่กำลัง edit — คืน lots ที่ SELL ตัวนี้กินอยู่
        const tempResult = computeAllRealizedGains(trades, trade.id);
        const relevantLots = tempResult.remainingLots.filter(
          lot => lot.symbol === trade.symbol && lot.provider === trade.provider
        );

        const validation = validateSellLots(trade, relevantLots);
        if (!validation.valid) return validation.message!;
      }

      // R5: full-set FIFO pre-flight — the candidate trade set must still resolve every later SELL
      const candidateSet = trades.some(t => t.id === trade.id)
        ? trades.map(t => (t.id === trade.id ? trade : t))
        : [...trades, trade];
      try {
        computeAllRealizedGains(candidateSet);
      } catch {
        return t('trade:fifoLotsConflict');
      }
      return null;
    }, [trades, t]);

  // Last gate before the slice: the form already validated, but state may have
  // moved since it rendered, so report the outcome and let the form stay open.
  const handleAddRemittance = useCallback((remit: RemittanceRecord): boolean => {
    const gain = gains.find(g => g.sellTradeId === remit.sellTradeId);
    if (!gain || !validateRemittance(gain, remit).valid) return false;

    void dispatch(addRemittanceAsync(remit))
      .unwrap()
      .then(() => {
        setShowRemitForm(false);
        setRemittingGainId(null);
      })
      .catch(handleMutationError);
    return true;
  }, [dispatch, gains, handleMutationError]);

  const handleRemitGain = useCallback((sellTradeId: string) => {
    setRemittingGainId(sellTradeId);
    setShowRemitForm(true);
  }, []);

  const handleMarkReinvested = useCallback((row: OutstandingProceedsRow) => {
    setReinvestedTarget(row);
  }, []);

  const handleSubmitReinvested = useCallback((input: ReinvestedAmountInput) => {
    void dispatch(setReinvestedAmountAsync(input))
      .unwrap()
      .then(() => {
        // Closing is safe even if the record is refused: the outstanding row is
        // unchanged, so reopening the dialog prefills the same balance, and the
        // refusal surfaces inline on the list instead of trapping the user.
        setReinvestedTarget(null);
      })
      .catch(handleMutationError);
  }, [dispatch, handleMutationError]);

  const handleEditRemittance = useCallback((remit: RemittanceRecord) => {
    setEditingRemittance(remit);
  }, []);

  // An edit is always applied: the slice re-replays the sale's records and flags
  // any that no longer fit, so there is nothing to refuse here.
  const handleUpdateRemittance = useCallback((remit: RemittanceRecord): boolean => {
    const exists = gains.some(g => g.remittances.some(r => r.id === remit.id));
    if (!exists) return false;

    void dispatch(updateRemittanceAsync(remit))
      .unwrap()
      .then(() => {
        setEditingRemittance(null);
      })
      .catch(handleMutationError);
    return true;
  }, [dispatch, gains, handleMutationError]);

  const handleDeleteRemittance = useCallback((remit: RemittanceRecord) => {
    setDeleteRemitConfirm(remit);
  }, []);

  const confirmDeleteRemittance = useCallback(() => {
    if (deleteRemitConfirm) {
      const target = deleteRemitConfirm;
      void dispatch(deleteRemittanceAsync({ id: target.id, sellTradeId: target.sellTradeId }))
        .unwrap()
        .then(() => {
          setDeleteRemitConfirm(null);
        })
        .catch(handleMutationError);
    }
  }, [dispatch, deleteRemitConfirm, handleMutationError]);

  // ─── Dividend Handlers ────────────────────────────────────────────

  const dividendSummary = useMemo(
    () => {
      if (dividendRecords.length === 0) return null;
      return computeDividendSummary(dividendRecords, dividendDisplayYear);
    },
    [dividendRecords, dividendDisplayYear],
  );

  // The sheet always reads the tax year the header shows, so there is one
  // answer to "which year am I filing".
  const filingDividendSummary = useMemo(
    () => computeDividendSummary(dividendRecords, selectedTaxYear),
    [dividendRecords, selectedTaxYear],
  );
  const filingFigures = useMemo(
    () => buildFilingFigures(selectedTaxYear, summary, filingDividendSummary),
    [selectedTaxYear, summary, filingDividendSummary],
  );
  const filingIssues = useMemo(
    () => findFilingIssues(gains, selectedTaxYear),
    [gains, selectedTaxYear],
  );
  const handleExportFiling = useCallback(() => {
    const csv = buildFilingCsv(filingFigures, {
      year: t('common:filingCsvYear'),
      item: t('common:filingCsvItem'),
      amount: t('common:filingCsvAmount'),
      dividendGross: t('common:filingDividendGross'),
      dividendCredit: t('common:filingDividendCredit'),
      capitalGain: t('common:filingCapitalGain'),
      total: t('common:filingTotal'),
    });
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `tax-filing-${selectedTaxYear}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }, [filingFigures, selectedTaxYear, t]);

  const availableSymbols = useMemo(
    () => getAvailableSymbols(trades),
    [trades],
  );

  const handleAddDividend = useCallback((record: DividendRecord) => {
    void dispatch(addDividendAsync(record))
      .unwrap()
      .then(() => {
        setShowDividendForm(false);
      })
      .catch(handleMutationError);
  }, [dispatch, handleMutationError]);

  const handleUpdateDividend = useCallback((record: DividendRecord) => {
    void dispatch(updateDividendAsync(record))
      .unwrap()
      .then(() => {
        setEditingDividend(null);
      })
      .catch(handleMutationError);
  }, [dispatch, handleMutationError]);

  const handleDeleteDividend = useCallback((id: string) => {
    const record = dividendRecords.find(r => r.id === id);
    if (record && record.remittances.length > 0) {
      showToast(t('dividend:hasRemittance'), 'warning');
      return;
    }
    setDividendDeleteConfirm(id);
  }, [dividendRecords, showToast, t]);

  const confirmDeleteDividend = useCallback(() => {
    if (dividendDeleteConfirm) {
      const targetId = dividendDeleteConfirm;
      void dispatch(deleteDividendAsync(targetId))
        .unwrap()
        .then(() => {
          setDividendDeleteConfirm(null);
        })
        .catch(handleMutationError);
    }
  }, [dispatch, dividendDeleteConfirm, handleMutationError]);

  const handleEditDividend = useCallback((id: string) => {
    const record = dividendRecords.find(r => r.id === id);
    if (!record) return;
    if (record.remittances.length > 0) {
      showToast(t('dividend:hasRemittance'), 'warning');
      return;
    }
    setEditingDividend(record);
  }, [dividendRecords, showToast, t]);

  const handleRemitDividend = useCallback((id: string) => {
    const record = dividendRecords.find(r => r.id === id);
    if (!record) return;
    setRemittingDividend(record);
    setShowDividendRemitForm(true);
  }, [dividendRecords]);

  const handleAddDividendRemittance = useCallback((remittance: DividendRemittance) => {
    const record = dividendRecords.find(r => r.id === remittance.dividendId);
    if (!record || !validateDividendRemittance(record, remittance.amountUSD).valid) return false;
    void dispatch(addDividendRemittanceAsync(remittance))
      .unwrap()
      .then(() => {
        setShowDividendRemitForm(false);
        setRemittingDividend(null);
      })
      .catch(handleMutationError);
    return true;
  }, [dispatch, dividendRecords, handleMutationError]);

  const handleDeleteDividendRemittance = useCallback((dividendId: string, remittanceId: string) => {
    void dispatch(removeDividendRemittanceAsync({ dividendId, remittanceId }))
      .unwrap()
      .catch(handleMutationError);
  }, [dispatch, handleMutationError]);

  const handleDividendYearChange = useCallback((year: number) => {
    dispatch(setDividendDisplayYear(year));
  }, [dispatch]);

  const handleLangSwitch = useCallback((next: SupportedLang) => {
    i18next.changeLanguage(next);
    persistLanguage(next);
  }, []);

  const currentLang = i18next.language as SupportedLang;

  // Data freshness
  const lastUpdated = useMemo(() => {
    if (trades.length === 0) return null;
    const dates = trades.map(tc => tc.date).sort().reverse();
    return dates[0];
  }, [trades]);

  return (
    <div className="dashboard">
      {/* Header */}
      <header className="dashboard-header">
        <div className="header-left">
          <h1>{t('common:appTitle')}</h1>
          <p className="header-subtitle">{t('common:appSubtitle')}</p>
        </div>
        <div className="header-right">
          {isSaving && (
            <span className="saving-indicator" role="status" aria-live="polite">
              {t('auth:saving')}
            </span>
          )}

          <button className="btn btn-secondary" onClick={() => setShowFiling(true)}>
            {t('common:filingSummary', { year: selectedTaxYear })}
          </button>

          {authUser && (
            <div className="header-account" aria-label={t('auth:accountMenuLabel')}>
              <span
                className="header-account-name"
                title={t('auth:signedInAs', { name: authUser.displayName })}
              >
                {authUser.displayName}
              </span>
              <button
                type="button"
                className="btn btn-ghost header-account-btn"
                onClick={handleOpenChangePassword}
                disabled={authLoading}
              >
                {t('auth:changePassword')}
              </button>
              <button
                type="button"
                className="btn btn-secondary header-account-btn"
                onClick={handleSignOut}
                disabled={authLoading}
              >
                {authLoading ? t('auth:signingOut') : t('auth:signOut')}
              </button>
            </div>
          )}

          {/* Display Density Toggle */}
          <button
            type="button"
            className="theme-toggle density-toggle"
            onClick={toggleDensity}
            aria-pressed={density === 'compact'}
            title={density === 'comfortable' ? t('common:switchToCompact') : t('common:switchToComfortable')}
            aria-label={density === 'comfortable' ? t('common:switchToCompact') : t('common:switchToComfortable')}
          >
            <IconSliders size={17} />
          </button>

          {/* Theme Toggle */}
          <button
            className="theme-toggle"
            onClick={toggleTheme}
            title={theme === 'light' ? t('common:switchToDark') : t('common:switchToLight')}
            aria-label={theme === 'light' ? t('common:switchToDark') : t('common:switchToLight')}
          >
            {theme === 'light' ? <IconMoon size={18} /> : <IconSun size={18} />}
          </button>

          {/* Language Switcher */}
          <div className="lang-switcher">
            <button
              className={`lang-btn${currentLang === 'th' ? ' active' : ''}`}
              onClick={() => handleLangSwitch('th')}
              title={t('common:thaiLabel')}
            >
              TH
            </button>
            <button
              className={`lang-btn${currentLang === 'en' ? ' active' : ''}`}
              onClick={() => handleLangSwitch('en')}
              title={t('common:englishLabel')}
            >
              EN
            </button>
          </div>

          <DeployBadge />
        </div>
      </header>

      <TabNav activeTab={activeTab} onSelect={selectTab} />

      <main className="dashboard-main">
      {activeTab === 'trades' ? (
        <TradesTab
          trades={trades}
          gains={gains}
          summary={summary}
          selectedYear={selectedTaxYear}
          availableYears={allYears}
          lastUpdated={lastUpdated}
          onYearChange={year => dispatch(setSelectedTaxYear(year))}
          onEdit={handleEditTrade}
          onDelete={handleDeleteTrade}
          onAddNew={() => setShowForm(true)}
          onRemitGain={handleRemitGain}
          onMarkReinvested={handleMarkReinvested}
                    ledgerError={ledgerError}
                    onDismissLedgerError={() => dispatch(clearLedgerError())}
        />
      ) : activeTab === 'dividends' ? (
        <DividendTab
          dividends={dividendRecords}
          displayYear={dividendDisplayYear}
          summary={dividendSummary}
          onAdd={() => setShowDividendForm(true)}
          onEdit={handleEditDividend}
          onDelete={handleDeleteDividend}
          onRemit={handleRemitDividend}
          onYearChange={handleDividendYearChange}
          availableYears={dividendAvailableYears}
          onDeleteRemittance={handleDeleteDividendRemittance}
          onSetRemittanceDocRef={(dividendId, remittanceId, docRef) => {
            void dispatch(setDividendRemittanceDocRefAsync({ dividendId, remittanceId, docRef }))
              .unwrap()
              .catch(handleMutationError);
          }}
        />
      ) : (
        <RemittanceLog
          gains={gains}
          onSetDocRef={(sellTradeId, remittanceId, docRef) => {
            void dispatch(setRemittanceDocRefAsync({ sellTradeId, remittanceId, docRef }))
              .unwrap()
              .catch(handleMutationError);
          }}
          onRecordRemit={() => setShowRemitForm(true)}
          onEditRemittance={handleEditRemittance}
          onDeleteRemittance={handleDeleteRemittance}
        />
      )}
      </main>

      {showFiling && (
        <FilingSummarySheet
          figures={filingFigures}
          issues={filingIssues}
          locked={yearLock}
          onLock={() => {
            void dispatch(lockYearAsync({ year: selectedTaxYear, figures: filingFigures }))
              .unwrap()
              .catch(handleMutationError);
          }}
          onUnlock={() => {
            void dispatch(unlockYearAsync(selectedTaxYear))
              .unwrap()
              .catch(handleMutationError);
          }}
          onExport={handleExportFiling}
          onClose={() => setShowFiling(false)}
        />
      )}

      {/* Trade Form Modal */}
      {(showForm || editingTrade) && (
        <TradeForm
          trade={editingTrade}
          onSubmit={editingTrade ? handleUpdateTrade : handleAddTrade}
          onCancel={() => {
            setShowForm(false);
            setEditingTrade(null);
          }}
          onValidate={handleValidate}
          remainingLots={remainingLots}
        />
      )}

      {(showRemitForm || editingRemittance) && (
        <RemitForm
          gains={gains}
          remittance={editingRemittance}
          initialSellTradeId={remittingGainId ?? undefined}
          onSubmit={editingRemittance ? handleUpdateRemittance : handleAddRemittance}
          onCancel={() => {
            setShowRemitForm(false);
            setEditingRemittance(null);
            setRemittingGainId(null);
          }}
        />
      )}

      {/* Mark Reinvested Dialog */}
      {reinvestedTarget && (
        <MarkReinvestedDialog
          row={reinvestedTarget}
          onSubmit={handleSubmitReinvested}
          onCancel={() => setReinvestedTarget(null)}
        />
      )}

      {/* Dividend Form Modal */}
      {(showDividendForm || editingDividend) && (
        <DividendForm
          open={true}
          onClose={() => {
            setShowDividendForm(false);
            setEditingDividend(null);
          }}
          onSave={editingDividend ? handleUpdateDividend : handleAddDividend}
          editRecord={editingDividend ?? undefined}
          availableSymbols={availableSymbols}
        />
      )}

      {/* Dividend Remit Form Modal */}
      {showDividendRemitForm && remittingDividend && (
        <DividendRemitForm
          open={true}
          onClose={() => {
            setShowDividendRemitForm(false);
            setRemittingDividend(null);
          }}
          onRemit={handleAddDividendRemittance}
          dividend={remittingDividend}
        />
      )}

      {/* Confirm Delete Trade Dialog */}
      {deleteConfirmId && (
        <ConfirmDialog
          message={t('common:confirmDelete')}
          confirmLabel={t('common:delete')}
          cancelLabel={t('common:cancel')}
          onConfirm={confirmDelete}
          onCancel={() => setDeleteConfirmId(null)}
          danger
        />
      )}

      {/* Confirm Delete Remittance Dialog */}
      {deleteRemitConfirm && (
        <ConfirmDialog
          message={t('remittance:confirmDeleteRemit')}
          confirmLabel={t('common:delete')}
          cancelLabel={t('common:cancel')}
          onConfirm={confirmDeleteRemittance}
          onCancel={() => setDeleteRemitConfirm(null)}
          danger
        />
      )}

      {/* Confirm Delete Dividend Dialog */}
      {dividendDeleteConfirm && (
        <ConfirmDialog
          message={t('dividend:deleteConfirm')}
          confirmLabel={t('common:delete')}
          cancelLabel={t('common:cancel')}
          onConfirm={confirmDeleteDividend}
          onCancel={() => setDividendDeleteConfirm(null)}
          danger
        />
      )}

      {/* Change Password Dialog */}
      {showChangePassword && (
        <ChangePasswordDialog
          onSubmit={handleChangePassword}
          onCancel={handleCloseChangePassword}
          loading={authLoading}
          error={authError ? formatApiError(authError, t) : null}
        />
      )}

      {/* Non-blocking Toast Notification */}
      {toast && <Toast notice={toast} onDismiss={() => setToast(null)} />}
    </div>
  );
}
