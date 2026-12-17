import { GasSheetStore } from './sheetRepo';
import {
  InMemorySheetStore,
  InMemoryLockProvider,
  InMemoryCacheProvider,
  InMemoryConfigProvider,
} from './test-helpers/inMemorySheetStore';
import {
  ALL_SHEET_SCHEMAS,
  SHEET_NAMES,
  SHEET_SCHEMAS,
  deserializeTradeRow,
  serializeTradeRow,
} from './schema';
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
      [
        't-1',
        'u-1',
        '2025-01-10',
        'AAPL',
        'BUY',
        'Dime',
        1,
        100,
        '',
        0,
        0,
        0,
        0,
        0,
        '',
        '2025-01-10T00:00:00.000Z',
      ],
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

describe('GasSheetStore simulated SpreadsheetApp hardening (Task 9.1)', () => {
  const g = globalThis as Record<string, unknown>;
  const origSheetId = g.__GAS_SHEET_ID__;
  const origSpreadsheetApp = g.SpreadsheetApp;

  afterEach(() => {
    if (origSheetId === undefined) delete g.__GAS_SHEET_ID__;
    else g.__GAS_SHEET_ID__ = origSheetId;
    if (origSpreadsheetApp === undefined) delete g.SpreadsheetApp;
    else g.SpreadsheetApp = origSpreadsheetApp;
  });

  function createFakeSpreadsheet(opts?: { initialMaxRows?: number; failOnSetValuesCall?: number }) {
    const makeTab = (name: string) => {
      const schema = SHEET_SCHEMAS[name as keyof typeof SHEET_SCHEMAS];
      const state = {
        name,
        headers: (schema ? [...schema.headers] : []) as unknown[],
        rows: [] as unknown[][],
        formats: {} as Record<string, string>,
        maxRows: opts?.initialMaxRows ?? 100,
        frozenRows: 1,
        setValuesCalls: 0,
        clearContentCalls: 0,
        clearContentBeforeSetValues: false,
      };

      const sheet = {
        getName: () => state.name,
        getLastRow: () => {
          for (let i = state.rows.length - 1; i >= 0; i--) {
            if (state.rows[i].some((c) => c !== '' && c !== null && c !== undefined)) {
              return i + 2;
            }
          }
          return state.headers.length > 0 ? 1 : 0;
        },
        getLastColumn: () => state.headers.length,
        getMaxRows: () => state.maxRows,
        setFrozenRows: (n: number) => {
          state.frozenRows = n;
        },
        deleteRow: (rowPos: number) => {
          if (state.maxRows <= state.frozenRows + 1) {
            throw new Error('Cannot delete all non-frozen rows');
          }
          const idx = rowPos - 2;
          if (idx >= 0 && idx < state.rows.length) {
            state.rows.splice(idx, 1);
          }
          state.maxRows -= 1;
          return sheet;
        },
        getRange: (row: number, col: number, numRows = 1, numCols = 1) => ({
          setNumberFormat: (fmt: string) => {
            for (let r = row; r < row + numRows; r++) {
              for (let c = col; c < col + numCols; c++) {
                state.formats[`${r}:${c}`] = fmt;
              }
            }
          },
          getValues: () => {
            const out: unknown[][] = [];
            for (let r = row; r < row + numRows; r++) {
              const line: unknown[] = [];
              const source = r === 1 ? state.headers : (state.rows[r - 2] ?? []);
              for (let c = col; c < col + numCols; c++) {
                line.push(source[c - 1] ?? '');
              }
              out.push(line);
            }
            return out;
          },
          setValues: (values: unknown[][]) => {
            state.setValuesCalls += 1;
            if (opts?.failOnSetValuesCall && state.setValuesCalls === opts.failOnSetValuesCall) {
              throw new Error('Simulated Sheets write failure');
            }
            if (row === 1 && values.length > 0) {
              state.headers = [...values[0]];
              return;
            }
            for (let i = 0; i < values.length; i++) {
              const targetIdx = row - 2 + i;
              const evaluated = values[i].map((cell, ci) => {
                const absCol = col + ci;
                const fmt = state.formats[`${row + i}:${absCol}`];
                // Simulate Sheets formula evaluation if value starts with '='
                if (typeof cell === 'string' && cell.startsWith('=')) {
                  return `#EVAL:${cell}`;
                }
                // Simulate Sheets date coercion when column is NOT '@'
                if (typeof cell === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(cell) && fmt !== '@') {
                  return new Date(`${cell}T00:00:00.000Z`);
                }
                return cell;
              });
              state.rows[targetIdx] = evaluated;
            }
          },
          clearContent: () => {
            state.clearContentCalls += 1;
            if (state.setValuesCalls === 0) {
              state.clearContentBeforeSetValues = true;
            }
            for (let r = row; r < row + numRows; r++) {
              const idx = r - 2;
              if (idx >= 0 && idx < state.rows.length) {
                for (let c = col; c < col + numCols; c++) {
                  state.rows[idx][c - 1] = '';
                }
              }
            }
          },
        }),
      };
      return { sheet, state };
    };
    const sheets = new Map<string, ReturnType<typeof makeTab>>();

    g.__GAS_SHEET_ID__ = 'fake-sheet-id';
    const setupAll = () => {
      for (const s of ALL_SHEET_SCHEMAS) {
        sheets.set(s.name, makeTab(s.name));
      }
    };
    setupAll();

    g.SpreadsheetApp = {
      openById: () => ({
        getSheetByName: (name: string) => sheets.get(name)?.sheet ?? null,
        insertSheet: (name: string) => {
          const t = makeTab(name);
          sheets.set(name, t);
          return t.sheet;
        },
        getSpreadsheetTimeZone: () => 'Asia/Bangkok',
      }),
    };

    return {
      sheets,
      store: new GasSheetStore(new InMemoryConfigProvider()),
    };
  }

  it('prevents =TEXTJOIN(...) formula evaluation via @ format and formula-prefix escaping', () => {
    const { store } = createFakeSpreadsheet();
    const row = serializeTradeRow(
      'u-1',
      {
        id: 't1',
        date: '2026-01-15',
        symbol: 'AAPL',
        type: 'BUY',
        provider: 'Dime',
        quantity: 1,
        priceUSD: 100,
        commissionUSD: 0,
        exchangeFeeUSD: 0,
        tafFeeUSD: 0,
        commissionRebateUSD: 0,
        vatUSD: 0,
        notes: '=TEXTJOIN(",",TRUE,A1:A9)',
      },
      '2026-01-15T00:00:00.000Z',
    );
    store.appendRows(SHEET_NAMES.TRADES, [row]);
    const loaded = store.readAllRows(SHEET_NAMES.TRADES);
    expect(loaded).toHaveLength(1);
    expect(String(loaded[0][14])).not.toMatch(/^#EVAL:/);
    expect(deserializeTradeRow(loaded[0]).trade.notes).toBe('=TEXTJOIN(",",TRUE,A1:A9)');
  });

  it('replaceAllRows writes new rows before clearing trailing rows so a write error does not blank all users', () => {
    const { sheets, store } = createFakeSpreadsheet();
    store.appendRows(SHEET_NAMES.TRADES, [
      [
        't1',
        'u1',
        '2026-01-01',
        'AAPL',
        'BUY',
        'Dime',
        1,
        100,
        '',
        0,
        0,
        0,
        0,
        0,
        '',
        '2026-01-01T00:00:00Z',
      ],
      [
        't2',
        'u2',
        '2026-01-02',
        'MSFT',
        'BUY',
        'Dime',
        1,
        200,
        '',
        0,
        0,
        0,
        0,
        0,
        '',
        '2026-01-02T00:00:00Z',
      ],
    ]);
    const tabState = sheets.get(SHEET_NAMES.TRADES)!.state;
    tabState.setValuesCalls = 0;
    tabState.clearContentCalls = 0;
    tabState.clearContentBeforeSetValues = false;

    store.replaceAllRows(SHEET_NAMES.TRADES, [
      [
        't2',
        'u2',
        '2026-01-02',
        'MSFT',
        'BUY',
        'Dime',
        1,
        200,
        '',
        0,
        0,
        0,
        0,
        0,
        '',
        '2026-01-02T00:00:00Z',
      ],
    ]);

    expect(tabState.clearContentBeforeSetValues).toBe(false);
    expect(store.readAllRows(SHEET_NAMES.TRADES)).toHaveLength(1);
    expect(store.readAllRows(SHEET_NAMES.TRADES)[0][0]).toBe('t2');
  });

  it('deleteRowIndices handles maxRows === 2 (last remaining non-frozen row) without throwing', () => {
    const { store } = createFakeSpreadsheet({ initialMaxRows: 2 });
    store.appendRows(SHEET_NAMES.SESSIONS, [
      ['h1', 'u1', '2026-12-01T00:00:00.000Z', false, '2026-11-01T00:00:00.000Z'],
    ]);

    expect(() => store.deleteRowIndices(SHEET_NAMES.SESSIONS, [0])).not.toThrow();
    expect(store.readAllRows(SHEET_NAMES.SESSIONS)).toEqual([]);
  });

  it('validates header alignment and filters trailing blank rows on readAllRows', () => {
    const { sheets, store } = createFakeSpreadsheet();
    const tabState = sheets.get(SHEET_NAMES.TRADES)!.state;
    tabState.rows = [
      [
        't1',
        'u1',
        '2026-01-01',
        'AAPL',
        'BUY',
        'Dime',
        1,
        100,
        '',
        0,
        0,
        0,
        0,
        0,
        '',
        '2026-01-01T00:00:00Z',
      ],
      ['', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    ];
    expect(store.readAllRows(SHEET_NAMES.TRADES)).toHaveLength(1);

    // Corrupt header order
    tabState.headers[2] = 'wrong_header';
    expect(() => store.readAllRows(SHEET_NAMES.TRADES)).toThrow(/header/i);
  });
  it('GasSheetStore targets exact physical sheet rows even when interior blank rows exist (Task 3.1)', () => {
    const { sheets, store } = createFakeSpreadsheet();
    const sheet = sheets.get(SHEET_NAMES.TRADES)!.state;
    const rowA = [
      't-1',
      'u1',
      '2026-01-10',
      'AAPL',
      'BUY',
      'Dime',
      1,
      100,
      '',
      0,
      0,
      0,
      0,
      0,
      '',
      '2026-01-10T00:00:00Z',
    ];
    const blankRow = new Array(16).fill('');
    const rowB = [
      't-2',
      'u2',
      '2026-01-11',
      'MSFT',
      'BUY',
      'Dime',
      2,
      200,
      '',
      0,
      0,
      0,
      0,
      0,
      '',
      '2026-01-11T00:00:00Z',
    ];
    sheet.rows = [rowA, blankRow, rowB];

    const entries = (
      store as unknown as {
        readAllRowsWithRowNumbers(name: string): Array<{ rowNumber: number; values: unknown[] }>;
      }
    ).readAllRowsWithRowNumbers(SHEET_NAMES.TRADES);
    expect(entries).toHaveLength(2);
    expect(entries[0].rowNumber).toBe(2);
    expect(entries[1].rowNumber).toBe(4);

    const updatedRowB = [...rowB];
    updatedRowB[6] = 99;
    (
      store as unknown as {
        updatePhysicalRow(name: string, rowNumber: number, row: unknown[]): void;
      }
    ).updatePhysicalRow(SHEET_NAMES.TRADES, entries[1].rowNumber, updatedRowB);
    expect(sheet.rows[0][6]).toBe(1);
    expect(sheet.rows[1].every((c) => c === '')).toBe(true);
    expect(sheet.rows[2][6]).toBe(99);

    (
      store as unknown as {
        deletePhysicalRows(name: string, rowNumbers: number[]): void;
      }
    ).deletePhysicalRows(SHEET_NAMES.TRADES, [entries[1].rowNumber]);
    expect(sheet.rows).toHaveLength(2);
    expect(sheet.rows[0][0]).toBe('t-1');
  });
});

describe('InMemorySheetStore physical rowNumber tracking (Task 3.1)', () => {
  it('InMemorySheetStore supports interior blank rows and physical row operations', () => {
    const store = new InMemorySheetStore();
    (
      store as unknown as {
        injectBlankRowForTest(name: string): void;
      }
    ).injectBlankRowForTest(SHEET_NAMES.TRADES);
    store.appendRows(SHEET_NAMES.TRADES, [['u2', 't-2', '2026-01-11']]);
    const entries = (
      store as unknown as {
        readAllRowsWithRowNumbers(name: string): Array<{ rowNumber: number; values: unknown[] }>;
      }
    ).readAllRowsWithRowNumbers(SHEET_NAMES.TRADES);
    expect(entries).toHaveLength(1);
    expect(entries[0].rowNumber).toBe(3);
  });
});
