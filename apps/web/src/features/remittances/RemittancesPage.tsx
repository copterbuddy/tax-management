import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  computeTaxYearJourney,
  computeYearRemittanceBreakdowns,
  validateTradeRemittance as validateRemittance,
} from '@tax/domain';
import type { RemittanceRecord } from '../../../../../src/types/trade';
import { useAppDispatch, useAppSelector } from '../../../../../src/store/hooks';
import { makeEntityKey, selectPendingEntityKeys } from '../../../../../src/store/syncSlice';
import { enqueueOptimisticOp } from '../../shared/store/syncRuntime';
import { RemittanceLog } from '../../../../../src/components/RemittanceLog';
import { RemitForm } from '../../../../../src/components/RemitForm';
import { ConfirmDialog } from '../../../../../src/components/ConfirmDialog';

export function RemittancesPage() {
  const dispatch = useAppDispatch();
  const { t } = useTranslation();
  const { gains, selectedTaxYear } = useAppSelector((state) => state.trade);
  const pendingEntityKeys = useAppSelector(selectPendingEntityKeys);

  const [showRemitForm, setShowRemitForm] = useState(false);
  const [editingRemittance, setEditingRemittance] = useState<RemittanceRecord | null>(null);
  const [deleteRemitConfirm, setDeleteRemitConfirm] = useState<RemittanceRecord | null>(null);

  const remittanceBreakdowns = useMemo(
    () => computeYearRemittanceBreakdowns(gains, selectedTaxYear),
    [gains, selectedTaxYear],
  );
  const taxYearJourney = useMemo(
    () => computeTaxYearJourney(gains, selectedTaxYear),
    [gains, selectedTaxYear],
  );

  const handleAddRemittance = useCallback(
    (remit: RemittanceRecord): boolean => {
      const gain = gains.find((g) => g.sellTradeId === remit.sellTradeId);
      if (!gain || !validateRemittance(gain, remit).valid) return false;

      setShowRemitForm(false);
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

  const handleEditRemittance = useCallback((remit: RemittanceRecord) => {
    setEditingRemittance(remit);
  }, []);

  const handleUpdateRemittance = useCallback(
    (remit: RemittanceRecord): boolean => {
      const exists = gains.some((g) => g.remittances.some((r) => r.id === remit.id));
      if (!exists) return false;

      setEditingRemittance(null);
      dispatch(
        enqueueOptimisticOp({
          kind: 'remit.update',
          entityKey: makeEntityKey('remit', remit.id),
          relatedKeys: [makeEntityKey('trade', remit.sellTradeId)],
          entityId: remit.id,
          label: `$${remit.amountUSD.toFixed(2)} (${remit.remitDate})`,
          payload: remit,
        }),
      );
      return true;
    },
    [dispatch, gains],
  );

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
          relatedKeys: [makeEntityKey('trade', target.sellTradeId)],
          entityId: target.id,
          label: `$${target.amountUSD.toFixed(2)} (${target.remitDate})`,
          payload: { id: target.id, sellTradeId: target.sellTradeId },
        }),
      );
    }
  }, [dispatch, deleteRemitConfirm]);

  return (
    <>
      <RemittanceLog
        breakdowns={remittanceBreakdowns}
        journey={taxYearJourney}
        gains={gains}
        selectedYear={selectedTaxYear}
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

      {(showRemitForm || editingRemittance) && (
        <RemitForm
          gains={gains}
          remittance={editingRemittance}
          onSubmit={editingRemittance ? handleUpdateRemittance : handleAddRemittance}
          onCancel={() => {
            setShowRemitForm(false);
            setEditingRemittance(null);
          }}
        />
      )}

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
    </>
  );
}
