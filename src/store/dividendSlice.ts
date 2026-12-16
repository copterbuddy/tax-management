// ─── Dividend Slice ──────────────────────────────────────────────────────────
// Redux Toolkit slice for dividend CRUD + remittance + persistence adapter.
// Separate from trade/gains — stored under its own localStorage key outside GAS,
// and persisted to GAS Sheets via wait-for-server async thunks in GAS runtime.

import { createAction, createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import type { PayloadAction } from '@reduxjs/toolkit';
import type { DividendRecord, DividendRemittance } from '../types/trade';
import {
  applyDividendRemittance,
  calculateDividendTHB,
  calculateWhtCredit,
  getDividendYears,
  validateRemittance,
} from '../engine/dividendEngine';
import { STORAGE_KEYS_DIVIDEND, MONEY_TOLERANCE_USD } from '../constants';
import { dividendRecordSchema, safeParseArray } from '../validation/schemas';
import { getApiClient, hasCustomApiClient, isGasRuntime } from '../services/apiClient';
import {
  isApiError,
  type ApiError,
  type RawDividendRecord,
  type RawDividendRemittance,
} from '../services/apiTypes';
import { clearStoredToken } from '../services/tokenStorage';

const unauthorizedAction = createAction<ApiError | undefined>('auth/unauthorized');

function shouldUseRemoteApi(): boolean {
  return isGasRuntime() || hasCustomApiClient();
}

function repairDividendRecords(records: DividendRecord[]): {
  records: DividendRecord[];
  repaired: boolean;
} {
  let repaired = false;
  const next = records.map((record) => {
    let recordChanged = false;
    const nextRemits = record.remittances.map((remit) => {
      if (remit.reportableIncomeTHB !== remit.remitTHB) {
        recordChanged = true;
        return { ...remit, reportableIncomeTHB: remit.remitTHB };
      }
      return remit;
    });
    const totalRemittedUSD = nextRemits.reduce((sum, r) => sum + r.amountUSD, 0);
    const clampedRemaining = Math.max(0, record.netAmountUSD - totalRemittedUSD);
    if (
      recordChanged ||
      record.remainingToRemitUSD < 0 ||
      Math.abs(record.remainingToRemitUSD - clampedRemaining) > 1e-9
    ) {
      repaired = true;
      return {
        ...record,
        totalRemittedUSD,
        remainingToRemitUSD: clampedRemaining,
        remittances: nextRemits,
      };
    }
    return record;
  });
  return { records: next, repaired };
}

// ─── Persistence ──────────────────────────────────────────────────────────

function loadDividends(): DividendRecord[] {
  if (isGasRuntime()) return [];
  try {
    const data = localStorage.getItem(STORAGE_KEYS_DIVIDEND.DIVIDENDS);
    if (data) {
      const parsed: unknown = JSON.parse(data);
      const valid = safeParseArray(dividendRecordSchema, parsed) as DividendRecord[];
      const { records, repaired } = repairDividendRecords(valid);
      if (repaired) saveDividends(records);
      return records;
    }
  } catch (e) {
    console.error('Failed to load dividends:', e);
  }
  return [];
}

function saveDividends(dividends: DividendRecord[]): void {
  if (isGasRuntime()) return;
  try {
    localStorage.setItem(STORAGE_KEYS_DIVIDEND.DIVIDENDS, JSON.stringify(dividends));
  } catch (e) {
    console.error('Failed to save dividends:', e);
  }
}

// ─── State ──────────────────────────────────────────────────────────────────

export interface DividendState {
  records: DividendRecord[];
  displayYear: number;
  availableYears: number[];
  saving: boolean;
  apiError: ApiError | null;
}

export interface HydrateDividendsPayload {
  dividends: RawDividendRecord[];
  dividendRemits: RawDividendRemittance[];
  preserveYear?: boolean;
}

function buildInitialState(): DividendState {
  const records = loadDividends();
  const availableYears = getDividendYears(records);
  const currentYear = new Date().getFullYear();
  const displayYear = availableYears.includes(currentYear)
    ? currentYear
    : availableYears[0] || currentYear;

  return {
    records,
    displayYear,
    availableYears,
    saving: false,
    apiError: null,
  };
}

// ─── Hydration & Mutation Helpers ───────────────────────────────────────────

function rebuildDividendRecord(
  raw: RawDividendRecord,
  externalRemits: RawDividendRemittance[],
): DividendRecord {
  const whtAmountUSD =
    typeof raw.whtAmountUSD === 'number'
      ? raw.whtAmountUSD
      : raw.grossAmountUSD * (raw.whtRate / 100);
  const netAmountUSD =
    typeof raw.netAmountUSD === 'number' ? raw.netAmountUSD : raw.grossAmountUSD - whtAmountUSD;
  const snapshot = calculateDividendTHB(raw.grossAmountUSD, raw.whtRate, raw.dividendFxRate);

  const byId = new Map<string, RawDividendRemittance>();
  for (const r of raw.remittances ?? []) byId.set(r.id, r);
  for (const r of externalRemits) byId.set(r.id, r);

  const remittances: DividendRemittance[] = Array.from(byId.values())
    .sort((a, b) => a.remitDate.localeCompare(b.remitDate))
    .map((r) => {
      const remitTHB = r.amountUSD * r.remitFxRate;
      const reportableIncomeTHB = remitTHB;
      const whtCreditTHB = calculateWhtCredit(
        r.amountUSD,
        netAmountUSD,
        whtAmountUSD,
        r.remitFxRate,
      );
      return {
        id: r.id,
        dividendId: r.dividendId,
        amountUSD: r.amountUSD,
        remitDate: r.remitDate,
        remitFxRate: r.remitFxRate,
        remitTHB,
        reportableIncomeTHB,
        whtCreditTHB,
        ...(r.notes !== undefined ? { notes: r.notes } : {}),
        ...(r.docRef ? { docRef: r.docRef } : {}),
      };
    });

  const totalRemittedUSD = remittances.reduce((sum, r) => sum + r.amountUSD, 0);
  const remainingToRemitUSD = Math.max(0, netAmountUSD - totalRemittedUSD);

  return {
    id: raw.id,
    date: raw.date,
    symbol: raw.symbol,
    country: raw.country,
    grossAmountUSD: raw.grossAmountUSD,
    whtRate: raw.whtRate,
    whtAmountUSD,
    netAmountUSD,
    dividendFxRate: raw.dividendFxRate,
    grossAmountTHB: snapshot.grossAmountTHB,
    whtAmountTHB: snapshot.whtAmountTHB,
    netAmountTHB: snapshot.netAmountTHB,
    totalRemittedUSD,
    remainingToRemitUSD,
    remittances,
    ...(raw.notes !== undefined ? { notes: raw.notes } : {}),
  };
}

/**
 * Re-derives every remittance's THB figures from the parent's current WHT / net
 * amounts (cumulatively, in date order) and carries over a stored `docRef` when the
 * incoming copy omits it. Returns `null` when the remittances no longer fit the net amount.
 */
function normalizeDividendRemittances(
  record: DividendRecord,
  previous?: DividendRecord,
): DividendRecord | null {
  const prevDocs = new Map((previous?.remittances ?? []).map((r) => [r.id, r.docRef]));
  const sorted = [...record.remittances].sort((a, b) => a.remitDate.localeCompare(b.remitDate));
  let running = 0;
  const remittances: DividendRemittance[] = [];
  for (const r of sorted) {
    const remainingBefore = Math.max(0, record.netAmountUSD - running);
    const remitTHB = r.amountUSD * r.remitFxRate;
    const whtCreditTHB = calculateWhtCredit(
      r.amountUSD,
      record.netAmountUSD,
      record.whtAmountUSD,
      r.remitFxRate,
      remainingBefore,
    );
    const docRef = r.docRef ?? prevDocs.get(r.id);
    const { docRef: _omit, ...rest } = r;
    void _omit;
    remittances.push({
      ...rest,
      remitTHB,
      reportableIncomeTHB: remitTHB,
      whtCreditTHB,
      ...(docRef ? { docRef } : {}),
    });
    running += r.amountUSD;
  }
  if (running > record.netAmountUSD + MONEY_TOLERANCE_USD) return null;
  return {
    ...record,
    remittances,
    totalRemittedUSD: running,
    remainingToRemitUSD: Math.max(0, record.netAmountUSD - running),
  };
}

function applyAddDividend(state: DividendState, record: DividendRecord): void {
  state.records.push(record);
  state.availableYears = getDividendYears(state.records);
  if (!state.availableYears.includes(state.displayYear)) {
    state.displayYear = state.availableYears[0] || new Date().getFullYear();
  }
  saveDividends(state.records);
}

function applyUpdateDividend(state: DividendState, record: DividendRecord): void {
  const index = state.records.findIndex((r) => r.id === record.id);
  if (index !== -1) {
    const normalized = normalizeDividendRemittances(record, state.records[index]);
    if (!normalized) return;
    state.records[index] = normalized;
    state.availableYears = getDividendYears(state.records);
    saveDividends(state.records);
  }
}

function applyDeleteDividend(state: DividendState, id: string): void {
  state.records = state.records.filter((r) => r.id !== id);
  state.availableYears = getDividendYears(state.records);
  if (state.availableYears.length > 0 && !state.availableYears.includes(state.displayYear)) {
    state.displayYear = state.availableYears[0];
  }
  saveDividends(state.records);
}

function applyAddDividendRemittanceToState(
  state: DividendState,
  remittance: DividendRemittance,
): void {
  const index = state.records.findIndex((r) => r.id === remittance.dividendId);
  if (index === -1) return;

  const check = validateRemittance(state.records[index], remittance.amountUSD);
  if (!check.valid) {
    console.error('Rejected dividend remittance:', check.message);
    return;
  }

  try {
    state.records[index] = applyDividendRemittance(state.records[index], remittance);
    state.availableYears = getDividendYears(state.records);
    if (!state.availableYears.includes(state.displayYear)) {
      state.displayYear = state.availableYears[0] || new Date().getFullYear();
    }
    saveDividends(state.records);
  } catch (e) {
    console.error('Failed to add dividend remittance:', e);
  }
}

function applySetDividendRemittanceDocRefToState(
  state: DividendState,
  payload: { dividendId: string; remittanceId: string; docRef?: string },
): void {
  const record = state.records.find((r) => r.id === payload.dividendId);
  const remittance = record?.remittances.find((r) => r.id === payload.remittanceId);
  if (!record || !remittance) return;

  if (payload.docRef) remittance.docRef = payload.docRef;
  else delete remittance.docRef;

  saveDividends(state.records);
}

function applyRemoveDividendRemittanceToState(
  state: DividendState,
  payload: { dividendId: string; remittanceId: string },
): void {
  const index = state.records.findIndex((r) => r.id === payload.dividendId);
  if (index === -1) return;

  const record = state.records[index];
  const filteredRemits = record.remittances.filter((r) => r.id !== payload.remittanceId);
  const totalRemittedUSD = filteredRemits.reduce((sum, r) => sum + r.amountUSD, 0);

  state.records[index] = {
    ...record,
    totalRemittedUSD,
    remainingToRemitUSD: Math.max(0, record.netAmountUSD - totalRemittedUSD),
    remittances: filteredRemits,
  };
  state.availableYears = getDividendYears(state.records);
  saveDividends(state.records);
}

function applyImportDividendsToState(state: DividendState, incomingRecords: DividendRecord[]): void {
  // A dividends file is a snapshot: never let it delete a remittance the app
  // already recorded against a record it still contains (spec: dividend-import-safety).
  const dedupedIncoming = Array.from(new Map(incomingRecords.map((r) => [r.id, r])).values());
  const stored = new Map(state.records.map((r) => [r.id, r]));
  state.records = dedupedIncoming.map((incoming) => {
    const existing = stored.get(incoming.id);
    if (!existing) return normalizeDividendRemittances(incoming) ?? incoming;
    if (existing.remittances.length === 0) return normalizeDividendRemittances(incoming, existing) ?? incoming;

    const byId = new Map<string, DividendRemittance>();
    for (const r of existing.remittances) byId.set(r.id, r);
    for (const r of incoming.remittances) byId.set(r.id, r); // the file wins on a shared id
    const remittances = Array.from(byId.values()).sort((a, b) =>
      a.remitDate.localeCompare(b.remitDate),
    );
    const totalRemittedUSD = remittances.reduce((sum, r) => sum + r.amountUSD, 0);

    const merged: DividendRecord = {
      ...incoming,
      remittances,
      totalRemittedUSD,
      remainingToRemitUSD: Math.max(0, incoming.netAmountUSD - totalRemittedUSD),
    };
    // An import that would over-remit the new net amount never overwrites the stored record.
    return normalizeDividendRemittances(merged, existing) ?? existing;
  });
  state.availableYears = getDividendYears(state.records);
  if (state.availableYears.length > 0 && !state.availableYears.includes(state.displayYear)) {
    state.displayYear = state.availableYears[0];
  }
  saveDividends(state.records);
}

function applyClearAllDividendsToState(state: DividendState): void {
  state.records = [];
  state.availableYears = [];
  state.displayYear = new Date().getFullYear();
  saveDividends([]);
}

function resetDividendStateInMemory(state: DividendState): void {
  state.records = [];
  state.availableYears = [];
  state.displayYear = new Date().getFullYear();
  state.saving = false;
  state.apiError = null;
}

// ─── Async Persistence Thunks ───────────────────────────────────────────────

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

export const addDividendAsync = createAsyncThunk<
  DividendRecord,
  DividendRecord,
  { rejectValue: ApiError }
>('dividend/addDividendAsync', async (record, { dispatch, rejectWithValue }) => {
  if (!shouldUseRemoteApi()) return record;
  const res = await getApiClient().dividendsCreate(record);
  if (isApiError(res)) return rejectWithValue(handleApiFailure(res.error, dispatch));
  return record;
});

export const updateDividendAsync = createAsyncThunk<
  DividendRecord,
  DividendRecord,
  { rejectValue: ApiError }
>('dividend/updateDividendAsync', async (record, { dispatch, rejectWithValue }) => {
  if (!shouldUseRemoteApi()) return record;
  const res = await getApiClient().dividendsUpdate(record);
  if (isApiError(res)) return rejectWithValue(handleApiFailure(res.error, dispatch));
  return record;
});

export const deleteDividendAsync = createAsyncThunk<string, string, { rejectValue: ApiError }>(
  'dividend/deleteDividendAsync',
  async (id, { dispatch, rejectWithValue }) => {
    if (!shouldUseRemoteApi()) return id;
    const res = await getApiClient().dividendsDelete({ id });
    if (isApiError(res)) return rejectWithValue(handleApiFailure(res.error, dispatch));
    return id;
  },
);

export const importDividendsAsync = createAsyncThunk<
  DividendRecord[],
  DividendRecord[],
  { rejectValue: ApiError }
>('dividend/importDividendsAsync', async (records, { dispatch, rejectWithValue }) => {
  if (!shouldUseRemoteApi()) return records;
  const res = await getApiClient().dividendsImportBulk({ dividends: records });
  if (isApiError(res)) return rejectWithValue(handleApiFailure(res.error, dispatch));
  return records;
});

export const clearAllDividendsAsync = createAsyncThunk<void, void, { rejectValue: ApiError }>(
  'dividend/clearAllDividendsAsync',
  async (_arg, { dispatch, rejectWithValue }) => {
    if (!shouldUseRemoteApi()) return;
    const res = await getApiClient().dividendsClearAll();
    if (isApiError(res)) return rejectWithValue(handleApiFailure(res.error, dispatch));
  },
);

export const addDividendRemittanceAsync = createAsyncThunk<
  DividendRemittance,
  DividendRemittance,
  { rejectValue: ApiError }
>(
  'dividend/addDividendRemittanceAsync',
  async (remittance, { dispatch, getState, rejectWithValue }) => {
    if (!shouldUseRemoteApi()) return remittance;

    const divState = (getState() as { dividend?: DividendState }).dividend;
    const record = divState?.records.find((r) => r.id === remittance.dividendId);
    if (record) {
      const check = validateRemittance(record, remittance.amountUSD);
      if (!check.valid) {
        return rejectWithValue({
          code: 'VALIDATION_ERROR',
          message: check.message ?? 'Invalid dividend remittance amount',
        });
      }
    }

    const res = await getApiClient().dividendRemitsCreate(remittance);
    if (isApiError(res)) return rejectWithValue(handleApiFailure(res.error, dispatch));
    return remittance;
  },
);

export const removeDividendRemittanceAsync = createAsyncThunk<
  { dividendId: string; remittanceId: string },
  { dividendId: string; remittanceId: string },
  { rejectValue: ApiError }
>('dividend/removeDividendRemittanceAsync', async (payload, { dispatch, rejectWithValue }) => {
  if (!shouldUseRemoteApi()) return payload;
  const res = await getApiClient().dividendRemitsDelete({
    id: payload.remittanceId,
    dividendId: payload.dividendId,
  });
  if (isApiError(res)) return rejectWithValue(handleApiFailure(res.error, dispatch));
  return payload;
});

export const setDividendRemittanceDocRefAsync = createAsyncThunk<
  { dividendId: string; remittanceId: string; docRef?: string },
  { dividendId: string; remittanceId: string; docRef?: string },
  { rejectValue: ApiError }
>('dividend/setDividendRemittanceDocRefAsync', async (payload, { dispatch, rejectWithValue }) => {
  if (!shouldUseRemoteApi()) return payload;
  const res = await getApiClient().dividendRemitsSetDocRef({
    id: payload.remittanceId,
    dividendId: payload.dividendId,
    docRef: payload.docRef,
  });
  if (isApiError(res)) return rejectWithValue(handleApiFailure(res.error, dispatch));
  return payload;
});

// ─── Slice ──────────────────────────────────────────────────────────────────

const initialState: DividendState = buildInitialState();

export const dividendSlice = createSlice({
  name: 'dividend',
  initialState,
  reducers: {
    hydrateDividends: (state, action: PayloadAction<HydrateDividendsPayload>) => {
      const remitsByDividend = new Map<string, RawDividendRemittance[]>();
      for (const r of action.payload.dividendRemits) {
        const list = remitsByDividend.get(r.dividendId) ?? [];
        list.push(r);
        remitsByDividend.set(r.dividendId, list);
      }

      const rebuilt = action.payload.dividends.map((d) =>
        rebuildDividendRecord(d, remitsByDividend.get(d.id) ?? []),
      );
      const { records } = repairDividendRecords(rebuilt);
      const availableYears = getDividendYears(records);
      const currentYear = new Date().getFullYear();
      const defaultDisplayYear = availableYears.includes(currentYear)
        ? currentYear
        : availableYears[0] || currentYear;

      state.records = records;
      state.availableYears = availableYears;
      state.displayYear = action.payload.preserveYear
        ? state.displayYear
        : defaultDisplayYear;
      state.saving = false;
      state.apiError = null;
    },

    resetDividendState: (state) => {
      resetDividendStateInMemory(state);
    },

    clearDividendApiError: (state) => {
      state.apiError = null;
    },

    addDividend: (state, action: PayloadAction<DividendRecord>) => {
      applyAddDividend(state, action.payload);
    },

    updateDividend: (state, action: PayloadAction<DividendRecord>) => {
      applyUpdateDividend(state, action.payload);
    },

    deleteDividend: (state, action: PayloadAction<string>) => {
      applyDeleteDividend(state, action.payload);
    },

    addDividendRemittance: (state, action: PayloadAction<DividendRemittance>) => {
      applyAddDividendRemittanceToState(state, action.payload);
    },

    setDividendRemittanceDocRef: (
      state,
      action: PayloadAction<{ dividendId: string; remittanceId: string; docRef?: string }>,
    ) => {
      applySetDividendRemittanceDocRefToState(state, action.payload);
    },

    removeDividendRemittance: (
      state,
      action: PayloadAction<{ dividendId: string; remittanceId: string }>,
    ) => {
      applyRemoveDividendRemittanceToState(state, action.payload);
    },

    repairRemittanceData: (state) => {
      let repaired = false;
      state.records.forEach((record) => {
        record.remittances.forEach((remit) => {
          if (remit.reportableIncomeTHB !== remit.remitTHB) {
            remit.reportableIncomeTHB = remit.remitTHB;
            repaired = true;
          }
        });
      });
      if (repaired) saveDividends(state.records);
    },

    setDividendDisplayYear: (state, action: PayloadAction<number>) => {
      state.displayYear = action.payload;
    },

    importDividends: (state, action: PayloadAction<DividendRecord[]>) => {
      applyImportDividendsToState(state, action.payload);
    },

    clearAllDividends: (state) => {
      applyClearAllDividendsToState(state);
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(unauthorizedAction, (state) => {
        resetDividendStateInMemory(state);
      })
      // addDividendAsync
      .addCase(addDividendAsync.pending, (state) => {
        state.saving = true;
        state.apiError = null;
      })
      .addCase(addDividendAsync.fulfilled, (state, action) => {
        state.saving = false;
        applyAddDividend(state, action.payload);
      })
      .addCase(addDividendAsync.rejected, (state, action) => {
        state.saving = false;
        state.apiError = action.payload ?? {
          code: 'INTERNAL_ERROR',
          message: action.error.message ?? 'Failed to add dividend',
        };
      })
      // updateDividendAsync
      .addCase(updateDividendAsync.pending, (state) => {
        state.saving = true;
        state.apiError = null;
      })
      .addCase(updateDividendAsync.fulfilled, (state, action) => {
        state.saving = false;
        applyUpdateDividend(state, action.payload);
      })
      .addCase(updateDividendAsync.rejected, (state, action) => {
        state.saving = false;
        state.apiError = action.payload ?? {
          code: 'INTERNAL_ERROR',
          message: action.error.message ?? 'Failed to update dividend',
        };
      })
      // deleteDividendAsync
      .addCase(deleteDividendAsync.pending, (state) => {
        state.saving = true;
        state.apiError = null;
      })
      .addCase(deleteDividendAsync.fulfilled, (state, action) => {
        state.saving = false;
        applyDeleteDividend(state, action.payload);
      })
      .addCase(deleteDividendAsync.rejected, (state, action) => {
        state.saving = false;
        state.apiError = action.payload ?? {
          code: 'INTERNAL_ERROR',
          message: action.error.message ?? 'Failed to delete dividend',
        };
      })
      // importDividendsAsync
      .addCase(importDividendsAsync.pending, (state) => {
        state.saving = true;
        state.apiError = null;
      })
      .addCase(importDividendsAsync.fulfilled, (state, action) => {
        state.saving = false;
        applyImportDividendsToState(state, action.payload);
      })
      .addCase(importDividendsAsync.rejected, (state, action) => {
        state.saving = false;
        state.apiError = action.payload ?? {
          code: 'INTERNAL_ERROR',
          message: action.error.message ?? 'Failed to import dividends',
        };
      })
      // clearAllDividendsAsync
      .addCase(clearAllDividendsAsync.pending, (state) => {
        state.saving = true;
        state.apiError = null;
      })
      .addCase(clearAllDividendsAsync.fulfilled, (state) => {
        state.saving = false;
        applyClearAllDividendsToState(state);
      })
      .addCase(clearAllDividendsAsync.rejected, (state, action) => {
        state.saving = false;
        state.apiError = action.payload ?? {
          code: 'INTERNAL_ERROR',
          message: action.error.message ?? 'Failed to clear dividends',
        };
      })
      // addDividendRemittanceAsync
      .addCase(addDividendRemittanceAsync.pending, (state) => {
        state.saving = true;
        state.apiError = null;
      })
      .addCase(addDividendRemittanceAsync.fulfilled, (state, action) => {
        state.saving = false;
        applyAddDividendRemittanceToState(state, action.payload);
      })
      .addCase(addDividendRemittanceAsync.rejected, (state, action) => {
        state.saving = false;
        state.apiError = action.payload ?? {
          code: 'INTERNAL_ERROR',
          message: action.error.message ?? 'Failed to add dividend remittance',
        };
      })
      // removeDividendRemittanceAsync
      .addCase(removeDividendRemittanceAsync.pending, (state) => {
        state.saving = true;
        state.apiError = null;
      })
      .addCase(removeDividendRemittanceAsync.fulfilled, (state, action) => {
        state.saving = false;
        applyRemoveDividendRemittanceToState(state, action.payload);
      })
      .addCase(removeDividendRemittanceAsync.rejected, (state, action) => {
        state.saving = false;
        state.apiError = action.payload ?? {
          code: 'INTERNAL_ERROR',
          message: action.error.message ?? 'Failed to delete dividend remittance',
        };
      })
      // setDividendRemittanceDocRefAsync
      .addCase(setDividendRemittanceDocRefAsync.pending, (state) => {
        state.saving = true;
        state.apiError = null;
      })
      .addCase(setDividendRemittanceDocRefAsync.fulfilled, (state, action) => {
        state.saving = false;
        applySetDividendRemittanceDocRefToState(state, action.payload);
      })
      .addCase(setDividendRemittanceDocRefAsync.rejected, (state, action) => {
        state.saving = false;
        state.apiError = action.payload ?? {
          code: 'INTERNAL_ERROR',
          message: action.error.message ?? 'Failed to update dividend document reference',
        };
      });
  },
});

export const {
  hydrateDividends,
  resetDividendState,
  clearDividendApiError,
  addDividend,
  updateDividend,
  deleteDividend,
  addDividendRemittance,
  setDividendRemittanceDocRef,
  removeDividendRemittance,
  setDividendDisplayYear,
  importDividends,
  clearAllDividends,
  repairRemittanceData,
} = dividendSlice.actions;

export default dividendSlice.reducer;
