import type { ThunkAction, UnknownAction } from '@reduxjs/toolkit';
import {
  getApiClient,
  hasCustomApiClient,
  isGasRuntime,
} from '../../../../../src/services/apiClient';
import {
  isApiError,
  type ApiError,
  type ApiResponse,
  type RawDividendRecord,
  type RawDividendRemittance,
} from '../../../../../src/services/apiTypes';
import { clearStoredToken } from '../../../../../src/services/tokenStorage';
import type { DividendRecord, TradeTransaction } from '../../../../../src/types/trade';
import {
  clearLedgerError,
  hydrateTrades,
  importTrades,
  clearAllTrades,
  setLedgerError,
  type TradeState,
} from '../../../../../src/store/tradeSlice';
import {
  clearAllDividends,
  hydrateDividends,
  importDividends,
  type DividendState,
} from '../../../../../src/store/dividendSlice';
import { hydrateLocks, type FilingState } from '../../../../../src/store/filingSlice';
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
  type SyncFailureNotice,
  type SyncOpKind,
  type SyncOpPayloadMap,
  type SyncState,
} from '../../../../../src/store/syncSlice';
import { authUnauthorized } from './events';
import type { OwningSlice, SnapshotApplyResult, SyncOpHandler } from './syncTypes';

export type { OwningSlice, SnapshotApplyResult, SyncDispatch, SyncOpHandler } from './syncTypes';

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

function toRawDividendRemit(remit: {
  id: string;
  dividendId: string;
  remitDate: string;
  amountUSD: number;
  remitFxRate: number;
  notes?: string;
  docRef?: string;
}): RawDividendRemittance {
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

type SyncOpHandlerMap = { [K in SyncOpKind]: SyncOpHandler<K> };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySyncOpHandler = SyncOpHandler<any>;

const registryStore = {} as Record<SyncOpKind, AnySyncOpHandler>;

export const SYNC_OP_REGISTRY: SyncOpHandlerMap = registryStore as SyncOpHandlerMap;

export function registerSyncHandlers(handlers: readonly AnySyncOpHandler[]): void {
  for (const handler of handlers) {
    registryStore[handler.kind as SyncOpKind] = handler;
  }
}

function getHandler<K extends SyncOpKind>(kind: K): SyncOpHandler<K> {
  return SYNC_OP_REGISTRY[kind];
}

interface SyncRootState {
  auth?: { status?: string };
  trade: TradeState;
  dividend: DividendState;
  filing: FilingState;
  sync: SyncState;
}

type SyncThunk<R = void> = ThunkAction<R, SyncRootState, unknown, UnknownAction>;

let retryDelaysMs = [500, 1500, 3500];

export function setSyncRetryDelaysForTest(delays: number[]): void {
  retryDelaysMs = [...delays];
}

function shouldUseRemoteApi(): boolean {
  return isGasRuntime() || hasCustomApiClient();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeOpId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `op_${crypto.randomUUID()}`;
  }
  return `op_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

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

export function applyOpToSnapshot(
  snapshot: ConfirmedLedgerSnapshot,
  op: PendingSyncOp,
): SnapshotApplyResult {
  const next = cloneSnapshot(snapshot);
  const handler = getHandler(op.kind) as SyncOpHandler<SyncOpKind>;
  return handler.applyToSnapshot(next, op.payload);
}

function isDirectlyDependentOnFailedOp(op: PendingSyncOp, failedOp: PendingSyncOp): boolean {
  if (op.entityId === failedOp.entityId && op.entityKey === failedOp.entityKey) {
    return true;
  }
  const handler = getHandler(op.kind) as SyncOpHandler<SyncOpKind>;
  return handler.dependsOn(op.payload, failedOp);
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

function hydrateSlicesFromSnapshot(
  dispatch: (action: UnknownAction) => unknown,
  snapshot: ConfirmedLedgerSnapshot,
  slices: Iterable<OwningSlice>,
  preserveYear = true,
): void {
  const target = new Set(slices);
  if (target.has('trade')) {
    dispatch(
      hydrateTrades({
        trades: snapshot.trades,
        remittances: snapshot.remittances,
        saleMetadata: snapshot.saleMetadata,
        preserveYear,
        preserveLedgerError: preserveYear,
      }),
    );
  }
  if (target.has('dividend')) {
    dispatch(
      hydrateDividends({
        dividends: snapshot.dividends,
        dividendRemits: snapshot.dividendRemits,
        preserveYear,
      }),
    );
  }
  if (target.has('filing')) {
    dispatch(hydrateLocks(snapshot.yearLocks));
  }
}

function collectAffectedSlices(ops: readonly PendingSyncOp[]): Set<OwningSlice> {
  const slices = new Set<OwningSlice>();
  for (const op of ops) {
    for (const s of getHandler(op.kind).owningSlices) {
      slices.add(s);
    }
  }
  return slices;
}

function isRetryableError(error: ApiError): boolean {
  return error.code === 'LOCK_TIMEOUT' || error.details?.transport === true;
}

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
    const currentHandler = getHandler(currentOp.kind) as SyncOpHandler<SyncOpKind>;
    dispatch(setInFlightOpId(currentOp.opId));

    let res: ApiResponse<unknown>;
    let attemptIndex = 0;

    while (true) {
      dispatch(incrementOpAttempts(currentOp.opId));
      res = await currentHandler.executeRpc(getApiClient(), currentOp.payload);

      if (!isApiError(res)) {
        break;
      }

      if (res.error.code === 'LOCK_TIMEOUT' && attemptIndex < retryDelaysMs.length) {
        const delay = retryDelaysMs[attemptIndex];
        attemptIndex += 1;
        await sleep(delay);
        const latestSync = getState().sync;
        if (!latestSync || !latestSync.queue.some((o) => o.opId === currentOp.opId)) {
          return;
        }
        continue;
      }

      break;
    }

    const latestSync = getState().sync;
    if (!latestSync || !latestSync.queue.some((o) => o.opId === currentOp.opId)) {
      return;
    }

    const isIdempotentConflict =
      isApiError(res) &&
      res.error.code === 'CONFLICT' &&
      Boolean(currentHandler.isCreate) &&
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

    if (apiError.code === 'UNAUTHORIZED') {
      const unsavedCount = latestSync.queue.length;
      clearStoredToken();
      dispatch(
        authUnauthorized({
          code: 'UNAUTHORIZED',
          message: apiError.message,
          unsavedCount,
        }),
      );
      return;
    }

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

        if (currentHandler.verifyInBootstrap(currentOp.payload, bootRes.data, currentOp.entityId)) {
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
          const affectedSlices =
            replayed.cascadedOps.length > 0
              ? (['trade', 'dividend', 'filing'] as const)
              : currentHandler.owningSlices;
          hydrateSlicesFromSnapshot(dispatch, replayed.snapshot, affectedSlices, true);
          continue;
        }

        const remaining = postBootSync.queue.filter((o) => o.opId !== currentOp.opId);
        const { snapshot, survivingQueue, cascadedOps } = selectiveReplay(
          serverSnapshot,
          remaining,
          currentOp,
        );
        const failureNotice: SyncFailureNotice = {
          id: `err_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          op: currentOp,
          rollbackKind: currentHandler.rollbackKind,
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
        hydrateSlicesFromSnapshot(
          dispatch,
          snapshot,
          collectAffectedSlices([currentOp, ...cascadedOps]),
          true,
        );
        continue;
      }
    }

    const remaining = latestSync.queue.filter((o) => o.opId !== currentOp.opId);
    const { snapshot, survivingQueue, cascadedOps } = selectiveReplay(
      latestSync.confirmedSnapshot,
      remaining,
      currentOp,
    );
    const failureNotice: SyncFailureNotice = {
      id: `err_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      op: currentOp,
      rollbackKind: currentHandler.rollbackKind,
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
    hydrateSlicesFromSnapshot(
      dispatch,
      snapshot,
      collectAffectedSlices([currentOp, ...cascadedOps]),
      true,
    );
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

    const handler = getHandler(op.kind);

    if (!shouldUseRemoteApi()) {
      handler.applyLocal(dispatch, op.payload);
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
      return;
    }

    const { snapshot } = selectiveReplay(getState().sync.confirmedSnapshot, afterQueue);
    hydrateSlicesFromSnapshot(dispatch, snapshot, handler.owningSlices, true);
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

function mergeDividendRemitsForBulk(
  existingRemits: RawDividendRemittance[],
  incomingDividends: DividendRecord[],
): { dividends: RawDividendRecord[]; dividendRemits: RawDividendRemittance[] } {
  const existingByDiv = new Map<string, RawDividendRemittance[]>();
  for (const r of existingRemits) {
    const list = existingByDiv.get(r.dividendId) ?? [];
    list.push(r);
    existingByDiv.set(r.dividendId, list);
  }
  const nextRemits: RawDividendRemittance[] = [];
  const nextDivs: RawDividendRecord[] = [];
  for (const d of incomingDividends) {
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
  return { dividends: nextDivs, dividendRemits: nextRemits };
}

const BULK_RPC_EXECUTORS: {
  [K in BulkSyncAction['kind']]: (
    client: ReturnType<typeof getApiClient>,
    action: Extract<BulkSyncAction, { kind: K }>,
  ) => Promise<ApiResponse<unknown>>;
} = {
  'trades.importBulk': (client, action) => client.tradesImportBulk({ trades: action.trades }),
  'trades.clearAll': (client) => client.tradesClearAll(),
  'dividends.importBulk': (client, action) =>
    client.dividendsImportBulk({ dividends: action.dividends }),
  'dividends.clearAll': (client) => client.dividendsClearAll(),
};

const BULK_OWNING_SLICES: Record<BulkSyncAction['kind'], readonly OwningSlice[]> = {
  'trades.importBulk': ['trade'],
  'trades.clearAll': ['trade'],
  'dividends.importBulk': ['dividend'],
  'dividends.clearAll': ['dividend'],
};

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
        const merged = mergeDividendRemitsForBulk(current.dividendRemits, action.dividends);
        current.dividends = merged.dividends;
        current.dividendRemits = merged.dividendRemits;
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
      const executor = BULK_RPC_EXECUTORS[action.kind] as (
        c: typeof client,
        a: BulkSyncAction,
      ) => Promise<ApiResponse<unknown>>;
      const res = await executor(client, action);

      if (isApiError(res)) {
        if (res.error.code === 'UNAUTHORIZED') {
          clearStoredToken();
          dispatch(authUnauthorized({ code: 'UNAUTHORIZED', message: res.error.message }));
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
        const resDividends =
          res.data &&
          typeof res.data === 'object' &&
          Array.isArray((res.data as { dividends?: DividendRecord[] }).dividends)
            ? (res.data as { dividends: DividendRecord[] }).dividends
            : null;

        if (resDividends && shouldUseRemoteApi()) {
          current.dividends = resDividends.map(toRawDividend);
          current.dividendRemits = resDividends.flatMap((d) =>
            (d.remittances ?? []).map(toRawDividendRemit),
          );
        } else {
          const merged = mergeDividendRemitsForBulk(current.dividendRemits, action.dividends);
          current.dividends = merged.dividends;
          current.dividendRemits = merged.dividendRemits;
        }
      } else if (action.kind === 'dividends.clearAll') {
        current.dividends = [];
        current.dividendRemits = [];
      }

      dispatch(updateConfirmedSnapshot(current));
      const pendingQueue = getState().sync?.queue ?? [];
      const targetSlices = new Set<OwningSlice>(BULK_OWNING_SLICES[action.kind]);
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
        hydrateSlicesFromSnapshot(dispatch, replayed.snapshot, targetSlices, true);
      } else {
        hydrateSlicesFromSnapshot(dispatch, current, targetSlices, true);
      }
      return { ok: true };
    } finally {
      dispatch(setBulkBusy(false));
    }
  };
}
