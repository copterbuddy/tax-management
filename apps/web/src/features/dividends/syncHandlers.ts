import { validateDividendRemittance } from '@tax/domain';
import type {
  RawDividendRecord,
  RawDividendRemittance,
} from '../../../../../src/services/apiTypes';
import type { DividendRecord, DividendRemittance } from '../../../../../src/types/trade';
import {
  addDividend,
  addDividendRemittance,
  deleteDividend,
  removeDividendRemittance,
  setDividendRemittanceDocRef,
  updateDividend,
} from '../../../../../src/store/dividendSlice';
import { approxEqual, type SyncOpHandler } from '../../shared/store/syncTypes';

export function toRawDividend(record: DividendRecord): RawDividendRecord {
  return {
    id: record.id,
    date: record.date,
    symbol: record.symbol,
    country: record.country,
    grossAmountUSD: record.grossAmountUSD,
    whtRate: record.whtRate,
    whtAmountUSD: record.whtAmountUSD,
    netAmountUSD: record.netAmountUSD,
    dividendFxRate: record.dividendFxRate,
    notes: record.notes,
  };
}

export function toRawDividendRemit(remit: DividendRemittance): RawDividendRemittance {
  return {
    id: remit.id,
    dividendId: remit.dividendId,
    remitDate: remit.remitDate,
    amountUSD: remit.amountUSD,
    remitFxRate: remit.remitFxRate,
    ...(remit.notes !== undefined ? { notes: remit.notes } : {}),
    ...(remit.docRef !== undefined ? { docRef: remit.docRef } : {}),
  };
}

const dividendCreateHandler: SyncOpHandler<'dividend.create'> = {
  kind: 'dividend.create',
  owningSlices: ['dividend'],
  rollbackKind: 'removed',
  isCreate: true,
  applyToSnapshot: (next, record: DividendRecord) => {
    if (!next.dividends.some((d) => d.id === record.id)) {
      next.dividends.push(toRawDividend(record));
    }
    return { ok: true, next };
  },
  applyLocal: (dispatch, record) => {
    dispatch(addDividend(record));
  },
  executeRpc: (client, record) => client.dividendsCreate(record),
  verifyInBootstrap: (_payload, data, entityId) => data.dividends.some((d) => d.id === entityId),
  dependsOn: () => false,
};

const dividendUpdateHandler: SyncOpHandler<'dividend.update'> = {
  kind: 'dividend.update',
  owningSlices: ['dividend'],
  rollbackKind: 'restoredEdit',
  applyToSnapshot: (next, record: DividendRecord) => {
    const idx = next.dividends.findIndex((d) => d.id === record.id);
    if (idx === -1) return { ok: false, reason: 'Dividend not found' };
    next.dividends[idx] = toRawDividend(record);
    return { ok: true, next };
  },
  applyLocal: (dispatch, record) => {
    dispatch(updateDividend(record));
  },
  executeRpc: (client, record) => client.dividendsUpdate(record),
  verifyInBootstrap: (p, data) => {
    const srv = data.dividends.find((d) => d.id === p.id);
    if (!srv) return false;
    return (
      srv.date === p.date &&
      srv.symbol.toUpperCase() === p.symbol.trim().toUpperCase() &&
      srv.country === p.country &&
      approxEqual(srv.grossAmountUSD, p.grossAmountUSD) &&
      approxEqual(srv.whtRate, p.whtRate) &&
      approxEqual(srv.dividendFxRate, p.dividendFxRate) &&
      (srv.notes ?? undefined) === (p.notes ?? undefined)
    );
  },
  dependsOn: () => false,
};

const dividendDeleteHandler: SyncOpHandler<'dividend.delete'> = {
  kind: 'dividend.delete',
  owningSlices: ['dividend'],
  rollbackKind: 'restoredDelete',
  applyToSnapshot: (next, { id }) => {
    next.dividends = next.dividends.filter((d) => d.id !== id);
    next.dividendRemits = next.dividendRemits.filter((r) => r.dividendId !== id);
    return { ok: true, next };
  },
  applyLocal: (dispatch, payload) => {
    dispatch(deleteDividend(payload.id));
  },
  executeRpc: (client, payload) => client.dividendsDelete(payload),
  verifyInBootstrap: (_payload, data, entityId) => !data.dividends.some((d) => d.id === entityId),
  dependsOn: () => false,
};

const dividendRemitCreateHandler: SyncOpHandler<'dividendRemit.create'> = {
  kind: 'dividendRemit.create',
  owningSlices: ['dividend'],
  rollbackKind: 'removed',
  isCreate: true,
  applyToSnapshot: (next, remit: DividendRemittance) => {
    const parentDiv = next.dividends.find((d) => d.id === remit.dividendId);
    if (!parentDiv) {
      return { ok: false, reason: 'Parent dividend not found' };
    }
    if (remit.remitDate < parentDiv.date) {
      return {
        ok: false,
        reason: `Dividend remittance date cannot be earlier than ${parentDiv.date}`,
      };
    }
    if (!next.dividendRemits.some((r) => r.id === remit.id)) {
      const alreadyRemitted = next.dividendRemits
        .filter((r) => r.dividendId === remit.dividendId)
        .reduce((sum, r) => sum + r.amountUSD, 0);
      const syntheticRecord: DividendRecord = {
        ...parentDiv,
        grossAmountTHB: parentDiv.grossAmountUSD * parentDiv.dividendFxRate,
        whtAmountTHB: parentDiv.whtAmountUSD * parentDiv.dividendFxRate,
        netAmountTHB: parentDiv.netAmountUSD * parentDiv.dividendFxRate,
        totalRemittedUSD: alreadyRemitted,
        remainingToRemitUSD: Math.max(0, parentDiv.netAmountUSD - alreadyRemitted),
        remittances: [],
      };
      const check = validateDividendRemittance(syntheticRecord, remit.amountUSD);
      if (!check.valid) {
        return {
          ok: false,
          reason: check.code ?? 'Dividend remittance exceeds remaining net amount',
        };
      }
      next.dividendRemits.push(toRawDividendRemit(remit));
    }
    return { ok: true, next };
  },
  applyLocal: (dispatch, remit) => {
    dispatch(addDividendRemittance(remit));
  },
  executeRpc: (client, remit) => client.dividendRemitsCreate(remit),
  verifyInBootstrap: (_payload, data, entityId) =>
    data.dividendRemits.some((r) => r.id === entityId),
  dependsOn: (p, failedOp) =>
    failedOp.kind === 'dividend.create' && p.dividendId === failedOp.entityId,
};

const dividendRemitDeleteHandler: SyncOpHandler<'dividendRemit.delete'> = {
  kind: 'dividendRemit.delete',
  owningSlices: ['dividend'],
  rollbackKind: 'restoredDelete',
  applyToSnapshot: (next, { remittanceId }) => {
    next.dividendRemits = next.dividendRemits.filter((r) => r.id !== remittanceId);
    return { ok: true, next };
  },
  applyLocal: (dispatch, payload) => {
    dispatch(removeDividendRemittance(payload));
  },
  executeRpc: (client, p) =>
    client.dividendRemitsDelete({
      id: p.remittanceId,
      dividendId: p.dividendId,
    }),
  verifyInBootstrap: (_payload, data, entityId) =>
    !data.dividendRemits.some((r) => r.id === entityId),
  dependsOn: (p, failedOp) =>
    failedOp.kind === 'dividend.create' && p.dividendId === failedOp.entityId,
};

const dividendRemitSetDocRefHandler: SyncOpHandler<'dividendRemit.setDocRef'> = {
  kind: 'dividendRemit.setDocRef',
  owningSlices: ['dividend'],
  rollbackKind: 'restoredEdit',
  applyToSnapshot: (next, { remittanceId, docRef }) => {
    const target = next.dividendRemits.find((r) => r.id === remittanceId);
    if (!target) return { ok: false, reason: 'Dividend remittance not found' };
    target.docRef = docRef;
    return { ok: true, next };
  },
  applyLocal: (dispatch, payload) => {
    dispatch(setDividendRemittanceDocRef(payload));
  },
  executeRpc: (client, p) =>
    client.dividendRemitsSetDocRef({
      id: p.remittanceId,
      dividendId: p.dividendId,
      docRef: p.docRef,
    }),
  verifyInBootstrap: (p, data) => {
    const srv = data.dividendRemits.find((r) => r.id === p.remittanceId);
    if (!srv) return false;
    return (srv.docRef ?? undefined) === (p.docRef || undefined);
  },
  dependsOn: (p, failedOp) =>
    failedOp.kind === 'dividend.create' && p.dividendId === failedOp.entityId,
};

export const dividendSyncHandlers = [
  dividendCreateHandler,
  dividendUpdateHandler,
  dividendDeleteHandler,
  dividendRemitCreateHandler,
  dividendRemitDeleteHandler,
  dividendRemitSetDocRefHandler,
] as const;
