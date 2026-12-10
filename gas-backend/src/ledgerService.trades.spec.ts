import * as nodeCrypto from 'crypto';
import { AuthService } from './authService';
import { NodeCryptoProvider } from './crypto';
import { LedgerService } from './ledgerService';
import { createApiRouter } from './router';
import {
  InMemoryCacheProvider,
  InMemoryConfigProvider,
  InMemoryLockProvider,
  InMemorySheetStore,
} from './sheetRepo';
import type { AuthSessionResponse, BootstrapData } from './types';
import type { RemittanceRecord, TradeTransaction } from '../../src/types/trade';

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
    expect(api({ action: 'trades.update', token: userA.token, payload: updatedSell }).ok).toBe(true);

    // Create remittance attached to sell-1
    const remit = makeRemit({ id: 'r-1', sellTradeId: 'sell-1' });
    expect(api({ action: 'remittances.create', token: userA.token, payload: remit }).ok).toBe(true);

    // Reject out-of-bounds FX rate and non-http docRef URL
    const badFx = api({
      action: 'remittances.create',
      token: userA.token,
      payload: makeRemit({ id: 'r-bad-fx', fxRateTHB: 99 }),
    });
    expect(badFx).toEqual({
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

  it('cascade-deletes linked remittances and sale metadata when a sell trade is deleted', () => {
    const { api, userA } = setupTwoUsers();
    api({ action: 'trades.create', token: userA.token, payload: makeTrade({ id: 'sell-1', type: 'SELL' }) });
    api({ action: 'trades.create', token: userA.token, payload: makeTrade({ id: 'sell-2', type: 'SELL' }) });
    api({ action: 'remittances.create', token: userA.token, payload: makeRemit({ id: 'r-1', sellTradeId: 'sell-1' }) });
    api({ action: 'remittances.create', token: userA.token, payload: makeRemit({ id: 'r-2', sellTradeId: 'sell-2' }) });
    api({ action: 'saleMeta.upsert', token: userA.token, payload: { sellTradeId: 'sell-1', reinvestedUSD: 100 } });
    api({ action: 'saleMeta.upsert', token: userA.token, payload: { sellTradeId: 'sell-2', reinvestedUSD: 200 } });

    const del = api({ action: 'trades.delete', token: userA.token, payload: { id: 'sell-1' } });
    expect(del).toEqual({ ok: true, data: { id: 'sell-1', deleted: true } });

    const boot = (
      api({ action: 'bootstrap.loadAll', token: userA.token, payload: {} }) as {
        ok: true;
        data: BootstrapData;
      }
    ).data;
    expect(boot.trades.map(t => t.id)).toEqual(['sell-2']);
    expect(boot.remittances.map(r => r.id)).toEqual(['r-2']);
    expect(boot.saleMetadata.map(m => m.sellTradeId)).toEqual(['sell-2']);
  });

  it('preserves remittances and sale metadata for surviving sales on trades.importBulk and drops omitted ones', () => {
    const { api, userA, userB } = setupTwoUsers();
    const sellKeep = makeTrade({ id: 'sell-keep', type: 'SELL' });
    const sellDrop = makeTrade({ id: 'sell-drop', type: 'SELL' });
    const bobSell = makeTrade({ id: 'bob-sell', type: 'SELL' });

    api({ action: 'trades.create', token: userA.token, payload: sellKeep });
    api({ action: 'trades.create', token: userA.token, payload: sellDrop });
    api({ action: 'remittances.create', token: userA.token, payload: makeRemit({ id: 'r-keep', sellTradeId: 'sell-keep' }) });
    api({ action: 'remittances.create', token: userA.token, payload: makeRemit({ id: 'r-drop', sellTradeId: 'sell-drop' }) });
    api({ action: 'saleMeta.upsert', token: userA.token, payload: { sellTradeId: 'sell-keep', reinvestedUSD: 150, note: 'kept' } });
    api({ action: 'saleMeta.upsert', token: userA.token, payload: { sellTradeId: 'sell-drop', reinvestedUSD: 50 } });

    // User B also has trades & remittances that MUST stay untouched
    api({ action: 'trades.create', token: userB.token, payload: bobSell });
    api({ action: 'remittances.create', token: userB.token, payload: makeRemit({ id: 'r-bob', sellTradeId: 'bob-sell' }) });

    const bulk = api({
      action: 'trades.importBulk',
      token: userA.token,
      payload: {
        trades: [
          { ...sellKeep, priceUSD: 215 },
          makeTrade({ id: 'buy-new', type: 'BUY' }),
        ],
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
    expect(bootA.trades.map(t => t.id)).toEqual(['sell-keep', 'buy-new']);
    expect(bootA.remittances.map(r => r.id)).toEqual(['r-keep']);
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
    expect(bootB.trades.map(t => t.id)).toEqual(['bob-sell']);
    expect(bootB.remittances.map(r => r.id)).toEqual(['r-bob']);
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
    expect(bootB.trades.map(t => t.id)).toEqual(['bob-sell']);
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
    expect(bootAAfter.trades.map(t => t.id)).toEqual(['alice-sell']);
    expect(bootAAfter.remittances.map(r => r.id)).toEqual(['alice-remit']);
  });
});
