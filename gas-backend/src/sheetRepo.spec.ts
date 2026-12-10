import {
  GasSheetStore,
  InMemorySheetStore,
  InMemoryLockProvider,
  InMemoryCacheProvider,
  InMemoryConfigProvider,
} from './sheetRepo';
import { ALL_SHEET_SCHEMAS, SHEET_NAMES, SHEET_SCHEMAS } from './schema';
import { ApiError } from './types';

describe('sheetRepo (InMemorySheetStore, LockProvider, CacheProvider)', () => {
  it('setupSheets() creates all 8 tabs with headers and Plain Text columns idempotently', () => {
    const store = new InMemorySheetStore({ autoSetup: false });
    expect(store.hasSheet(SHEET_NAMES.USERS)).toBe(false);

    const first = store.setupSheets();
    expect(first.created).toHaveLength(8);
    expect(first.existing).toHaveLength(0);

    for (const schema of ALL_SHEET_SCHEMAS) {
      expect(store.hasSheet(schema.name)).toBe(true);
      expect(store.getHeaders(schema.name)).toEqual([...schema.headers]);
      expect(store.getPlainTextColumns(schema.name)).toEqual(
        [...schema.plainTextColumns].sort((a, b) => a - b),
      );
    }

    // Seed data and re-run setupSheets() — existing rows must survive untouched
    store.appendRows(SHEET_NAMES.TRADES, [
      ['t-1', 'u-1', '2025-01-10', 'AAPL', 'BUY', 'Dime', 1, 100, '', 0, 0, 0, 0, 0, '', '2025-01-10T00:00:00.000Z'],
    ]);

    const second = store.setupSheets();
    expect(second.created).toHaveLength(0);
    expect(second.existing).toHaveLength(8);
    expect(store.readAllRows(SHEET_NAMES.TRADES)).toHaveLength(1);
    expect(SHEET_SCHEMAS.trades.plainTextColumns).toContain(3); // date column
  });

  it('supports append, update, delete, and replace operations cleanly', () => {
    const store = new InMemorySheetStore();
    store.appendRows(SHEET_NAMES.SESSIONS, [
      ['h1', 'u1', '2025-12-01T00:00:00.000Z', false, '2025-11-01T00:00:00.000Z'],
      ['h2', 'u1', '2025-12-01T00:00:00.000Z', false, '2025-11-01T00:00:00.000Z'],
    ]);
    expect(store.readAllRows(SHEET_NAMES.SESSIONS)).toHaveLength(2);

    store.updateRowAt(SHEET_NAMES.SESSIONS, 0, [
      'h1',
      'u1',
      '2025-12-01T00:00:00.000Z',
      true,
      '2025-11-01T00:00:00.000Z',
    ]);
    expect(store.readAllRows(SHEET_NAMES.SESSIONS)[0][3]).toBe(true);

    store.deleteRowIndices(SHEET_NAMES.SESSIONS, [0]);
    expect(store.readAllRows(SHEET_NAMES.SESSIONS)).toHaveLength(1);
    expect(store.readAllRows(SHEET_NAMES.SESSIONS)[0][0]).toBe('h2');

    store.replaceAllRows(SHEET_NAMES.SESSIONS, []);
    expect(store.readAllRows(SHEET_NAMES.SESSIONS)).toHaveLength(0);
  });

  it('releases lock in finally even on errors and throws LOCK_TIMEOUT on contention', () => {
    const lock = new InMemoryLockProvider();

    const value = lock.withLock(() => 42);
    expect(value).toBe(42);
    expect(lock.locked).toBe(false);
    expect(lock.acquireCount).toBe(1);
    expect(lock.releaseCount).toBe(1);

    // Exception inside critical section must still release the lock
    expect(() =>
      lock.withLock(() => {
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(lock.locked).toBe(false);
    expect(lock.acquireCount).toBe(2);
    expect(lock.releaseCount).toBe(2);

    // Contention returns structured ApiError('LOCK_TIMEOUT') without invoking callback
    lock.simulateTimeout = true;
    const spy = jest.fn();
    let caught: unknown;
    try {
      lock.withLock(spy);
    } catch (err) {
      caught = err;
    }
    expect(spy).not.toHaveBeenCalled();
    expect(caught).toBeInstanceOf(ApiError);
    expect((caught as ApiError).code).toBe('LOCK_TIMEOUT');
  });

  it('caches entries with TTL expiration and removal', () => {
    let nowMs = 1_000_000;
    const cache = new InMemoryCacheProvider(() => nowMs);
    cache.put('k1', 'v1', 60);
    cache.put('k2', 'v2', 60);

    expect(cache.get('k1')).toBe('v1');
    nowMs += 59_999;
    expect(cache.get('k1')).toBe('v1');
    nowMs += 1;
    expect(cache.get('k1')).toBeNull();

    cache.put('k3', 'v3', 300);
    cache.removeAll(['k2', 'k3']);
    expect(cache.get('k3')).toBeNull();
  });

  it('reads config properties with default null when missing', () => {
    const cfg = new InMemoryConfigProvider({ SHEET_ID: 'abc123' });
    expect(cfg.getProperty('SHEET_ID')).toBe('abc123');
    expect(cfg.getProperty('MISSING')).toBeNull();
  });
});

describe('GasSheetStore build-time __GAS_SHEET_ID__ resolution', () => {
  const g = globalThis as Record<string, unknown>;
  const origSheetId = g.__GAS_SHEET_ID__;
  const origSpreadsheetApp = g.SpreadsheetApp;

  afterEach(() => {
    if (origSheetId === undefined) {
      delete g.__GAS_SHEET_ID__;
    } else {
      g.__GAS_SHEET_ID__ = origSheetId;
    }
    if (origSpreadsheetApp === undefined) {
      delete g.SpreadsheetApp;
    } else {
      g.SpreadsheetApp = origSpreadsheetApp;
    }
  });

  it('throws ApiError(INTERNAL_ERROR) when __GAS_SHEET_ID__ is missing even if SHEET_ID is in ConfigProvider', () => {
    delete g.__GAS_SHEET_ID__;
    const cfg = new InMemoryConfigProvider({ SHEET_ID: 'legacy-script-prop-id' });
    const store = new GasSheetStore(cfg);

    let caught: unknown;
    try {
      store.setupSheets();
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ApiError);
    expect((caught as ApiError).code).toBe('INTERNAL_ERROR');
    expect((caught as ApiError).message).toContain('GAS_SHEET_ID');
  });

  it('throws ApiError(INTERNAL_ERROR) when __GAS_SHEET_ID__ is empty/whitespace even if SHEET_ID is in ConfigProvider', () => {
    g.__GAS_SHEET_ID__ = '   ';
    const cfg = new InMemoryConfigProvider({ SHEET_ID: 'legacy-script-prop-id' });
    const store = new GasSheetStore(cfg);

    let caught: unknown;
    try {
      store.readAllRows(SHEET_NAMES.USERS);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ApiError);
    expect((caught as ApiError).code).toBe('INTERNAL_ERROR');
  });

  it('opens spreadsheet using build-time __GAS_SHEET_ID__ when set', () => {
    g.__GAS_SHEET_ID__ = 'injected-sheet-id';
    const openById = jest.fn().mockReturnValue({
      getSheetByName: () => ({
        getLastRow: () => 1,
      }),
      insertSheet: jest.fn(),
      getSpreadsheetTimeZone: () => 'Asia/Taipei',
    });
    g.SpreadsheetApp = { openById };

    const cfg = new InMemoryConfigProvider({ SHEET_ID: 'ignored-script-prop-id' });
    const store = new GasSheetStore(cfg);
    const rows = store.readAllRows(SHEET_NAMES.USERS);

    expect(rows).toEqual([]);
    expect(openById).toHaveBeenCalledTimes(1);
    expect(openById).toHaveBeenCalledWith('injected-sheet-id');
  });
});
