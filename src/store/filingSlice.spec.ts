import { configureStore } from '@reduxjs/toolkit';
import { STORAGE_KEYS_YEAR_LOCKS } from '../constants';
import type { FilingFigures } from '../engine/filingSummary';
import reducer, {
  hydrateLocks,
  lockYear,
  lockYearAsync,
  resetFilingState,
  unlockYear,
  unlockYearAsync,
} from './filingSlice';
import authReducer from './authSlice';
import { resetApiClient, setApiClient } from '../services/apiClient';
import { clearStoredToken, getStoredToken, setStoredToken } from '../services/tokenStorage';
import type { ApiClient } from '../services/apiTypes';

const figures: FilingFigures = {
  year: 2026,
  dividendGrossTHB: 15.9397,
  dividendCreditTHB: 2.3909,
  capitalGainTHB: 10958.25,
  totalAssessableTHB: 10974.19,
  remittedUSD: 15881.86,
};

const stored = (): Record<string, { lockedAt: string; figures: FilingFigures }> =>
  JSON.parse(localStorage.getItem(STORAGE_KEYS_YEAR_LOCKS.LOCKS) ?? '{}');

beforeEach(() => {
  localStorage.clear();
});

describe('filingSlice', () => {
  it('locks a year with its figures and a timestamp', () => {
    const state = reducer(undefined, lockYear({ year: 2026, figures }));

    expect(state.locks[2026].figures).toEqual(figures);
    expect(state.locks[2026].lockedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(stored()['2026'].figures.capitalGainTHB).toBeCloseTo(10958.25, 2);
  });

  it('keeps the latest snapshot when locking twice', () => {
    let state = reducer(undefined, lockYear({ year: 2026, figures }));
    state = reducer(state, lockYear({ year: 2026, figures: { ...figures, capitalGainTHB: 11000 } }));

    expect(state.locks[2026].figures.capitalGainTHB).toBe(11000);
    expect(Object.keys(state.locks)).toEqual(['2026']);
  });

  it('drops the snapshot on unlock', () => {
    let state = reducer(undefined, lockYear({ year: 2026, figures }));
    state = reducer(state, unlockYear(2026));

    expect(state.locks[2026]).toBeUndefined();
    expect(stored()).toEqual({});
  });

  it('reads the snapshot back on a fresh start', () => {
    reducer(undefined, lockYear({ year: 2026, figures }));

    jest.isolateModules(() => {
      const fresh = require('./filingSlice') as typeof import('./filingSlice');
      const state = fresh.default(undefined, { type: '@@INIT' });
      expect(state.locks[2026].figures.totalAssessableTHB).toBeCloseTo(10974.19, 2);
    });
  });

  it('hydrates and resets locks via hydrateLocks and resetFilingState', () => {
    let state = reducer(
      undefined,
      hydrateLocks({
        2026: { lockedAt: '2026-12-31T00:00:00.000Z', figures },
      }),
    );
    expect(state.locks[2026].figures).toEqual(figures);

    state = reducer(state, resetFilingState());
    expect(state.locks).toEqual({});
  });

  it('supports lockYearAsync and unlockYearAsync locally and handles remote errors / UNAUTHORIZED', async () => {
    resetApiClient();
    const localStore = configureStore({ reducer: { filing: reducer } });
    await localStore.dispatch(lockYearAsync({ year: 2026, figures }));
    expect(localStore.getState().filing.locks[2026].figures).toEqual(figures);

    await localStore.dispatch(unlockYearAsync(2026));
    expect(localStore.getState().filing.locks[2026]).toBeUndefined();

    const mockClient = {
      yearLocksLock: jest.fn().mockResolvedValue({
        ok: false,
        error: { code: 'LOCK_TIMEOUT', message: 'Busy' },
      }),
      yearLocksUnlock: jest.fn().mockResolvedValue({
        ok: false,
        error: { code: 'UNAUTHORIZED', message: 'Expired' },
      }),
    } as unknown as ApiClient;
    setApiClient(mockClient);
    setStoredToken('tok_123');

    const remoteStore = configureStore({
      reducer: { auth: authReducer, filing: reducer },
    });
    remoteStore.dispatch(
      hydrateLocks({ 2025: { lockedAt: '2025-12-31T00:00:00.000Z', figures } }),
    );

    await remoteStore.dispatch(lockYearAsync({ year: 2026, figures }));
    expect(remoteStore.getState().filing.locks[2026]).toBeUndefined();
    expect(remoteStore.getState().filing.locks[2025]).toBeDefined();
    expect(remoteStore.getState().filing.apiError?.code).toBe('LOCK_TIMEOUT');

    await remoteStore.dispatch(unlockYearAsync(2025));
    expect(getStoredToken()).toBeNull();
    expect(remoteStore.getState().auth.status).toBe('unauthenticated');
    expect(remoteStore.getState().filing.locks).toEqual({});

    resetApiClient();
    clearStoredToken();
  });

  it('recovers safely when tax_tracker_year_locks contains "null", array, or partially corrupted lock entries', () => {
    localStorage.setItem(STORAGE_KEYS_YEAR_LOCKS.LOCKS, 'null');
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fresh = require('./filingSlice') as typeof import('./filingSlice');
      expect(fresh.default(undefined, { type: '@@INIT' }).locks).toEqual({});
    });

    localStorage.setItem(STORAGE_KEYS_YEAR_LOCKS.LOCKS, '[]');
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fresh = require('./filingSlice') as typeof import('./filingSlice');
      expect(fresh.default(undefined, { type: '@@INIT' }).locks).toEqual({});
    });

    localStorage.setItem(
      STORAGE_KEYS_YEAR_LOCKS.LOCKS,
      JSON.stringify({
        '2026': { lockedAt: '2027-03-01T10:00:00.000Z', figures },
        '2025': { broken: true },
        notAYear: { lockedAt: '2026-01-01T00:00:00.000Z', figures },
      }),
    );
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fresh = require('./filingSlice') as typeof import('./filingSlice');
      const locks = fresh.default(undefined, { type: '@@INIT' }).locks;
      expect(locks[2026].figures).toEqual(figures);
      expect(locks[2025]).toBeUndefined();
      expect(Object.keys(locks)).toEqual(['2026']);
    });
  });
});
