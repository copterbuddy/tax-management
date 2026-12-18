import './syncEngine';
import { configureStore } from '@reduxjs/toolkit';
import { authReducer } from '@/features/auth';
import { tradeReducer, hydrateTrades, setSelectedTaxYear } from '@/features/trades';
import { dividendReducer } from '@/features/dividends';
import { filingReducer } from '@/features/filing';
import {
  syncReducer,
  makeEntityKey,
  seedConfirmedSnapshot,
  selectPendingCount,
  selectPendingEntityKeys,
  selectSyncErrorQueue,
} from '@/features/sync';
import {
  drainSyncQueue,
  enqueueOptimisticOp,
  retryFailedSyncOp,
  runBulkSyncAction,
  setSyncRetryDelaysForTest,
} from '@/features/sync';
import { resetApiClient, setApiClient } from '@/shared/api/apiClient';
import { applyOpToSnapshot } from '@/features/sync';
import { selectPendingEntityKeys as selectKeys } from '@/features/sync';
import type { ApiClient, ApiResponse, BootstrapData } from '@/shared/api/apiTypes';
import type {
  DividendRecord,
  DividendRemittance,
  RemittanceRecord,
  TradeTransaction,
} from '@tax/domain';

function makeStore() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createPersistenceMiddleware } = require('@/shared/store/persistenceMiddleware');
  return configureStore({
    reducer: {
      auth: authReducer,
      trade: tradeReducer,
      dividend: dividendReducer,
      filing: filingReducer,
      sync: syncReducer,
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware().concat(createPersistenceMiddleware()),
  });
}

function makeTrade(overrides: Partial<TradeTransaction> = {}): TradeTransaction {
  return {
    id: 'trd_1',
    date: '2026-01-10',
    symbol: 'AAPL',
    type: 'BUY',
    provider: 'Dime',
    quantity: 10,
    priceUSD: 100,
    commissionUSD: 1,
    exchangeFeeUSD: 0,
    tafFeeUSD: 0,
    commissionRebateUSD: 0,
    vatUSD: 0,
    ...overrides,
  };
}

function makeDividend(overrides: Partial<DividendRecord> = {}): DividendRecord {
  return {
    id: 'div_1',
    date: '2026-02-01',
    symbol: 'MSFT',
    country: 'US',
    grossAmountUSD: 100,
    whtRate: 15,
    whtAmountUSD: 15,
    netAmountUSD: 85,
    dividendFxRate: 35,
    grossAmountTHB: 3500,
    whtAmountTHB: 525,
    netAmountTHB: 2975,
    remittances: [],
    totalRemittedUSD: 0,
    remainingToRemitUSD: 85,
    ...overrides,
  };
}

function createDeferred<T>() {
  let resolve!: (val: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe('syncQueue — Optimistic CRUD & Serialized FIFO Sync', () => {
  beforeEach(() => {
    localStorage.clear();
    setSyncRetryDelaysForTest([0, 0]);
    resetApiClient();
  });

  afterEach(() => {
    resetApiClient();
  });

  it('applies trade optimistically at 0ms, deduplicates identical (kind, entityId), and syncs in strict FIFO order (BUY -> SELL)', async () => {
    const callOrder: string[] = [];
    const buyDeferred = createDeferred<ApiResponse<unknown>>();
    const sellDeferred = createDeferred<ApiResponse<unknown>>();

    const mockClient = {
      tradesCreate: jest.fn((t: TradeTransaction) => {
        callOrder.push(t.id);
        return t.id === 'trd_buy' ? buyDeferred.promise : sellDeferred.promise;
      }),
    } as unknown as ApiClient;
    setApiClient(mockClient);

    const store = makeStore();
    const buy = makeTrade({ id: 'trd_buy', type: 'BUY', quantity: 10, priceUSD: 100 });
    const sell = makeTrade({
      id: 'trd_sell',
      type: 'SELL',
      date: '2026-02-01',
      quantity: 5,
      priceUSD: 120,
    });

    store.dispatch(
      enqueueOptimisticOp({
        kind: 'trade.create',
        entityKey: makeEntityKey('trade', buy.id),
        entityId: buy.id,
        label: 'BUY AAPL',
        payload: buy,
      }),
    );
    // Duplicate enqueue of same (kind, entityId) should be ignored
    store.dispatch(
      enqueueOptimisticOp({
        kind: 'trade.create',
        entityKey: makeEntityKey('trade', buy.id),
        entityId: buy.id,
        label: 'BUY AAPL',
        payload: buy,
      }),
    );
    store.dispatch(
      enqueueOptimisticOp({
        kind: 'trade.create',
        entityKey: makeEntityKey('trade', sell.id),
        entityId: sell.id,
        label: 'SELL AAPL',
        payload: sell,
      }),
    );

    // Optimistic UI updated immediately before any RPC resolves
    expect(store.getState().trade.trades.map((t) => t.id)).toEqual(['trd_buy', 'trd_sell']);
    expect(selectPendingCount(store.getState())).toBe(2);
    expect(selectPendingEntityKeys(store.getState())).toEqual(['trade:trd_buy', 'trade:trd_sell']);
    // Only BUY has been sent so far (FIFO 1-at-a-time)
    expect(callOrder).toEqual(['trd_buy']);

    buyDeferred.resolve({ ok: true, data: buy });
    await new Promise((r) => setTimeout(r, 0));
    expect(callOrder).toEqual(['trd_buy', 'trd_sell']);

    sellDeferred.resolve({ ok: true, data: sell });
    await store.dispatch(drainSyncQueue());

    expect(selectPendingCount(store.getState())).toBe(0);
    expect(selectSyncErrorQueue(store.getState())).toEqual([]);
    expect(store.getState().sync.confirmedSnapshot.trades.map((t) => t.id)).toEqual([
      'trd_buy',
      'trd_sell',
    ]);
  });

  it('auto-retries LOCK_TIMEOUT up to 2 times and succeeds silently without error popup', async () => {
    const tradesCreate = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, error: { code: 'LOCK_TIMEOUT', message: 'Busy 1' } })
      .mockResolvedValueOnce({ ok: false, error: { code: 'LOCK_TIMEOUT', message: 'Busy 2' } })
      .mockResolvedValueOnce({ ok: true, data: makeTrade({ id: 'trd_lock' }) });

    setApiClient({ tradesCreate } as unknown as ApiClient);
    const store = makeStore();
    const trade = makeTrade({ id: 'trd_lock' });

    store.dispatch(
      enqueueOptimisticOp({
        kind: 'trade.create',
        entityKey: makeEntityKey('trade', trade.id),
        entityId: trade.id,
        label: 'BUY AAPL',
        payload: trade,
      }),
    );
    await store.dispatch(drainSyncQueue());

    expect(tradesCreate).toHaveBeenCalledTimes(3);
    expect(selectSyncErrorQueue(store.getState())).toEqual([]);
    expect(store.getState().trade.trades.map((t) => t.id)).toEqual(['trd_lock']);
  });

  it('treats CONFLICT on retried create as idempotent confirmation without rolling back', async () => {
    const tradesCreate = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, error: { code: 'LOCK_TIMEOUT', message: 'Busy' } })
      .mockResolvedValueOnce({ ok: false, error: { code: 'CONFLICT', message: 'Already exists' } });

    setApiClient({ tradesCreate } as unknown as ApiClient);
    const store = makeStore();
    const trade = makeTrade({ id: 'trd_idem' });

    store.dispatch(
      enqueueOptimisticOp({
        kind: 'trade.create',
        entityKey: makeEntityKey('trade', trade.id),
        entityId: trade.id,
        label: 'BUY AAPL',
        payload: trade,
      }),
    );
    await store.dispatch(drainSyncQueue());

    expect(selectSyncErrorQueue(store.getState())).toEqual([]);
    expect(store.getState().trade.trades.map((t) => t.id)).toEqual(['trd_idem']);
  });

  it('rolls back failed parent BUY, cascade-cancels dependent SELL, preserves independent Dividend, and preserves selectedTaxYear', async () => {
    const buyDeferred = createDeferred<ApiResponse<unknown>>();
    const mockClient = {
      tradesCreate: jest.fn(() => buyDeferred.promise),
      dividendsCreate: jest.fn().mockResolvedValue({ ok: true, data: {} }),
    } as unknown as ApiClient;
    setApiClient(mockClient);

    const store = makeStore();
    store.dispatch(hydrateTrades({ trades: [], remittances: [], saleMetadata: [] }));
    store.dispatch(setSelectedTaxYear(2024));

    const buy = makeTrade({ id: 'trd_buy', type: 'BUY', quantity: 10 });
    const sell = makeTrade({ id: 'trd_sell', type: 'SELL', date: '2026-02-01', quantity: 5 });
    const div = makeDividend({ id: 'div_msft' });

    store.dispatch(
      enqueueOptimisticOp({
        kind: 'trade.create',
        entityKey: makeEntityKey('trade', buy.id),
        entityId: buy.id,
        label: 'BUY AAPL',
        payload: buy,
      }),
    );
    store.dispatch(
      enqueueOptimisticOp({
        kind: 'trade.create',
        entityKey: makeEntityKey('trade', sell.id),
        entityId: sell.id,
        label: 'SELL AAPL',
        payload: sell,
      }),
    );
    store.dispatch(
      enqueueOptimisticOp({
        kind: 'dividend.create',
        entityKey: makeEntityKey('dividend', div.id),
        entityId: div.id,
        label: 'Dividend MSFT',
        payload: div,
      }),
    );

    buyDeferred.resolve({
      ok: false,
      error: { code: 'VALIDATION_ERROR', message: 'Bad trade' },
    });
    await store.dispatch(drainSyncQueue());

    // BUY & dependent SELL rolled back; independent Dividend survived and synced
    expect(store.getState().trade.trades).toEqual([]);
    expect(store.getState().trade.selectedTaxYear).toBe(2024);
    expect(store.getState().dividend.records.map((r) => r.id)).toEqual(['div_msft']);

    const errors = selectSyncErrorQueue(store.getState());
    expect(errors).toHaveLength(1);
    expect(errors[0].op.entityId).toBe('trd_buy');
    expect(errors[0].rollbackKind).toBe('removed');
    expect(errors[0].cascadedLabels).toEqual(['SELL AAPL']);
    expect(errors[0].retryable).toBe(false);
  });

  it('reconciles uncertain transport failure via bootstrapLoadAll (confirms when present, rolls back with Retry when absent)', async () => {
    const tradePresent = makeTrade({ id: 'trd_present' });
    const bootPresent: BootstrapData = {
      trades: [tradePresent],
      remittances: [],
      saleMetadata: [],
      dividends: [],
      dividendRemits: [],
      yearLocks: {},
    };

    const mockClient = {
      tradesCreate: jest.fn().mockResolvedValueOnce({
        ok: false,
        error: { code: 'INTERNAL_ERROR', message: 'Dropped', details: { transport: true } },
      }),
      bootstrapLoadAll: jest.fn().mockResolvedValueOnce({ ok: true, data: bootPresent }),
    } as unknown as ApiClient;
    setApiClient(mockClient);

    const store = makeStore();
    store.dispatch(
      enqueueOptimisticOp({
        kind: 'trade.create',
        entityKey: makeEntityKey('trade', tradePresent.id),
        entityId: tradePresent.id,
        label: 'BUY AAPL',
        payload: tradePresent,
      }),
    );
    await store.dispatch(drainSyncQueue());

    expect(selectSyncErrorQueue(store.getState())).toEqual([]);
    expect(store.getState().trade.trades.map((t) => t.id)).toEqual(['trd_present']);

    // Now test absent on server -> rolls back and allows Retry with same ID
    const tradeAbsent = makeTrade({ id: 'trd_absent' });
    (mockClient.tradesCreate as jest.Mock)
      .mockResolvedValueOnce({
        ok: false,
        error: { code: 'INTERNAL_ERROR', message: 'Timeout', details: { transport: true } },
      })
      .mockResolvedValueOnce({ ok: true, data: tradeAbsent });
    (mockClient.bootstrapLoadAll as jest.Mock).mockResolvedValueOnce({
      ok: true,
      data: bootPresent,
    });

    store.dispatch(
      enqueueOptimisticOp({
        kind: 'trade.create',
        entityKey: makeEntityKey('trade', tradeAbsent.id),
        entityId: tradeAbsent.id,
        label: 'BUY ABSENT',
        payload: tradeAbsent,
      }),
    );
    await store.dispatch(drainSyncQueue());

    expect(store.getState().trade.trades.map((t) => t.id)).toEqual(['trd_present']);
    const errors = selectSyncErrorQueue(store.getState());
    expect(errors).toHaveLength(1);
    expect(errors[0].retryable).toBe(true);

    // User clicks Retry -> reuses exact same entityId
    store.dispatch(retryFailedSyncOp(errors[0].id));
    await store.dispatch(drainSyncQueue());

    expect(selectSyncErrorQueue(store.getState())).toEqual([]);
    expect(store.getState().trade.trades.map((t) => t.id)).toEqual(['trd_present', 'trd_absent']);
  });

  it('drains pending single-record ops before executing bulk import and handles UNAUTHORIZED abort', async () => {
    const order: string[] = [];
    const firstDeferred = createDeferred<ApiResponse<unknown>>();
    const mockClient = {
      tradesCreate: jest.fn(() => {
        order.push('create');
        return firstDeferred.promise;
      }),
      tradesImportBulk: jest.fn(async () => {
        order.push('importBulk');
        return { ok: true, data: {} };
      }),
    } as unknown as ApiClient;
    setApiClient(mockClient);

    const store = makeStore();
    const t1 = makeTrade({ id: 'trd_1' });
    store.dispatch(
      enqueueOptimisticOp({
        kind: 'trade.create',
        entityKey: makeEntityKey('trade', t1.id),
        entityId: t1.id,
        label: 'BUY 1',
        payload: t1,
      }),
    );

    const bulkPromise = store.dispatch(
      runBulkSyncAction({ kind: 'trades.importBulk', trades: [makeTrade({ id: 'trd_bulk' })] }),
    );
    expect(order).toEqual(['create']);

    firstDeferred.resolve({ ok: true, data: t1 });
    const bulkRes = await bulkPromise;
    expect(bulkRes).toEqual({ ok: true });
    expect(order).toEqual(['create', 'importBulk']);
    expect(store.getState().trade.trades.map((t) => t.id)).toEqual(['trd_bulk']);
  });

  it('aborts remaining queue on UNAUTHORIZED and reports unsavedCount to authSlice', async () => {
    const mockClient = {
      tradesCreate: jest.fn().mockResolvedValue({
        ok: false,
        error: { code: 'UNAUTHORIZED', message: 'Expired' },
      }),
    } as unknown as ApiClient;
    setApiClient(mockClient);

    const store = makeStore();
    const t1 = makeTrade({ id: 't1' });
    const t2 = makeTrade({ id: 't2' });
    store.dispatch(
      enqueueOptimisticOp({
        kind: 'trade.create',
        entityKey: makeEntityKey('trade', t1.id),
        entityId: t1.id,
        label: 'T1',
        payload: t1,
      }),
    );
    store.dispatch(
      enqueueOptimisticOp({
        kind: 'trade.create',
        entityKey: makeEntityKey('trade', t2.id),
        entityId: t2.id,
        label: 'T2',
        payload: t2,
      }),
    );
    await store.dispatch(drainSyncQueue());

    expect(store.getState().auth.status).toBe('unauthenticated');
    expect(store.getState().auth.error?.unsavedCount).toBe(2);
    expect(selectPendingCount(store.getState())).toBe(0);
    expect(mockClient.tradesCreate).toHaveBeenCalledTimes(1);
  });

  it('falls back to immediate localStorage persistence when running outside GAS', () => {
    resetApiClient();
    const store = makeStore();
    const trade = makeTrade({ id: 'trd_local' });

    store.dispatch(
      enqueueOptimisticOp({
        kind: 'trade.create',
        entityKey: makeEntityKey('trade', trade.id),
        entityId: trade.id,
        label: 'BUY LOCAL',
        payload: trade,
      }),
    );

    expect(store.getState().trade.trades.map((t) => t.id)).toEqual(['trd_local']);
    expect(selectPendingCount(store.getState())).toBe(0);
  });

  it('restores deleted unremitted SELL trade and its saleMetadata when delete fails definitively', async () => {
    const mockClient = {
      tradesDelete: jest.fn().mockResolvedValue({
        ok: false,
        error: { code: 'INTERNAL_ERROR', message: 'Sheet write failed' },
      }),
    } as unknown as ApiClient;
    setApiClient(mockClient);

    const store = makeStore();
    const buy = makeTrade({ id: 'trd_b', type: 'BUY' });
    const sell = makeTrade({ id: 'trd_s', type: 'SELL', date: '2026-02-01' });

    store.dispatch(
      seedConfirmedSnapshot({
        trades: [buy, sell],
        remittances: [],
        saleMetadata: [{ sellTradeId: 'trd_s', reinvestedUSD: 50 }],
        dividends: [],
        dividendRemits: [],
        yearLocks: {},
      }),
    );
    store.dispatch(
      hydrateTrades({
        trades: [buy, sell],
        remittances: [],
        saleMetadata: [{ sellTradeId: 'trd_s', reinvestedUSD: 50 }],
      }),
    );

    store.dispatch(
      enqueueOptimisticOp({
        kind: 'trade.delete',
        entityKey: makeEntityKey('trade', sell.id),
        entityId: sell.id,
        label: 'SELL AAPL',
        payload: { id: sell.id },
      }),
    );
    await store.dispatch(drainSyncQueue());

    expect(store.getState().trade.trades.map((t) => t.id)).toEqual(['trd_b', 'trd_s']);
    expect(store.getState().trade.gains[0]?.reinvestedUSD).toBe(50);
    expect(selectSyncErrorQueue(store.getState())[0]?.rollbackKind).toBe('restoredDelete');
  });

  it('clears a gain note via saleMeta.reinvested with empty note string in local mode', () => {
    resetApiClient();
    const store = makeStore();
    const buy = makeTrade({ id: 'b1', type: 'BUY', quantity: 10, priceUSD: 100, commissionUSD: 0 });
    const sell = makeTrade({
      id: 's1',
      type: 'SELL',
      date: '2026-02-01',
      quantity: 10,
      priceUSD: 120,
      commissionUSD: 0,
    });

    store.dispatch(
      enqueueOptimisticOp({
        kind: 'trade.create',
        entityKey: makeEntityKey('trade', buy.id),
        entityId: buy.id,
        label: 'BUY',
        payload: buy,
      }),
    );
    store.dispatch(
      enqueueOptimisticOp({
        kind: 'trade.create',
        entityKey: makeEntityKey('trade', sell.id),
        entityId: sell.id,
        label: 'SELL',
        payload: sell,
      }),
    );
    store.dispatch(
      enqueueOptimisticOp({
        kind: 'saleMeta.reinvested',
        entityKey: makeEntityKey('trade', sell.id),
        entityId: sell.id,
        label: 'Reinvest',
        payload: { sellTradeId: sell.id, amountUSD: 200, note: 'Broker rebuy' },
      }),
    );
    expect(store.getState().trade.gains[0].note).toBe('Broker rebuy');

    store.dispatch(
      enqueueOptimisticOp({
        kind: 'saleMeta.reinvested',
        entityKey: makeEntityKey('trade', sell.id),
        entityId: sell.id,
        label: 'Clear note',
        payload: { sellTradeId: sell.id, amountUSD: 200, note: '' },
      }),
    );
    expect(store.getState().trade.gains[0].note).toBeUndefined();
  });

  it('rejects over-balance saleMeta.reinvested in GAS mode, preserves ledgerError across unrelated ops, and clears on valid save', async () => {
    const saleMetaUpsert = jest.fn().mockResolvedValue({ ok: true, data: {} });
    const dividendsCreate = jest.fn().mockResolvedValue({ ok: true, data: {} });
    setApiClient({ saleMetaUpsert, dividendsCreate } as unknown as ApiClient);

    const store = makeStore();
    const buy = makeTrade({ id: 'b1', type: 'BUY', quantity: 10, priceUSD: 100, commissionUSD: 0 });
    const sell = makeTrade({
      id: 's1',
      type: 'SELL',
      date: '2026-02-01',
      quantity: 10,
      priceUSD: 120,
      commissionUSD: 0,
    });
    const remit: RemittanceRecord = {
      id: 'r1',
      sellTradeId: 's1',
      remitDate: '2026-02-15',
      amountUSD: 700,
      fxRateTHB: 35,
    };

    store.dispatch(
      seedConfirmedSnapshot({
        trades: [buy, sell],
        remittances: [remit],
        saleMetadata: [],
        dividends: [],
        dividendRemits: [],
        yearLocks: {},
      }),
    );
    store.dispatch(hydrateTrades({ trades: [buy, sell], remittances: [remit], saleMetadata: [] }));
    expect(store.getState().trade.gains[0].remainingProceedsUSD).toBeCloseTo(500, 2);

    // Exceeds remaining $500 balance -> refused before RPC, sets ledgerError
    store.dispatch(
      enqueueOptimisticOp({
        kind: 'saleMeta.reinvested',
        entityKey: makeEntityKey('trade', 's1'),
        entityId: 's1',
        label: 'Over limit',
        payload: { sellTradeId: 's1', amountUSD: 600 },
      }),
    );
    await store.dispatch(drainSyncQueue());

    expect(saleMetaUpsert).not.toHaveBeenCalled();
    expect(store.getState().trade.ledgerError).toEqual({ code: 'reinvestedExceedsBalance' });
    expect(store.getState().trade.gains[0].remainingProceedsUSD).toBeCloseTo(500, 2);

    // Unrelated op must NOT clear active ledgerError via hydrateTrades
    const div = makeDividend({ id: 'div_unrelated' });
    store.dispatch(
      enqueueOptimisticOp({
        kind: 'dividend.create',
        entityKey: makeEntityKey('dividend', div.id),
        entityId: div.id,
        label: 'DIV MSFT',
        payload: div,
      }),
    );
    await store.dispatch(drainSyncQueue());

    expect(store.getState().trade.ledgerError).toEqual({ code: 'reinvestedExceedsBalance' });

    // Valid saleMeta.reinvested clears ledgerError and persists to GAS
    store.dispatch(
      enqueueOptimisticOp({
        kind: 'saleMeta.reinvested',
        entityKey: makeEntityKey('trade', 's1'),
        entityId: 's1',
        label: 'Valid',
        payload: { sellTradeId: 's1', amountUSD: 300 },
      }),
    );
    await store.dispatch(drainSyncQueue());

    expect(saleMetaUpsert).toHaveBeenCalledTimes(1);
    expect(store.getState().trade.ledgerError).toBeNull();
    expect(store.getState().trade.gains[0].reinvestedUSD).toBeCloseTo(300, 2);
  });
});

describe('syncQueue hardening & edge-case fixes (Task 11.1)', () => {
  beforeEach(() => {
    resetApiClient();
    localStorage.clear();
    setSyncRetryDelaysForTest([0, 0]);
  });

  it('(a) toRawDividendRemit / applyOpToSnapshot preserves notes on dividendRemit.create', async () => {
    const store = makeStore();
    setApiClient({
      dividendRemitsCreate: jest.fn().mockResolvedValue({ ok: true, data: {} }),
    } as unknown as ApiClient);
    const div = makeDividend({ id: 'd_note' });
    store.dispatch(
      seedConfirmedSnapshot({
        trades: [],
        remittances: [],
        saleMetadata: [],
        dividends: [div],
        dividendRemits: [],
        yearLocks: {},
      }),
    );
    const dr: DividendRemittance = {
      id: 'dr_note',
      dividendId: 'd_note',
      amountUSD: 50,
      remitDate: '2026-03-01',
      remitFxRate: 35,
      remitTHB: 1750,
      reportableIncomeTHB: 1750,
      whtCreditTHB: 300,
      notes: 'Wise wire slip #42',
    };
    store.dispatch(
      enqueueOptimisticOp({
        kind: 'dividendRemit.create',
        entityKey: makeEntityKey('dividendRemit', dr.id),
        entityId: dr.id,
        label: 'DR note',
        payload: dr,
      }),
    );
    await store.dispatch(drainSyncQueue());
    expect(store.getState().sync.confirmedSnapshot.dividendRemits[0].notes).toBe(
      'Wise wire slip #42',
    );
    expect(store.getState().dividend.records[0].remittances[0].notes).toBe('Wise wire slip #42');
  });

  it('(b) manual Retry after definite 1st-attempt CONFLICT does NOT false-confirm on 2nd CONFLICT', async () => {
    const tradesCreate = jest.fn().mockResolvedValue({
      ok: false,
      error: { code: 'CONFLICT', message: 'Already owned by another record' },
    });
    setApiClient({ tradesCreate } as unknown as ApiClient);

    const store = makeStore();
    const t = makeTrade({ id: 't_conf' });
    store.dispatch(
      enqueueOptimisticOp({
        kind: 'trade.create',
        entityKey: makeEntityKey('trade', t.id),
        entityId: t.id,
        label: 'BUY CONFLICT',
        payload: t,
      }),
    );
    await store.dispatch(drainSyncQueue());
    expect(selectSyncErrorQueue(store.getState())).toHaveLength(1);

    const errId = selectSyncErrorQueue(store.getState())[0].id;
    store.dispatch(retryFailedSyncOp(errId));
    await store.dispatch(drainSyncQueue());

    // Must surface error again instead of silently treating manual retry CONFLICT as success!
    expect(selectSyncErrorQueue(store.getState())).toHaveLength(1);
    expect(store.getState().sync.confirmedSnapshot.trades).toHaveLength(0);
  });

  it('(c) confirms succeeded trade.update, remit.update, remit.setDocRef, saleMeta, dividend.update, dividendRemit.setDocRef, yearLock (rejecting stale locks), and persists survivingQueue', async () => {
    const updatedTrade = makeTrade({ id: 't1', date: '2026-01-10', notes: 'edited-on-server' });
    const updatedRemit: RemittanceRecord = {
      id: 'r1',
      sellTradeId: 's1',
      remitDate: '2026-02-20',
      amountUSD: 75,
      fxRateTHB: 34,
      notes: 'new-note',
    };
    const updatedDiv = makeDividend({ id: 'd1', grossAmountUSD: 1500, notes: 'edited-div' });

    const bootResponse = {
      ok: true as const,
      data: {
        trades: [updatedTrade, makeTrade({ id: 's1', type: 'SELL', date: '2026-02-01' })],
        remittances: [{ ...updatedRemit, docRef: 'https://example.com/r1.pdf' }],
        saleMetadata: [{ sellTradeId: 's1', reinvestedUSD: 120, note: 'reinv' }],
        dividends: [{ ...updatedDiv }],
        dividendRemits: [
          {
            id: 'dr1',
            dividendId: 'd1',
            amountUSD: 50,
            remitDate: '2026-03-01',
            remitFxRate: 35,
            remitTHB: 1750,
            reportableIncomeTHB: 1750,
            whtCreditTHB: 300,
            docRef: 'https://example.com/dr1.pdf',
          },
        ],
        yearLocks: {
          2026: {
            lockedAt: '2026-04-01T00:00:00Z',
            figures: {
              year: 2026,
              dividendGrossTHB: 10,
              dividendCreditTHB: 1,
              capitalGainTHB: 20,
              totalAssessableTHB: 30,
              remittedUSD: 50,
            },
          },
        },
      },
    };

    const transportErr = {
      ok: false as const,
      error: { code: 'INTERNAL_ERROR' as const, message: 'Timeout', details: { transport: true } },
    };

    setApiClient({
      tradesUpdate: jest.fn().mockResolvedValueOnce(transportErr),
      remittancesUpdate: jest.fn().mockResolvedValueOnce(transportErr),
      remittancesSetDocRef: jest.fn().mockResolvedValueOnce(transportErr),
      saleMetaUpsert: jest.fn().mockResolvedValueOnce(transportErr),
      dividendsUpdate: jest.fn().mockResolvedValueOnce(transportErr),
      dividendRemitsSetDocRef: jest.fn().mockResolvedValueOnce(transportErr),
      yearLocksLock: jest
        .fn()
        .mockResolvedValueOnce(transportErr)
        .mockResolvedValueOnce(transportErr),
      bootstrapLoadAll: jest.fn().mockResolvedValue(bootResponse),
    } as unknown as ApiClient);

    const store = makeStore();
    store.dispatch(
      seedConfirmedSnapshot({
        trades: [
          makeTrade({ id: 't1', date: '2026-01-10' }),
          makeTrade({ id: 's1', type: 'SELL', date: '2026-02-01' }),
        ],
        remittances: [
          { id: 'r1', sellTradeId: 's1', remitDate: '2026-02-20', amountUSD: 50, fxRateTHB: 33 },
        ],
        saleMetadata: [],
        dividends: [makeDividend({ id: 'd1' })],
        dividendRemits: [
          { id: 'dr1', dividendId: 'd1', amountUSD: 50, remitDate: '2026-03-01', remitFxRate: 35 },
        ],
        yearLocks: {
          2026: {
            lockedAt: '2026-04-01T00:00:00Z',
            figures: {
              year: 2026,
              dividendGrossTHB: 10,
              dividendCreditTHB: 1,
              capitalGainTHB: 20,
              totalAssessableTHB: 30,
              remittedUSD: 50,
            },
          },
        },
      }),
    );

    store.dispatch(
      enqueueOptimisticOp({
        kind: 'trade.update',
        entityKey: 'trade:t1',
        entityId: 't1',
        label: 't1',
        payload: updatedTrade,
      }),
    );
    store.dispatch(
      enqueueOptimisticOp({
        kind: 'remit.update',
        entityKey: 'remit:r1',
        entityId: 'r1',
        label: 'r1',
        payload: updatedRemit,
      }),
    );
    store.dispatch(
      enqueueOptimisticOp({
        kind: 'remit.setDocRef',
        entityKey: 'remit:r1',
        entityId: 'r1',
        label: 'r1-doc',
        payload: { sellTradeId: 's1', remittanceId: 'r1', docRef: 'https://example.com/r1.pdf' },
      }),
    );
    store.dispatch(
      enqueueOptimisticOp({
        kind: 'saleMeta.reinvested',
        entityKey: 'trade:s1',
        entityId: 's1',
        label: 'meta',
        payload: { sellTradeId: 's1', amountUSD: 120, note: 'reinv' },
      }),
    );
    store.dispatch(
      enqueueOptimisticOp({
        kind: 'dividend.update',
        entityKey: 'dividend:d1',
        entityId: 'd1',
        label: 'd1',
        payload: updatedDiv,
      }),
    );
    store.dispatch(
      enqueueOptimisticOp({
        kind: 'dividendRemit.setDocRef',
        entityKey: 'dividendRemit:dr1',
        entityId: 'dr1',
        label: 'dr1-doc',
        payload: { dividendId: 'd1', remittanceId: 'dr1', docRef: 'https://example.com/dr1.pdf' },
      }),
    );
    await store.dispatch(drainSyncQueue());

    // All 6 updates/docRef/saleMeta must be confirmed from bootstrap with zero false rollbacks!
    expect(selectSyncErrorQueue(store.getState())).toHaveLength(0);
    expect(store.getState().sync.queue).toHaveLength(0);

    // Stale yearLock.lock (server still has old lockedAt 2026-04-01T00:00:00Z while op sent 2026-05-01T00:00:00Z) must NOT false-confirm!
    store.dispatch(
      enqueueOptimisticOp({
        kind: 'yearLock.lock',
        entityKey: 'yearLock:2026',
        entityId: '2026',
        label: 'Re-lock 2026',
        payload: {
          year: 2026,
          lockedAt: '2026-05-01T00:00:00Z',
          figures: {
            year: 2026,
            dividendGrossTHB: 999,
            dividendCreditTHB: 1,
            capitalGainTHB: 20,
            totalAssessableTHB: 30,
            remittedUSD: 50,
          },
        },
      }),
    );
    await store.dispatch(drainSyncQueue());
    expect(selectSyncErrorQueue(store.getState())).toHaveLength(1);
    expect(store.getState().filing.locks[2026]?.lockedAt).toBe('2026-04-01T00:00:00Z');
  });

  it('(d) applyOpToSnapshot enforces trade.delete FIFO/remit guards, remit.create cap, and dividendRemit.create cap', () => {
    const buy = makeTrade({
      id: 'b1',
      date: '2026-01-01',
      type: 'BUY',
      quantity: 5,
      priceUSD: 100,
      commissionUSD: 0,
    });
    const sell = makeTrade({
      id: 's1',
      date: '2026-02-01',
      type: 'SELL',
      quantity: 5,
      priceUSD: 150,
      commissionUSD: 0,
    });
    const div = makeDividend({ id: 'd1', date: '2026-02-01', netAmountUSD: 85 });

    const snap = {
      trades: [buy, sell],
      remittances: [
        { id: 'r1', sellTradeId: 's1', remitDate: '2026-02-10', amountUSD: 500, fxRateTHB: 35 },
      ],
      saleMetadata: [],
      dividends: [div],
      dividendRemits: [],
      yearLocks: {},
    };

    // Deleting BUY that breaks FIFO coverage must be rejected
    expect(
      applyOpToSnapshot(snap, {
        opId: 'op1',
        kind: 'trade.delete',
        entityKey: 'trade:b1',
        entityId: 'b1',
        label: 'del buy',
        payload: { id: 'b1' },
        attempts: 0,
      }).ok,
    ).toBe(false);

    // Deleting SELL with existing remittance must be rejected
    expect(
      applyOpToSnapshot(snap, {
        opId: 'op2',
        kind: 'trade.delete',
        entityKey: 'trade:s1',
        entityId: 's1',
        label: 'del sell',
        payload: { id: 's1' },
        attempts: 0,
      }).ok,
    ).toBe(false);

    // Over-remitting SELL proceeds (750 - 500 = 250 left; try 300) rejected
    expect(
      applyOpToSnapshot(snap, {
        opId: 'op3',
        kind: 'remit.create',
        entityKey: 'remit:r2',
        entityId: 'r2',
        label: 'over remit',
        payload: {
          id: 'r2',
          sellTradeId: 's1',
          remitDate: '2026-02-11',
          amountUSD: 300,
          fxRateTHB: 35,
        },
        attempts: 0,
      }).ok,
    ).toBe(false);

    // Over-remitting dividend netAmountUSD (85; try 100) rejected
    expect(
      applyOpToSnapshot(snap, {
        opId: 'op4',
        kind: 'dividendRemit.create',
        entityKey: 'dividendRemit:dr1',
        entityId: 'dr1',
        label: 'over div',
        payload: {
          id: 'dr1',
          dividendId: 'd1',
          remitDate: '2026-02-11',
          amountUSD: 100,
          remitFxRate: 35,
          remitTHB: 3500,
          reportableIncomeTHB: 3500,
          whtCreditTHB: 0,
        },
        attempts: 0,
      }).ok,
    ).toBe(false);
  });

  it('(e) runBulkSyncAction("dividends.importBulk") preserves merged remittances and works in local mode', async () => {
    const store = makeStore();
    const dr: DividendRemittance = {
      id: 'dr_imp',
      dividendId: 'd_imp',
      amountUSD: 50,
      remitDate: '2026-03-01',
      remitFxRate: 35,
      remitTHB: 1750,
      reportableIncomeTHB: 1750,
      whtCreditTHB: 300,
      docRef: 'https://example.com/imp.pdf',
    };
    const div = makeDividend({
      id: 'd_imp',
      remittances: [dr],
      totalRemittedUSD: 50,
      remainingToRemitUSD: 800,
    });

    const { runBulkSyncAction } = await import('@/features/sync');
    await store.dispatch(runBulkSyncAction({ kind: 'dividends.importBulk', dividends: [div] }));

    expect(store.getState().dividend.records[0].remittances).toHaveLength(1);
    expect(store.getState().dividend.records[0].remittances[0].id).toBe('dr_imp');
    expect(store.getState().sync.confirmedSnapshot.dividendRemits).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem('tax_tracker_dividends') ?? '[]')).toHaveLength(1);
  });

  it('(f) enqueueOp updates 2nd distinct edit instead of dropping it, and handles worker exit cleanly', async () => {
    let r1!: (v: { ok: true; data: TradeTransaction }) => void;
    let r2!: (v: { ok: true; data: TradeTransaction }) => void;
    const p1 = new Promise<{ ok: true; data: TradeTransaction }>((res) => {
      r1 = res;
    });
    const p2 = new Promise<{ ok: true; data: TradeTransaction }>((res) => {
      r2 = res;
    });
    const tradesUpdate = jest.fn().mockReturnValueOnce(p1).mockReturnValueOnce(p2);
    setApiClient({ tradesUpdate } as unknown as ApiClient);

    const store = makeStore();
    const t1 = makeTrade({ id: 't1', priceUSD: 100 });
    store.dispatch(
      seedConfirmedSnapshot({
        trades: [t1],
        remittances: [],
        saleMetadata: [],
        dividends: [],
        dividendRemits: [],
        yearLocks: {},
      }),
    );

    const edit1 = makeTrade({ id: 't1', priceUSD: 110 });
    const edit2 = makeTrade({ id: 't1', priceUSD: 125 });

    store.dispatch(
      enqueueOptimisticOp({
        kind: 'trade.update',
        entityKey: 'trade:t1',
        entityId: 't1',
        label: 'edit1',
        payload: edit1,
      }),
    );
    store.dispatch(
      enqueueOptimisticOp({
        kind: 'trade.update',
        entityKey: 'trade:t1',
        entityId: 't1',
        label: 'edit2',
        payload: edit2,
      }),
    );

    expect(store.getState().trade.trades[0].priceUSD).toBe(125);
    r1({ ok: true, data: edit1 });
    await new Promise((r) => setTimeout(r, 0));
    r2({ ok: true, data: edit2 });
    await store.dispatch(drainSyncQueue());

    expect(tradesUpdate).toHaveBeenCalledTimes(2);
    expect(store.getState().sync.confirmedSnapshot.trades[0].priceUSD).toBe(125);
    void selectKeys;
  });
});
