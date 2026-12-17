import { configureStore } from '@reduxjs/toolkit';
import * as domain from '@tax/domain';
import authReducer from '../../../../../src/store/authSlice';
import tradeReducer from '../../../../../src/store/tradeSlice';
import dividendReducer from '../../../../../src/store/dividendSlice';
import filingReducer from '../../../../../src/store/filingSlice';
import syncReducer, {
  resetSyncState,
  seedConfirmedSnapshot,
} from '../../../../../src/store/syncSlice';
import { resetApiClient, setApiClient } from '../../../../../src/services/apiClient';
import type { ApiClient, ApiResponse, BootstrapData } from '../../../../../src/services/apiTypes';
import { createPersistenceMiddleware } from '../../shared/store/persistenceMiddleware';
import {
  SYNC_OP_REGISTRY,
  enqueueOptimisticOp,
  runBulkSyncAction,
  setSyncRetryDelaysForTest,
} from './syncEngine';

function createTestStore() {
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

function makeMockClient(overrides: Partial<ApiClient> = {}): ApiClient {
  const emptyBootstrap: BootstrapData = {
    trades: [],
    remittances: [],
    saleMetadata: [],
    dividends: [],
    dividendRemits: [],
    yearLocks: {},
  };

  const mockUser = {
    userId: 'u1',
    username: 'tester',
    email: 'tester@example.com',
    displayName: 'Tester',
    role: 'USER' as const,
    status: 'ACTIVE' as const,
  };

  return {
    call: async () => ({ ok: true, data: {} as never }),
    authMe: async () => ({ ok: true, data: { user: mockUser } }),
    authSignup: async () => ({
      ok: true,
      data: { token: 'tok', expiresAt: '2099-01-01T00:00:00.000Z', user: mockUser },
    }),
    authLogin: async () => ({
      ok: true,
      data: { token: 'tok', expiresAt: '2099-01-01T00:00:00.000Z', user: mockUser },
    }),
    authLogout: async () => ({ ok: true, data: { loggedOut: true } }),
    authChangePassword: async () => ({ ok: true, data: { changed: true } }),
    authResetPassword: async () => ({ ok: true, data: {} as never }),
    bootstrapLoadAll: async () => ({ ok: true, data: emptyBootstrap }),
    tradesCreate: async (t) => ({ ok: true, data: t }),
    tradesUpdate: async (t) => ({ ok: true, data: t }),
    tradesDelete: async (p) => ({ ok: true, data: { id: p.id, deleted: true } }),
    tradesImportBulk: async (p) => ({
      ok: true,
      data: {
        count: p.trades.length,
        trades: p.trades,
        preservedRemittances: 0,
        removedRemittances: 0,
      },
    }),
    tradesClearAll: async () => ({ ok: true, data: { cleared: true } }),
    remittancesCreate: async (r) => ({ ok: true, data: r }),
    remittancesUpdate: async (r) => ({ ok: true, data: r }),
    remittancesDelete: async (p) => ({ ok: true, data: { id: p.id, deleted: true } }),
    remittancesSetDocRef: async (p) => ({ ok: true, data: p }),
    saleMetaUpsert: async (p) => ({ ok: true, data: p }),
    dividendsCreate: async (d) => ({ ok: true, data: d }),
    dividendsUpdate: async (d) => ({ ok: true, data: d }),
    dividendsDelete: async (p) => ({ ok: true, data: { id: p.id, deleted: true } }),
    dividendsImportBulk: async (p) => ({
      ok: true,
      data: { count: p.dividends.length, dividends: p.dividends },
    }),
    dividendsClearAll: async () => ({ ok: true, data: { cleared: true } }),
    dividendRemitsCreate: async (r) => ({ ok: true, data: r }),
    dividendRemitsDelete: async (p) => ({ ok: true, data: { id: p.id, deleted: true } }),
    dividendRemitsSetDocRef: async (p) => ({ ok: true, data: p }),
    yearLocksLock: async (p) => ({
      ok: true,
      data: {
        year: p.year,
        lockedAt: p.lockedAt ?? '2026-12-31T00:00:00.000Z',
        figures: p.figures,
      },
    }),
    yearLocksUnlock: async (p) => ({ ok: true, data: { year: p.year, unlocked: true } }),
    ...overrides,
  };
}

describe('syncEngine plugin registry & slice-scoped re-hydration (Task 11.1)', () => {
  beforeEach(() => {
    localStorage.clear();
    setSyncRetryDelaysForTest([0, 0]);
  });

  afterEach(() => {
    resetApiClient();
    jest.restoreAllMocks();
  });

  it('registers handlers for all 16 SyncOpKind operations with required plugin fields', () => {
    const expectedKinds = [
      'trade.create',
      'trade.update',
      'trade.delete',
      'remit.create',
      'remit.update',
      'remit.delete',
      'remit.setDocRef',
      'saleMeta.reinvested',
      'dividend.create',
      'dividend.update',
      'dividend.delete',
      'dividendRemit.create',
      'dividendRemit.delete',
      'dividendRemit.setDocRef',
      'yearLock.lock',
      'yearLock.unlock',
    ];

    expect(Object.keys(SYNC_OP_REGISTRY).sort()).toEqual(expectedKinds.sort());
    for (const kind of expectedKinds) {
      const handler = SYNC_OP_REGISTRY[kind as keyof typeof SYNC_OP_REGISTRY];
      expect(typeof handler.applyToSnapshot).toBe('function');
      expect(typeof handler.executeRpc).toBe('function');
      expect(typeof handler.verifyInBootstrap).toBe('function');
      expect(typeof handler.dependsOn).toBe('function');
      expect(['removed', 'restoredDelete', 'restoredLock', 'restoredEdit']).toContain(
        handler.rollbackKind,
      );
      expect(Array.isArray(handler.owningSlices)).toBe(true);
      expect(handler.owningSlices.length).toBeGreaterThan(0);
    }
  });

  it('confirming a dividend or dividendRemit.setDocRef mutation re-hydrates ONLY dividend slice without triggering trade FIFO', async () => {
    const fifoSpy = jest.spyOn(domain, 'computeAllRealizedGains');
    setApiClient(makeMockClient());

    const store = createTestStore();
    store.dispatch(resetSyncState());
    store.dispatch(
      seedConfirmedSnapshot({
        trades: [],
        remittances: [],
        saleMetadata: [],
        dividends: [],
        dividendRemits: [],
        yearLocks: {},
      }),
    );

    fifoSpy.mockClear();

    store.dispatch(
      enqueueOptimisticOp({
        kind: 'dividend.create',
        entityKey: 'div:div_1',
        entityId: 'div_1',
        label: 'Add dividend AAPL',
        payload: {
          id: 'div_1',
          date: '2026-03-01',
          symbol: 'AAPL',
          country: 'US',
          grossAmountUSD: 100,
          whtRate: 15,
          whtAmountUSD: 15,
          netAmountUSD: 85,
          dividendFxRate: 35,
          grossAmountTHB: 3500,
          whtAmountTHB: 525,
          netAmountTHB: 2975,
          totalRemittedUSD: 0,
          remainingToRemitUSD: 85,
          remittances: [],
        },
      }),
    );

    await new Promise((r) => setTimeout(r, 20));
    expect(fifoSpy).not.toHaveBeenCalled();

    store.dispatch(
      enqueueOptimisticOp({
        kind: 'dividendRemit.setDocRef',
        entityKey: 'dividendRemit:dr_1',
        entityId: 'dr_1',
        label: 'Set docRef',
        payload: {
          dividendId: 'div_1',
          remittanceId: 'dr_1',
          docRef: 'https://example.com/div.pdf',
        },
      }),
    );

    await new Promise((r) => setTimeout(r, 20));
    expect(fifoSpy).not.toHaveBeenCalled();
  });

  it('rolls back on CONFLICT and keeps failed notice without crashing', async () => {
    setApiClient(
      makeMockClient({
        yearLocksLock: async (): Promise<
          ApiResponse<{ year: number; lockedAt: string; figures: never }>
        > => ({
          ok: false,
          error: { code: 'CONFLICT', message: 'Already locked remotely' },
        }),
      }),
    );

    const store = createTestStore();
    store.dispatch(resetSyncState());
    store.dispatch(
      seedConfirmedSnapshot({
        trades: [],
        remittances: [],
        saleMetadata: [],
        dividends: [],
        dividendRemits: [],
        yearLocks: {},
      }),
    );

    store.dispatch(
      enqueueOptimisticOp({
        kind: 'yearLock.lock',
        entityKey: 'yearLock:2026',
        entityId: '2026',
        label: 'Lock 2026',
        payload: {
          year: 2026,
          lockedAt: '2026-12-31T00:00:00.000Z',
          figures: {
            year: 2026,
            dividendGrossTHB: 0,
            dividendCreditTHB: 0,
            capitalGainTHB: 0,
            totalAssessableTHB: 0,
            remittedUSD: 0,
          },
        },
      }),
    );

    await new Promise((r) => setTimeout(r, 30));
    expect(store.getState().filing.locks[2026]).toBeUndefined();
    expect(store.getState().sync.errorQueue).toHaveLength(1);
    expect(store.getState().sync.errorQueue[0].error.code).toBe('CONFLICT');
  });

  it('preserves runBulkSyncAction drain-then-blocking execution', async () => {
    const imported: number[] = [];
    setApiClient(
      makeMockClient({
        tradesImportBulk: async (payload) => {
          imported.push(payload.trades.length);
          return {
            ok: true,
            data: {
              count: payload.trades.length,
              trades: payload.trades,
              preservedRemittances: 0,
              removedRemittances: 0,
            },
          };
        },
      }),
    );

    const store = createTestStore();
    store.dispatch(resetSyncState());
    store.dispatch(
      seedConfirmedSnapshot({
        trades: [],
        remittances: [],
        saleMetadata: [],
        dividends: [],
        dividendRemits: [],
        yearLocks: {},
      }),
    );

    const res = await store.dispatch(
      runBulkSyncAction({
        kind: 'trades.importBulk',
        trades: [
          {
            id: 't1',
            date: '2026-01-10',
            symbol: 'AAPL',
            type: 'BUY',
            provider: 'Dime',
            quantity: 10,
            priceUSD: 150,
            commissionUSD: 1,
            exchangeFeeUSD: 0,
            tafFeeUSD: 0,
            commissionRebateUSD: 0,
            vatUSD: 0,
          },
        ],
      }),
    );

    expect(res.ok).toBe(true);
    expect(imported).toEqual([1]);
    expect(store.getState().trade.trades).toHaveLength(1);
  });
});
