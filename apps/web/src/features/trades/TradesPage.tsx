import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  computeAllRealizedGains,
  computeTaxYearJourney,
  validateSellLots,
  validateTradeRemittance as validateRemittance,
} from '@tax/domain';
import type {
  OutstandingProceedsRow,
  RemittanceRecord,
  TradeTransaction,
} from '../../../../../src/types/trade';
import { useAppDispatch, useAppSelector } from '../../../../../src/store/hooks';
import { clearLedgerError } from '../../../../../src/store/tradeSlice';
import { makeEntityKey, selectPendingEntityKeys } from '../../../../../src/store/syncSlice';
import { enqueueOptimisticOp } from '../../shared/store/syncRuntime';
import { TradesTab } from '../../../../../src/components/TradesTab';
import { TradeForm } from '../../../../../src/components/TradeForm';
import { RemitForm } from '../../../../../src/components/RemitForm';
import {
  MarkReinvestedDialog,
  type ReinvestedAmountInput,
} from '../../../../../src/components/MarkReinvestedDialog';
import { ConfirmDialog } from '../../../../../src/components/ConfirmDialog';
import type { ToastNotice } from '../../../../../src/components/Toast';

export interface TradesPageProps {
  onShowToast?: (message: string, variant?: ToastNotice['variant']) => void;
  onGoToRemittances?: () => void;
}

export function TradesPage({ onShowToast }: TradesPageProps) {
  const dispatch = useAppDispatch();
  const { t } = useTranslation();
  const { trades, gains, remainingLots, selectedTaxYear, taxSummaries, ledgerError } =
    useAppSelector((state) => state.trade);
  const pendingEntityKeys = useAppSelector(selectPendingEntityKeys);

  const [showForm, setShowForm] = useState(false);
  const [editingTrade, setEditingTrade] = useState<TradeTransaction | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [showRemitForm, setShowRemitForm] = useState(false);
  const [remittingGainId, setRemittingGainId] = useState<string | null>(null);
  const [reinvestedTarget, setReinvestedTarget] = useState<OutstandingProceedsRow | null>(null);

  const summary = taxSummaries[selectedTaxYear];
  const taxYearJourney = useMemo(
    () => computeTaxYearJourney(gains, selectedTaxYear),
    [gains, selectedTaxYear],
  );

  const blockedBuyIds = useMemo(() => {
    const blocked = new Set<string>();
    const matchedBuyIds = new Set<string>();
    for (const g of gains) {
      for (const lot of g.matchedLots) {
        matchedBuyIds.add(lot.buyTradeId);
      }
    }
    for (const tc of trades) {
      if (tc.type !== 'BUY' || !matchedBuyIds.has(tc.id)) continue;
      const sym = tc.symbol.trim().toUpperCase();
      const samePair = trades.filter(
        (tr) => tr.symbol.trim().toUpperCase() === sym && tr.provider === tc.provider,
      );
      try {
        computeAllRealizedGains(samePair.filter((tr) => tr.id !== tc.id));
      } catch {
        blocked.add(tc.id);
      }
    }
    return blocked;
  }, [trades, gains]);

  const handleAddTrade = useCallback(
    (trade: TradeTransaction) => {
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
    },
    [dispatch],
  );

  const handleUpdateTrade = useCallback(
    (trade: TradeTransaction) => {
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
    },
    [dispatch],
  );

  const getDeleteBlockReason = useCallback(
    (id: string): string | null => {
      const target = trades.find((tr) => tr.id === id);
      if (!target) return null;
      if (target.type === 'SELL') {
        const sellGain = gains.find((g) => g.sellTradeId === id);
        if (sellGain && sellGain.remittances.length > 0) {
          return t('trade:remitBeforeDelete');
        }
      }
      if (target.type === 'BUY') {
        try {
          computeAllRealizedGains(trades.filter((tr) => tr.id !== id));
        } catch {
          return t('trade:fifoLotsDeleteConflict');
        }
      }
      return null;
    },
    [trades, gains, t],
  );

  const handleDeleteTrade = useCallback(
    (id: string) => {
      const reason = getDeleteBlockReason(id);
      if (reason) {
        onShowToast?.(reason, 'warning');
        return;
      }
      setDeleteConfirmId(id);
    },
    [getDeleteBlockReason, onShowToast],
  );

  const confirmDelete = useCallback(() => {
    if (deleteConfirmId) {
      const targetId = deleteConfirmId;
      setDeleteConfirmId(null);
      const reason = getDeleteBlockReason(targetId);
      if (reason) {
        onShowToast?.(reason, 'warning');
        return;
      }
      const target = trades.find((tr) => tr.id === targetId);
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
  }, [dispatch, deleteConfirmId, trades, getDeleteBlockReason, onShowToast]);

  const handleEditTrade = useCallback(
    (trade: TradeTransaction) => {
      if (trade.type === 'SELL') {
        const sellGain = gains.find((g) => g.sellTradeId === trade.id);
        if (sellGain && sellGain.remittances.length > 0) {
          onShowToast?.(t('trade:remitBeforeEdit'), 'warning');
          return;
        }
      }
      setEditingTrade(trade);
    },
    [gains, onShowToast, t],
  );

  const handleValidate = useCallback(
    (trade: TradeTransaction): string | null => {
      if (trade.type === 'SELL') {
        const tempResult = computeAllRealizedGains(trades, trade.id);
        const relevantLots = tempResult.remainingLots.filter(
          (lot) => lot.symbol === trade.symbol && lot.provider === trade.provider,
        );

        const validation = validateSellLots(trade, relevantLots);
        if (!validation.valid) {
          return validation.code === 'nonPositive'
            ? `Sell quantity for ${validation.symbol} must be a finite positive number`
            : `Insufficient lots for ${validation.symbol} via ${validation.provider}. Available: ${validation.availableQuantity}, Requested: ${validation.requestedQuantity}`;
        }
      }

      const candidateSet = trades.some((tr) => tr.id === trade.id)
        ? trades.map((tr) => (tr.id === trade.id ? trade : tr))
        : [...trades, trade];
      try {
        computeAllRealizedGains(candidateSet);
      } catch {
        return t('trade:fifoLotsConflict');
      }
      return null;
    },
    [trades, t],
  );

  const handleAddRemittance = useCallback(
    (remit: RemittanceRecord): boolean => {
      const gain = gains.find((g) => g.sellTradeId === remit.sellTradeId);
      if (!gain || !validateRemittance(gain, remit).valid) return false;

      setShowRemitForm(false);
      setRemittingGainId(null);
      dispatch(
        enqueueOptimisticOp({
          kind: 'remit.create',
          entityKey: makeEntityKey('remit', remit.id),
          relatedKeys: [makeEntityKey('trade', remit.sellTradeId)],
          entityId: remit.id,
          label: `${gain.symbol} $${remit.amountUSD.toFixed(2)} (${remit.remitDate})`,
          payload: remit,
        }),
      );
      return true;
    },
    [dispatch, gains],
  );

  const handleRemitGain = useCallback((sellTradeId: string) => {
    setRemittingGainId(sellTradeId);
    setShowRemitForm(true);
  }, []);

  const handleMarkReinvested = useCallback((row: OutstandingProceedsRow) => {
    setReinvestedTarget(row);
  }, []);

  const handleSubmitReinvested = useCallback(
    (input: ReinvestedAmountInput) => {
      const gain = gains.find((g) => g.sellTradeId === input.sellTradeId);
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
    },
    [dispatch, gains],
  );

  return (
    <>
      <TradesTab
        trades={trades}
        gains={gains}
        summary={summary}
        journey={taxYearJourney}
        selectedYear={selectedTaxYear}
        onEdit={handleEditTrade}
        onDelete={handleDeleteTrade}
        onAddNew={() => setShowForm(true)}
        onRemitGain={handleRemitGain}
        onMarkReinvested={handleMarkReinvested}
        ledgerError={ledgerError}
        onDismissLedgerError={() => dispatch(clearLedgerError())}
        pendingEntityKeys={pendingEntityKeys}
        blockedBuyIds={blockedBuyIds}
      />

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

      {showRemitForm && (
        <RemitForm
          gains={gains}
          remittance={null}
          initialSellTradeId={remittingGainId ?? undefined}
          onSubmit={handleAddRemittance}
          onCancel={() => {
            setShowRemitForm(false);
            setRemittingGainId(null);
          }}
        />
      )}

      {reinvestedTarget && (
        <MarkReinvestedDialog
          row={reinvestedTarget}
          onSubmit={handleSubmitReinvested}
          onCancel={() => setReinvestedTarget(null)}
        />
      )}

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
    </>
  );
}
