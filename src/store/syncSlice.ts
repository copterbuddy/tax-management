// ─── Optimistic Sync Slice ───────────────────────────────────────────────────
// Holds the server-confirmed ledger snapshot, serialized FIFO mutation queue,
// scoped pending entity keys, bulk-busy flag, and blocking error recovery queue.

import { createAction, createSelector, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type {
  DividendRecord,
  DividendRemittance,
  RemittanceRecord,
  TradeTransaction,
} from '../types/trade';
import type {
  ApiError,
  RawDividendRecord,
  RawDividendRemittance,
  SaleMetadata,
  YearLockRecord,
} from '../services/apiTypes';
import type { FilingFigures } from '../engine/filingSummary';

const unauthorizedAction = createAction<ApiError | undefined>('auth/unauthorized');

export interface ConfirmedLedgerSnapshot {
  trades: TradeTransaction[];
  remittances: RemittanceRecord[];
  saleMetadata: SaleMetadata[];
  dividends: RawDividendRecord[];
  dividendRemits: RawDividendRemittance[];
  yearLocks: Record<number, YearLockRecord>;
}

export type SyncOpKind =
  | 'trade.create'
  | 'trade.update'
  | 'trade.delete'
  | 'remit.create'
  | 'remit.update'
  | 'remit.delete'
  | 'remit.setDocRef'
  | 'saleMeta.reinvested'
  | 'dividend.create'
  | 'dividend.update'
  | 'dividend.delete'
  | 'dividendRemit.create'
  | 'dividendRemit.delete'
  | 'dividendRemit.setDocRef'
  | 'yearLock.lock'
  | 'yearLock.unlock';

export type SyncOpPayloadMap = {
  'trade.create': TradeTransaction;
  'trade.update': TradeTransaction;
  'trade.delete': { id: string };
  'remit.create': RemittanceRecord;
  'remit.update': RemittanceRecord;
  'remit.delete': { id: string; sellTradeId: string };
  'remit.setDocRef': { sellTradeId: string; remittanceId: string; docRef?: string };
  'saleMeta.reinvested': { sellTradeId: string; amountUSD: number; note?: string };
  'dividend.create': DividendRecord;
  'dividend.update': DividendRecord;
  'dividend.delete': { id: string };
  'dividendRemit.create': DividendRemittance;
  'dividendRemit.delete': { dividendId: string; remittanceId: string };
  'dividendRemit.setDocRef': { dividendId: string; remittanceId: string; docRef?: string };
  'yearLock.lock': { year: number; lockedAt: string; figures: FilingFigures };
  'yearLock.unlock': { year: number };
};

export interface PendingSyncOp<K extends SyncOpKind = SyncOpKind> {
  opId: string;
  kind: K;
  entityKey: string;
  relatedKeys?: string[];
  entityId: string;
  label: string;
  payload: SyncOpPayloadMap[K];
  attempts: number;
  isRetry?: boolean;
  retryReason?: 'auto' | 'manual';
}

export type RollbackOutcomeKind =
  | 'removed'
  | 'restoredEdit'
  | 'restoredDelete'
  | 'restoredLock';

export interface SyncFailureNotice {
  id: string;
  op: PendingSyncOp;
  rollbackKind: RollbackOutcomeKind;
  error: ApiError;
  retryable: boolean;
  cascadedLabels: string[];
  createdAt: string;
}

export interface SyncState {
  confirmedSnapshot: ConfirmedLedgerSnapshot;
  queue: PendingSyncOp[];
  inFlightOpId: string | null;
  bulkBusy: boolean;
  lastSavedAt: number | null;
  errorQueue: SyncFailureNotice[];
}

export function createEmptySnapshot(): ConfirmedLedgerSnapshot {
  return {
    trades: [],
    remittances: [],
    saleMetadata: [],
    dividends: [],
    dividendRemits: [],
    yearLocks: {},
  };
}

export function makeEntityKey(
  domain: 'trade' | 'remit' | 'dividend' | 'dividendRemit' | 'yearLock',
  id: string | number,
): string {
  return `${domain}:${String(id)}`;
}

const initialState: SyncState = {
  confirmedSnapshot: createEmptySnapshot(),
  queue: [],
  inFlightOpId: null,
  bulkBusy: false,
  lastSavedAt: null,
  errorQueue: [],
};

export const syncSlice = createSlice({
  name: 'sync',
  initialState,
  reducers: {
    seedConfirmedSnapshot: (state, action: PayloadAction<ConfirmedLedgerSnapshot>) => {
      state.confirmedSnapshot = action.payload;
    },

    updateConfirmedSnapshot: (state, action: PayloadAction<ConfirmedLedgerSnapshot>) => {
      state.confirmedSnapshot = action.payload;
    },

    enqueueOp: (state, action: PayloadAction<PendingSyncOp>) => {
      const incoming = action.payload;
      let matchIdx = -1;
      for (let i = state.queue.length - 1; i >= 0; i--) {
        if (state.queue[i].kind === incoming.kind && state.queue[i].entityId === incoming.entityId) {
          matchIdx = i;
          break;
        }
      }
      if (matchIdx !== -1) {
        const existing = state.queue[matchIdx];
        if (JSON.stringify(existing.payload) === JSON.stringify(incoming.payload)) {
          return;
        }
        if (existing.opId !== state.inFlightOpId) {
          state.queue[matchIdx] = {
            ...existing,
            payload: incoming.payload,
            label: incoming.label,
            relatedKeys: incoming.relatedKeys,
            retryReason: incoming.retryReason,
          };
          return;
        }
      }
      state.queue.push(incoming);
    },

    setInFlightOpId: (state, action: PayloadAction<string | null>) => {
      state.inFlightOpId = action.payload;
    },

    incrementOpAttempts: (state, action: PayloadAction<string>) => {
      const target = state.queue.find((op) => op.opId === action.payload);
      if (target) {
        target.attempts += 1;
      }
    },

    completeOp: (
      state,
      action: PayloadAction<{
        opId: string;
        confirmedSnapshot: ConfirmedLedgerSnapshot;
        now: number;
      }>,
    ) => {
      state.queue = state.queue.filter((op) => op.opId !== action.payload.opId);
      if (state.inFlightOpId === action.payload.opId) {
        state.inFlightOpId = null;
      }
      state.confirmedSnapshot = action.payload.confirmedSnapshot;
      if (state.queue.length === 0) {
        state.lastSavedAt = action.payload.now;
      }
    },

    replaceQueueAfterFailure: (
      state,
      action: PayloadAction<{
        queue: PendingSyncOp[];
        confirmedSnapshot: ConfirmedLedgerSnapshot;
        failureNotice?: SyncFailureNotice;
      }>,
    ) => {
      state.queue = action.payload.queue;
      state.inFlightOpId = null;
      state.confirmedSnapshot = action.payload.confirmedSnapshot;
      if (action.payload.failureNotice) {
        state.errorQueue.push(action.payload.failureNotice);
      }
    },

    setBulkBusy: (state, action: PayloadAction<boolean>) => {
      state.bulkBusy = action.payload;
    },

    dismissSyncError: (state, action: PayloadAction<string>) => {
      state.errorQueue = state.errorQueue.filter((e) => e.id !== action.payload);
    },

    clearSyncErrors: (state) => {
      state.errorQueue = [];
    },

    resetSyncState: (state) => {
      state.confirmedSnapshot = createEmptySnapshot();
      state.queue = [];
      state.inFlightOpId = null;
      state.bulkBusy = false;
      state.lastSavedAt = null;
      state.errorQueue = [];
    },
  },
  extraReducers: (builder) => {
    builder.addCase(unauthorizedAction, (state) => {
      state.confirmedSnapshot = createEmptySnapshot();
      state.queue = [];
      state.inFlightOpId = null;
      state.bulkBusy = false;
      state.lastSavedAt = null;
      state.errorQueue = [];
    });
  },
});

export const {
  seedConfirmedSnapshot,
  updateConfirmedSnapshot,
  enqueueOp,
  setInFlightOpId,
  incrementOpAttempts,
  completeOp,
  replaceQueueAfterFailure,
  setBulkBusy,
  dismissSyncError,
  clearSyncErrors,
  resetSyncState,
} = syncSlice.actions;

// ─── Selectors ───────────────────────────────────────────────────────────────

interface RootWithSync {
  sync?: SyncState;
}

export const selectPendingCount = (state: RootWithSync): number =>
  state.sync?.queue.length ?? 0;

export const selectBulkBusy = (state: RootWithSync): boolean =>
  state.sync?.bulkBusy ?? false;

export const selectLastSavedAt = (state: RootWithSync): number | null =>
  state.sync?.lastSavedAt ?? null;

const EMPTY_ERRORS: SyncFailureNotice[] = [];
const EMPTY_QUEUE: PendingSyncOp[] = [];
const EMPTY_KEYS: string[] = [];

export const selectSyncErrorQueue = (state: RootWithSync): SyncFailureNotice[] =>
  state.sync?.errorQueue ?? EMPTY_ERRORS;

const selectSyncQueue = (state: RootWithSync): PendingSyncOp[] =>
  state.sync?.queue ?? EMPTY_QUEUE;

export const selectPendingEntityKeys = createSelector(
  [selectSyncQueue],
  (queue): string[] => {
    if (queue.length === 0) return EMPTY_KEYS;
    const keys = new Set<string>();
    for (const op of queue) {
      keys.add(op.entityKey);
      if (op.relatedKeys) {
        for (const rk of op.relatedKeys) keys.add(rk);
      }
    }
    return Array.from(keys);
  },
);

export default syncSlice.reducer;
