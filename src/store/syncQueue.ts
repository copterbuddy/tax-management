// ─── Serialized FIFO Optimistic Sync Queue & Rollback Engine ─────────────────
// Applies single-record CRUD mutations optimistically to Redux state (0ms),
// persists them sequentially to Google Apps Script in submission order, and
// handles LOCK_TIMEOUT backoff retry, CONFLICT-on-retry idempotency,
// transport-failure bootstrap reconciliation, and selective replay rollback.

import { createAction, type ThunkAction, type UnknownAction } from '@reduxjs/toolkit';
import { validateRemittance as validateDividendRemittance } from '../engine/dividendEngine';
import {
  applyReinvestedAmount,
  applyRemittance,
  computeAllRealizedGains,
  validateRemittance,
} from '../engine/fifoEngine';
import { getApiClient, hasCustomApiClient, isGasRuntime } from '../services/apiClient';
import {
  isApiError,
  type ApiError,
  type ApiResponse,
  type BootstrapData,
  type RawDividendRecord,
  type RawDividendRemittance,
  type SaleMetadata,
} from '../services/apiTypes';
import { clearStoredToken } from '../services/tokenStorage';
import type { DividendRecord, DividendRemittance, RemittanceRecord, TradeTransaction } from '../types/trade';
import {
  addTrade,
  clearAllTrades,
  clearLedgerError,
  deleteRemittance,
  deleteTrade,
  hydrateTrades,
  importTrades,
  setLedgerError,
  setReinvestedAmount,
  setRemittanceDocRef,
  updateRemittance,
  updateTrade,
  type TradeState,
} from './tradeSlice';
import {
  addDividend,
  addDividendRemittance,
  clearAllDividends,
  deleteDividend,
  hydrateDividends,
  importDividends,
  removeDividendRemittance,
  setDividendRemittanceDocRef,
  updateDividend,
  type DividendState,
} from './dividendSlice';
import {
  hydrateLocks,
  lockYear,
  unlockYear,
  type FilingState,
} from './filingSlice';
import {
  completeOp,
  createEmptySnapshot,
  dismissSyncError,
  enqueueOp,
  incrementOpAttempts,
  replaceQueueAfterFailure,
  setBulkBusy,
  setInFlightOpId,
  updateConfirmedSnapshot,
  type ConfirmedLedgerSnapshot,
  type PendingSyncOp,
  type RollbackOutcomeKind,
  type SyncFailureNotice,
  type SyncOpKind,
  type SyncOpPayloadMap,
  type SyncState,
} from './syncSlice';

const unauthorizedAction = createAction<{
  code: string;
  message: string;
  unsavedCount?: number;
}>('auth/unauthorized');

interface SyncRootState {
  sync: SyncState;
  trade?: TradeState;
  dividend?: DividendState;
  filing?: FilingState;
  auth?: { status?: string };
}

type SyncThunk<R = void> = ThunkAction<R, SyncRootState, unknown, UnknownAction>;

let retryDelaysMs = [800, 1600];

export function setSyncRetryDelaysForTest(delays: number[]): void {
  retryDelaysMs = delays;
}

function shouldUseRemoteApi(): boolean {
  return isGasRuntime() || hasCustomApiClient();
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeOpId(): string {
  return `op_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

// ─── Snapshot Helpers ────────────────────────────────────────────────────────

export function cloneSnapshot(s: ConfirmedLedgerSnapshot): ConfirmedLedgerSnapshot {
  return {
    trades: s.trades.map((t) => ({ ...t })),
    remittances: s.remittances.map((r) => ({ ...r })),
    saleMetadata: s.saleMetadata.map((m) => ({ ...m })),
    dividends: s.dividends.map((d) => ({ ...d })),
    dividendRemits: s.dividendRemits.map((r) => ({ ...r })),
    yearLocks: { ...s.yearLocks },
  };
}

function toRawDividend(record: DividendRecord): RawDividendRecord {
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

function toRawDividendRemit(remit: DividendRemittance): RawDividendRemittance {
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

export function applyOpToSnapshot(
  snapshot: ConfirmedLedgerSnapshot,
  op: PendingSyncOp,
): { ok: true; next: ConfirmedLedgerSnapshot } | { ok: false; reason: string } {
  const next = cloneSnapshot(snapshot);

  switch (op.kind) {
    case 'trade.create': {
      const trade = op.payload as TradeTransaction;
      if (!next.trades.some((t) => t.id === trade.id)) {
        next.trades.push({ ...trade });
      }
      try {
        computeAllRealizedGains(next.trades);
      } catch (err) {
        return { ok: false, reason: err instanceof Error ? err.message : 'FIFO lots conflict' };
      }
      return { ok: true, next };
    }
    case 'trade.update': {
      const trade = op.payload as TradeTransaction;
      const idx = next.trades.findIndex((t) => t.id === trade.id);
      if (idx === -1) return { ok: false, reason: 'Trade not found' };
      next.trades[idx] = { ...trade };
      try {
        computeAllRealizedGains(next.trades);
      } catch (err) {
        return { ok: false, reason: err instanceof Error ? err.message : 'FIFO lots conflict' };
      }
      return { ok: true, next };
    }
    case 'trade.delete': {
      const { id } = op.payload as SyncOpPayloadMap['trade.delete'];
      const target = next.trades.find((t) => t.id === id);
      if (target?.type === 'SELL' && next.remittances.some((r) => r.sellTradeId === id)) {
        return { ok: false, reason: 'Cannot delete a SELL trade that has recorded remittances' };
      }
      next.trades = next.trades.filter((t) => t.id !== id);
      if (target?.type === 'BUY') {
        try {
          computeAllRealizedGains(next.trades);
        } catch (err) {
          return {
            ok: false,
            reason: err instanceof Error ? err.message : 'Cannot delete BUY trade: FIFO lots conflict',
          };
        }
      }
      next.remittances = next.remittances.filter((r) => r.sellTradeId !== id);
      next.saleMetadata = next.saleMetadata.filter((m) => m.sellTradeId !== id);
      return { ok: true, next };
    }
    case 'remit.create': {
      const remit = op.payload as RemittanceRecord;
      const parentTrade = next.trades.find((t) => t.id === remit.sellTradeId && t.type === 'SELL');
      if (!parentTrade) {
        return { ok: false, reason: 'Parent sell trade not found' };
      }
      if (remit.remitDate < parentTrade.date) {
        return { ok: false, reason: `Remittance date cannot be earlier than sell date (${parentTrade.date})` };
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
            targetGain = applyReinvestedAmount(targetGain, Math.min(meta.reinvestedUSD, targetGain.remainingProceedsUSD));
          }
          const check = validateRemittance(targetGain, remit);
          if (!check.valid) {
            return { ok: false, reason: check.message ?? 'Remittance exceeds remaining proceeds' };
          }
        } catch (err) {
          return { ok: false, reason: err instanceof Error ? err.message : 'Invalid remittance' };
        }
        next.remittances.push({ ...remit });
      }
      return { ok: true, next };
    }
    case 'remit.update': {
      const remit = op.payload as RemittanceRecord;
      const idx = next.remittances.findIndex((r) => r.id === remit.id);
      if (idx === -1) return { ok: false, reason: 'Remittance not found' };
      next.remittances[idx] = { ...remit };
      return { ok: true, next };
    }
    case 'remit.delete': {
      const { id } = op.payload as SyncOpPayloadMap['remit.delete'];
      next.remittances = next.remittances.filter((r) => r.id !== id);
      return { ok: true, next };
    }
    case 'remit.setDocRef': {
      const { remittanceId, docRef } = op.payload as SyncOpPayloadMap['remit.setDocRef'];
      const target = next.remittances.find((r) => r.id === remittanceId);
      if (!target) return { ok: false, reason: 'Remittance not found' };
      target.docRef = docRef;
      return { ok: true, next };
    }
    case 'saleMeta.reinvested': {
      const { sellTradeId, amountUSD, note } = op.payload as SyncOpPayloadMap['saleMeta.reinvested'];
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
      const finalNote = cleanNote !== undefined ? (cleanNote || undefined) : existing?.note;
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
    }
    case 'dividend.create': {
      const record = op.payload as DividendRecord;
      if (!next.dividends.some((d) => d.id === record.id)) {
        next.dividends.push(toRawDividend(record));
      }
      return { ok: true, next };
    }
    case 'dividend.update': {
      const record = op.payload as DividendRecord;
      const idx = next.dividends.findIndex((d) => d.id === record.id);
      if (idx === -1) return { ok: false, reason: 'Dividend not found' };
      next.dividends[idx] = toRawDividend(record);
      return { ok: true, next };
    }
    case 'dividend.delete': {
      const { id } = op.payload as SyncOpPayloadMap['dividend.delete'];
      next.dividends = next.dividends.filter((d) => d.id !== id);
      next.dividendRemits = next.dividendRemits.filter((r) => r.dividendId !== id);
      return { ok: true, next };
    }
    case 'dividendRemit.create': {
      const remit = op.payload as DividendRemittance;
      const parentDiv = next.dividends.find((d) => d.id === remit.dividendId);
      if (!parentDiv) {
        return { ok: false, reason: 'Parent dividend not found' };
      }
      if (remit.remitDate < parentDiv.date) {
        return { ok: false, reason: `Dividend remittance date cannot be earlier than ${parentDiv.date}` };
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
          return { ok: false, reason: check.message ?? 'Dividend remittance exceeds remaining net amount' };
        }
        next.dividendRemits.push(toRawDividendRemit(remit));
      }
      return { ok: true, next };
    }
    case 'dividendRemit.delete': {
      const { remittanceId } = op.payload as SyncOpPayloadMap['dividendRemit.delete'];
      next.dividendRemits = next.dividendRemits.filter((r) => r.id !== remittanceId);
      return { ok: true, next };
    }
    case 'dividendRemit.setDocRef': {
      const { remittanceId, docRef } = op.payload as SyncOpPayloadMap['dividendRemit.setDocRef'];
      const target = next.dividendRemits.find((r) => r.id === remittanceId);
      if (!target) return { ok: false, reason: 'Dividend remittance not found' };
      target.docRef = docRef;
      return { ok: true, next };
    }
    case 'yearLock.lock': {
      const { year, lockedAt, figures } = op.payload as SyncOpPayloadMap['yearLock.lock'];
      next.yearLocks[year] = { lockedAt, figures };
      return { ok: true, next };
    }
    case 'yearLock.unlock': {
      const { year } = op.payload as SyncOpPayloadMap['yearLock.unlock'];
      delete next.yearLocks[year];
      return { ok: true, next };
    }
  }
}

function isDirectlyDependentOnFailedOp(op: PendingSyncOp, failedOp: PendingSyncOp): boolean {
  if (op.entityId === failedOp.entityId && op.entityKey === failedOp.entityKey) {
    return true;
  }
  if (failedOp.kind === 'trade.create') {
    const failedTradeId = failedOp.entityId;
    if (
      op.kind === 'remit.create' ||
      op.kind === 'remit.update' ||
      op.kind === 'remit.delete' ||
      op.kind === 'remit.setDocRef' ||
      op.kind === 'saleMeta.reinvested'
    ) {
      const p = op.payload as { sellTradeId?: string };
      if (p.sellTradeId === failedTradeId) return true;
    }
  }
  if (failedOp.kind === 'dividend.create') {
    const failedDivId = failedOp.entityId;
    if (
      op.kind === 'dividendRemit.create' ||
      op.kind === 'dividendRemit.delete' ||
      op.kind === 'dividendRemit.setDocRef'
    ) {
      const p = op.payload as { dividendId?: string };
      if (p.dividendId === failedDivId) return true;
    }
  }
  return false;
}

export function selectiveReplay(
  confirmed: ConfirmedLedgerSnapshot,
  remainingQueue: PendingSyncOp[],
  failedOp?: PendingSyncOp,
): {
  snapshot: ConfirmedLedgerSnapshot;
  survivingQueue: PendingSyncOp[];
  cascadedOps: PendingSyncOp[];
} {
  let working = cloneSnapshot(confirmed);
  const survivingQueue: PendingSyncOp[] = [];
  const cascadedOps: PendingSyncOp[] = [];

  for (const op of remainingQueue) {
    if (failedOp && isDirectlyDependentOnFailedOp(op, failedOp)) {
      cascadedOps.push(op);
      continue;
    }
    const applied = applyOpToSnapshot(working, op);
    if (!applied.ok) {
      cascadedOps.push(op);
      continue;
    }
    working = applied.next;
    survivingQueue.push(op);
  }

  return { snapshot: working, survivingQueue, cascadedOps };
}

function hydrateAllSlicesFromSnapshot(
  dispatch: (action: UnknownAction) => unknown,
  snapshot: ConfirmedLedgerSnapshot,
  preserveYear = true,
): void {
  dispatch(
    hydrateTrades({
      trades: snapshot.trades,
      remittances: snapshot.remittances,
      saleMetadata: snapshot.saleMetadata,
      preserveYear,
      preserveLedgerError: preserveYear,
    }),
  );
  dispatch(
    hydrateDividends({
      dividends: snapshot.dividends,
      dividendRemits: snapshot.dividendRemits,
      preserveYear,
    }),
  );
  dispatch(hydrateLocks(snapshot.yearLocks));
}

function getRollbackOutcomeKind(kind: SyncOpKind): RollbackOutcomeKind {
  switch (kind) {
    case 'trade.create':
    case 'remit.create':
    case 'dividend.create':
    case 'dividendRemit.create':
      return 'removed';
    case 'trade.delete':
    case 'remit.delete':
    case 'dividend.delete':
    case 'dividendRemit.delete':
      return 'restoredDelete';
    case 'yearLock.lock':
    case 'yearLock.unlock':
      return 'restoredLock';
    default:
      return 'restoredEdit';
  }
}

function isCreateKind(kind: SyncOpKind): boolean {
  return (
    kind === 'trade.create' ||
    kind === 'remit.create' ||
    kind === 'dividend.create' ||
    kind === 'dividendRemit.create'
  );
}

function isRetryableError(error: ApiError): boolean {
  return (
    error.code !== 'VALIDATION_ERROR' &&
    error.code !== 'FORBIDDEN' &&
    error.code !== 'UNAUTHORIZED'
  );
}

async function executeRemoteRpc(op: PendingSyncOp): Promise<ApiResponse<unknown>> {
  const client = getApiClient();
  switch (op.kind) {
    case 'trade.create':
      return client.tradesCreate(op.payload as TradeTransaction);
    case 'trade.update':
      return client.tradesUpdate(op.payload as TradeTransaction);
    case 'trade.delete':
      return client.tradesDelete(op.payload as SyncOpPayloadMap['trade.delete']);
    case 'remit.create':
      return client.remittancesCreate(op.payload as RemittanceRecord);
    case 'remit.update':
      return client.remittancesUpdate(op.payload as RemittanceRecord);
    case 'remit.delete':
      return client.remittancesDelete(op.payload as SyncOpPayloadMap['remit.delete']);
    case 'remit.setDocRef': {
      const p = op.payload as SyncOpPayloadMap['remit.setDocRef'];
      return client.remittancesSetDocRef({
        id: p.remittanceId,
        sellTradeId: p.sellTradeId,
        docRef: p.docRef,
      });
    }
    case 'saleMeta.reinvested': {
      const p = op.payload as SyncOpPayloadMap['saleMeta.reinvested'];
      return client.saleMetaUpsert({
        sellTradeId: p.sellTradeId,
        reinvestedUSD: p.amountUSD,
        ...(p.note !== undefined ? { note: p.note } : {}),
      });
    }
    case 'dividend.create':
      return client.dividendsCreate(op.payload as DividendRecord);
    case 'dividend.update':
      return client.dividendsUpdate(op.payload as DividendRecord);
    case 'dividend.delete':
      return client.dividendsDelete(op.payload as SyncOpPayloadMap['dividend.delete']);
    case 'dividendRemit.create':
      return client.dividendRemitsCreate(op.payload as DividendRemittance);
    case 'dividendRemit.delete': {
      const p = op.payload as SyncOpPayloadMap['dividendRemit.delete'];
      return client.dividendRemitsDelete({
        id: p.remittanceId,
        dividendId: p.dividendId,
      });
    }
    case 'dividendRemit.setDocRef': {
      const p = op.payload as SyncOpPayloadMap['dividendRemit.setDocRef'];
      return client.dividendRemitsSetDocRef({
        id: p.remittanceId,
        dividendId: p.dividendId,
        docRef: p.docRef,
      });
    }
    case 'yearLock.lock':
      return client.yearLocksLock(op.payload as SyncOpPayloadMap['yearLock.lock']);
    case 'yearLock.unlock':
      return client.yearLocksUnlock(op.payload as SyncOpPayloadMap['yearLock.unlock']);
  }
}

function approxEqual(a: number | undefined, b: number | undefined): boolean {
  if (a === undefined && b === undefined) return true;
  if (a === undefined || b === undefined) return false;
  return Math.abs(a - b) <= 1e-6;
}

function isOpConfirmedInBootstrap(op: PendingSyncOp, data: BootstrapData): boolean {
  switch (op.kind) {
    case 'trade.create':
      return data.trades.some((t) => t.id === op.entityId);
    case 'trade.update': {
      const p = op.payload as TradeTransaction;
      const srv = data.trades.find((t) => t.id === p.id);
      if (!srv) return false;
      return (
        srv.date === p.date &&
        srv.symbol.toUpperCase() === p.symbol.trim().toUpperCase() &&
        srv.type === p.type &&
        srv.provider === p.provider &&
        approxEqual(srv.quantity, p.quantity) &&
        approxEqual(srv.priceUSD, p.priceUSD) &&
        approxEqual(srv.grossAmountUSD, p.grossAmountUSD) &&
        approxEqual(srv.commissionUSD, p.commissionUSD) &&
        approxEqual(srv.exchangeFeeUSD, p.exchangeFeeUSD) &&
        approxEqual(srv.tafFeeUSD, p.tafFeeUSD) &&
        approxEqual(srv.commissionRebateUSD, p.commissionRebateUSD) &&
        approxEqual(srv.vatUSD, p.vatUSD) &&
        (srv.notes ?? undefined) === (p.notes ?? undefined)
      );
    }
    case 'trade.delete':
      return !data.trades.some((t) => t.id === op.entityId);
    case 'remit.create':
      return data.remittances.some((r) => r.id === op.entityId);
    case 'remit.update': {
      const p = op.payload as RemittanceRecord;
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
    }
    case 'remit.delete':
      return !data.remittances.some((r) => r.id === op.entityId);
    case 'remit.setDocRef': {
      const p = op.payload as SyncOpPayloadMap['remit.setDocRef'];
      const srv = data.remittances.find((r) => r.id === p.remittanceId);
      if (!srv) return false;
      return (srv.docRef ?? undefined) === (p.docRef || undefined);
    }
    case 'saleMeta.reinvested': {
      const p = op.payload as SyncOpPayloadMap['saleMeta.reinvested'];
      const srv = data.saleMetadata.find((m) => m.sellTradeId === p.sellTradeId);
      const cleanNote = p.note !== undefined ? p.note.trim() : undefined;
      if (p.amountUSD === 0 && (cleanNote === undefined || cleanNote === '')) {
        return !srv || ((srv.reinvestedUSD ?? 0) === 0 && !srv.note);
      }
      if (!srv) return false;
      if (!approxEqual(srv.reinvestedUSD ?? 0, p.amountUSD)) return false;
      if (cleanNote !== undefined && (srv.note ?? '') !== cleanNote) return false;
      return true;
    }
    case 'dividend.create':
      return data.dividends.some((d) => d.id === op.entityId);
    case 'dividend.update': {
      const p = op.payload as DividendRecord;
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
    }
    case 'dividend.delete':
      return !data.dividends.some((d) => d.id === op.entityId);
    case 'dividendRemit.create':
      return data.dividendRemits.some((r) => r.id === op.entityId);
    case 'dividendRemit.delete':
      return !data.dividendRemits.some((r) => r.id === op.entityId);
    case 'dividendRemit.setDocRef': {
      const p = op.payload as SyncOpPayloadMap['dividendRemit.setDocRef'];
      const srv = data.dividendRemits.find((r) => r.id === p.remittanceId);
      if (!srv) return false;
      return (srv.docRef ?? undefined) === (p.docRef || undefined);
    }
    case 'yearLock.lock': {
      const p = op.payload as SyncOpPayloadMap['yearLock.lock'];
      const lock = data.yearLocks[p.year];
      if (!lock) return false;
      return (
        lock.lockedAt === p.lockedAt &&
        lock.figures.year === p.figures.year &&
        approxEqual(lock.figures.dividendGrossTHB, p.figures.dividendGrossTHB) &&
        approxEqual(lock.figures.dividendCreditTHB, p.figures.dividendCreditTHB) &&
        approxEqual(lock.figures.capitalGainTHB, p.figures.capitalGainTHB) &&
        approxEqual(lock.figures.totalAssessableTHB, p.figures.totalAssessableTHB) &&
        approxEqual(lock.figures.remittedUSD, p.figures.remittedUSD)
      );
    }
    case 'yearLock.unlock': {
      const { year } = op.payload as SyncOpPayloadMap['yearLock.unlock'];
      return !data.yearLocks[year];
    }
  }
}

function applyOpLocallyToDomainSlice(
  dispatch: (action: UnknownAction) => unknown,
  op: PendingSyncOp,
): void {
  switch (op.kind) {
    case 'trade.create':
      dispatch(addTrade(op.payload as TradeTransaction));
      break;
    case 'trade.update':
      dispatch(updateTrade(op.payload as TradeTransaction));
      break;
    case 'trade.delete':
      dispatch(deleteTrade((op.payload as SyncOpPayloadMap['trade.delete']).id));
      break;
    case 'remit.create':
      dispatch({ type: 'trade/addRemittance', payload: op.payload });
      break;
    case 'remit.update':
      dispatch(updateRemittance(op.payload as RemittanceRecord));
      break;
    case 'remit.delete':
      dispatch(deleteRemittance(op.payload as SyncOpPayloadMap['remit.delete']));
      break;
    case 'remit.setDocRef':
      dispatch(setRemittanceDocRef(op.payload as SyncOpPayloadMap['remit.setDocRef']));
      break;
    case 'saleMeta.reinvested': {
      const p = op.payload as SyncOpPayloadMap['saleMeta.reinvested'];
      dispatch(
        setReinvestedAmount({
          sellTradeId: p.sellTradeId,
          amountUSD: p.amountUSD,
          ...(p.note !== undefined ? { note: p.note } : {}),
        }),
      );
      break;
    }
    case 'dividend.create':
      dispatch(addDividend(op.payload as DividendRecord));
      break;
    case 'dividend.update':
      dispatch(updateDividend(op.payload as DividendRecord));
      break;
    case 'dividend.delete':
      dispatch(deleteDividend((op.payload as SyncOpPayloadMap['dividend.delete']).id));
      break;
    case 'dividendRemit.create':
      dispatch(addDividendRemittance(op.payload as DividendRemittance));
      break;
    case 'dividendRemit.delete':
      dispatch(removeDividendRemittance(op.payload as SyncOpPayloadMap['dividendRemit.delete']));
      break;
    case 'dividendRemit.setDocRef':
      dispatch(setDividendRemittanceDocRef(op.payload as SyncOpPayloadMap['dividendRemit.setDocRef']));
      break;
    case 'yearLock.lock': {
      const p = op.payload as SyncOpPayloadMap['yearLock.lock'];
      dispatch(lockYear({ year: p.year, figures: p.figures }));
      break;
    }
    case 'yearLock.unlock':
      dispatch(unlockYear((op.payload as SyncOpPayloadMap['yearLock.unlock']).year));
      break;
  }
}

// ─── Per-Store Worker Coordinator ────────────────────────────────────────────

interface WorkerSlot {
  running: Promise<void> | null;
}

const workerSlots = new WeakMap<object, WorkerSlot>();

function getWorkerSlot(getState: () => SyncRootState): WorkerSlot {
  let slot = workerSlots.get(getState);
  if (!slot) {
    slot = { running: null };
    workerSlots.set(getState, slot);
  }
  return slot;
}

async function runWorkerLoop(
  dispatch: (action: UnknownAction) => unknown,
  getState: () => SyncRootState,
): Promise<void> {
  while (true) {
    const syncState = getState().sync;
    if (!syncState || syncState.queue.length === 0) {
      dispatch(setInFlightOpId(null));
      getWorkerSlot(getState).running = null;
      return;
    }

    const currentOp = syncState.queue[0];
    dispatch(setInFlightOpId(currentOp.opId));

    let res: ApiResponse<unknown> | null = null;
    let attemptIndex = 0;

    while (true) {
      dispatch(incrementOpAttempts(currentOp.opId));
      res = await executeRemoteRpc(currentOp);

      if (!isApiError(res)) {
        break;
      }

      if (res.error.code === 'LOCK_TIMEOUT' && attemptIndex < retryDelaysMs.length) {
        const delay = retryDelaysMs[attemptIndex];
        attemptIndex += 1;
        await sleep(delay);
        // Check if queue was aborted (e.g. UNAUTHORIZED or reset) during backoff
        const latestSync = getState().sync;
        if (!latestSync || !latestSync.queue.some((o) => o.opId === currentOp.opId)) {
          return;
        }
        continue;
      }

      break;
    }

    // Re-check queue existence after async await
    const latestSync = getState().sync;
    if (!latestSync || !latestSync.queue.some((o) => o.opId === currentOp.opId)) {
      return;
    }

    // 1. Success OR idempotent CONFLICT only on automatic retry after ambiguous outcome
    const isIdempotentConflict =
      isApiError(res) &&
      res.error.code === 'CONFLICT' &&
      isCreateKind(currentOp.kind) &&
      currentOp.retryReason !== 'manual' &&
      (attemptIndex > 0 || currentOp.retryReason === 'auto');

    if (!isApiError(res) || isIdempotentConflict) {
      const applied = applyOpToSnapshot(latestSync.confirmedSnapshot, currentOp);
      const nextConfirmed = applied.ok ? applied.next : latestSync.confirmedSnapshot;
      dispatch(
        completeOp({
          opId: currentOp.opId,
          confirmedSnapshot: nextConfirmed,
          now: Date.now(),
        }),
      );
      continue;
    }

    const apiError = res.error;

    // 2. UNAUTHORIZED: abort entire queue and notify authSlice with unsaved count
    if (apiError.code === 'UNAUTHORIZED') {
      const unsavedCount = latestSync.queue.length;
      clearStoredToken();
      dispatch(
        unauthorizedAction({
          code: 'UNAUTHORIZED',
          message: apiError.message,
          unsavedCount,
        }),
      );
      return;
    }

    // 3. Uncertain transport failure: reconcile via bootstrap.loadAll()
    if (apiError.details?.transport === true) {
      const bootRes = await getApiClient().bootstrapLoadAll();
      const postBootSync = getState().sync;
      if (!postBootSync || !postBootSync.queue.some((o) => o.opId === currentOp.opId)) {
        return;
      }

      if (!isApiError(bootRes)) {
        const serverSnapshot: ConfirmedLedgerSnapshot = {
          trades: bootRes.data.trades,
          remittances: bootRes.data.remittances,
          saleMetadata: bootRes.data.saleMetadata,
          dividends: bootRes.data.dividends,
          dividendRemits: bootRes.data.dividendRemits,
          yearLocks: bootRes.data.yearLocks,
        };

        if (isOpConfirmedInBootstrap(currentOp, bootRes.data)) {
          dispatch(
            completeOp({
              opId: currentOp.opId,
              confirmedSnapshot: serverSnapshot,
              now: Date.now(),
            }),
          );
          const remaining = getState().sync.queue;
          const replayed = selectiveReplay(serverSnapshot, remaining);
          if (replayed.survivingQueue.length !== remaining.length) {
            dispatch(
              replaceQueueAfterFailure({
                queue: replayed.survivingQueue,
                confirmedSnapshot: serverSnapshot,
              }),
            );
          }
          hydrateAllSlicesFromSnapshot(dispatch, replayed.snapshot, true);
          continue;
        }

        // Absent on server -> rollback + error dialog
        const remaining = postBootSync.queue.filter((o) => o.opId !== currentOp.opId);
        const { snapshot, survivingQueue, cascadedOps } = selectiveReplay(
          serverSnapshot,
          remaining,
          currentOp,
        );
        const failureNotice: SyncFailureNotice = {
          id: `err_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          op: currentOp,
          rollbackKind: getRollbackOutcomeKind(currentOp.kind),
          error: apiError,
          retryable: true,
          cascadedLabels: cascadedOps.map((c) => c.label),
          createdAt: new Date().toISOString(),
        };
        dispatch(
          replaceQueueAfterFailure({
            queue: survivingQueue,
            confirmedSnapshot: serverSnapshot,
            failureNotice,
          }),
        );
        hydrateAllSlicesFromSnapshot(dispatch, snapshot, true);
        continue;
      }
      // If bootstrapLoadAll also failed, fall through to definite rollback with retryable: true
    }

    // 4. Definite server failure: rollback via selective replay & surface SyncErrorDialog
    const remaining = latestSync.queue.filter((o) => o.opId !== currentOp.opId);
    const { snapshot, survivingQueue, cascadedOps } = selectiveReplay(
      latestSync.confirmedSnapshot,
      remaining,
      currentOp,
    );
    const failureNotice: SyncFailureNotice = {
      id: `err_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      op: currentOp,
      rollbackKind: getRollbackOutcomeKind(currentOp.kind),
      error: apiError,
      retryable: isRetryableError(apiError),
      cascadedLabels: cascadedOps.map((c) => c.label),
      createdAt: new Date().toISOString(),
    };
    dispatch(
      replaceQueueAfterFailure({
        queue: survivingQueue,
        confirmedSnapshot: latestSync.confirmedSnapshot,
        failureNotice,
      }),
    );
    hydrateAllSlicesFromSnapshot(dispatch, snapshot, true);
  }
}

function ensureWorkerRunning(
  dispatch: (action: UnknownAction) => unknown,
  getState: () => SyncRootState,
): Promise<void> {
  const slot = getWorkerSlot(getState);
  if (!slot.running) {
    slot.running = runWorkerLoop(dispatch, getState).finally(() => {
      slot.running = null;
      const syncState = getState().sync;
      if (
        syncState &&
        syncState.queue.length > 0 &&
        shouldUseRemoteApi() &&
        getState().auth?.status !== 'unauthenticated'
      ) {
        void ensureWorkerRunning(dispatch, getState);
      }
    });
  }
  return slot.running;
}

// ─── Public Thunks ───────────────────────────────────────────────────────────

export interface EnqueueOptimisticInput<K extends SyncOpKind = SyncOpKind> {
  kind: K;
  entityKey: string;
  relatedKeys?: string[];
  entityId: string;
  label: string;
  payload: SyncOpPayloadMap[K];
  isRetry?: boolean;
  retryReason?: 'auto' | 'manual';
}

export function enqueueOptimisticOp<K extends SyncOpKind>(
  input: EnqueueOptimisticInput<K>,
): SyncThunk<void> {
  return (dispatch, getState) => {
    const op: PendingSyncOp<K> = {
      opId: makeOpId(),
      kind: input.kind,
      entityKey: input.entityKey,
      relatedKeys: input.relatedKeys,
      entityId: input.entityId,
      label: input.label,
      payload: input.payload,
      attempts: 0,
      isRetry: input.isRetry,
      retryReason: input.retryReason,
    };

    if (!shouldUseRemoteApi()) {
      applyOpLocallyToDomainSlice(dispatch, op);
      return;
    }

    if (op.kind === 'saleMeta.reinvested') {
      const projected = selectiveReplay(
        getState().sync.confirmedSnapshot,
        getState().sync.queue,
      ).snapshot;
      const check = applyOpToSnapshot(projected, op);
      if (!check.ok) {
        dispatch(setLedgerError({ code: 'reinvestedExceedsBalance' }));
        return;
      }
    }

    const beforeQueue = getState().sync.queue;
    dispatch(enqueueOp(op));
    const afterQueue = getState().sync.queue;
    if (afterQueue === beforeQueue) {
      // Identical duplicate — ignored
      return;
    }

    const { snapshot } = selectiveReplay(getState().sync.confirmedSnapshot, afterQueue);
    hydrateAllSlicesFromSnapshot(dispatch, snapshot, true);
    if (op.kind === 'saleMeta.reinvested') {
      dispatch(clearLedgerError());
    }
    void ensureWorkerRunning(dispatch, getState);
  };
}

export function retryFailedSyncOp(noticeId: string): SyncThunk<void> {
  return (dispatch, getState) => {
    const notice = getState().sync.errorQueue.find((e) => e.id === noticeId);
    if (!notice) return;
    dispatch(dismissSyncError(noticeId));
    dispatch(
      enqueueOptimisticOp({
        kind: notice.op.kind,
        entityKey: notice.op.entityKey,
        relatedKeys: notice.op.relatedKeys,
        entityId: notice.op.entityId,
        label: notice.op.label,
        payload: notice.op.payload,
        isRetry: true,
        retryReason: notice.error.details?.transport ? 'auto' : 'manual',
      }),
    );
  };
}

export function drainSyncQueue(): SyncThunk<Promise<boolean>> {
  return async (dispatch, getState) => {
    if (!shouldUseRemoteApi()) {
      const s = getState().sync;
      return (s?.queue.length ?? 0) === 0 && (s?.errorQueue.length ?? 0) === 0;
    }
    const slot = getWorkerSlot(getState);
    if (slot.running) {
      await slot.running;
    } else if (getState().sync.queue.length > 0) {
      await ensureWorkerRunning(dispatch, getState);
    }
    const post = getState();
    return (
      post.auth?.status !== 'unauthenticated' &&
      (post.sync?.queue.length ?? 0) === 0 &&
      (post.sync?.errorQueue.length ?? 0) === 0
    );
  };
}

export type BulkSyncAction =
  | { kind: 'trades.importBulk'; trades: TradeTransaction[] }
  | { kind: 'trades.clearAll' }
  | { kind: 'dividends.importBulk'; dividends: DividendRecord[] }
  | { kind: 'dividends.clearAll' };

export function runBulkSyncAction(
  action: BulkSyncAction,
): SyncThunk<Promise<{ ok: true } | { ok: false; error: ApiError }>> {
  return async (dispatch, getState) => {
    if (!shouldUseRemoteApi()) {
      const current = cloneSnapshot(getState().sync?.confirmedSnapshot ?? createEmptySnapshot());
      if (action.kind === 'trades.importBulk') {
        dispatch(importTrades(action.trades));
        const survivingIds = new Set(action.trades.map((t) => t.id));
        current.trades = action.trades.map((t) => ({ ...t }));
        current.remittances = current.remittances.filter((r) => survivingIds.has(r.sellTradeId));
        current.saleMetadata = current.saleMetadata.filter((m) => survivingIds.has(m.sellTradeId));
      } else if (action.kind === 'trades.clearAll') {
        dispatch(clearAllTrades());
        current.trades = [];
        current.remittances = [];
        current.saleMetadata = [];
      } else if (action.kind === 'dividends.importBulk') {
        dispatch(importDividends(action.dividends));
        const existingByDiv = new Map<string, RawDividendRemittance[]>();
        for (const r of current.dividendRemits) {
          const list = existingByDiv.get(r.dividendId) ?? [];
          list.push(r);
          existingByDiv.set(r.dividendId, list);
        }
        const nextRemits: RawDividendRemittance[] = [];
        const nextDivs: RawDividendRecord[] = [];
        for (const d of action.dividends) {
          nextDivs.push(toRawDividend(d));
          const byId = new Map<string, RawDividendRemittance>();
          for (const ex of existingByDiv.get(d.id) ?? []) byId.set(ex.id, ex);
          for (const inc of d.remittances ?? []) {
            const prev = byId.get(inc.id);
            const rawInc = toRawDividendRemit(inc);
            byId.set(inc.id, {
              ...rawInc,
              ...(rawInc.docRef === undefined && prev?.docRef ? { docRef: prev.docRef } : {}),
            });
          }
          nextRemits.push(...Array.from(byId.values()));
        }
        current.dividends = nextDivs;
        current.dividendRemits = nextRemits;
      } else if (action.kind === 'dividends.clearAll') {
        dispatch(clearAllDividends());
        current.dividends = [];
        current.dividendRemits = [];
      }
      dispatch(updateConfirmedSnapshot(current));
      return { ok: true };
    }

    await dispatch(drainSyncQueue());
    dispatch(setBulkBusy(true));
    try {
      const client = getApiClient();
      let res: ApiResponse<unknown>;
      switch (action.kind) {
        case 'trades.importBulk':
          res = await client.tradesImportBulk({ trades: action.trades });
          break;
        case 'trades.clearAll':
          res = await client.tradesClearAll();
          break;
        case 'dividends.importBulk':
          res = await client.dividendsImportBulk({ dividends: action.dividends });
          break;
        case 'dividends.clearAll':
          res = await client.dividendsClearAll();
          break;
      }

      if (isApiError(res)) {
        if (res.error.code === 'UNAUTHORIZED') {
          clearStoredToken();
          dispatch(unauthorizedAction({ code: 'UNAUTHORIZED', message: res.error.message }));
        }
        return { ok: false, error: res.error };
      }

      const current = cloneSnapshot(getState().sync?.confirmedSnapshot ?? createEmptySnapshot());
      if (action.kind === 'trades.importBulk') {
        const survivingIds = new Set(action.trades.map((t) => t.id));
        current.trades = action.trades.map((t) => ({ ...t }));
        current.remittances = current.remittances.filter((r) => survivingIds.has(r.sellTradeId));
        current.saleMetadata = current.saleMetadata.filter((m) => survivingIds.has(m.sellTradeId));
      } else if (action.kind === 'trades.clearAll') {
        current.trades = [];
        current.remittances = [];
        current.saleMetadata = [];
      } else if (action.kind === 'dividends.importBulk') {
        const resDividends = (
          res.data &&
          typeof res.data === 'object' &&
          Array.isArray((res.data as { dividends?: DividendRecord[] }).dividends)
        )
          ? (res.data as { dividends: DividendRecord[] }).dividends
          : null;

        if (resDividends && shouldUseRemoteApi()) {
          current.dividends = resDividends.map(toRawDividend);
          current.dividendRemits = resDividends.flatMap((d) =>
            (d.remittances ?? []).map(toRawDividendRemit),
          );
        } else {
          const existingByDiv = new Map<string, RawDividendRemittance[]>();
          for (const r of current.dividendRemits) {
            const list = existingByDiv.get(r.dividendId) ?? [];
            list.push(r);
            existingByDiv.set(r.dividendId, list);
          }
          const nextRemits: RawDividendRemittance[] = [];
          const nextDivs: RawDividendRecord[] = [];
          for (const d of action.dividends) {
            nextDivs.push(toRawDividend(d));
            const byId = new Map<string, RawDividendRemittance>();
            for (const ex of existingByDiv.get(d.id) ?? []) {
              byId.set(ex.id, ex);
            }
            for (const inc of d.remittances ?? []) {
              const prev = byId.get(inc.id);
              const rawInc = toRawDividendRemit(inc);
              byId.set(inc.id, {
                ...rawInc,
                ...(rawInc.docRef === undefined && prev?.docRef ? { docRef: prev.docRef } : {}),
              });
            }
            nextRemits.push(...Array.from(byId.values()));
          }
          current.dividends = nextDivs;
          current.dividendRemits = nextRemits;
        }
      } else if (action.kind === 'dividends.clearAll') {
        current.dividends = [];
        current.dividendRemits = [];
      }

      dispatch(updateConfirmedSnapshot(current));
      const pendingQueue = getState().sync?.queue ?? [];
      if (pendingQueue.length > 0) {
        const replayed = selectiveReplay(current, pendingQueue);
        if (replayed.survivingQueue.length !== pendingQueue.length) {
          dispatch(
            replaceQueueAfterFailure({
              queue: replayed.survivingQueue,
              confirmedSnapshot: current,
            }),
          );
        }
        hydrateAllSlicesFromSnapshot(dispatch, replayed.snapshot, true);
      } else {
        hydrateAllSlicesFromSnapshot(dispatch, current, true);
      }
      return { ok: true };
    } finally {
      dispatch(setBulkBusy(false));
    }
  };
}
