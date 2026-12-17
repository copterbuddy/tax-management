import crypto from 'node:crypto';
import { GasCryptoProvider, pbkdf2Sha256, utf8ToBytes } from './crypto';
import { SHEET_SCHEMAS, type SheetName } from './schema';
import { GasCacheProvider, GasConfigProvider, GasLockProvider, GasSheetStore } from './sheetRepo';
import { ApiError } from './types';

describe('GAS runtime adapter wrappers', () => {
  const g = globalThis as Record<string, unknown>;
  const origProps = g.PropertiesService;
  const origLock = g.LockService;
  const origCache = g.CacheService;
  const origSpreadsheetApp = g.SpreadsheetApp;
  const origUtilities = g.Utilities;

  afterEach(() => {
    g.PropertiesService = origProps;
    g.LockService = origLock;
    g.CacheService = origCache;
    g.SpreadsheetApp = origSpreadsheetApp;
    g.Utilities = origUtilities;
  });

  it('exercises GasConfigProvider, GasLockProvider, and GasCacheProvider', () => {
    g.PropertiesService = {
      getScriptProperties: () => ({
        getProperty: (k: string) => (k === 'SHEET_ID' ? 's1' : null),
      }),
    };
    const cfg = new GasConfigProvider();
    expect(cfg.getProperty('SHEET_ID')).toBe('s1');
    expect(cfg.getProperty('OTHER')).toBeNull();

    let released = false;
    g.LockService = {
      getScriptLock: () => ({
        tryLock: () => true,
        releaseLock: () => {
          released = true;
        },
      }),
    };
    const lock = new GasLockProvider();
    expect(lock.withLock(() => 42)).toBe(42);
    expect(released).toBe(true);

    g.LockService = {
      getScriptLock: () => ({
        tryLock: () => false,
        releaseLock: () => {},
      }),
    };
    expect(() => lock.withLock(() => 1)).toThrow(ApiError);

    const store = new Map<string, string>();
    g.CacheService = {
      getScriptCache: () => ({
        get: (k: string) => store.get(k) ?? null,
        put: (k: string, v: string) => {
          store.set(k, v);
        },
        remove: (k: string) => {
          store.delete(k);
        },
        removeAll: (keys: string[]) => {
          for (const k of keys) store.delete(k);
        },
      }),
    };
    const cache = new GasCacheProvider();
    cache.put('k1', 'v1', 99999);
    expect(cache.get('k1')).toBe('v1');
    cache.remove('k1');
    expect(cache.get('k1')).toBeNull();
    cache.put('k2', 'v2', 10);
    cache.removeAll([]);
    cache.removeAll(['k2']);
    expect(cache.get('k2')).toBeNull();
  });

  it('exercises GasCryptoProvider randomBytes, randomUuid, hmacSha256, and pbkdf2 guards', () => {
    g.Utilities = {
      getUuid: () => crypto.randomUUID(),
      computeDigest: (_alg: unknown, bytes: number[]) =>
        Array.from(crypto.createHash('sha256').update(Buffer.from(bytes)).digest()),
      DigestAlgorithm: { SHA_256: 'SHA_256' },
    };
    const prov = new GasCryptoProvider();
    expect(prov.randomBytes(32)).toHaveLength(32);
    expect(prov.randomUuid()).toMatch(/^[0-9a-f-]+$/i);
    expect(prov.hmacSha256(utf8ToBytes('k'), utf8ToBytes('m'))).toHaveLength(32);
    expect(() => pbkdf2Sha256(prov, 'pw', new Uint8Array(8), 0, 32)).toThrow();
    expect(() => pbkdf2Sha256(prov, 'pw', new Uint8Array(8), 1, 0)).toThrow();
  });

  it('exercises GasSheetStore read/append/update/delete/replace/ensureAllSheets', () => {
    function makeMockSheet(headers: readonly string[]) {
      const rows: unknown[][] = [[...headers]];
      return {
        getName: () => 'sheet',
        getLastRow: () => rows.length,
        getLastColumn: () => rows[0]?.length ?? 0,
        getMaxRows: () => Math.max(rows.length, 3),
        getRange: (r: number, c: number, numRows: number, numCols: number) => ({
          getValues: () =>
            rows.slice(r - 1, r - 1 + numRows).map((row) => row.slice(c - 1, c - 1 + numCols)),
          setValues: (vals: unknown[][]) => {
            for (let i = 0; i < vals.length; i++) {
              rows[r - 1 + i] = [...vals[i]];
            }
          },
          setNumberFormat: () => {},
          setFontWeight: () => {},
          clearContent: () => {
            rows.splice(r - 1, numRows);
          },
        }),
        appendRow: (row: unknown[]) => {
          rows.push([...row]);
        },
        deleteRow: (rowNum: number) => {
          rows.splice(rowNum - 1, 1);
        },
        setFrozenRows: () => {},
      };
    }

    const sheets = new Map<string, ReturnType<typeof makeMockSheet>>();
    sheets.set('year_locks', makeMockSheet(SHEET_SCHEMAS.year_locks.headers));
    g.SpreadsheetApp = {
      openById: () => ({
        getSpreadsheetTimeZone: () => 'Asia/Bangkok',
        getSheetByName: (name: string) => sheets.get(name) ?? null,
        insertSheet: (name: string) => {
          const s = makeMockSheet(SHEET_SCHEMAS[name as SheetName].headers);
          sheets.set(name, s);
          return s;
        },
      }),
    };

    const store = new GasSheetStore(new GasConfigProvider(), 'sheet_1');
    expect(store.getTimeZone()).toBe('Asia/Bangkok');
    const ensured = store.setupSheets();
    expect(ensured.existing).toContain('year_locks');
    expect(ensured.created.length).toBeGreaterThan(0);

    const row1 = ['u1', '2026', '2026-12-31T00:00:00.000Z', '{}', '2026-12-31T00:00:00.000Z'];
    store.appendRows('year_locks', [row1]);
    expect(store.readAllRows('year_locks')).toHaveLength(1);

    const row1Updated = [
      'u1',
      '2026',
      '2026-12-31T01:00:00.000Z',
      '{}',
      '2026-12-31T01:00:00.000Z',
    ];
    store.updateRowAt('year_locks', 0, row1Updated);
    expect(store.readAllRows('year_locks')[0][2]).toBe('2026-12-31T01:00:00.000Z');
    expect(() => store.updateRowAt('year_locks', -1, row1Updated)).toThrow(ApiError);
    expect(() => store.updatePhysicalRow('year_locks', 1, row1Updated)).toThrow(ApiError);

    store.deleteRowIndices('year_locks', [0]);
    expect(store.readAllRows('year_locks')).toHaveLength(0);

    store.replaceAllRows('year_locks', [row1, row1Updated]);
    expect(store.readAllRows('year_locks')).toHaveLength(2);
    store.replaceAllRows('year_locks', [row1]);
    expect(store.readAllRows('year_locks')).toHaveLength(1);
    store.appendRows('year_locks', []);
    store.deletePhysicalRows('year_locks', []);

    const tinySheet = makeMockSheet(SHEET_SCHEMAS.year_locks.headers);
    tinySheet.getMaxRows = () => 2;
    tinySheet.appendRow(row1);
    sheets.set('year_locks', tinySheet);
    store.deletePhysicalRows('year_locks', [2]);
    expect(store.readAllRows('year_locks')).toHaveLength(0);

    g.SpreadsheetApp = {
      openById: () => {
        throw new Error('No spreadsheet');
      },
    };
    const brokenStore = new GasSheetStore(new GasConfigProvider(), 'sheet_broken');
    expect(brokenStore.getTimeZone()).toBe('Asia/Bangkok');
  });
});
