// ─── Filing locks ─────────────────────────────────────────────────────────
// A frozen snapshot of the figures that were filed for a tax year, so a later
// edit cannot silently rewrite a declaration. Advisory: it never blocks edits.

import { createAction, createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { FilingFigures } from '../engine/filingSummary';
import { STORAGE_KEYS_YEAR_LOCKS } from '../constants';
import { yearLockSchema } from '../validation/schemas';
import { getApiClient, hasCustomApiClient, isGasRuntime } from '../services/apiClient';
import { isApiError, type ApiError } from '../services/apiTypes';
import { clearStoredToken } from '../services/tokenStorage';

const unauthorizedAction = createAction<ApiError | undefined>('auth/unauthorized');

function shouldUseRemoteApi(): boolean {
  return isGasRuntime() || hasCustomApiClient();
}

export interface YearLock {
  lockedAt: string;
  figures: FilingFigures;
}

export interface FilingState {
  locks: Record<number, YearLock>;
  saving: boolean;
  apiError: ApiError | null;
}

function parseLockMap(raw: unknown): Record<number, YearLock> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const normalized: Record<number, YearLock> = {};
  for (const [key, value] of Object.entries(raw)) {
    const year = Number(key);
    if (!Number.isInteger(year) || year <= 0) continue;
    const check = yearLockSchema.safeParse(value);
    if (check.success) {
      normalized[year] = check.data as YearLock;
    }
  }
  return normalized;
}

function loadLocks(): Record<number, YearLock> {
  if (isGasRuntime()) return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEYS_YEAR_LOCKS.LOCKS);
    if (!raw) return {};
    return parseLockMap(JSON.parse(raw));
  } catch {
    return {};
  }
}

function saveLocks(locks: Record<number, YearLock>): void {
  if (isGasRuntime()) return;
  try {
    localStorage.setItem(STORAGE_KEYS_YEAR_LOCKS.LOCKS, JSON.stringify(locks));
  } catch {
    /* storage full or unavailable — the lock stays in memory for this session */
  }
}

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

export const lockYearAsync = createAsyncThunk<
  { year: number; lockedAt: string; figures: FilingFigures },
  { year: number; figures: FilingFigures; lockedAt?: string },
  { rejectValue: ApiError }
>('filing/lockYearAsync', async (payload, { dispatch, rejectWithValue }) => {
  const lockedAt = payload.lockedAt ?? new Date().toISOString();
  const fullPayload = { year: payload.year, lockedAt, figures: payload.figures };

  if (!shouldUseRemoteApi()) return fullPayload;
  const res = await getApiClient().yearLocksLock(fullPayload);
  if (isApiError(res)) return rejectWithValue(handleApiFailure(res.error, dispatch));
  return fullPayload;
});

export const unlockYearAsync = createAsyncThunk<number, number, { rejectValue: ApiError }>(
  'filing/unlockYearAsync',
  async (year, { dispatch, rejectWithValue }) => {
    if (!shouldUseRemoteApi()) return year;
    const res = await getApiClient().yearLocksUnlock({ year });
    if (isApiError(res)) return rejectWithValue(handleApiFailure(res.error, dispatch));
    return year;
  },
);

const initialState: FilingState = {
  locks: loadLocks(),
  saving: false,
  apiError: null,
};

export const filingSlice = createSlice({
  name: 'filing',
  initialState,
  reducers: {
    hydrateLocks: (state, action: PayloadAction<Record<number, YearLock>>) => {
      state.locks = parseLockMap(action.payload);
      state.saving = false;
      state.apiError = null;
    },
    resetFilingState: (state) => {
      state.locks = {};
      state.saving = false;
      state.apiError = null;
    },
    clearFilingApiError: (state) => {
      state.apiError = null;
    },
    lockYear: (state, action: PayloadAction<{ year: number; figures: FilingFigures }>) => {
      state.locks[action.payload.year] = {
        lockedAt: new Date().toISOString(),
        figures: action.payload.figures,
      };
      saveLocks(state.locks);
    },
    unlockYear: (state, action: PayloadAction<number>) => {
      delete state.locks[action.payload];
      saveLocks(state.locks);
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(unauthorizedAction, (state) => {
        state.locks = {};
        state.saving = false;
        state.apiError = null;
      })
      .addCase(lockYearAsync.pending, (state) => {
        state.saving = true;
        state.apiError = null;
      })
      .addCase(lockYearAsync.fulfilled, (state, action) => {
        state.saving = false;
        state.locks[action.payload.year] = {
          lockedAt: action.payload.lockedAt,
          figures: action.payload.figures,
        };
        saveLocks(state.locks);
      })
      .addCase(lockYearAsync.rejected, (state, action) => {
        state.saving = false;
        state.apiError = action.payload ?? {
          code: 'INTERNAL_ERROR',
          message: action.error.message ?? 'Failed to lock tax year',
        };
      })
      .addCase(unlockYearAsync.pending, (state) => {
        state.saving = true;
        state.apiError = null;
      })
      .addCase(unlockYearAsync.fulfilled, (state, action) => {
        state.saving = false;
        delete state.locks[action.payload];
        saveLocks(state.locks);
      })
      .addCase(unlockYearAsync.rejected, (state, action) => {
        state.saving = false;
        state.apiError = action.payload ?? {
          code: 'INTERNAL_ERROR',
          message: action.error.message ?? 'Failed to unlock tax year',
        };
      });
  },
});

export const {
  hydrateLocks,
  resetFilingState,
  clearFilingApiError,
  lockYear,
  unlockYear,
} = filingSlice.actions;
export default filingSlice.reducer;
