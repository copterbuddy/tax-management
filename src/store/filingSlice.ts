// ─── Filing locks ─────────────────────────────────────────────────────────
// A frozen snapshot of the figures that were filed for a tax year, so a later
// edit cannot silently rewrite a declaration. Advisory: it never blocks edits.

import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { FilingFigures } from '../engine/filingSummary';
import { STORAGE_KEYS_YEAR_LOCKS } from '../constants';
import { yearLockSchema } from '../validation/schemas';
import { isGasRuntime } from '../services/apiClient';
import { authUnauthorized } from '../../apps/web/src/shared/store/events';

export interface YearLock {
  lockedAt: string;
  figures: FilingFigures;
}

export interface FilingState {
  locks: Record<number, YearLock>;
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

const initialState: FilingState = {
  locks: loadLocks(),
};

export const filingSlice = createSlice({
  name: 'filing',
  initialState,
  reducers: {
    hydrateLocks: (state, action: PayloadAction<Record<number, YearLock>>) => {
      state.locks = parseLockMap(action.payload);
    },
    resetFilingState: (state) => {
      state.locks = {};
    },
    lockYear: (state, action: PayloadAction<{ year: number; figures: FilingFigures }>) => {
      state.locks[action.payload.year] = {
        lockedAt: new Date().toISOString(),
        figures: action.payload.figures,
      };
    },
    unlockYear: (state, action: PayloadAction<number>) => {
      delete state.locks[action.payload];
    },
  },
  extraReducers: (builder) => {
    builder.addCase(authUnauthorized, (state) => {
      state.locks = {};
    });
  },
});

export const { hydrateLocks, resetFilingState, lockYear, unlockYear } = filingSlice.actions;
export default filingSlice.reducer;
