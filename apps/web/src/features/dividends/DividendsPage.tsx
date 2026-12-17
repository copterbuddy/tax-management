import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { computeDividendSummary, validateDividendRemittance } from '@tax/domain';
import type { DividendRecord, DividendRemittance } from '../../../../../src/types/trade';
import { useAppDispatch, useAppSelector } from '../../../../../src/store/hooks';
import { makeEntityKey, selectPendingEntityKeys } from '../../../../../src/store/syncSlice';
import { enqueueOptimisticOp } from '../../shared/store/syncRuntime';
import { getAvailableSymbols } from '../../../../../src/utils/symbols';
import { DividendTab } from '../../../../../src/components/DividendTab';
import { DividendForm } from '../../../../../src/components/DividendForm';
import { DividendRemitForm } from '../../../../../src/components/DividendRemitForm';
import { ConfirmDialog } from '../../../../../src/components/ConfirmDialog';
import type { ToastNotice } from '../../../../../src/components/Toast';

export interface DividendsPageProps {
  onShowToast?: (message: string, variant?: ToastNotice['variant']) => void;
}

export function DividendsPage({ onShowToast }: DividendsPageProps) {
  const dispatch = useAppDispatch();
  const { t } = useTranslation();
  const trades = useAppSelector((state) => state.trade.trades);
  const selectedTaxYear = useAppSelector((state) => state.trade.selectedTaxYear);
  const dividendRecords = useAppSelector((state) => state.dividend.records);
  const pendingEntityKeys = useAppSelector(selectPendingEntityKeys);

  const [showDividendForm, setShowDividendForm] = useState(false);
  const [editingDividend, setEditingDividend] = useState<DividendRecord | null>(null);
  const [showDividendRemitForm, setShowDividendRemitForm] = useState(false);
  const [remittingDividend, setRemittingDividend] = useState<DividendRecord | null>(null);
  const [dividendDeleteConfirm, setDividendDeleteConfirm] = useState<string | null>(null);

  const dividendSummary = useMemo(() => {
    if (dividendRecords.length === 0) return null;
    return computeDividendSummary(dividendRecords, selectedTaxYear);
  }, [dividendRecords, selectedTaxYear]);

  const availableSymbols = useMemo(() => getAvailableSymbols(trades), [trades]);

  const handleAddDividend = useCallback(
    (record: DividendRecord) => {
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
    },
    [dispatch],
  );

  const handleUpdateDividend = useCallback(
    (record: DividendRecord) => {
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
    },
    [dispatch],
  );

  const handleDeleteDividend = useCallback(
    (id: string) => {
      const record = dividendRecords.find((r) => r.id === id);
      if (record && record.remittances.length > 0) {
        onShowToast?.(t('dividend:hasRemittance'), 'warning');
        return;
      }
      setDividendDeleteConfirm(id);
    },
    [dividendRecords, onShowToast, t],
  );

  const confirmDeleteDividend = useCallback(() => {
    if (dividendDeleteConfirm) {
      const targetId = dividendDeleteConfirm;
      const target = dividendRecords.find((r) => r.id === targetId);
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

  const handleEditDividend = useCallback(
    (id: string) => {
      const record = dividendRecords.find((r) => r.id === id);
      if (!record) return;
      if (record.remittances.length > 0) {
        onShowToast?.(t('dividend:hasRemittance'), 'warning');
        return;
      }
      setEditingDividend(record);
    },
    [dividendRecords, onShowToast, t],
  );

  const handleRemitDividend = useCallback(
    (id: string) => {
      const record = dividendRecords.find((r) => r.id === id);
      if (!record) return;
      setRemittingDividend(record);
      setShowDividendRemitForm(true);
    },
    [dividendRecords],
  );

  const handleAddDividendRemittance = useCallback(
    (remittance: DividendRemittance) => {
      const record = dividendRecords.find((r) => r.id === remittance.dividendId);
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
    },
    [dispatch, dividendRecords],
  );

  const handleDeleteDividendRemittance = useCallback(
    (dividendId: string, remittanceId: string) => {
      const record = dividendRecords.find((r) => r.id === dividendId);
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
    },
    [dispatch, dividendRecords],
  );

  return (
    <>
      <DividendTab
        dividends={dividendRecords}
        displayYear={selectedTaxYear}
        summary={dividendSummary}
        onAdd={() => setShowDividendForm(true)}
        onEdit={handleEditDividend}
        onDelete={handleDeleteDividend}
        onRemit={handleRemitDividend}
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
    </>
  );
}
