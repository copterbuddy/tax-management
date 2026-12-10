import { useState, useCallback, useMemo, useEffect } from 'react';
import type { TradeTransaction, RemittanceRecord, DividendRecord, DividendRemittance, OutstandingProceedsRow } from '../types/trade';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { useActiveTab } from '../hooks/useActiveTab';
import { useDensity } from '../hooks/useDensity';
import { TabNav } from './TabNav';
import { FilingSummarySheet } from './FilingSummarySheet';
import {
  clearLedgerError,
  setSelectedTaxYear,
} from '../store/tradeSlice';
import {
  setDividendDisplayYear,
} from '../store/dividendSlice';
import {
  dismissSyncError,
  makeEntityKey,
  selectBulkBusy,
  selectLastSavedAt,
  selectPendingCount,
  selectPendingEntityKeys,
  selectSyncErrorQueue,
} from '../store/syncSlice';
import {
  drainSyncQueue,
  enqueueOptimisticOp,
  retryFailedSyncOp,
} from '../store/syncQueue';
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
import { IconMenu, IconMoon, IconReceipt, IconSliders, IconSun } from './Icons';
import { Toast, type ToastNotice } from './Toast';
import { DeployBadge } from './DeployBadge';
import { SyncStatusBadge } from './SyncStatusBadge';
import { SyncErrorDialog } from './SyncErrorDialog';
import { MobileHeaderSheet } from './MobileHeaderSheet';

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
  const pendingCount = useAppSelector(selectPendingCount);
  const bulkBusy = useAppSelector(selectBulkBusy);
  const lastSavedAt = useAppSelector(selectLastSavedAt);
  const pendingEntityKeys = useAppSelector(selectPendingEntityKeys);
  const syncErrorQueue = useAppSelector(selectSyncErrorQueue);

  const [showFiling, setShowFiling] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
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
    void dispatch(drainSyncQueue()).finally(() => {
      void dispatch(logoutUser());
    });
  }, [dispatch]);

  const handleMobileChangePassword = useCallback(() => {
    setShowMobileMenu(false);
    handleOpenChangePassword();
  }, [handleOpenChangePassword]);

  const handleMobileSignOut = useCallback(() => {
    setShowMobileMenu(false);
    handleSignOut();
  }, [handleSignOut]);

  useEffect(() => {
    if (pendingCount === 0 && !bulkBusy) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [pendingCount, bulkBusy]);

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
    setShowForm(false);
    dispatch(
      enqueueOptimisticOp({
        kind: 'trade.create',
        entityKey: makeEntityKey('trade', trade.id),
        entityId: trade.id,
        label: `${trade.type} ${trade.symbol} (${trade.date})`,
        payload: trade,
      }),
    );
  }, [dispatch]);

  const handleUpdateTrade = useCallback((trade: TradeTransaction) => {
    setEditingTrade(null);
    dispatch(
      enqueueOptimisticOp({
        kind: 'trade.update',
        entityKey: makeEntityKey('trade', trade.id),
        entityId: trade.id,
        label: `${trade.type} ${trade.symbol} (${trade.date})`,
        payload: trade,
      }),
    );
  }, [dispatch]);

  const handleDeleteTrade = useCallback((id: string) => {
    setDeleteConfirmId(id);
  }, []);

  const confirmDelete = useCallback(() => {
    if (deleteConfirmId) {
      const targetId = deleteConfirmId;
      const target = trades.find(tr => tr.id === targetId);
      setDeleteConfirmId(null);
      dispatch(
        enqueueOptimisticOp({
          kind: 'trade.delete',
          entityKey: makeEntityKey('trade', targetId),
          entityId: targetId,
          label: target ? `${target.type} ${target.symbol} (${target.date})` : targetId,
          payload: { id: targetId },
        }),
      );
    }
  }, [dispatch, deleteConfirmId, trades]);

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

    setShowRemitForm(false);
    setRemittingGainId(null);
    dispatch(
      enqueueOptimisticOp({
        kind: 'remit.create',
        entityKey: makeEntityKey('remit', remit.id),
        entityId: remit.id,
        label: `${gain.symbol} $${remit.amountUSD.toFixed(2)} (${remit.remitDate})`,
        payload: remit,
      }),
    );
    return true;
  }, [dispatch, gains]);

  const handleRemitGain = useCallback((sellTradeId: string) => {
    setRemittingGainId(sellTradeId);
    setShowRemitForm(true);
  }, []);

  const handleMarkReinvested = useCallback((row: OutstandingProceedsRow) => {
    setReinvestedTarget(row);
  }, []);

  const handleSubmitReinvested = useCallback((input: ReinvestedAmountInput) => {
    const gain = gains.find(g => g.sellTradeId === input.sellTradeId);
    setReinvestedTarget(null);
    dispatch(
      enqueueOptimisticOp({
        kind: 'saleMeta.reinvested',
        entityKey: makeEntityKey('trade', input.sellTradeId),
        entityId: input.sellTradeId,
        label: gain ? `${gain.symbol} $${input.amountUSD.toFixed(2)}` : input.sellTradeId,
        payload: {
          sellTradeId: input.sellTradeId,
          amountUSD: input.amountUSD,
          ...(gain?.note !== undefined ? { note: gain.note } : {}),
        },
      }),
    );
  }, [dispatch, gains]);

  const handleEditRemittance = useCallback((remit: RemittanceRecord) => {
    setEditingRemittance(remit);
  }, []);

  // An edit is always applied: the slice re-replays the sale's records and flags
  // any that no longer fit, so there is nothing to refuse here.
  const handleUpdateRemittance = useCallback((remit: RemittanceRecord): boolean => {
    const exists = gains.some(g => g.remittances.some(r => r.id === remit.id));
    if (!exists) return false;

    setEditingRemittance(null);
    dispatch(
      enqueueOptimisticOp({
        kind: 'remit.update',
        entityKey: makeEntityKey('remit', remit.id),
        entityId: remit.id,
        label: `$${remit.amountUSD.toFixed(2)} (${remit.remitDate})`,
        payload: remit,
      }),
    );
    return true;
  }, [dispatch, gains]);

  const handleDeleteRemittance = useCallback((remit: RemittanceRecord) => {
    setDeleteRemitConfirm(remit);
  }, []);

  const confirmDeleteRemittance = useCallback(() => {
    if (deleteRemitConfirm) {
      const target = deleteRemitConfirm;
      setDeleteRemitConfirm(null);
      dispatch(
        enqueueOptimisticOp({
          kind: 'remit.delete',
          entityKey: makeEntityKey('remit', target.id),
          entityId: target.id,
          label: `$${target.amountUSD.toFixed(2)} (${target.remitDate})`,
          payload: { id: target.id, sellTradeId: target.sellTradeId },
        }),
      );
    }
  }, [dispatch, deleteRemitConfirm]);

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
    setShowDividendForm(false);
    void dispatch(
      enqueueOptimisticOp({
        kind: 'dividend.create',
        entityKey: makeEntityKey('dividend', record.id),
        entityId: record.id,
        label: record.symbol,
        payload: record,
      }),
    );
  }, [dispatch]);

  const handleUpdateDividend = useCallback((record: DividendRecord) => {
    setEditingDividend(null);
    void dispatch(
      enqueueOptimisticOp({
        kind: 'dividend.update',
        entityKey: makeEntityKey('dividend', record.id),
        entityId: record.id,
        label: record.symbol,
        payload: record,
      }),
    );
  }, [dispatch]);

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
      const target = dividendRecords.find(r => r.id === targetId);
      setDividendDeleteConfirm(null);
      void dispatch(
        enqueueOptimisticOp({
          kind: 'dividend.delete',
          entityKey: makeEntityKey('dividend', targetId),
          entityId: targetId,
          label: target?.symbol ?? targetId,
          payload: { id: targetId },
        }),
      );
    }
  }, [dispatch, dividendDeleteConfirm, dividendRecords]);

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
    setShowDividendRemitForm(false);
    setRemittingDividend(null);
    void dispatch(
      enqueueOptimisticOp({
        kind: 'dividendRemit.create',
        entityKey: makeEntityKey('dividendRemit', remittance.id),
        relatedKeys: [makeEntityKey('dividend', remittance.dividendId)],
        entityId: remittance.id,
        label: `${record.symbol} $${remittance.amountUSD.toFixed(2)}`,
        payload: remittance,
      }),
    );
    return true;
  }, [dispatch, dividendRecords]);

  const handleDeleteDividendRemittance = useCallback((dividendId: string, remittanceId: string) => {
    const record = dividendRecords.find(r => r.id === dividendId);
    void dispatch(
      enqueueOptimisticOp({
        kind: 'dividendRemit.delete',
        entityKey: makeEntityKey('dividendRemit', remittanceId),
        relatedKeys: [makeEntityKey('dividend', dividendId)],
        entityId: remittanceId,
        label: record?.symbol ?? remittanceId,
        payload: { dividendId, remittanceId },
      }),
    );
  }, [dispatch, dividendRecords]);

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
          <SyncStatusBadge
            pendingCount={pendingCount}
            bulkBusy={bulkBusy || isSaving}
            lastSavedAt={lastSavedAt}
            errorCount={syncErrorQueue.length}
          />

          <button
            type="button"
            className="btn btn-secondary filing-summary-btn"
            onClick={() => setShowFiling(true)}
          >
            <IconReceipt size={16} />
            <span className="filing-label-full">
              {t('common:filingSummary', { year: selectedTaxYear })}
            </span>
            <span className="filing-label-short">
              {t('common:filingSummaryShort', { year: selectedTaxYear })}
            </span>
          </button>

          <div className="header-secondary-controls">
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

          <button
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
          pendingEntityKeys={pendingEntityKeys}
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
            void dispatch(
              enqueueOptimisticOp({
                kind: 'dividendRemit.setDocRef',
                entityKey: makeEntityKey('dividendRemit', remittanceId),
                relatedKeys: [makeEntityKey('dividend', dividendId)],
                entityId: remittanceId,
                label: docRef || remittanceId,
                payload: { dividendId, remittanceId, docRef },
              }),
            );
          }}
          pendingEntityKeys={pendingEntityKeys}
        />
      ) : (
        <RemittanceLog
          gains={gains}
          onSetDocRef={(sellTradeId, remittanceId, docRef) => {
            void dispatch(
              enqueueOptimisticOp({
                kind: 'remit.setDocRef',
                entityKey: makeEntityKey('remit', remittanceId),
                relatedKeys: [makeEntityKey('trade', sellTradeId)],
                entityId: remittanceId,
                label: docRef || remittanceId,
                payload: { sellTradeId, remittanceId, docRef },
              }),
            );
          }}
          onRecordRemit={() => setShowRemitForm(true)}
          onEditRemittance={handleEditRemittance}
          onDeleteRemittance={handleDeleteRemittance}
          pendingEntityKeys={pendingEntityKeys}
        />
      )}
      </main>

      {showFiling && (
        <FilingSummarySheet
          figures={filingFigures}
          issues={filingIssues}
          locked={yearLock}
          pendingEntityKeys={pendingEntityKeys}
          onLock={() => {
            void dispatch(
              enqueueOptimisticOp({
                kind: 'yearLock.lock',
                entityKey: makeEntityKey('yearLock', String(selectedTaxYear)),
                entityId: String(selectedTaxYear),
                label: String(selectedTaxYear),
                payload: {
                  year: selectedTaxYear,
                  lockedAt: new Date().toISOString(),
                  figures: filingFigures,
                },
              }),
            );
          }}
          onUnlock={() => {
            void dispatch(
              enqueueOptimisticOp({
                kind: 'yearLock.unlock',
                entityKey: makeEntityKey('yearLock', String(selectedTaxYear)),
                entityId: String(selectedTaxYear),
                label: String(selectedTaxYear),
                payload: { year: selectedTaxYear },
              }),
            );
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

      {/* Mobile Header Bottom Sheet */}
      {showMobileMenu && (
        <MobileHeaderSheet
          authUser={authUser}
          authLoading={authLoading}
          theme={theme}
          density={density}
          currentLang={currentLang}
          onToggleTheme={toggleTheme}
          onToggleDensity={toggleDensity}
          onLangChange={handleLangSwitch}
          onChangePassword={handleMobileChangePassword}
          onSignOut={handleMobileSignOut}
          onClose={() => setShowMobileMenu(false)}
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

      {/* Blocking Sync Error Dialog */}
      <SyncErrorDialog
        errors={syncErrorQueue}
        onRetry={(id) => {
          void dispatch(retryFailedSyncOp(id));
        }}
        onDismiss={(id) => dispatch(dismissSyncError(id))}
      />

      {/* Non-blocking Toast Notification */}
      {toast && <Toast notice={toast} onDismiss={() => setToast(null)} />}
    </div>
  );
}
