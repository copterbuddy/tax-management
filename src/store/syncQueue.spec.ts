import { configureStore } from '@reduxjs/toolkit';
import authReducer from './authSlice';
import tradeReducer, { hydrateTrades, setSelectedTaxYear } from './tradeSlice';
import dividendReducer from './dividendSlice';
import filingReducer from './filingSlice';
import syncReducer, {
  makeEntityKey,
  seedConfirmedSnapshot,
  selectPendingCount,
  selectPendingEntityKeys,
  selectSyncErrorQueue,
} from './syncSlice';
import {
  drainSyncQueue,
  enqueueOptimisticOp,
  retryFailedSyncOp,
  runBulkSyncAction,
  setSyncRetryDelaysForTest,
} from './syncQueue';
import { resetApiClient, setApiClient } from '../services/apiClient';
import type { ApiClient, ApiResponse, BootstrapData } from '../services/apiTypes';
import type { DividendRecord, RemittanceRecord, TradeTransaction } from '../types/trade';

function makeStore() {
  return configureStore({
    reducer: {
      auth: authReducer,
      trade: tradeReducer,
      dividend: dividendReducer,
      filing: filingReducer,
      sync: syncReducer,
    },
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
    const sell = makeTrade({ id: 'trd_sell', type: 'SELL', date: '2026-02-01', quantity: 5, priceUSD: 120 });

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
    store.dispatch(
      hydrateTrades({ trades: [], remittances: [], saleMetadata: [] }),
    );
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

  it('restores deleted trade and its remittances when delete fails definitively', async () => {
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
    const remit: RemittanceRecord = {
      id: 'rem_1',
      sellTradeId: 'trd_s',
      remitDate: '2026-02-05',
      amountUSD: 50,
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
    store.dispatch(
      hydrateTrades({ trades: [buy, sell], remittances: [remit], saleMetadata: [] }),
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
    expect(store.getState().trade.gains[0]?.remittances.map((r) => r.id)).toEqual(['rem_1']);
    expect(selectSyncErrorQueue(store.getState())[0]?.rollbackKind).toBe('restoredDelete');
  });
});
