import { configureStore } from '@reduxjs/toolkit';
import { STORAGE_KEYS_YEAR_LOCKS } from '../constants';
import type { FilingFigures } from '../engine/filingSummary';
import { createPersistenceMiddleware } from '../../apps/web/src/shared/store/persistenceMiddleware';
import reducer, { hydrateLocks, lockYear, resetFilingState, unlockYear } from './filingSlice';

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

function createTestStore() {
  return configureStore({
    reducer: { filing: reducer },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware().concat(createPersistenceMiddleware()),
  });
}

beforeEach(() => {
  localStorage.clear();
});

describe('filingSlice', () => {
  it('does not call localStorage.setItem when calling reducer directly', () => {
    const setItemSpy = jest.spyOn(Storage.prototype, 'setItem');
    let state = reducer(undefined, lockYear({ year: 2026, figures }));
    state = reducer(state, unlockYear(2026));
    expect(state.locks).toEqual({});
    expect(setItemSpy).not.toHaveBeenCalled();
    setItemSpy.mockRestore();
  });

  it('locks a year with its figures and a timestamp', () => {
    const store = createTestStore();
    store.dispatch(lockYear({ year: 2026, figures }));
    const state = store.getState().filing;

    expect(state.locks[2026].figures).toEqual(figures);
    expect(state.locks[2026].lockedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(stored()['2026'].figures.capitalGainTHB).toBeCloseTo(10958.25, 2);
  });

  it('keeps the latest snapshot when locking twice', () => {
    let state = reducer(undefined, lockYear({ year: 2026, figures }));
    state = reducer(
      state,
      lockYear({ year: 2026, figures: { ...figures, capitalGainTHB: 11000 } }),
    );

    expect(state.locks[2026].figures.capitalGainTHB).toBe(11000);
    expect(Object.keys(state.locks)).toEqual(['2026']);
  });

  it('drops the snapshot on unlock', () => {
    const store = createTestStore();
    store.dispatch(lockYear({ year: 2026, figures }));
    store.dispatch(unlockYear(2026));

    expect(store.getState().filing.locks[2026]).toBeUndefined();
    expect(stored()).toEqual({});
  });

  it('reads the snapshot back on a fresh start', () => {
    const store = createTestStore();
    store.dispatch(lockYear({ year: 2026, figures }));

    jest.isolateModules(() => {
      const fresh = require('./filingSlice') as typeof import('./filingSlice');
      const state = fresh.default(undefined, { type: '@@INIT' });
      expect(state.locks[2026].figures.totalAssessableTHB).toBeCloseTo(10974.19, 2);
    });
  });

  it('hydrates and resets locks via hydrateLocks, resetFilingState, and auth/unauthorized', () => {
    let state = reducer(
      undefined,
      hydrateLocks({
        2026: { lockedAt: '2026-12-31T00:00:00.000Z', figures },
      }),
    );
    expect(state.locks[2026].figures).toEqual(figures);

    state = reducer(state, { type: 'auth/unauthorized' });
    expect(state.locks).toEqual({});

    state = reducer(
      state,
      hydrateLocks({
        2025: { lockedAt: '2025-12-31T00:00:00.000Z', figures },
      }),
    );
    state = reducer(state, resetFilingState());
    expect(state.locks).toEqual({});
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
