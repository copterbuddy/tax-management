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
import type { RemittanceRecord, TradeTransaction } from '@tax/domain';

function makeTrade(overrides: Partial<TradeTransaction> = {}): TradeTransaction {
  return {
    id: 't-1',
    date: '2025-03-10',
    symbol: 'AAPL',
    type: 'BUY',
    provider: 'Dime',
    quantity: 10,
    priceUSD: 180,
    commissionUSD: 1,
    exchangeFeeUSD: 0,
    tafFeeUSD: 0,
    commissionRebateUSD: 0,
    vatUSD: 0.07,
    ...overrides,
  };
}

function makeRemit(overrides: Partial<RemittanceRecord> = {}): RemittanceRecord {
  return {
    id: 'r-1',
    sellTradeId: 'sell-1',
    amountUSD: 500,
    remitDate: '2025-04-05',
    fxRateTHB: 34.5,
    notes: 'wire',
    ...overrides,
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

describe('LedgerService — Trades, Remittances, SaleMetadata & Isolation', () => {
  it('supports trade CRUD, remittances CRUD, docRef validation, and saleMeta.upsert', () => {
    const { api, userA } = setupTwoUsers();

    const buy = makeTrade({ id: 'buy-1', type: 'BUY' });
    const sell = makeTrade({ id: 'sell-1', date: '2025-03-20', type: 'SELL', priceUSD: 200 });

    expect(api({ action: 'trades.create', token: userA.token, payload: buy }).ok).toBe(true);
    expect(api({ action: 'trades.create', token: userA.token, payload: sell }).ok).toBe(true);

    // Update trade
    const updatedSell = { ...sell, notes: 'updated note' };
    expect(api({ action: 'trades.update', token: userA.token, payload: updatedSell }).ok).toBe(
      true,
    );

    // Create remittance attached to sell-1
    const remit = makeRemit({ id: 'r-1', sellTradeId: 'sell-1' });
    expect(api({ action: 'remittances.create', token: userA.token, payload: remit }).ok).toBe(true);

    // Reject non-positive FX rates while allowing any finite positive FX rate (Decision 2.1)
    const zeroFx = api({
      action: 'remittances.create',
      token: userA.token,
      payload: makeRemit({ id: 'r-bad-fx', fxRateTHB: 0 }),
    });
    expect(zeroFx).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'VALIDATION_ERROR' }),
    });

    const badDoc = api({
      action: 'remittances.setDocRef',
      token: userA.token,
      payload: { id: 'r-1', sellTradeId: 'sell-1', docRef: 'javascript:alert(1)' },
    });
    expect(badDoc).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'VALIDATION_ERROR' }),
    });

    // Valid https docRef
    expect(
      api({
        action: 'remittances.setDocRef',
        token: userA.token,
        payload: { id: 'r-1', sellTradeId: 'sell-1', docRef: 'https://drive.google.com/slip1' },
      }),
    ).toEqual({
      ok: true,
      data: { id: 'r-1', sellTradeId: 'sell-1', docRef: 'https://drive.google.com/slip1' },
    });

    // Update remittance
    expect(
      api({
        action: 'remittances.update',
        token: userA.token,
        payload: { ...remit, amountUSD: 600, docRef: 'https://drive.google.com/slip1' },
      }).ok,
    ).toBe(true);

    // Upsert sale metadata (first reinvestedUSD, then note without wiping reinvestedUSD)
    expect(
      api({
        action: 'saleMeta.upsert',
        token: userA.token,
        payload: { sellTradeId: 'sell-1', reinvestedUSD: 250 },
      }),
    ).toEqual({
      ok: true,
      data: { sellTradeId: 'sell-1', reinvestedUSD: 250 },
    });
    expect(
      api({
        action: 'saleMeta.upsert',
        token: userA.token,
        payload: { sellTradeId: 'sell-1', note: 'Bought MSFT' },
      }),
    ).toEqual({
      ok: true,
      data: { sellTradeId: 'sell-1', reinvestedUSD: 250, note: 'Bought MSFT' },
    });

    // Bootstrap reflects everything accurately
    const boot = api({ action: 'bootstrap.loadAll', token: userA.token, payload: {} }) as {
      ok: true;
      data: BootstrapData;
    };
    expect(boot.ok).toBe(true);
    expect(boot.data.trades).toHaveLength(2);
    expect(boot.data.remittances).toEqual([
      expect.objectContaining({
        id: 'r-1',
        amountUSD: 600,
        docRef: 'https://drive.google.com/slip1',
      }),
    ]);
    expect(boot.data.saleMetadata).toEqual([
      { sellTradeId: 'sell-1', reinvestedUSD: 250, note: 'Bought MSFT' },
    ]);

    // Delete remittance directly
    expect(
      api({
        action: 'remittances.delete',
        token: userA.token,
        payload: { id: 'r-1', sellTradeId: 'sell-1' },
      }),
    ).toEqual({
      ok: true,
      data: { id: 'r-1', sellTradeId: 'sell-1', deleted: true },
    });
  });

  it('blocks deleting a SELL trade with recorded remittances and cleans sale metadata once unremitted (Decision 3)', () => {
    const { api, userA } = setupTwoUsers();
    api({
      action: 'trades.create',
      token: userA.token,
      payload: makeTrade({ id: 'buy-0', date: '2025-03-01', type: 'BUY', quantity: 20 }),
    });
    api({
      action: 'trades.create',
      token: userA.token,
      payload: makeTrade({ id: 'sell-1', type: 'SELL' }),
    });
    api({
      action: 'trades.create',
      token: userA.token,
      payload: makeTrade({ id: 'sell-2', type: 'SELL' }),
    });
    api({
      action: 'remittances.create',
      token: userA.token,
      payload: makeRemit({ id: 'r-1', sellTradeId: 'sell-1' }),
    });
    api({
      action: 'remittances.create',
      token: userA.token,
      payload: makeRemit({ id: 'r-2', sellTradeId: 'sell-2' }),
    });
    api({
      action: 'saleMeta.upsert',
      token: userA.token,
      payload: { sellTradeId: 'sell-1', reinvestedUSD: 100 },
    });
    api({
      action: 'saleMeta.upsert',
      token: userA.token,
      payload: { sellTradeId: 'sell-2', reinvestedUSD: 200 },
    });

    // Blocked while r-1 is attached to sell-1
    const blocked = api({ action: 'trades.delete', token: userA.token, payload: { id: 'sell-1' } });
    expect(blocked).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'CONFLICT' }),
    });

    // After deleting r-1, deleting sell-1 succeeds and cleans up linked sale_metadata while keeping sell-2
    expect(
      api({
        action: 'remittances.delete',
        token: userA.token,
        payload: { id: 'r-1', sellTradeId: 'sell-1' },
      }).ok,
    ).toBe(true);
    const del = api({ action: 'trades.delete', token: userA.token, payload: { id: 'sell-1' } });
    expect(del).toEqual({ ok: true, data: { id: 'sell-1', deleted: true } });

    const boot = (
      api({ action: 'bootstrap.loadAll', token: userA.token, payload: {} }) as {
        ok: true;
        data: BootstrapData;
      }
    ).data;
    expect(boot.trades.map((t) => t.id)).toEqual(['buy-0', 'sell-2']);
    expect(boot.remittances.map((r) => r.id)).toEqual(['r-2']);
    expect(boot.saleMetadata.map((m) => m.sellTradeId)).toEqual(['sell-2']);
  });

  it('preserves remittances and sale metadata for surviving sales on trades.importBulk and drops omitted ones', () => {
    const { api, userA, userB } = setupTwoUsers();
    const sellKeep = makeTrade({ id: 'sell-keep', type: 'SELL' });
    const sellDrop = makeTrade({ id: 'sell-drop', type: 'SELL' });
    const bobSell = makeTrade({ id: 'bob-sell', type: 'SELL' });

    api({ action: 'trades.create', token: userA.token, payload: sellKeep });
    api({ action: 'trades.create', token: userA.token, payload: sellDrop });
    api({
      action: 'remittances.create',
      token: userA.token,
      payload: makeRemit({ id: 'r-keep', sellTradeId: 'sell-keep' }),
    });
    api({
      action: 'remittances.create',
      token: userA.token,
      payload: makeRemit({ id: 'r-drop', sellTradeId: 'sell-drop' }),
    });
    api({
      action: 'saleMeta.upsert',
      token: userA.token,
      payload: { sellTradeId: 'sell-keep', reinvestedUSD: 150, note: 'kept' },
    });
    api({
      action: 'saleMeta.upsert',
      token: userA.token,
      payload: { sellTradeId: 'sell-drop', reinvestedUSD: 50 },
    });

    // User B also has trades & remittances that MUST stay untouched
    api({ action: 'trades.create', token: userB.token, payload: bobSell });
    api({
      action: 'remittances.create',
      token: userB.token,
      payload: makeRemit({ id: 'r-bob', sellTradeId: 'bob-sell' }),
    });

    const bulk = api({
      action: 'trades.importBulk',
      token: userA.token,
      payload: {
        trades: [{ ...sellKeep, priceUSD: 215 }, makeTrade({ id: 'buy-new', type: 'BUY' })],
      },
    });
    expect(bulk.ok).toBe(true);
    if (bulk.ok) {
      expect(bulk.data).toEqual(
        expect.objectContaining({
          count: 2,
          preservedRemittances: 1,
          removedRemittances: 1,
        }),
      );
    }

    const bootA = (
      api({ action: 'bootstrap.loadAll', token: userA.token, payload: {} }) as {
        ok: true;
        data: BootstrapData;
      }
    ).data;
    expect(bootA.trades.map((t) => t.id)).toEqual(['sell-keep', 'buy-new']);
    expect(bootA.remittances.map((r) => r.id)).toEqual(['r-keep']);
    expect(bootA.saleMetadata).toEqual([
      { sellTradeId: 'sell-keep', reinvestedUSD: 150, note: 'kept' },
    ]);

    // User B completely untouched
    const bootB = (
      api({ action: 'bootstrap.loadAll', token: userB.token, payload: {} }) as {
        ok: true;
        data: BootstrapData;
      }
    ).data;
    expect(bootB.trades.map((t) => t.id)).toEqual(['bob-sell']);
    expect(bootB.remittances.map((r) => r.id)).toEqual(['r-bob']);
  });

  it('enforces strict cross-user isolation: User B cannot read, update, delete, or clearAll User A data', () => {
    const { api, userA, userB } = setupTwoUsers();
    const sellA = makeTrade({ id: 'alice-sell', type: 'SELL' });
    const remitA = makeRemit({ id: 'alice-remit', sellTradeId: 'alice-sell' });
    const sellB = makeTrade({ id: 'bob-sell', type: 'SELL' });

    api({ action: 'trades.create', token: userA.token, payload: sellA });
    api({ action: 'remittances.create', token: userA.token, payload: remitA });
    api({ action: 'trades.create', token: userB.token, payload: sellB });

    // User B cannot see User A's data in bootstrap.loadAll
    const bootB = (
      api({ action: 'bootstrap.loadAll', token: userB.token, payload: {} }) as {
        ok: true;
        data: BootstrapData;
      }
    ).data;
    expect(bootB.trades.map((t) => t.id)).toEqual(['bob-sell']);
    expect(bootB.remittances).toEqual([]);

    // User B cannot update or delete User A's trade
    expect(
      api({ action: 'trades.update', token: userB.token, payload: { ...sellA, notes: 'hacked' } }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'FORBIDDEN' }) });

    expect(
      api({ action: 'trades.delete', token: userB.token, payload: { id: 'alice-sell' } }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'FORBIDDEN' }) });

    // User B cannot attach remittance, update, setDocRef, or delete User A's remittance or saleMeta
    expect(
      api({
        action: 'remittances.create',
        token: userB.token,
        payload: makeRemit({ id: 'r-hijack', sellTradeId: 'alice-sell' }),
      }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'FORBIDDEN' }) });

    expect(
      api({
        action: 'remittances.delete',
        token: userB.token,
        payload: { id: 'alice-remit', sellTradeId: 'alice-sell' },
      }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'FORBIDDEN' }) });

    expect(
      api({
        action: 'saleMeta.upsert',
        token: userB.token,
        payload: { sellTradeId: 'alice-sell', reinvestedUSD: 999 },
      }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'FORBIDDEN' }) });

    // User B clearAllTrades only clears User B's trades, never User A's
    expect(api({ action: 'trades.clearAll', token: userB.token, payload: {} })).toEqual({
      ok: true,
      data: { cleared: true },
    });

    const bootAAfter = (
      api({ action: 'bootstrap.loadAll', token: userA.token, payload: {} }) as {
        ok: true;
        data: BootstrapData;
      }
    ).data;
    expect(bootAAfter.trades.map((t) => t.id)).toEqual(['alice-sell']);
    expect(bootAAfter.remittances.map((r) => r.id)).toEqual(['alice-remit']);
  });
});

describe('LedgerService — Hardening, Parity Validation & Delete Guards (Task 9.3)', () => {
  it('acquires LockService during bootstrap.loadAll', () => {
    const { api, lock, userA } = setupTwoUsers();
    lock.simulateTimeout = true;
    const res = api({ action: 'bootstrap.loadAll', token: userA.token, payload: {} });
    expect(res).toEqual({ ok: false, error: expect.objectContaining({ code: 'LOCK_TIMEOUT' }) });
  });

  it('enforces cross-layer trade validation: BUY tafFeeUSD === 0 and commissionRebateUSD <= totalFees', () => {
    const { api, userA } = setupTwoUsers();
    expect(
      api({
        action: 'trades.create',
        token: userA.token,
        payload: makeTrade({ id: 'bad-taf', type: 'BUY', tafFeeUSD: 0.25 }),
      }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'VALIDATION_ERROR' }) });

    expect(
      api({
        action: 'trades.create',
        token: userA.token,
        payload: makeTrade({
          id: 'bad-reb',
          commissionUSD: 1,
          vatUSD: 0,
          exchangeFeeUSD: 0,
          tafFeeUSD: 0,
          commissionRebateUSD: 2,
        }),
      }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'VALIDATION_ERROR' }) });
  });

  it('enforces server-side balance caps and remitDate >= sellDate on remittances and saleMeta.upsert', () => {
    const { api, userA } = setupTwoUsers();
    // BUY + SELL: sell revenue = 10 * 200 - (1 + 0.07) = 1998.93
    api({
      action: 'trades.create',
      token: userA.token,
      payload: makeTrade({ id: 'buy-1', date: '2025-03-10', type: 'BUY' }),
    });
    api({
      action: 'trades.create',
      token: userA.token,
      payload: makeTrade({ id: 'sell-1', date: '2025-03-20', type: 'SELL', priceUSD: 200 }),
    });

    // Early remitDate < sellDate rejected
    expect(
      api({
        action: 'remittances.create',
        token: userA.token,
        payload: makeRemit({
          id: 'r-early',
          sellTradeId: 'sell-1',
          remitDate: '2025-03-15',
          amountUSD: 100,
        }),
      }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'VALIDATION_ERROR' }) });

    // Accepts arbitrary finite positive FX rate (Decision 2.1: e.g. 12 and 65)
    expect(
      api({
        action: 'remittances.create',
        token: userA.token,
        payload: makeRemit({ id: 'r-ok', sellTradeId: 'sell-1', amountUSD: 1500, fxRateTHB: 65 }),
      }).ok,
    ).toBe(true);

    // Over-remitting remaining proceeds rejected
    expect(
      api({
        action: 'remittances.create',
        token: userA.token,
        payload: makeRemit({ id: 'r-over', sellTradeId: 'sell-1', amountUSD: 600, fxRateTHB: 35 }),
      }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'VALIDATION_ERROR' }) });

    // saleMeta.upsert above remaining proceeds rejected
    expect(
      api({
        action: 'saleMeta.upsert',
        token: userA.token,
        payload: { sellTradeId: 'sell-1', reinvestedUSD: 600 },
      }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'VALIDATION_ERROR' }) });
  });

  it('blocks deleting a BUY trade that breaks FIFO coverage, and cleans SELL->BUY updates', () => {
    const { api, userA } = setupTwoUsers();
    const buy = makeTrade({ id: 'buy-fifo', date: '2025-03-10', type: 'BUY', quantity: 10 });
    const sell = makeTrade({
      id: 'sell-fifo',
      date: '2025-03-20',
      type: 'SELL',
      quantity: 10,
      priceUSD: 200,
    });
    api({ action: 'trades.create', token: userA.token, payload: buy });
    api({ action: 'trades.create', token: userA.token, payload: sell });

    expect(
      api({ action: 'trades.delete', token: userA.token, payload: { id: 'buy-fifo' } }),
    ).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'CONFLICT' }),
    });

    // SELL with remittance + metadata updated to BUY cleans orphaned remittance and metadata
    api({
      action: 'remittances.create',
      token: userA.token,
      payload: makeRemit({ id: 'r-clean', sellTradeId: 'sell-fifo', amountUSD: 100 }),
    });
    api({
      action: 'saleMeta.upsert',
      token: userA.token,
      payload: { sellTradeId: 'sell-fifo', reinvestedUSD: 50, note: 'reinvest' },
    });
    expect(
      api({
        action: 'trades.update',
        token: userA.token,
        payload: { ...sell, type: 'BUY', tafFeeUSD: 0 },
      }).ok,
    ).toBe(true);

    const boot = (
      api({ action: 'bootstrap.loadAll', token: userA.token, payload: {} }) as {
        ok: true;
        data: BootstrapData;
      }
    ).data;
    expect(boot.remittances).toEqual([]);
    expect(boot.saleMetadata).toEqual([]);
  });

  it('remittances.update preserves existing docRef when omitted and saleMeta.upsert deletes row when cleared', () => {
    const { api, store, userA } = setupTwoUsers();
    api({
      action: 'trades.create',
      token: userA.token,
      payload: makeTrade({ id: 'buy-1', date: '2025-03-10', type: 'BUY' }),
    });
    api({
      action: 'trades.create',
      token: userA.token,
      payload: makeTrade({ id: 'sell-1', date: '2025-03-20', type: 'SELL', priceUSD: 200 }),
    });
    api({
      action: 'remittances.create',
      token: userA.token,
      payload: makeRemit({
        id: 'r-doc',
        sellTradeId: 'sell-1',
        docRef: 'https://example.com/slip.pdf',
      }),
    });

    // Update amount without docRef -> preserved
    const upd = api({
      action: 'remittances.update',
      token: userA.token,
      payload: {
        id: 'r-doc',
        sellTradeId: 'sell-1',
        amountUSD: 400,
        remitDate: '2025-04-06',
        fxRateTHB: 35,
      },
    });
    expect(upd.ok).toBe(true);
    if (upd.ok) {
      expect((upd.data as RemittanceRecord).docRef).toBe('https://example.com/slip.pdf');
    }

    // Set metadata then clear both reinvestedUSD and note -> removes ghost row from sheet
    api({
      action: 'saleMeta.upsert',
      token: userA.token,
      payload: { sellTradeId: 'sell-1', reinvestedUSD: 100, note: 'temp' },
    });
    expect(store.readAllRows('sale_metadata')).toHaveLength(1);
    api({
      action: 'saleMeta.upsert',
      token: userA.token,
      payload: { sellTradeId: 'sell-1', reinvestedUSD: 0, note: '' },
    });
    expect(store.readAllRows('sale_metadata')).toHaveLength(0);
  });
});

describe('trades.update FIFO & proceeds invariants and FLOAT_EPS parity (Task 3.1)', () => {
  it('blocks trades.update when shrinking BUY breaks FIFO or shrinking SELL undercuts remittances/reinvested', () => {
    const { api, userA } = setupTwoUsers();
    const buy = makeTrade({
      id: 'buy-1',
      symbol: 'AAPL',
      type: 'BUY',
      quantity: 10,
      priceUSD: 100,
    });
    const sell = makeTrade({
      id: 'sell-1',
      date: '2026-02-01',
      symbol: 'AAPL',
      type: 'SELL',
      quantity: 8,
      priceUSD: 150,
    });
    api({ action: 'trades.create', token: userA.token, payload: buy });
    api({ action: 'trades.create', token: userA.token, payload: sell });
    api({
      action: 'remittances.create',
      token: userA.token,
      payload: {
        id: 'rem-1',
        sellTradeId: 'sell-1',
        remitDate: '2026-02-10',
        amountUSD: 900,
        fxRateTHB: 35,
      },
    });

    // Shrinking BUY from 10 to 5 breaks sell-1 (needs 8)
    expect(
      api({
        action: 'trades.update',
        token: userA.token,
        payload: { ...buy, quantity: 5 },
      }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'VALIDATION_ERROR' }) });

    // Shrinking SELL proceeds from 1200 to 600 undercuts $900 remittance
    expect(
      api({
        action: 'trades.update',
        token: userA.token,
        payload: { ...sell, quantity: 4 },
      }),
    ).toEqual({ ok: false, error: expect.objectContaining({ code: 'VALIDATION_ERROR' }) });
  });

  it('accepts 1-ULP cent boundary remittance matching frontend FLOAT_EPS', () => {
    const { api, userA } = setupTwoUsers();
    const buy = makeTrade({
      id: 'buy-ulp',
      symbol: 'AAPL',
      type: 'BUY',
      quantity: 10,
      priceUSD: 10,
    });
    const sell = makeTrade({
      id: 'sell-ulp',
      date: '2026-02-01',
      symbol: 'AAPL',
      type: 'SELL',
      quantity: 1,
      priceUSD: 16.805,
      commissionUSD: 0,
      vatUSD: 0,
    });
    api({ action: 'trades.create', token: userA.token, payload: buy });
    api({ action: 'trades.create', token: userA.token, payload: sell });
    api({
      action: 'remittances.create',
      token: userA.token,
      payload: {
        id: 'rem-ulp-1',
        sellTradeId: 'sell-ulp',
        remitDate: '2026-02-05',
        amountUSD: 5.6,
        fxRateTHB: 35,
      },
    });
    // 16.805 - 5.6 = 11.205; 11.21 is within +0.005 + FLOAT_EPS despite IEEE-754 overshoot
    expect(
      api({
        action: 'remittances.create',
        token: userA.token,
        payload: {
          id: 'rem-ulp-2',
          sellTradeId: 'sell-ulp',
          remitDate: '2026-02-06',
          amountUSD: 11.21,
          fxRateTHB: 35,
        },
      }),
    ).toEqual({ ok: true, data: expect.objectContaining({ id: 'rem-ulp-2' }) });
  });
});
