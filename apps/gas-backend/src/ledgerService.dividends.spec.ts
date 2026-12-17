import * as nodeCrypto from 'crypto';
import { AuthService } from './authService';
import { NodeCryptoProvider } from './test-helpers/nodeCryptoProvider';
import { LedgerService } from './ledgerService';
import { createApiRouter } from './router';
import {
  InMemoryCacheProvider,
  InMemoryConfigProvider,
  InMemoryLockProvider,
  InMemorySheetStore,
} from './test-helpers/inMemorySheetStore';
import type { AuthSessionResponse, BootstrapData } from './types';
import type { DividendRecord, DividendRemittance, FilingFigures } from '@tax/domain';

function makeDividend(overrides: Partial<DividendRecord> = {}): DividendRecord {
  return {
    id: 'div-1',
    date: '2025-03-15',
    symbol: 'AAPL',
    country: 'US',
    grossAmountUSD: 100,
    whtRate: 15,
    whtAmountUSD: 15,
    netAmountUSD: 85,
    dividendFxRate: 34,
    grossAmountTHB: 3400,
    whtAmountTHB: 510,
    netAmountTHB: 2890,
    totalRemittedUSD: 0,
    remainingToRemitUSD: 85,
    remittances: [],
    ...overrides,
  };
}

function makeDivRemit(overrides: Partial<DividendRemittance> = {}): DividendRemittance {
  return {
    id: 'dr-1',
    dividendId: 'div-1',
    amountUSD: 50,
    remitDate: '2025-04-01',
    remitFxRate: 35,
    remitTHB: 1750,
    reportableIncomeTHB: 1750,
    whtCreditTHB: (50 / 85) * 15 * 35,
    ...overrides,
  };
}

function makeFigures(year = 2025): FilingFigures {
  return {
    year,
    dividendGrossTHB: 5000,
    dividendCreditTHB: 750,
    capitalGainTHB: 12000,
    totalAssessableTHB: 17000,
    remittedUSD: 800,
  };
}

function setupTwoUsers() {
  const store = new InMemorySheetStore();
  const lock = new InMemoryLockProvider();
  const cache = new InMemoryCacheProvider();
  const crypto = new NodeCryptoProvider(nodeCrypto);
  const config = new InMemoryConfigProvider();

  const auth = new AuthService({
    store,
    lock,
    cache,
    crypto,
    config,
    pbkdf2Iterations: 500,
  });
  const ledger = new LedgerService({ store, lock });
  const api = createApiRouter({ auth, ledger });

  const userA = (
    api({
      action: 'auth.signup',
      payload: { email: 'alice@example.com', password: 'Password123', displayName: 'Alice' },
    }) as { ok: true; data: AuthSessionResponse }
  ).data;

  const userB = (
    api({
      action: 'auth.signup',
      payload: { email: 'bob@example.com', password: 'Password123', displayName: 'Bob' },
    }) as { ok: true; data: AuthSessionResponse }
  ).data;

  return { store, lock, api, userA, userB };
}

describe('LedgerService — Dividends, DividendRemits & YearLocks', () => {
  it('supports dividend CRUD, dividendRemits CRUD + docRef, and cascade delete', () => {
    const { api, userA } = setupTwoUsers();

    const div1 = makeDividend({ id: 'div-1' });
    const div2 = makeDividend({ id: 'div-2', symbol: 'MSFT' });

    expect(api({ action: 'dividends.create', token: userA.token, payload: div1 }).ok).toBe(true);
    expect(api({ action: 'dividends.create', token: userA.token, payload: div2 }).ok).toBe(true);

    // Update dividend
    expect(
      api({
        action: 'dividends.update',
        token: userA.token,
        payload: { ...div1, notes: 'Q1 payout' },
      }).ok,
    ).toBe(true);

    // Create dividend remittances
    expect(
      api({
        action: 'dividendRemits.create',
        token: userA.token,
        payload: makeDivRemit({ id: 'dr-1', dividendId: 'div-1' }),
      }).ok,
    ).toBe(true);
    expect(
      api({
        action: 'dividendRemits.create',
        token: userA.token,
        payload: makeDivRemit({ id: 'dr-2', dividendId: 'div-2', amountUSD: 85 }),
      }).ok,
    ).toBe(true);

    // Set docRef (reject invalid, accept https)
    expect(
      api({
        action: 'dividendRemits.setDocRef',
        token: userA.token,
        payload: { id: 'dr-1', dividendId: 'div-1', docRef: 'file:///local.pdf' },
      }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'VALIDATION_ERROR' }) });

    expect(
      api({
        action: 'dividendRemits.setDocRef',
        token: userA.token,
        payload: { id: 'dr-1', dividendId: 'div-1', docRef: 'https://example.com/wht.pdf' },
      }),
    ).toEqual({
      ok: true,
      data: { id: 'dr-1', dividendId: 'div-1', docRef: 'https://example.com/wht.pdf' },
    });

    // Cascade delete div-1 removes dr-1 while keeping div-2 and dr-2
    expect(
      api({ action: 'dividends.delete', token: userA.token, payload: { id: 'div-1' } }),
    ).toEqual({ ok: true, data: { id: 'div-1', deleted: true } });

    const boot = (
      api({ action: 'bootstrap.loadAll', token: userA.token, payload: {} }) as {
        ok: true;
        data: BootstrapData;
      }
    ).data;
    expect(boot.dividends.map((d) => d.id)).toEqual(['div-2']);
    expect(boot.dividendRemits.map((r) => r.id)).toEqual(['dr-2']);

    // Direct dividendRemits.delete
    expect(
      api({
        action: 'dividendRemits.delete',
        token: userA.token,
        payload: { id: 'dr-2', dividendId: 'div-2' },
      }),
    ).toEqual({ ok: true, data: { id: 'dr-2', dividendId: 'div-2', deleted: true } });
  });

  it('merges existing dividend remittances on dividends.importBulk with incoming winning on matching IDs', () => {
    const { api, userA, userB } = setupTwoUsers();

    api({
      action: 'dividends.create',
      token: userA.token,
      payload: makeDividend({ id: 'div-keep' }),
    });
    api({
      action: 'dividends.create',
      token: userA.token,
      payload: makeDividend({ id: 'div-drop' }),
    });
    api({
      action: 'dividendRemits.create',
      token: userA.token,
      payload: makeDivRemit({
        id: 'dr-existing-only',
        dividendId: 'div-keep',
        amountUSD: 20,
        remitDate: '2025-04-01',
      }),
    });
    api({
      action: 'dividendRemits.create',
      token: userA.token,
      payload: makeDivRemit({
        id: 'dr-shared',
        dividendId: 'div-keep',
        amountUSD: 30,
        remitDate: '2025-04-10',
        notes: 'old',
      }),
    });
    api({
      action: 'dividendRemits.create',
      token: userA.token,
      payload: makeDivRemit({ id: 'dr-dropped', dividendId: 'div-drop', amountUSD: 10 }),
    });

    // User B dividend must stay untouched
    api({
      action: 'dividends.create',
      token: userB.token,
      payload: makeDividend({ id: 'bob-div' }),
    });
    api({
      action: 'dividendRemits.create',
      token: userB.token,
      payload: makeDivRemit({ id: 'bob-dr', dividendId: 'bob-div', amountUSD: 40 }),
    });

    const bulkRes = api({
      action: 'dividends.importBulk',
      token: userA.token,
      payload: {
        dividends: [
          makeDividend({
            id: 'div-keep',
            remittances: [
              makeDivRemit({
                id: 'dr-shared',
                dividendId: 'div-keep',
                amountUSD: 35,
                remitDate: '2025-04-10',
                notes: 'incoming-wins',
              }),
              makeDivRemit({
                id: 'dr-new',
                dividendId: 'div-keep',
                amountUSD: 25,
                remitDate: '2025-05-01',
              }),
            ],
          }),
        ],
      },
    });
    expect(bulkRes.ok).toBe(true);

    const bootA = (
      api({ action: 'bootstrap.loadAll', token: userA.token, payload: {} }) as {
        ok: true;
        data: BootstrapData;
      }
    ).data;
    expect(bootA.dividends).toHaveLength(1);
    const remits = bootA.dividends[0].remittances ?? [];
    expect(remits.map((r) => r.id)).toEqual(['dr-existing-only', 'dr-shared', 'dr-new']);
    expect(remits.find((r) => r.id === 'dr-shared')?.amountUSD).toBe(35);
    expect(remits.find((r) => r.id === 'dr-shared')?.notes).toBe('incoming-wins');
    expect(bootA.dividendRemits.map((r) => r.id)).toEqual([
      'dr-existing-only',
      'dr-shared',
      'dr-new',
    ]);

    // User B untouched
    const bootB = (
      api({ action: 'bootstrap.loadAll', token: userB.token, payload: {} }) as {
        ok: true;
        data: BootstrapData;
      }
    ).data;
    expect(bootB.dividends.map((d) => d.id)).toEqual(['bob-div']);
    expect(bootB.dividendRemits.map((r) => r.id)).toEqual(['bob-dr']);
  });

  it('scopes dividends.clearAll strictly to caller and enforces cross-user isolation on dividends & yearLocks', () => {
    const { api, userA, userB } = setupTwoUsers();

    api({
      action: 'dividends.create',
      token: userA.token,
      payload: makeDividend({ id: 'alice-div' }),
    });
    api({
      action: 'dividendRemits.create',
      token: userA.token,
      payload: makeDivRemit({ id: 'alice-dr', dividendId: 'alice-div' }),
    });
    api({
      action: 'dividends.create',
      token: userB.token,
      payload: makeDividend({ id: 'bob-div' }),
    });

    // Cross-user mutation rejected
    expect(
      api({ action: 'dividends.delete', token: userB.token, payload: { id: 'alice-div' } }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'FORBIDDEN' }) });

    expect(
      api({
        action: 'dividendRemits.create',
        token: userB.token,
        payload: makeDivRemit({ id: 'bob-hijack', dividendId: 'alice-div' }),
      }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'FORBIDDEN' }) });

    // User B clearAllDividends leaves User A untouched
    expect(api({ action: 'dividends.clearAll', token: userB.token, payload: {} })).toEqual({
      ok: true,
      data: { cleared: true },
    });

    const bootA = (
      api({ action: 'bootstrap.loadAll', token: userA.token, payload: {} }) as {
        ok: true;
        data: BootstrapData;
      }
    ).data;
    expect(bootA.dividends.map((d) => d.id)).toEqual(['alice-div']);
    expect(bootA.dividendRemits.map((r) => r.id)).toEqual(['alice-dr']);

    // Year locks are strictly user-scoped
    const figA = makeFigures(2025);
    const figB = { ...makeFigures(2025), capitalGainTHB: 99999 };
    expect(
      api({
        action: 'yearLocks.lock',
        token: userA.token,
        payload: { year: 2025, lockedAt: '2026-03-01T10:00:00.000Z', figures: figA },
      }),
    ).toEqual({
      ok: true,
      data: { year: 2025, lockedAt: '2026-03-01T10:00:00.000Z', figures: figA },
    });
    expect(
      api({
        action: 'yearLocks.lock',
        token: userB.token,
        payload: { year: 2025, lockedAt: '2026-03-02T10:00:00.000Z', figures: figB },
      }).ok,
    ).toBe(true);

    // User B unlocks 2025 — User A's 2025 lock remains intact
    expect(
      api({ action: 'yearLocks.unlock', token: userB.token, payload: { year: 2025 } }),
    ).toEqual({
      ok: true,
      data: { year: 2025, unlocked: true },
    });

    const bootA2 = (
      api({ action: 'bootstrap.loadAll', token: userA.token, payload: {} }) as {
        ok: true;
        data: BootstrapData;
      }
    ).data;
    const bootB2 = (
      api({ action: 'bootstrap.loadAll', token: userB.token, payload: {} }) as {
        ok: true;
        data: BootstrapData;
      }
    ).data;

    expect(bootA2.yearLocks).toEqual({
      2025: { lockedAt: '2026-03-01T10:00:00.000Z', figures: figA },
    });
    expect(bootB2.yearLocks).toEqual({});
  });

  it('rejects whtRate = 100 (Decision 2.2), allows finite FX > 0, and caps dividendRemits balance + date (Task 9.3)', () => {
    const { api, userA } = setupTwoUsers();

    // whtRate = 100 rejected
    expect(
      api({
        action: 'dividends.create',
        token: userA.token,
        payload: makeDividend({ id: 'd-100', whtRate: 100, whtAmountUSD: 100, netAmountUSD: 0 }),
      }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'VALIDATION_ERROR' }) });

    // Any finite positive FX accepted (Decision 2.1)
    expect(
      api({
        action: 'dividends.create',
        token: userA.token,
        payload: makeDividend({ id: 'd-fx', dividendFxRate: 62.5 }),
      }).ok,
    ).toBe(true);

    // Remittance earlier than dividend date rejected
    expect(
      api({
        action: 'dividendRemits.create',
        token: userA.token,
        payload: makeDivRemit({
          id: 'dr-early',
          dividendId: 'd-fx',
          remitDate: '2025-03-01',
          amountUSD: 20,
        }),
      }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'VALIDATION_ERROR' }) });

    // Cumulative cap on dividendRemits.create (netAmountUSD = 85)
    expect(
      api({
        action: 'dividendRemits.create',
        token: userA.token,
        payload: makeDivRemit({ id: 'dr-a', dividendId: 'd-fx', amountUSD: 60 }),
      }).ok,
    ).toBe(true);
    expect(
      api({
        action: 'dividendRemits.create',
        token: userA.token,
        payload: makeDivRemit({ id: 'dr-over', dividendId: 'd-fx', amountUSD: 30 }),
      }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'VALIDATION_ERROR' }) });
  });

  it('preserves existing docRef on dividends.importBulk, enforces unique cross-dividend remit.id, and validates yearLocks figures.year (Task 9.3)', () => {
    const { api, userA } = setupTwoUsers();
    api({ action: 'dividends.create', token: userA.token, payload: makeDividend({ id: 'd-1' }) });
    api({ action: 'dividends.create', token: userA.token, payload: makeDividend({ id: 'd-2' }) });
    api({
      action: 'dividendRemits.create',
      token: userA.token,
      payload: makeDivRemit({
        id: 'dr-keepdoc',
        dividendId: 'd-1',
        amountUSD: 30,
        docRef: 'https://example.com/doc.pdf',
      }),
    });

    // Import updates dr-keepdoc without docRef -> existing docRef is preserved
    const imp = api({
      action: 'dividends.importBulk',
      token: userA.token,
      payload: {
        dividends: [
          makeDividend({
            id: 'd-1',
            remittances: [makeDivRemit({ id: 'dr-keepdoc', dividendId: 'd-1', amountUSD: 40 })],
          }),
          makeDividend({ id: 'd-2' }),
        ],
      },
    });
    expect(imp.ok).toBe(true);
    if (imp.ok) {
      expect((imp.data as { dividends: DividendRecord[] }).dividends[0].remittances[0].docRef).toBe(
        'https://example.com/doc.pdf',
      );
    }

    // Cross-dividend duplicate remit.id rejected
    expect(
      api({
        action: 'dividendRemits.create',
        token: userA.token,
        payload: makeDivRemit({ id: 'dr-keepdoc', dividendId: 'd-2', amountUSD: 10 }),
      }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'CONFLICT' }) });

    // Duplicate remit.id across two dividends in importBulk rejected
    expect(
      api({
        action: 'dividends.importBulk',
        token: userA.token,
        payload: {
          dividends: [
            makeDividend({
              id: 'd-1',
              remittances: [makeDivRemit({ id: 'dr-dup', dividendId: 'd-1', amountUSD: 20 })],
            }),
            makeDividend({
              id: 'd-2',
              remittances: [makeDivRemit({ id: 'dr-dup', dividendId: 'd-2', amountUSD: 20 })],
            }),
          ],
        },
      }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'VALIDATION_ERROR' }) });

    // yearLocks.lock mismatched figures.year rejected
    expect(
      api({
        action: 'yearLocks.lock',
        token: userA.token,
        payload: { year: 2025, figures: makeFigures(2024) },
      }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'VALIDATION_ERROR' }) });
  });
});

describe('dividends.importBulk atomic pre-validation (Task 3.1)', () => {
  it('leaves dividends and dividend_remits sheets untouched when merged remittances fail validation', () => {
    const { api, store, userA } = setupTwoUsers();
    api({
      action: 'dividends.create',
      token: userA.token,
      payload: makeDividend({
        id: 'div-atomic',
        grossAmountUSD: 100,
        whtRate: 15,
        whtAmountUSD: 15,
        netAmountUSD: 85,
      }),
    });
    api({
      action: 'dividendRemits.create',
      token: userA.token,
      payload: {
        id: 'drem-existing',
        dividendId: 'div-atomic',
        remitDate: '2026-04-01',
        amountUSD: 80,
        remitFxRate: 35,
      },
    });

    // Attempt bulk import with an additional $20 remittance that pushes total to $100 > $85 net
    const res = api({
      action: 'dividends.importBulk',
      token: userA.token,
      payload: {
        dividends: [
          {
            ...makeDividend({
              id: 'div-atomic',
              symbol: 'MSFT-NEW',
              grossAmountUSD: 100,
              whtRate: 15,
              whtAmountUSD: 15,
              netAmountUSD: 85,
            }),
            remittances: [
              {
                id: 'drem-overflow',
                dividendId: 'div-atomic',
                remitDate: '2026-04-02',
                amountUSD: 20,
                remitFxRate: 35,
              },
            ],
          },
        ],
      },
    });
    expect(res).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'VALIDATION_ERROR' }),
    });

    // Existing dividend symbol MUST still be AAPL (not overwritten to MSFT-NEW!)
    const storedDivs = store.readAllRows('dividends');
    expect(storedDivs).toHaveLength(1);
    expect(storedDivs[0][3]).toBe('AAPL');
  });

  it('rejects duplicate dividend IDs and handles nested remittances cleanly on createDividend', () => {
    const { api, userA } = setupTwoUsers();
    const first = api({
      action: 'dividends.create',
      token: userA.token,
      payload: makeDividend({
        id: 'div-nested',
        date: '2026-01-10',
        remittances: [
          {
            id: 'drem-nested-1',
            dividendId: 'div-nested',
            remitDate: '2026-02-01',
            amountUSD: 20,
            remitFxRate: 35,
            remitTHB: 700,
            reportableIncomeTHB: 700,
            whtCreditTHB: 100,
          },
        ],
      }),
    });
    expect(first.ok).toBe(true);

    const dupDiv = api({
      action: 'dividends.create',
      token: userA.token,
      payload: makeDividend({ id: 'div-nested' }),
    });
    expect(dupDiv).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'CONFLICT' }),
    });

    const dupRemit = api({
      action: 'dividends.create',
      token: userA.token,
      payload: makeDividend({
        id: 'div-nested-2',
        date: '2026-01-10',
        remittances: [
          {
            id: 'drem-nested-1',
            dividendId: 'div-nested-2',
            remitDate: '2026-02-01',
            amountUSD: 20,
            remitFxRate: 35,
            remitTHB: 700,
            reportableIncomeTHB: 700,
            whtCreditTHB: 100,
          },
        ],
      }),
    });
    expect(dupRemit).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'CONFLICT' }),
    });

    expect(
      api({
        action: 'dividends.delete',
        token: userA.token,
        payload: { id: 'nonexistent-div' },
      }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'NOT_FOUND' }) });

    expect(
      api({
        action: 'dividendRemits.setDocRef',
        token: userA.token,
        payload: {
          id: 'nonexistent-drem',
          dividendId: 'div-nested',
          docRef: 'https://example.com',
        },
      }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'NOT_FOUND' }) });

    expect(
      api({
        action: 'dividendRemits.delete',
        token: userA.token,
        payload: { id: 'nonexistent-drem', dividendId: 'div-nested' },
      }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'NOT_FOUND' }) });

    expect(
      api({
        action: 'dividends.importBulk',
        token: userA.token,
        payload: { dividends: 'not-an-array' },
      }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'VALIDATION_ERROR' }) });

    expect(
      api({
        action: 'dividends.importBulk',
        token: userA.token,
        payload: {
          dividends: [makeDividend({ id: 'dup-1' }), makeDividend({ id: 'dup-1' })],
        },
      }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'VALIDATION_ERROR' }) });
  });
});
