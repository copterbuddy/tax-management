import { configureStore } from '@reduxjs/toolkit';
import dividendReducer, {
  addDividend,
  updateDividend,
  deleteDividend,
  addDividendRemittance,
  setDividendRemittanceDocRef,
  removeDividendRemittance,
  setDividendDisplayYear,
  importDividends,
  clearAllDividends,
  hydrateDividends,
  resetDividendState,
  addDividendAsync,
  updateDividendAsync,
  deleteDividendAsync,
  importDividendsAsync,
  clearAllDividendsAsync,
  addDividendRemittanceAsync,
  removeDividendRemittanceAsync,
  setDividendRemittanceDocRefAsync,
} from './dividendSlice';
import authReducer from './authSlice';
import { resetApiClient, setApiClient } from '../services/apiClient';
import { clearStoredToken, getStoredToken, setStoredToken } from '../services/tokenStorage';
import type { ApiClient } from '../services/apiTypes';
import { STORAGE_KEYS_DIVIDEND } from '../constants';
import { calculateWhtCredit } from '../engine/dividendEngine';
import type { DividendRecord, DividendRemittance } from '../types/trade';

type TestStore = ReturnType<typeof configureStore<{ dividend: ReturnType<typeof dividendReducer> }>>;

// ─── Fixtures ────────────────────────────────────────────────────────────────

function makeDividend(
  overrides: Partial<DividendRecord> = {}
): DividendRecord {
  return {
    id: 'div_1',
    date: '2026-01-15',
    symbol: 'AAPL',
    country: 'US',
    grossAmountUSD: 1000,
    whtRate: 15,
    whtAmountUSD: 150,
    netAmountUSD: 850,
    dividendFxRate: 35,
    grossAmountTHB: 35000,
    whtAmountTHB: 5250,
    netAmountTHB: 29750,
    totalRemittedUSD: 0,
    remainingToRemitUSD: 850,
    remittances: [],
    notes: undefined,
    ...overrides,
  } as DividendRecord;
}

function makeRemittance(
  overrides: Partial<DividendRemittance> = {}
): DividendRemittance {
  return {
    id: 'rem_1',
    dividendId: 'div_1',
    amountUSD: 500,
    remitDate: '2026-01-15',
    remitFxRate: 31,
    remitTHB: 15500,
    reportableIncomeTHB: 15500,
    whtCreditTHB: calculateWhtCredit(500, 850, 150, 31),
    notes: undefined,
    ...overrides,
  } as DividendRemittance;
}

function createTestStore(): TestStore {
  return configureStore({ reducer: { dividend: dividendReducer } });
}

// Clear localStorage in beforeEach — mirrors taxSlice.spec.ts pattern
beforeEach(() => {
  localStorage.clear();
});

// ─── Task 6.1: CRUD actions ─────────────────────────────────────────────────

describe('dividendSlice CRUD', () => {
  it('addDividend pushes a record, updates availableYears, and persists to localStorage', () => {
    const store = createTestStore();
    const record = makeDividend();

    store.dispatch(addDividend(record));

    const state = store.getState().dividend;
    expect(state.records).toHaveLength(1);
    expect(state.records[0].id).toBe('div_1');
    expect(state.availableYears).toContain(2026);

    const saved = localStorage.getItem(STORAGE_KEYS_DIVIDEND.DIVIDENDS);
    expect(saved).not.toBeNull();
    const parsed = JSON.parse(saved!);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].id).toBe('div_1');
  });

  it('updateDividend replaces the matching record and persists', () => {
    const store = createTestStore();
    const record = makeDividend();
    store.dispatch(addDividend(record));

    const updated = makeDividend({ id: 'div_1', symbol: 'GOOGL' });
    store.dispatch(updateDividend(updated));

    const state = store.getState().dividend;
    expect(state.records).toHaveLength(1);
    expect(state.records[0].symbol).toBe('GOOGL');

    const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS_DIVIDEND.DIVIDENDS)!);
    expect(saved[0].symbol).toBe('GOOGL');
  });

  it('updateDividend with unmatched id leaves state unchanged', () => {
    const store = createTestStore();
    const record = makeDividend();
    store.dispatch(addDividend(record));

    store.dispatch(updateDividend(makeDividend({ id: 'nonexistent' })));

    expect(store.getState().dividend.records).toHaveLength(1);
    expect(store.getState().dividend.records[0].id).toBe('div_1');
  });

  it('deleteDividend removes the record, updates availableYears, and clears from storage', () => {
    const store = createTestStore();
    store.dispatch(addDividend(makeDividend({ id: 'div_1', date: '2026-01-15' })));
    store.dispatch(addDividend(makeDividend({ id: 'div_2', date: '2027-01-15' })));

    store.dispatch(deleteDividend('div_1'));

    const state = store.getState().dividend;
    expect(state.records).toHaveLength(1);
    expect(state.records[0].id).toBe('div_2');
    expect(state.availableYears).toEqual([2027]); // 2026 removed after sorting

    const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS_DIVIDEND.DIVIDENDS)!);
    expect(saved).toHaveLength(1);
    expect(saved[0].id).toBe('div_2');
  });

  it('deleteDividend with no remaining records resets availableYears to empty', () => {
    const store = createTestStore();
    store.dispatch(addDividend(makeDividend()));

    store.dispatch(deleteDividend('div_1'));

    const state = store.getState().dividend;
    expect(state.records).toHaveLength(0);
    expect(state.availableYears).toEqual([]);
    expect(state.displayYear).toBe(new Date().getFullYear());
  });
});

// ─── Task 6.2: addDividendRemittance ─────────────────────────────────────────

describe('addDividendRemittance', () => {
  it('recomputes totals and saves to localStorage', () => {
    const store = createTestStore();
    const record = makeDividend();
    store.dispatch(addDividend(record));

    const remittance = makeRemittance({
      amountUSD: 500,
      remitDate: '2026-06-01',
      remitFxRate: 31,
      reportableIncomeTHB: 500 * 31,
      remitTHB: 500 * 31,
      whtCreditTHB: calculateWhtCredit(500, 850, 150, 31),
    });

    store.dispatch(addDividendRemittance(remittance));

    const state = store.getState().dividend;
    const updated = state.records[0];
    expect(updated.remittances).toHaveLength(1);
    expect(updated.totalRemittedUSD).toBe(500);
    expect(updated.remainingToRemitUSD).toBe(350);

    const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS_DIVIDEND.DIVIDENDS)!);
    expect(saved[0].remittances).toHaveLength(1);
  });

  it('repents displayYear when the current year disappears', () => {
    const store = createTestStore();
    const record = makeDividend({
      id: 'div_1',
      date: '2027-01-15',
      remittances: [
        makeRemittance({
          id: 'rem_1',
          dividendId: 'div_1',
          amountUSD: 500,
          remitDate: '2027-01-15',
        }),
      ],
      totalRemittedUSD: 500,
      remainingToRemitUSD: 350,
    });
    store.dispatch(addDividend(record));

    // After adding, displayYear should be 2027 (the only year)
    expect(store.getState().dividend.displayYear).toBe(2027);

    // Removing the only remittance makes the record unremitted,
    // so its dividend-date year (2027) should still appear
    store.dispatch(removeDividendRemittance({ dividendId: 'div_1', remittanceId: 'rem_1' }));

    const state = store.getState().dividend;
    expect(state.availableYears).toContain(2027);
  });

  it('refuses an over-balance remittance before the record is touched', () => {
    const store = createTestStore();
      store.dispatch(addDividend(makeDividend()));
      const before = JSON.stringify(store.getState().dividend);
      const storedBefore = localStorage.getItem(STORAGE_KEYS_DIVIDEND.DIVIDENDS);

    const overBalanceRemit = makeRemittance({
      amountUSD: 1000,
      remitDate: '2026-06-01',
      remitFxRate: 31,
    });

      // Refused by the engine pre-check, so nothing can throw
    expect(() => store.dispatch(addDividendRemittance(overBalanceRemit))).not.toThrow();

      expect(JSON.stringify(store.getState().dividend)).toBe(before);
      expect(localStorage.getItem(STORAGE_KEYS_DIVIDEND.DIVIDENDS)).toBe(storedBefore);
      expect(store.getState().dividend.records[0].remittances).toHaveLength(0);
      expect(store.getState().dividend.records[0].totalRemittedUSD).toBe(0);
      expect(store.getState().dividend.records[0].remainingToRemitUSD).toBe(850);
    });

    it('refuses a non-positive remittance at the same pre-check', () => {
      const store = createTestStore();
      store.dispatch(addDividend(makeDividend()));
      const before = JSON.stringify(store.getState().dividend);

      expect(() => store.dispatch(addDividendRemittance(makeRemittance({ amountUSD: 0 })))).not.toThrow();
      expect(() => store.dispatch(addDividendRemittance(makeRemittance({ amountUSD: -5 })))).not.toThrow();

      expect(JSON.stringify(store.getState().dividend)).toBe(before);
  });
});

// ─── Task 6.3: removeDividendRemittance ──────────────────────────────────────

describe('removeDividendRemittance', () => {
  it('recomputes totals from remaining remittances only', () => {
    const store = createTestStore();
    const record = makeDividend();

    const remit1 = makeRemittance({
      id: 'rem_1',
      dividendId: 'div_1',
      amountUSD: 500,
      remitDate: '2026-01-15',
      remitFxRate: 31,
      reportableIncomeTHB: 500 * 31,
      remitTHB: 500 * 31,
      whtCreditTHB: calculateWhtCredit(500, 850, 150, 31),
    });

    const remit2 = makeRemittance({
      id: 'rem_2',
      dividendId: 'div_1',
      amountUSD: 350,
      remitDate: '2026-06-01',
      remitFxRate: 32,
      reportableIncomeTHB: 350 * 32,
      remitTHB: 350 * 32,
      whtCreditTHB: calculateWhtCredit(350, 850, 150, 32),
    });

    store.dispatch(addDividend(record));
    store.dispatch(addDividendRemittance(remit1));
    store.dispatch(addDividendRemittance(remit2));

    // Before removal: both remittances, total 850 remitted
    expect(store.getState().dividend.records[0].remittances).toHaveLength(2);
    expect(store.getState().dividend.records[0].totalRemittedUSD).toBe(850);
    expect(store.getState().dividend.records[0].remainingToRemitUSD).toBe(0);

    // Remove the first remittance — remaining should be just 350
    store.dispatch(removeDividendRemittance({ dividendId: 'div_1', remittanceId: 'rem_1' }));

    const updated = store.getState().dividend.records[0];
    expect(updated.remittances).toHaveLength(1);
    expect(updated.totalRemittedUSD).toBe(350);
    expect(updated.remainingToRemitUSD).toBe(500);
  });

  it('removing non-existent remittance leaves state unchanged', () => {
    const store = createTestStore();
    store.dispatch(addDividend(makeDividend()));

    store.dispatch(removeDividendRemittance({ dividendId: 'div_1', remittanceId: 'nonexistent' }));

    expect(store.getState().dividend.records[0].remittances).toHaveLength(0);
  });

  it('removing from non-existent dividend leaves state unchanged', () => {
    const store = createTestStore();
    store.dispatch(addDividend(makeDividend()));

    store.dispatch(removeDividendRemittance({ dividendId: 'nonexistent', remittanceId: 'rem_1' }));

    expect(store.getState().dividend.records[0].remittances).toHaveLength(0);
  });
});

// ─── Task 6.4: setDividendDisplayYear, importDividends, clearAllDividends ─────

describe('year selection & bulk ops', () => {
  it('setDividendDisplayYear updates displayYear', () => {
    const store = createTestStore();
    store.dispatch(setDividendDisplayYear(2025));
    expect(store.getState().dividend.displayYear).toBe(2025);
  });

  it('importDividends replaces all records and repoints displayYear', () => {
    const store = createTestStore();
    store.dispatch(addDividend(makeDividend({ id: 'div_old', date: '2026-01-15' })));

    const imported = [
      makeDividend({ id: 'div_new1', date: '2025-01-15' }),
      makeDividend({ id: 'div_new2', date: '2027-01-15' }),
    ];
    store.dispatch(importDividends(imported));

    const state = store.getState().dividend;
    expect(state.records).toHaveLength(2);
    expect(state.records.map(r => r.id)).toEqual(['div_new1', 'div_new2']);
    expect(state.availableYears).toEqual([2027, 2025]);
    expect(state.displayYear).toBe(2027); // newest available year

    const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS_DIVIDEND.DIVIDENDS)!);
    expect(saved).toHaveLength(2);
  });

  it('clearAllDividends wipes to empty and clears storage', () => {
    const store = createTestStore();
    store.dispatch(addDividend(makeDividend()));
    store.dispatch(addDividend(makeDividend({ id: 'div_2' })));

    expect(store.getState().dividend.records).toHaveLength(2);

    store.dispatch(clearAllDividends());

    const state = store.getState().dividend;
    expect(state.records).toHaveLength(0);
    expect(state.availableYears).toEqual([]);
    expect(state.displayYear).toBe(new Date().getFullYear());

    const saved = localStorage.getItem(STORAGE_KEYS_DIVIDEND.DIVIDENDS);
    expect(saved).toBe('[]');
  });
});

// ─── Task 5.2: Reportable-income FX regression guard ─────────────────────────
// Asserts stored reportableIncomeTHB === remitTHB === amountUSD × remitFxRate
// while dividendFxRate differs — the value must be unchanged by the dividend-date rate.

describe('reportable-income FX rule (BR2 regression guard)', () => {
  it('stored reportableIncomeTHB equals remitTHB and is independent of dividendFxRate', () => {
    const store = createTestStore();

    // Record A: dividend-date FX = 30, remit FX = 31
    const dividendA = makeDividend({
      id: 'div_A',
      dividendFxRate: 30,
      date: '2026-01-15',
    });
    store.dispatch(addDividend(dividendA));

    const remitA = makeRemittance({
      id: 'rem_A',
      dividendId: 'div_A',
      amountUSD: 500,
      remitDate: '2026-06-01',
      remitFxRate: 31,
      // Correct reportable income uses remitFxRate
      reportableIncomeTHB: 500 * 31,
      remitTHB: 500 * 31,
      whtCreditTHB: calculateWhtCredit(500, 850, 150, 31),
    });
    store.dispatch(addDividendRemittance(remitA));

    // Record B: dividend-date FX = 40 (different!), same remit
    const dividendB = makeDividend({
      id: 'div_B',
      dividendFxRate: 40,
      date: '2026-01-15',
    });
    store.dispatch(addDividend(dividendB));

    const remitB = makeRemittance({
      id: 'rem_B',
      dividendId: 'div_B',
      amountUSD: 500,
      remitDate: '2026-06-01',
      remitFxRate: 31,
      reportableIncomeTHB: 500 * 31,
      remitTHB: 500 * 31,
      whtCreditTHB: calculateWhtCredit(500, 850, 150, 31),
    });
    store.dispatch(addDividendRemittance(remitB));

    const records = store.getState().dividend.records;
    const recA = records.find(r => r.id === 'div_A')!;
    const recB = records.find(r => r.id === 'div_B')!;

    // Both have identical remitFX → identical reportableIncomeTHB
    const storedA = recA.remittances[0].reportableIncomeTHB;
    const storedB = recB.remittances[0].reportableIncomeTHB;

    const expected = 500 * 31; // amountUSD × remitFxRate

    expect(storedA).toBe(expected);
    expect(storedB).toBe(expected);
    expect(storedA).toBe(storedB); // invariant: dividendFxRate doesn't matter

    // Cross-check against the wrong formula
    expect(storedA).not.toBe(500 * 30);
    expect(storedB).not.toBe(500 * 40);
  });
});
// ─── Import preservation ───────────────────────────────────────────────────

describe('importDividends — remittance preservation', () => {
  function seeded() {
    const store = createTestStore();
    store.dispatch(addDividend(makeDividend()));
    store.dispatch(addDividendRemittance(makeRemittance({ id: 'rem_1', amountUSD: 500 })));
    return store;
  }

  it('keeps a stored remittance when the file carries none', () => {
    const store = seeded();
    store.dispatch(importDividends([makeDividend()]));

    const record = store.getState().dividend.records[0];
    expect(record.remittances).toHaveLength(1);
    expect(record.remittances[0].id).toBe('rem_1');
    expect(record.totalRemittedUSD).toBeCloseTo(500, 2);
    expect(record.remainingToRemitUSD).toBeCloseTo(350, 2);
  });

  it('adds a remittance the file brings', () => {
    const store = seeded();
    const incoming = makeDividend({ remittances: [makeRemittance({ id: 'rem_2', amountUSD: 100, remitDate: '2026-06-01' })] });
    store.dispatch(importDividends([incoming]));

    const record = store.getState().dividend.records[0];
    expect(record.remittances.map(r => r.id).sort()).toEqual(['rem_1', 'rem_2']);
    expect(record.totalRemittedUSD).toBeCloseTo(600, 2);
  });

  it('does not duplicate a shared remittance id', () => {
    const store = seeded();
    const updated = makeRemittance({ id: 'rem_1', amountUSD: 700 });
    store.dispatch(importDividends([makeDividend({ remittances: [updated] })]));

    const record = store.getState().dividend.records[0];
    expect(record.remittances).toHaveLength(1);
    expect(record.remittances[0].amountUSD).toBeCloseTo(700, 2);
    expect(record.totalRemittedUSD).toBeCloseTo(700, 2);
  });

  it('drops a record the import no longer contains', () => {
    const store = seeded();
    store.dispatch(importDividends([makeDividend({ id: 'div_other' })]));

    expect(store.getState().dividend.records.map(r => r.id)).toEqual(['div_other']);
  });

  it('leaves the loaded list untouched on a no-op import', () => {
    const store = seeded();
    const before = JSON.parse(JSON.stringify(store.getState().dividend.records));
    store.dispatch(importDividends(store.getState().dividend.records));
    expect(store.getState().dividend.records).toEqual(before);
  });
});


// ─── Evidence link on a dividend remittance ────────────────────────────────

describe('dividendSlice — remittance document link', () => {
  function seeded() {
    const store = createTestStore();
    store.dispatch(addDividend(makeDividend()));
    store.dispatch(addDividendRemittance(makeRemittance({ id: 'rem_1', amountUSD: 500 })));
    return store;
  }

  it('attaches a link without touching the totals', () => {
    const store = seeded();
    store.dispatch(setDividendRemittanceDocRef({ dividendId: 'div_1', remittanceId: 'rem_1', docRef: 'https://example.com/1099.pdf' }));

    const record = store.getState().dividend.records[0];
    expect(record.remittances[0].docRef).toBe('https://example.com/1099.pdf');
    expect(record.totalRemittedUSD).toBeCloseTo(500, 2);
    expect(record.remainingToRemitUSD).toBeCloseTo(350, 2);
  });

  it('clears the link', () => {
    const store = seeded();
    store.dispatch(setDividendRemittanceDocRef({ dividendId: 'div_1', remittanceId: 'rem_1', docRef: 'https://example.com/1099.pdf' }));
    store.dispatch(setDividendRemittanceDocRef({ dividendId: 'div_1', remittanceId: 'rem_1' }));

    expect(store.getState().dividend.records[0].remittances[0].docRef).toBeUndefined();
  });
});

// ─── Hydration & Wait-for-Server Async Thunks ──────────────────────────────

describe('dividendSlice — hydration & async persistence thunks', () => {
  beforeEach(() => {
    localStorage.clear();
    clearStoredToken();
    resetApiClient();
  });

  afterEach(() => {
    clearStoredToken();
    resetApiClient();
  });

  it('hydrates raw dividend & remittance rows and recomputes THB and WHT credits', () => {
    const store = createTestStore();
    store.dispatch(
      hydrateDividends({
        dividends: [
          {
            id: 'div_1',
            date: '2026-01-15',
            symbol: 'AAPL',
            country: 'US',
            grossAmountUSD: 1000,
            whtRate: 15,
            whtAmountUSD: 150,
            netAmountUSD: 850,
            dividendFxRate: 35,
          },
        ],
        dividendRemits: [
          {
            id: 'rem_1',
            dividendId: 'div_1',
            amountUSD: 500,
            remitDate: '2026-06-01',
            remitFxRate: 31,
            docRef: 'https://example.com/slip.pdf',
          },
        ],
      }),
    );

    const rec = store.getState().dividend.records[0];
    expect(rec.grossAmountTHB).toBe(35000);
    expect(rec.netAmountTHB).toBe(29750);
    expect(rec.totalRemittedUSD).toBe(500);
    expect(rec.remainingToRemitUSD).toBe(350);
    expect(rec.remittances[0].remitTHB).toBe(15500);
    expect(rec.remittances[0].reportableIncomeTHB).toBe(15500);
    expect(rec.remittances[0].whtCreditTHB).toBeCloseTo(calculateWhtCredit(500, 850, 150, 31), 4);
    expect(rec.remittances[0].docRef).toBe('https://example.com/slip.pdf');

    store.dispatch(resetDividendState());
    expect(store.getState().dividend.records).toEqual([]);
  });

  it('executes async dividend thunks locally without failing', async () => {
    const store = createTestStore();
    const div = makeDividend();
    const rem = makeRemittance();

    await store.dispatch(addDividendAsync(div));
    await store.dispatch(addDividendRemittanceAsync(rem));
    await store.dispatch(
      setDividendRemittanceDocRefAsync({
        dividendId: 'div_1',
        remittanceId: 'rem_1',
        docRef: 'https://example.com/wht.pdf',
      }),
    );
    expect(store.getState().dividend.records[0].remittances[0].docRef).toBe(
      'https://example.com/wht.pdf',
    );

    await store.dispatch(removeDividendRemittanceAsync({ dividendId: 'div_1', remittanceId: 'rem_1' }));
    expect(store.getState().dividend.records[0].remittances).toHaveLength(0);

    await store.dispatch(updateDividendAsync(makeDividend({ symbol: 'MSFT' })));
    expect(store.getState().dividend.records[0].symbol).toBe('MSFT');

    await store.dispatch(importDividendsAsync([makeDividend({ id: 'div_2' })]));
    expect(store.getState().dividend.records[0].id).toBe('div_2');

    await store.dispatch(deleteDividendAsync('div_2'));
    expect(store.getState().dividend.records).toHaveLength(0);

    await store.dispatch(addDividendAsync(makeDividend()));
    await store.dispatch(clearAllDividendsAsync());
    expect(store.getState().dividend.records).toEqual([]);
  });

  it('preserves state on LOCK_TIMEOUT and clears session on UNAUTHORIZED', async () => {
    const mockClient = {
      dividendsCreate: jest
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          error: { code: 'LOCK_TIMEOUT', message: 'Lock timeout' },
        })
        .mockResolvedValueOnce({
          ok: false,
          error: { code: 'UNAUTHORIZED', message: 'Expired' },
        }),
    } as unknown as ApiClient;
    setApiClient(mockClient);

    const store = configureStore({
      reducer: { auth: authReducer, dividend: dividendReducer },
    });
    store.dispatch(
      hydrateDividends({
        dividends: [makeDividend({ id: 'existing' })],
        dividendRemits: [],
      }),
    );

    await store.dispatch(addDividendAsync(makeDividend({ id: 'new_1' })));
    expect(store.getState().dividend.records.map((r) => r.id)).toEqual(['existing']);
    expect(store.getState().dividend.apiError?.code).toBe('LOCK_TIMEOUT');

    setStoredToken('tok_expired');
    await store.dispatch(addDividendAsync(makeDividend({ id: 'new_2' })));
    expect(getStoredToken()).toBeNull();
    expect(store.getState().auth.status).toBe('unauthenticated');
    expect(store.getState().dividend.records).toEqual([]);
  });

  it('preserves displayYear when hydrateDividends is called with preserveYear: true', () => {
    const store = configureStore({
      reducer: { dividend: dividendReducer },
    });
    store.dispatch(
      hydrateDividends({
        dividends: [makeDividend({ id: 'd1', date: '2025-05-01' })],
        dividendRemits: [],
      }),
    );
    store.dispatch(setDividendDisplayYear(2024));
    expect(store.getState().dividend.displayYear).toBe(2024);

    store.dispatch(
      hydrateDividends({
        dividends: [makeDividend({ id: 'd2', date: '2026-01-10' })],
        dividendRemits: [],
        preserveYear: true,
      }),
    );
    expect(store.getState().dividend.displayYear).toBe(2024);
    expect(store.getState().dividend.records.map((r) => r.id)).toEqual(['d2']);
  });
});

describe('dividendSlice — resilience, auto-repair, clamping & dedupe (Task 5.1)', () => {
  function loadIsolatedDividendState() {
    let state: ReturnType<typeof dividendReducer> | undefined;
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const isolated = require('./dividendSlice');
      state = isolated.default(undefined, { type: '@@INIT' });
    });
    return state!;
  }

  it('skips a single malformed dividend in localStorage instead of wiping valid siblings', () => {
    localStorage.setItem(
      STORAGE_KEYS_DIVIDEND.DIVIDENDS,
      JSON.stringify([makeDividend({ id: 'd_ok' }), { id: 'd_bad', grossAmountUSD: -10 }]),
    );

    const state = loadIsolatedDividendState();
    expect(state.records.map((r) => r.id)).toEqual(['d_ok']);
  });

  it('automatically repairs mismatched reportableIncomeTHB during storage load', () => {
    const broken = makeDividend({
      id: 'd_repair',
      totalRemittedUSD: 500,
      remainingToRemitUSD: 350,
      remittances: [
        makeRemittance({
          id: 'r1',
          dividendId: 'd_repair',
          amountUSD: 500,
          remitFxRate: 31,
          remitTHB: 15500,
          reportableIncomeTHB: 15000,
        }),
      ],
    });
    localStorage.setItem(STORAGE_KEYS_DIVIDEND.DIVIDENDS, JSON.stringify([broken]));

    const state = loadIsolatedDividendState();
    expect(state.records[0].remittances[0].reportableIncomeTHB).toBe(15500);
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS_DIVIDEND.DIVIDENDS)!);
    expect(saved[0].remittances[0].reportableIncomeTHB).toBe(15500);
  });

  it('clamps remainingToRemitUSD >= 0 in removeDividendRemittance', () => {
    const store = createTestStore();
    const overRemitted = makeDividend({
      id: 'div_over',
      grossAmountUSD: 100,
      whtRate: 0,
      whtAmountUSD: 0,
      netAmountUSD: 100,
      totalRemittedUSD: 130,
      remainingToRemitUSD: 0,
      remittances: [
        makeRemittance({ id: 'r1', dividendId: 'div_over', amountUSD: 70 }),
        makeRemittance({ id: 'r2', dividendId: 'div_over', amountUSD: 40 }),
        makeRemittance({ id: 'r3', dividendId: 'div_over', amountUSD: 20 }),
      ],
    });
    store.dispatch(addDividend(overRemitted));

    store.dispatch(removeDividendRemittance({ dividendId: 'div_over', remittanceId: 'r3' }));
    expect(store.getState().dividend.records[0].remainingToRemitUSD).toBe(0);
    expect(store.getState().dividend.records[0].remainingToRemitUSD).toBeGreaterThanOrEqual(0);
  });

  it('deduplicates duplicate dividend IDs in local importDividends', () => {
    const store = createTestStore();
    store.dispatch(
      importDividends([
        makeDividend({ id: 'dup', symbol: 'OLD' }),
        makeDividend({ id: 'dup', symbol: 'AAPL' }),
      ]),
    );

    expect(store.getState().dividend.records).toHaveLength(1);
    expect(store.getState().dividend.records[0].symbol).toBe('AAPL');
  });
});

describe('dividendSlice — parent edits recompute remittances (Task 7.1)', () => {
  it('updateDividend recomputes remitTHB, reportableIncomeTHB and whtCreditTHB when whtRate/gross change', () => {
    const store = createTestStore();
    const rem = makeRemittance({ amountUSD: 400, remitFxRate: 30, docRef: 'https://example.com/slip.pdf' });
    store.dispatch(addDividend(makeDividend({ remittances: [rem], totalRemittedUSD: 400, remainingToRemitUSD: 450 })));

    // gross 1000 -> 2000, WHT 15% -> 10% : whtAmount 200, net 1800
    store.dispatch(updateDividend(makeDividend({
      grossAmountUSD: 2000, whtRate: 10, whtAmountUSD: 200, netAmountUSD: 1800,
      remittances: [{ ...rem, docRef: undefined }], totalRemittedUSD: 400, remainingToRemitUSD: 1400,
    })));

    const r = store.getState().dividend.records[0];
    expect(r.remittances[0].remitTHB).toBeCloseTo(12000, 2);
    expect(r.remittances[0].reportableIncomeTHB).toBeCloseTo(12000, 2);
    expect(r.remittances[0].whtCreditTHB).toBeCloseTo(calculateWhtCredit(400, 1800, 200, 30), 2);
    expect(r.remittances[0].docRef).toBe('https://example.com/slip.pdf');
    expect(r.remainingToRemitUSD).toBeCloseTo(1400, 2);
  });

  it('updateDividend rejects an edit that leaves existing remittances over the new net amount', () => {
    const store = createTestStore();
    const rem = makeRemittance({ amountUSD: 800 });
    store.dispatch(addDividend(makeDividend({ remittances: [rem], totalRemittedUSD: 800, remainingToRemitUSD: 50 })));

    store.dispatch(updateDividend(makeDividend({
      grossAmountUSD: 500, whtAmountUSD: 75, netAmountUSD: 425,
      remittances: [rem], totalRemittedUSD: 800, remainingToRemitUSD: 0,
    })));

    expect(store.getState().dividend.records[0].grossAmountUSD).toBe(1000);
  });

  it('importDividends keeps stored docRef and recomputes credits for a changed parent', () => {
    const store = createTestStore();
    const rem = makeRemittance({ amountUSD: 400, remitFxRate: 30, docRef: 'https://example.com/slip.pdf' });
    store.dispatch(addDividend(makeDividend({ remittances: [rem], totalRemittedUSD: 400, remainingToRemitUSD: 450 })));

    store.dispatch(importDividends([makeDividend({
      grossAmountUSD: 2000, whtRate: 10, whtAmountUSD: 200, netAmountUSD: 1800,
      remittances: [{ ...rem, docRef: undefined, whtCreditTHB: 0 }],
    })]));

    const r = store.getState().dividend.records[0];
    expect(r.remittances[0].docRef).toBe('https://example.com/slip.pdf');
    expect(r.remittances[0].whtCreditTHB).toBeCloseTo(calculateWhtCredit(400, 1800, 200, 30), 2);
    expect(r.remainingToRemitUSD).toBeCloseTo(1400, 2);
  });
});
