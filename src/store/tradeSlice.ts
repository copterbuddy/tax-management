import { createAction, createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import type { PayloadAction } from '@reduxjs/toolkit';
import type {
  TradeTransaction,
  RealizedGainResult,
  FifoLot,
  TaxSummary,
  RemittanceRecord,
  LedgerError,
} from '../types/trade';
import {
  computeAllRealizedGains,
  computeTaxSummary,
  applyRemittance,
  applyReinvestedAmount,
  validateRemittance,
} from '../engine/fifoEngine';
import { STORAGE_KEYS } from '../constants';
import { tradeTransactionSchema, realizedGainSchema, safeParseArray } from '../validation/schemas';
import { getApiClient, hasCustomApiClient, isGasRuntime } from '../services/apiClient';
import { isApiError, type ApiError, type SaleMetadata } from '../services/apiTypes';
import { clearStoredToken } from '../services/tokenStorage';

const unauthorizedAction = createAction<ApiError | undefined>('auth/unauthorized');

function shouldUseRemoteApi(): boolean {
  return isGasRuntime() || hasCustomApiClient();
}

// ─── Migration ───────────────────────────────────────────────────────────

function migrateTrade(trade: TradeTransaction): TradeTransaction {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const migrated: any = { ...trade };
  if (!migrated.provider) {
    migrated.provider = 'Dime';
  }
  if ('assetType' in migrated) {
    delete migrated.assetType;
  }
  if ('fxRateTHB' in migrated) {
    delete migrated.fxRateTHB;
  }
  // Set defaults for new fee fields (old trades without these fields)
  if (migrated.exchangeFeeUSD === undefined) {
    migrated.exchangeFeeUSD = 0;
  }
  if (migrated.tafFeeUSD === undefined) {
    migrated.tafFeeUSD = 0;
  }
  if (migrated.commissionRebateUSD === undefined) {
    migrated.commissionRebateUSD = 0;
  }
  if (migrated.vatUSD === undefined) {
    migrated.vatUSD = 0;
  }
  return migrated as TradeTransaction;
}

function filterCrypto(trades: TradeTransaction[]): TradeTransaction[] {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return trades.filter((t) => (t as any).assetType !== 'CRYPTO');
}

// ─── Persistence ──────────────────────────────────────────────────────────

export function loadTrades(): TradeTransaction[] {
  if (isGasRuntime()) return [];
  try {
    const data = localStorage.getItem(STORAGE_KEYS.TRADES);
    if (data) {
      const parsed: unknown = JSON.parse(data);
      if (!Array.isArray(parsed)) return [];
      const migrated = parsed
        .filter((t) => t && typeof t === 'object' && (t as Record<string, unknown>).assetType !== 'CRYPTO')
        .map((t) => migrateTrade(t as TradeTransaction));
      return safeParseArray(tradeTransactionSchema, migrated) as TradeTransaction[];
    }
  } catch (e) {
    console.error('Failed to load trades:', e);
  }
  return [];
}

function loadGains(): RealizedGainResult[] {
  if (isGasRuntime()) return [];
  try {
    const data = localStorage.getItem(STORAGE_KEYS.GAINS);
    if (data) {
      const parsed: unknown = JSON.parse(data);
      return safeParseArray(realizedGainSchema, parsed) as RealizedGainResult[];
    }
  } catch (e) {
    console.error('Failed to load gains:', e);
  }
  return [];
}

function saveTrades(trades: TradeTransaction[]): void {
  if (isGasRuntime()) return;
  try {
    localStorage.setItem(STORAGE_KEYS.TRADES, JSON.stringify(trades));
  } catch (e) {
    console.error('Failed to save trades:', e);
  }
}

function saveGains(gains: RealizedGainResult[]): void {
  if (isGasRuntime()) return;
  try {
    localStorage.setItem(STORAGE_KEYS.GAINS, JSON.stringify(gains));
  } catch (e) {
    console.error('Failed to save gains:', e);
  }
}

// ─── State ───────────────────────────────────────────────────────────────

export interface TradeState {
  trades: TradeTransaction[];
  gains: RealizedGainResult[];
  remainingLots: FifoLot[];
  selectedTaxYear: number;
  taxSummaries: Record<number, TaxSummary>;
  displayTaxYear: number;
  /**
   * Why the last ledger write was refused, for the user to see. Transient —
   * never persisted, cleared by the next successful write or on dismissal.
   */
  ledgerError: LedgerError | null;
  saving: boolean;
  apiError: ApiError | null;
}

export interface HydrateTradesPayload {
  trades: TradeTransaction[];
  remittances: RemittanceRecord[];
  saleMetadata: SaleMetadata[];
  preserveYear?: boolean;
  preserveLedgerError?: boolean;
}

// ─── Helpers ─────────────────────────────────────────────────────────────

function getAvailableYears(trades: TradeTransaction[], gains: RealizedGainResult[]): number[] {
  const years = new Set<number>();
  for (const t of trades) {
    const year = parseInt(t.date.substring(0, 4), 10);
    if (!isNaN(year)) years.add(year);
  }
  for (const g of gains) {
    for (const r of g.remittances) {
      // A flagged record is not money that arrived, so it must not add a year
      // of its own; the Remittances tab lists it under every record it keeps.
      if (r.unapplied === true) continue;
      const year = parseInt(r.remitDate.substring(0, 4), 10);
      if (!isNaN(year)) years.add(year);
    }
  }
  return Array.from(years).sort((a, b) => b - a);
}

function recomputeGains(
  trades: TradeTransaction[],
  existingGains: RealizedGainResult[],
): RealizedGainResult[] {
  const { gains: freshGains } = computeAllRealizedGains(trades);

  const oldGainMap = new Map<string, RealizedGainResult>();
  for (const g of existingGains) oldGainMap.set(g.sellTradeId, g);

  return freshGains.map((fg) => {
    const old = oldGainMap.get(fg.sellTradeId);
    // Replay real bank remittances before applying reinvestedUSD so shrinking a
    // sale never demotes actual remittances to unapplied: true.
    const replayed = replayRemittances(withNote({ ...fg }, old?.note), old?.remittances ?? []);
    return withReinvestedAmount(replayed, old?.reinvestedUSD);
  });
}

/**
 * Rebuild a sale's remittance history in order. A record the sale can no
 * longer support is kept and flagged `unapplied` instead of being dropped, so
 * the user sees the conflict and the audit trail survives a shrinking trade
 * (spec: trade-import-safety). Each record is judged against the balance the
 * earlier applied records left, so one that still fits stays applied.
 */
function replayRemittances(
  gain: RealizedGainResult,
  records: RemittanceRecord[],
): RealizedGainResult {
  let result = gain;
  for (const record of records) {
    const applied = withoutUnappliedFlag(record);
    if (validateRemittance(result, applied).valid) {
      result = applyRemittance(result, applied);
    } else {
      result = {
        ...result,
        remittances: [...result.remittances, { ...applied, unapplied: true }],
      };
    }
  }
  return result;
}

/** A record that is applied again must not carry the stale flag. */
function withoutUnappliedFlag(record: RemittanceRecord): RemittanceRecord {
  if (record.unapplied === undefined) return record;
  const applied = { ...record };
  delete applied.unapplied;
  return applied;
}

/** Carry or clear a user-written note across a recompute; FIFO cannot derive it. */
function withNote(gain: RealizedGainResult, note: string | undefined): RealizedGainResult {
  const trimmed = note?.trim();
  if (!trimmed) {
    if (gain.note === undefined) return gain;
    const next = { ...gain };
    delete next.note;
    return next;
  }
  return { ...gain, note: trimmed };
}

/**
 * Re-apply a previously recorded reinvested amount after remittances are
 * replayed, clamping to post-remittance revenue if a sale shrank.
 */
function withReinvestedAmount(
  gain: RealizedGainResult,
  reinvestedUSD: number | undefined,
): RealizedGainResult {
  if (reinvestedUSD === undefined || !Number.isFinite(reinvestedUSD) || reinvestedUSD <= 0) {
    return gain;
  }
  const maxReinvestable = Math.max(0, gain.sellRevenueUSD - gain.totalRemittedUSD);
  const effective = Math.min(reinvestedUSD, maxReinvestable);
  if (effective <= 0) return gain;
  return applyReinvestedAmount(gain, effective);
}

function recomputeGainsWithModifiedRemittances(
  trades: TradeTransaction[],
  existingGains: RealizedGainResult[],
  sellTradeId: string,
  newRemittances: RemittanceRecord[],
): RealizedGainResult[] {
  const { gains: freshGains } = computeAllRealizedGains(trades);
  const oldGainMap = new Map<string, RealizedGainResult>();
  for (const g of existingGains) oldGainMap.set(g.sellTradeId, g);

  return freshGains.map((fg) => {
    const old = oldGainMap.get(fg.sellTradeId);
    const records = fg.sellTradeId === sellTradeId ? newRemittances : (old?.remittances ?? []);
    const replayed = replayRemittances(withNote({ ...fg }, old?.note), records);
    return withReinvestedAmount(replayed, old?.reinvestedUSD);
  });
}

function recomputeSummaries(
  trades: TradeTransaction[],
  gains: RealizedGainResult[],
): Record<number, TaxSummary> {
  const years = getAvailableYears(trades, gains);
  const summaries: Record<number, TaxSummary> = {};
  for (const year of years) {
    summaries[year] = computeTaxSummary(trades, year, gains);
  }
  return summaries;
}

function buildInitialState(): TradeState {
  const trades = loadTrades();
  const existingGains = loadGains();
  let gains: RealizedGainResult[] = [];
  let remainingLots: FifoLot[] = [];
  let taxSummaries: Record<number, TaxSummary> = {};
  try {
    remainingLots = computeAllRealizedGains(trades).remainingLots;
    gains = recomputeGains(trades, existingGains);
    taxSummaries = recomputeSummaries(trades, gains);
  } catch (e) {
    console.error('Failed to compute initial FIFO state:', e);
  }
  const years = getAvailableYears(trades, gains);
  const currentYear = new Date().getFullYear();
  const selectedTaxYear = years.includes(currentYear) ? currentYear : years[0] || currentYear;

  return {
    trades,
    gains,
    remainingLots,
    selectedTaxYear,
    displayTaxYear: selectedTaxYear,
    taxSummaries,
    ledgerError: null,
    saving: false,
    apiError: null,
  };
}

// ─── State Mutation Helpers (shared by sync reducers & async thunks) ────────

function applyAddTrade(state: TradeState, trade: TradeTransaction): void {
  const nextTrades = [...state.trades, trade];
  try {
    const { remainingLots } = computeAllRealizedGains(nextTrades);
    const nextGains = recomputeGains(nextTrades, state.gains);
    const nextSummaries = recomputeSummaries(nextTrades, nextGains);
    state.trades = nextTrades;
    state.gains = nextGains;
    state.remainingLots = remainingLots;
    state.taxSummaries = nextSummaries;
    saveTrades(state.trades);
    saveGains(state.gains);
  } catch (e) {
    console.error('Rejected addTrade — FIFO invariant failed:', e);
  }
}

function applyUpdateTrade(state: TradeState, trade: TradeTransaction): void {
  const index = state.trades.findIndex((t) => t.id === trade.id);
  if (index === -1) return;
  const nextTrades = state.trades.map((t, i) => (i === index ? trade : t));
  try {
    const { remainingLots } = computeAllRealizedGains(nextTrades);
    const nextGains = recomputeGains(nextTrades, state.gains);
    const nextSummaries = recomputeSummaries(nextTrades, nextGains);
    state.trades = nextTrades;
    state.gains = nextGains;
    state.remainingLots = remainingLots;
    state.taxSummaries = nextSummaries;
    saveTrades(state.trades);
    saveGains(state.gains);
  } catch (e) {
    console.error('Rejected updateTrade — FIFO invariant failed:', e);
  }
}

function applyDeleteTrade(state: TradeState, id: string): void {
  const target = state.trades.find((t) => t.id === id);
  if (!target) return;
  if (target.type === 'SELL') {
    const sellGain = state.gains.find((g) => g.sellTradeId === id);
    if (sellGain && sellGain.remittances.length > 0) {
      return;
    }
  }
  const nextTrades = state.trades.filter((t) => t.id !== id);
  try {
    const { remainingLots } = computeAllRealizedGains(nextTrades);
    const nextGains = recomputeGains(nextTrades, state.gains);
    const nextSummaries = recomputeSummaries(nextTrades, nextGains);
    state.trades = nextTrades;
    state.gains = nextGains;
    state.remainingLots = remainingLots;
    state.taxSummaries = nextSummaries;
    saveTrades(state.trades);
    saveGains(state.gains);
  } catch (e) {
    console.error('Rejected deleteTrade — FIFO invariant failed:', e);
  }
}

function applyAddRemittanceToState(state: TradeState, remittance: RemittanceRecord): void {
  const gainIndex = state.gains.findIndex((g) => g.sellTradeId === remittance.sellTradeId);
  if (gainIndex === -1) return;

  const check = validateRemittance(state.gains[gainIndex], remittance);
  if (!check.valid) {
    console.error('Rejected remittance:', check.message);
    return;
  }

  state.gains[gainIndex] = applyRemittance(state.gains[gainIndex], remittance);
  state.taxSummaries = recomputeSummaries(state.trades, state.gains);
  saveGains(state.gains);
}

function applySetReinvestedAmountToState(
  state: TradeState,
  payload: { sellTradeId: string; amountUSD: number; note?: string },
): void {
  const gainIndex = state.gains.findIndex((g) => g.sellTradeId === payload.sellTradeId);
  if (gainIndex === -1) return;

  try {
    let updated = applyReinvestedAmount(state.gains[gainIndex], payload.amountUSD);
    if (payload.note !== undefined) {
      updated = withNote(updated, payload.note);
    }
    state.gains[gainIndex] = updated;
    state.ledgerError = null;
    state.taxSummaries = recomputeSummaries(state.trades, state.gains);
    saveGains(state.gains);
  } catch {
    state.ledgerError = { code: 'reinvestedExceedsBalance' };
  }
}

function applySetRemittanceDocRefToState(
  state: TradeState,
  payload: { sellTradeId: string; remittanceId: string; docRef?: string },
): void {
  const gain = state.gains.find((g) => g.sellTradeId === payload.sellTradeId);
  const remittance = gain?.remittances.find((r) => r.id === payload.remittanceId);
  if (!gain || !remittance) return;

  if (payload.docRef) remittance.docRef = payload.docRef;
  else delete remittance.docRef;

  saveGains(state.gains);
}

function applyUpdateRemittanceToState(state: TradeState, remittance: RemittanceRecord): void {
  const gain = state.gains.find((g) => g.remittances.some((r) => r.id === remittance.id));
  if (!gain) return;

  const updatedRemittances = gain.remittances.map((r) =>
    r.id === remittance.id
      ? { ...remittance, ...(remittance.docRef || !r.docRef ? {} : { docRef: r.docRef }) }
      : r,
  );

  state.gains = recomputeGainsWithModifiedRemittances(
    state.trades,
    state.gains,
    gain.sellTradeId,
    updatedRemittances,
  );
  state.taxSummaries = recomputeSummaries(state.trades, state.gains);
  saveGains(state.gains);
}

function applyDeleteRemittanceToState(
  state: TradeState,
  payload: { id: string; sellTradeId: string },
): void {
  const gain = state.gains.find((g) => g.sellTradeId === payload.sellTradeId);
  if (!gain) return;

  const filteredRemittances = gain.remittances.filter((r) => r.id !== payload.id);

  state.gains = recomputeGainsWithModifiedRemittances(
    state.trades,
    state.gains,
    gain.sellTradeId,
    filteredRemittances,
  );
  state.taxSummaries = recomputeSummaries(state.trades, state.gains);
  saveGains(state.gains);
}

function applyImportTradesToState(state: TradeState, trades: TradeTransaction[]): void {
  const deduped = Array.from(new Map(trades.map((t) => [t.id, t])).values());
  try {
    const { remainingLots } = computeAllRealizedGains(deduped);
    const nextGains = recomputeGains(deduped, state.gains);
    const nextSummaries = recomputeSummaries(deduped, nextGains);
    state.trades = deduped;
    state.gains = nextGains;
    state.remainingLots = remainingLots;
    state.taxSummaries = nextSummaries;
    state.ledgerError = null;
    saveTrades(state.trades);
    saveGains(state.gains);
  } catch (e) {
    console.error('Rejected importTrades — FIFO invariant failed:', e);
  }
}

function applyClearAllTradesToState(state: TradeState): void {
  state.trades = [];
  saveTrades(state.trades);
  state.gains = [];
  state.remainingLots = [];
  state.taxSummaries = {};
  saveGains([]);
  state.ledgerError = null;
}

function resetStateInMemory(state: TradeState): void {
  const currentYear = new Date().getFullYear();
  state.trades = [];
  state.gains = [];
  state.remainingLots = [];
  state.taxSummaries = {};
  state.selectedTaxYear = currentYear;
  state.displayTaxYear = currentYear;
  state.ledgerError = null;
  state.saving = false;
  state.apiError = null;
}

// ─── Async Persistence Thunks (Wait-for-Server in GAS, Local Sync Fallback) ─

function handleApiFailure(
  error: ApiError,
  dispatch: (action: unknown) => unknown,
): ApiError {
  if (error.code === 'UNAUTHORIZED') {
    clearStoredToken();
    dispatch(unauthorizedAction(error));
  }
  return error;
}

export const addTradeAsync = createAsyncThunk<
  TradeTransaction,
  TradeTransaction,
  { rejectValue: ApiError }
>('trade/addTradeAsync', async (trade, { dispatch, rejectWithValue }) => {
  if (!shouldUseRemoteApi()) return trade;
  const res = await getApiClient().tradesCreate(trade);
  if (isApiError(res)) return rejectWithValue(handleApiFailure(res.error, dispatch));
  return trade;
});

export const updateTradeAsync = createAsyncThunk<
  TradeTransaction,
  TradeTransaction,
  { rejectValue: ApiError }
>('trade/updateTradeAsync', async (trade, { dispatch, getState, rejectWithValue }) => {
  const tradeState = (getState() as { trade?: TradeState }).trade;
  if (tradeState) {
    const candidate = tradeState.trades.map((t) => (t.id === trade.id ? trade : t));
    try {
      computeAllRealizedGains(candidate);
    } catch (err) {
      return rejectWithValue({
        code: 'VALIDATION_ERROR',
        message: err instanceof Error ? err.message : 'FIFO lots conflict',
      });
    }
  }

  if (!shouldUseRemoteApi()) return trade;
  const res = await getApiClient().tradesUpdate(trade);
  if (isApiError(res)) return rejectWithValue(handleApiFailure(res.error, dispatch));
  return trade;
});

export const deleteTradeAsync = createAsyncThunk<string, string, { rejectValue: ApiError }>(
  'trade/deleteTradeAsync',
  async (id, { dispatch, getState, rejectWithValue }) => {
    const tradeState = (getState() as { trade?: TradeState }).trade;
    if (tradeState) {
      const target = tradeState.trades.find((t) => t.id === id);
      if (target?.type === 'SELL') {
        const sellGain = tradeState.gains.find((g) => g.sellTradeId === id);
        if (sellGain && sellGain.remittances.length > 0) {
          return rejectWithValue({
            code: 'VALIDATION_ERROR',
            message: 'Cannot delete a SELL trade that has recorded remittances',
          });
        }
      }
      const candidate = tradeState.trades.filter((t) => t.id !== id);
      try {
        computeAllRealizedGains(candidate);
      } catch (err) {
        return rejectWithValue({
          code: 'VALIDATION_ERROR',
          message: err instanceof Error ? err.message : 'FIFO lots conflict',
        });
      }
    }

    if (!shouldUseRemoteApi()) return id;
    const res = await getApiClient().tradesDelete({ id });
    if (isApiError(res)) return rejectWithValue(handleApiFailure(res.error, dispatch));
    return id;
  },
);

export const importTradesAsync = createAsyncThunk<
  TradeTransaction[],
  TradeTransaction[],
  { rejectValue: ApiError }
>('trade/importTradesAsync', async (trades, { dispatch, rejectWithValue }) => {
  if (!shouldUseRemoteApi()) return trades;
  const res = await getApiClient().tradesImportBulk({ trades });
  if (isApiError(res)) return rejectWithValue(handleApiFailure(res.error, dispatch));
  return trades;
});

export const clearAllTradesAsync = createAsyncThunk<void, void, { rejectValue: ApiError }>(
  'trade/clearAllTradesAsync',
  async (_arg, { dispatch, rejectWithValue }) => {
    if (!shouldUseRemoteApi()) return;
    const res = await getApiClient().tradesClearAll();
    if (isApiError(res)) return rejectWithValue(handleApiFailure(res.error, dispatch));
  },
);

export const addRemittanceAsync = createAsyncThunk<
  RemittanceRecord,
  RemittanceRecord,
  { rejectValue: ApiError }
>('trade/addRemittanceAsync', async (remittance, { dispatch, getState, rejectWithValue }) => {
  if (!shouldUseRemoteApi()) return remittance;

  const tradeState = (getState() as { trade?: TradeState }).trade;
  const gain = tradeState?.gains.find((g) => g.sellTradeId === remittance.sellTradeId);
  if (gain) {
    const check = validateRemittance(gain, remittance);
    if (!check.valid) {
      return rejectWithValue({
        code: 'VALIDATION_ERROR',
        message: check.message ?? 'Invalid remittance amount',
      });
    }
  }

  const res = await getApiClient().remittancesCreate(remittance);
  if (isApiError(res)) return rejectWithValue(handleApiFailure(res.error, dispatch));
  return remittance;
});

export const updateRemittanceAsync = createAsyncThunk<
  RemittanceRecord,
  RemittanceRecord,
  { rejectValue: ApiError }
>('trade/updateRemittanceAsync', async (remittance, { dispatch, rejectWithValue }) => {
  if (!shouldUseRemoteApi()) return remittance;
  const res = await getApiClient().remittancesUpdate(remittance);
  if (isApiError(res)) return rejectWithValue(handleApiFailure(res.error, dispatch));
  return remittance;
});

export const deleteRemittanceAsync = createAsyncThunk<
  { id: string; sellTradeId: string },
  { id: string; sellTradeId: string },
  { rejectValue: ApiError }
>('trade/deleteRemittanceAsync', async (payload, { dispatch, rejectWithValue }) => {
  if (!shouldUseRemoteApi()) return payload;
  const res = await getApiClient().remittancesDelete(payload);
  if (isApiError(res)) return rejectWithValue(handleApiFailure(res.error, dispatch));
  return payload;
});

export const setRemittanceDocRefAsync = createAsyncThunk<
  { sellTradeId: string; remittanceId: string; docRef?: string },
  { sellTradeId: string; remittanceId: string; docRef?: string },
  { rejectValue: ApiError }
>('trade/setRemittanceDocRefAsync', async (payload, { dispatch, rejectWithValue }) => {
  if (!shouldUseRemoteApi()) return payload;
  const res = await getApiClient().remittancesSetDocRef({
    id: payload.remittanceId,
    sellTradeId: payload.sellTradeId,
    docRef: payload.docRef,
  });
  if (isApiError(res)) return rejectWithValue(handleApiFailure(res.error, dispatch));
  return payload;
});

export const setReinvestedAmountAsync = createAsyncThunk<
  { sellTradeId: string; amountUSD: number; note?: string },
  { sellTradeId: string; amountUSD: number; note?: string },
  { rejectValue: ApiError }
>('trade/setReinvestedAmountAsync', async (payload, { dispatch, getState, rejectWithValue }) => {
  if (!shouldUseRemoteApi()) return payload;

  const tradeState = (getState() as { trade?: TradeState }).trade;
  const gain = tradeState?.gains.find((g) => g.sellTradeId === payload.sellTradeId);
  if (gain) {
    try {
      applyReinvestedAmount(gain, payload.amountUSD);
    } catch {
      return rejectWithValue({
        code: 'VALIDATION_ERROR',
        message: 'Reinvested amount exceeds remaining balance',
      });
    }
  }

  const effectiveNote = payload.note !== undefined ? payload.note : gain?.note;
  const res = await getApiClient().saleMetaUpsert({
    sellTradeId: payload.sellTradeId,
    reinvestedUSD: payload.amountUSD,
    ...(effectiveNote !== undefined ? { note: effectiveNote } : {}),
  });
  if (isApiError(res)) return rejectWithValue(handleApiFailure(res.error, dispatch));
  return payload;
});

// ─── Slice ───────────────────────────────────────────────────────────────

const initialState: TradeState = buildInitialState();

export const tradeSlice = createSlice({
  name: 'trade',
  initialState,
  reducers: {
    hydrateTrades: (state, action: PayloadAction<HydrateTradesPayload>) => {
      const migratedTrades = filterCrypto(action.payload.trades.map((t) => migrateTrade(t)));
      const { gains: freshGains, remainingLots } = computeAllRealizedGains(migratedTrades);

      const remitsBySale = new Map<string, RemittanceRecord[]>();
      for (const r of action.payload.remittances) {
        const list = remitsBySale.get(r.sellTradeId) ?? [];
        list.push(r);
        remitsBySale.set(r.sellTradeId, list);
      }

      const metaBySale = new Map<string, SaleMetadata>();
      for (const m of action.payload.saleMetadata) {
        metaBySale.set(m.sellTradeId, m);
      }

      const hydratedGains = freshGains.map((fg) => {
        const meta = metaBySale.get(fg.sellTradeId);
        const replayed = replayRemittances(
          withNote({ ...fg }, meta?.note),
          remitsBySale.get(fg.sellTradeId) ?? [],
        );
        return withReinvestedAmount(replayed, meta?.reinvestedUSD);
      });

      const years = getAvailableYears(migratedTrades, hydratedGains);
      const currentYear = new Date().getFullYear();
      const defaultSelectedYear = years.includes(currentYear)
        ? currentYear
        : years[0] || currentYear;
      const selectedTaxYear = action.payload.preserveYear
        ? state.selectedTaxYear
        : defaultSelectedYear;
      const displayTaxYear = action.payload.preserveYear
        ? state.displayTaxYear
        : defaultSelectedYear;

      state.trades = migratedTrades;
      state.gains = hydratedGains;
      state.remainingLots = remainingLots;
      state.taxSummaries = recomputeSummaries(migratedTrades, hydratedGains);
      state.selectedTaxYear = selectedTaxYear;
      state.displayTaxYear = displayTaxYear;
      if (!action.payload.preserveLedgerError) {
        state.ledgerError = null;
      }
      state.saving = false;
      state.apiError = null;
    },

    resetTradeState: (state) => {
      resetStateInMemory(state);
    },

    clearTradeApiError: (state) => {
      state.apiError = null;
    },

    addTrade: (state, action: PayloadAction<TradeTransaction>) => {
      applyAddTrade(state, action.payload);
    },

    updateTrade: (state, action: PayloadAction<TradeTransaction>) => {
      applyUpdateTrade(state, action.payload);
    },

    deleteTrade: (state, action: PayloadAction<string>) => {
      applyDeleteTrade(state, action.payload);
    },

    addRemittance: (state, action: PayloadAction<RemittanceRecord>) => {
      applyAddRemittanceToState(state, action.payload);
    },

    setReinvestedAmount: (
      state,
      action: PayloadAction<{ sellTradeId: string; amountUSD: number; note?: string }>,
    ) => {
      applySetReinvestedAmountToState(state, action.payload);
    },

    setLedgerError: (state, action: PayloadAction<LedgerError | null>) => {
      state.ledgerError = action.payload;
    },

    clearLedgerError: (state) => {
      state.ledgerError = null;
    },

    setRemittanceDocRef: (
      state,
      action: PayloadAction<{ sellTradeId: string; remittanceId: string; docRef?: string }>,
    ) => {
      applySetRemittanceDocRefToState(state, action.payload);
    },

    updateRemittance: (state, action: PayloadAction<RemittanceRecord>) => {
      applyUpdateRemittanceToState(state, action.payload);
    },

    deleteRemittance: (
      state,
      action: PayloadAction<{ id: string; sellTradeId: string }>,
    ) => {
      applyDeleteRemittanceToState(state, action.payload);
    },

    importTrades: (state, action: PayloadAction<TradeTransaction[]>) => {
      applyImportTradesToState(state, action.payload);
    },

    clearAllTrades: (state) => {
      applyClearAllTradesToState(state);
    },

    setSelectedTaxYear: (state, action: PayloadAction<number>) => {
      state.selectedTaxYear = action.payload;
    },

    setDisplayTaxYear: (state, action: PayloadAction<number>) => {
      state.displayTaxYear = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(unauthorizedAction, (state) => {
        resetStateInMemory(state);
      })
      // addTradeAsync
      .addCase(addTradeAsync.pending, (state) => {
        state.saving = true;
        state.apiError = null;
      })
      .addCase(addTradeAsync.fulfilled, (state, action) => {
        state.saving = false;
        applyAddTrade(state, action.payload);
      })
      .addCase(addTradeAsync.rejected, (state, action) => {
        state.saving = false;
        state.apiError = action.payload ?? {
          code: 'INTERNAL_ERROR',
          message: action.error.message ?? 'Failed to add trade',
        };
      })
      // updateTradeAsync
      .addCase(updateTradeAsync.pending, (state) => {
        state.saving = true;
        state.apiError = null;
      })
      .addCase(updateTradeAsync.fulfilled, (state, action) => {
        state.saving = false;
        applyUpdateTrade(state, action.payload);
      })
      .addCase(updateTradeAsync.rejected, (state, action) => {
        state.saving = false;
        state.apiError = action.payload ?? {
          code: 'INTERNAL_ERROR',
          message: action.error.message ?? 'Failed to update trade',
        };
      })
      // deleteTradeAsync
      .addCase(deleteTradeAsync.pending, (state) => {
        state.saving = true;
        state.apiError = null;
      })
      .addCase(deleteTradeAsync.fulfilled, (state, action) => {
        state.saving = false;
        applyDeleteTrade(state, action.payload);
      })
      .addCase(deleteTradeAsync.rejected, (state, action) => {
        state.saving = false;
        state.apiError = action.payload ?? {
          code: 'INTERNAL_ERROR',
          message: action.error.message ?? 'Failed to delete trade',
        };
      })
      // importTradesAsync
      .addCase(importTradesAsync.pending, (state) => {
        state.saving = true;
        state.apiError = null;
      })
      .addCase(importTradesAsync.fulfilled, (state, action) => {
        state.saving = false;
        applyImportTradesToState(state, action.payload);
      })
      .addCase(importTradesAsync.rejected, (state, action) => {
        state.saving = false;
        state.apiError = action.payload ?? {
          code: 'INTERNAL_ERROR',
          message: action.error.message ?? 'Failed to import trades',
        };
      })
      // clearAllTradesAsync
      .addCase(clearAllTradesAsync.pending, (state) => {
        state.saving = true;
        state.apiError = null;
      })
      .addCase(clearAllTradesAsync.fulfilled, (state) => {
        state.saving = false;
        applyClearAllTradesToState(state);
      })
      .addCase(clearAllTradesAsync.rejected, (state, action) => {
        state.saving = false;
        state.apiError = action.payload ?? {
          code: 'INTERNAL_ERROR',
          message: action.error.message ?? 'Failed to clear trades',
        };
      })
      // addRemittanceAsync
      .addCase(addRemittanceAsync.pending, (state) => {
        state.saving = true;
        state.apiError = null;
      })
      .addCase(addRemittanceAsync.fulfilled, (state, action) => {
        state.saving = false;
        applyAddRemittanceToState(state, action.payload);
      })
      .addCase(addRemittanceAsync.rejected, (state, action) => {
        state.saving = false;
        state.apiError = action.payload ?? {
          code: 'INTERNAL_ERROR',
          message: action.error.message ?? 'Failed to add remittance',
        };
      })
      // updateRemittanceAsync
      .addCase(updateRemittanceAsync.pending, (state) => {
        state.saving = true;
        state.apiError = null;
      })
      .addCase(updateRemittanceAsync.fulfilled, (state, action) => {
        state.saving = false;
        applyUpdateRemittanceToState(state, action.payload);
      })
      .addCase(updateRemittanceAsync.rejected, (state, action) => {
        state.saving = false;
        state.apiError = action.payload ?? {
          code: 'INTERNAL_ERROR',
          message: action.error.message ?? 'Failed to update remittance',
        };
      })
      // deleteRemittanceAsync
      .addCase(deleteRemittanceAsync.pending, (state) => {
        state.saving = true;
        state.apiError = null;
      })
      .addCase(deleteRemittanceAsync.fulfilled, (state, action) => {
        state.saving = false;
        applyDeleteRemittanceToState(state, action.payload);
      })
      .addCase(deleteRemittanceAsync.rejected, (state, action) => {
        state.saving = false;
        state.apiError = action.payload ?? {
          code: 'INTERNAL_ERROR',
          message: action.error.message ?? 'Failed to delete remittance',
        };
      })
      // setRemittanceDocRefAsync
      .addCase(setRemittanceDocRefAsync.pending, (state) => {
        state.saving = true;
        state.apiError = null;
      })
      .addCase(setRemittanceDocRefAsync.fulfilled, (state, action) => {
        state.saving = false;
        applySetRemittanceDocRefToState(state, action.payload);
      })
      .addCase(setRemittanceDocRefAsync.rejected, (state, action) => {
        state.saving = false;
        state.apiError = action.payload ?? {
          code: 'INTERNAL_ERROR',
          message: action.error.message ?? 'Failed to update document reference',
        };
      })
      // setReinvestedAmountAsync
      .addCase(setReinvestedAmountAsync.pending, (state) => {
        state.saving = true;
        state.apiError = null;
      })
      .addCase(setReinvestedAmountAsync.fulfilled, (state, action) => {
        state.saving = false;
        applySetReinvestedAmountToState(state, action.payload);
      })
      .addCase(setReinvestedAmountAsync.rejected, (state, action) => {
        state.saving = false;
        state.apiError = action.payload ?? {
          code: 'INTERNAL_ERROR',
          message: action.error.message ?? 'Failed to save reinvested amount',
        };
        if (action.payload?.code === 'VALIDATION_ERROR') {
          state.ledgerError = { code: 'reinvestedExceedsBalance' };
        }
      });
  },
});

export const {
  hydrateTrades,
  resetTradeState,
  clearTradeApiError,
  addTrade,
  updateTrade,
  deleteTrade,
  addRemittance,
  setRemittanceDocRef,
  setReinvestedAmount,
  setLedgerError,
  clearLedgerError,
  updateRemittance,
  deleteRemittance,
  importTrades,
  clearAllTrades,
  setSelectedTaxYear,
  setDisplayTaxYear,
} = tradeSlice.actions;

export default tradeSlice.reducer;
