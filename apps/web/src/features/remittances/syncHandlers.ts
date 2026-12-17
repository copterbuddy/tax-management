import {
  applyReinvestedAmount,
  applyRemittance,
  computeAllRealizedGains,
  validateTradeRemittance as validateRemittance,
} from '@tax/domain';
import type { SaleMetadata } from '../../../../../src/services/apiTypes';
import type { RemittanceRecord } from '../../../../../src/types/trade';
import {
  addRemittance,
  deleteRemittance,
  setReinvestedAmount,
  setRemittanceDocRef,
  updateRemittance,
} from '../../../../../src/store/tradeSlice';
import { approxEqual, type SyncOpHandler } from '../../shared/store/syncTypes';

const remitCreateHandler: SyncOpHandler<'remit.create'> = {
  kind: 'remit.create',
  owningSlices: ['trade'],
  rollbackKind: 'removed',
  isCreate: true,
  applyToSnapshot: (next, remit: RemittanceRecord) => {
    const parentTrade = next.trades.find((t) => t.id === remit.sellTradeId && t.type === 'SELL');
    if (!parentTrade) {
      return { ok: false, reason: 'Parent sell trade not found' };
    }
    if (remit.remitDate < parentTrade.date) {
      return {
        ok: false,
        reason: `Remittance date cannot be earlier than sell date (${parentTrade.date})`,
      };
    }
    if (!next.remittances.some((r) => r.id === remit.id)) {
      try {
        const { gains } = computeAllRealizedGains(next.trades);
        let targetGain = gains.find((g) => g.sellTradeId === remit.sellTradeId);
        if (!targetGain) return { ok: false, reason: 'Parent sell trade not found' };
        for (const rec of next.remittances.filter((r) => r.sellTradeId === remit.sellTradeId)) {
          const clean = { ...rec };
          delete clean.unapplied;
          if (validateRemittance(targetGain, clean).valid) {
            targetGain = applyRemittance(targetGain, clean);
          }
        }
        const meta = next.saleMetadata.find((m) => m.sellTradeId === remit.sellTradeId);
        if (meta?.reinvestedUSD && meta.reinvestedUSD > 0) {
          targetGain = applyReinvestedAmount(
            targetGain,
            Math.min(meta.reinvestedUSD, targetGain.remainingProceedsUSD),
          );
        }
        const check = validateRemittance(targetGain, remit);
        if (!check.valid) {
          return { ok: false, reason: check.code ?? 'Remittance exceeds remaining proceeds' };
        }
      } catch (err) {
        return { ok: false, reason: err instanceof Error ? err.message : 'Invalid remittance' };
      }
      next.remittances.push({ ...remit });
    }
    return { ok: true, next };
  },
  applyLocal: (dispatch, remit) => {
    dispatch(addRemittance(remit));
  },
  executeRpc: (client, remit) => client.remittancesCreate(remit),
  verifyInBootstrap: (_payload, data, entityId) => data.remittances.some((r) => r.id === entityId),
  dependsOn: (p, failedOp) =>
    failedOp.kind === 'trade.create' && p.sellTradeId === failedOp.entityId,
};

const remitUpdateHandler: SyncOpHandler<'remit.update'> = {
  kind: 'remit.update',
  owningSlices: ['trade'],
  rollbackKind: 'restoredEdit',
  applyToSnapshot: (next, remit: RemittanceRecord) => {
    const idx = next.remittances.findIndex((r) => r.id === remit.id);
    if (idx === -1) return { ok: false, reason: 'Remittance not found' };
    next.remittances[idx] = { ...remit };
    return { ok: true, next };
  },
  applyLocal: (dispatch, remit) => {
    dispatch(updateRemittance(remit));
  },
  executeRpc: (client, remit) => client.remittancesUpdate(remit),
  verifyInBootstrap: (p, data) => {
    const srv = data.remittances.find((r) => r.id === p.id);
    if (!srv) return false;
    return (
      srv.sellTradeId === p.sellTradeId &&
      srv.remitDate === p.remitDate &&
      approxEqual(srv.amountUSD, p.amountUSD) &&
      approxEqual(srv.fxRateTHB, p.fxRateTHB) &&
      (srv.notes ?? undefined) === (p.notes ?? undefined) &&
      (p.docRef === undefined || srv.docRef === p.docRef)
    );
  },
  dependsOn: (p, failedOp) =>
    failedOp.kind === 'trade.create' && p.sellTradeId === failedOp.entityId,
};

const remitDeleteHandler: SyncOpHandler<'remit.delete'> = {
  kind: 'remit.delete',
  owningSlices: ['trade'],
  rollbackKind: 'restoredDelete',
  applyToSnapshot: (next, { id }) => {
    next.remittances = next.remittances.filter((r) => r.id !== id);
    return { ok: true, next };
  },
  applyLocal: (dispatch, payload) => {
    dispatch(deleteRemittance(payload));
  },
  executeRpc: (client, payload) => client.remittancesDelete(payload),
  verifyInBootstrap: (_payload, data, entityId) => !data.remittances.some((r) => r.id === entityId),
  dependsOn: (p, failedOp) =>
    failedOp.kind === 'trade.create' && p.sellTradeId === failedOp.entityId,
};

const remitSetDocRefHandler: SyncOpHandler<'remit.setDocRef'> = {
  kind: 'remit.setDocRef',
  owningSlices: ['trade'],
  rollbackKind: 'restoredEdit',
  applyToSnapshot: (next, { remittanceId, docRef }) => {
    const target = next.remittances.find((r) => r.id === remittanceId);
    if (!target) return { ok: false, reason: 'Remittance not found' };
    target.docRef = docRef;
    return { ok: true, next };
  },
  applyLocal: (dispatch, payload) => {
    dispatch(setRemittanceDocRef(payload));
  },
  executeRpc: (client, p) =>
    client.remittancesSetDocRef({
      id: p.remittanceId,
      sellTradeId: p.sellTradeId,
      docRef: p.docRef,
    }),
  verifyInBootstrap: (p, data) => {
    const srv = data.remittances.find((r) => r.id === p.remittanceId);
    if (!srv) return false;
    return (srv.docRef ?? undefined) === (p.docRef || undefined);
  },
  dependsOn: (p, failedOp) =>
    failedOp.kind === 'trade.create' && p.sellTradeId === failedOp.entityId,
};

const saleMetaReinvestedHandler: SyncOpHandler<'saleMeta.reinvested'> = {
  kind: 'saleMeta.reinvested',
  owningSlices: ['trade'],
  rollbackKind: 'restoredEdit',
  applyToSnapshot: (next, { sellTradeId, amountUSD, note }) => {
    if (!next.trades.some((t) => t.id === sellTradeId)) {
      return { ok: false, reason: 'Parent sell trade not found' };
    }
    try {
      const { gains } = computeAllRealizedGains(next.trades);
      let targetGain = gains.find((g) => g.sellTradeId === sellTradeId);
      if (!targetGain) return { ok: false, reason: 'Parent sell trade not found' };
      for (const rec of next.remittances.filter((r) => r.sellTradeId === sellTradeId)) {
        const clean = { ...rec };
        delete clean.unapplied;
        if (validateRemittance(targetGain, clean).valid) {
          targetGain = applyRemittance(targetGain, clean);
        }
      }
      applyReinvestedAmount(targetGain, amountUSD);
    } catch (err) {
      return {
        ok: false,
        reason: err instanceof Error ? err.message : 'Reinvested amount exceeds remaining balance',
      };
    }
    const existingIdx = next.saleMetadata.findIndex((m) => m.sellTradeId === sellTradeId);
    const existing = existingIdx !== -1 ? next.saleMetadata[existingIdx] : undefined;
    const cleanNote = note !== undefined ? note.trim() : undefined;
    const finalNote = cleanNote !== undefined ? cleanNote || undefined : existing?.note;
    const cleanedReinvested = amountUSD > 0 ? amountUSD : undefined;

    if (cleanedReinvested === undefined && finalNote === undefined) {
      if (existingIdx !== -1) next.saleMetadata.splice(existingIdx, 1);
    } else {
      const entry: SaleMetadata = {
        sellTradeId,
        ...(cleanedReinvested !== undefined ? { reinvestedUSD: cleanedReinvested } : {}),
        ...(finalNote !== undefined ? { note: finalNote } : {}),
      };
      if (existingIdx !== -1) next.saleMetadata[existingIdx] = entry;
      else next.saleMetadata.push(entry);
    }
    return { ok: true, next };
  },
  applyLocal: (dispatch, p) => {
    dispatch(
      setReinvestedAmount({
        sellTradeId: p.sellTradeId,
        amountUSD: p.amountUSD,
        ...(p.note !== undefined ? { note: p.note } : {}),
      }),
    );
  },
  executeRpc: (client, p) =>
    client.saleMetaUpsert({
      sellTradeId: p.sellTradeId,
      reinvestedUSD: p.amountUSD,
      ...(p.note !== undefined ? { note: p.note } : {}),
    }),
  verifyInBootstrap: (p, data) => {
    const srv = data.saleMetadata.find((m) => m.sellTradeId === p.sellTradeId);
    const cleanNote = p.note !== undefined ? p.note.trim() : undefined;
    if (p.amountUSD === 0 && (cleanNote === undefined || cleanNote === '')) {
      return !srv || ((srv.reinvestedUSD ?? 0) === 0 && !srv.note);
    }
    if (!srv) return false;
    if (!approxEqual(srv.reinvestedUSD ?? 0, p.amountUSD)) return false;
    if (cleanNote !== undefined && (srv.note ?? '') !== cleanNote) return false;
    return true;
  },
  dependsOn: (p, failedOp) =>
    failedOp.kind === 'trade.create' && p.sellTradeId === failedOp.entityId,
};

export const remittanceSyncHandlers = [
  remitCreateHandler,
  remitUpdateHandler,
  remitDeleteHandler,
  remitSetDocRefHandler,
  saleMetaReinvestedHandler,
] as const;
