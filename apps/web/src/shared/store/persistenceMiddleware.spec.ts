import { configureStore, createSlice } from '@reduxjs/toolkit';
import { STORAGE_KEY_REGISTRY } from '../lib/storage';
import { createPersistenceMiddleware } from './persistenceMiddleware';

const tradeSlice = createSlice({
  name: 'trade',
  initialState: { trades: [] as Array<{ id: string }>, gains: [] as Array<{ id: string }> },
  reducers: {
    addTrade: (state, action: { payload: { id: string } }) => {
      state.trades.push(action.payload);
      state.gains.push({ id: `g-${action.payload.id}` });
    },
    hydrateTrades: (state, action: { payload: Array<{ id: string }> }) => {
      state.trades = action.payload;
    },
    resetTradeState: (state) => {
      state.trades = [];
      state.gains = [];
    },
  },
});

const dividendSlice = createSlice({
  name: 'dividend',
  initialState: { records: [] as Array<{ id: string }> },
  reducers: {
    addDividend: (state, action: { payload: { id: string } }) => {
      state.records.push(action.payload);
    },
    hydrateDividends: (state, action: { payload: Array<{ id: string }> }) => {
      state.records = action.payload;
    },
    resetDividendState: (state) => {
      state.records = [];
    },
  },
});

const filingSlice = createSlice({
  name: 'filing',
  initialState: { locks: {} as Record<string, boolean> },
  reducers: {
    setYearLock: (state, action: { payload: { year: string; locked: boolean } }) => {
      state.locks[action.payload.year] = action.payload.locked;
    },
    hydrateLocks: (state, action: { payload: Record<string, boolean> }) => {
      state.locks = action.payload;
    },
    resetFilingState: (state) => {
      state.locks = {};
    },
  },
});

function createTestStore(isGasRuntime = () => false) {
  return configureStore({
    reducer: {
      trade: tradeSlice.reducer,
      dividend: dividendSlice.reducer,
      filing: filingSlice.reducer,
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware().concat(createPersistenceMiddleware({ isGasRuntime })),
  });
}

describe('persistenceMiddleware', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('persists trade, dividend, and filing mutations to localStorage outside GAS runtime', () => {
    const store = createTestStore(() => false);

    store.dispatch(tradeSlice.actions.addTrade({ id: 't1' }));
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY_REGISTRY.TRADES) ?? '[]')).toEqual([
      { id: 't1' },
    ]);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY_REGISTRY.GAINS) ?? '[]')).toEqual([
      { id: 'g-t1' },
    ]);

    store.dispatch(dividendSlice.actions.addDividend({ id: 'd1' }));
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY_REGISTRY.DIVIDENDS) ?? '[]')).toEqual([
      { id: 'd1' },
    ]);

    store.dispatch(filingSlice.actions.setYearLock({ year: '2025', locked: true }));
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY_REGISTRY.YEAR_LOCKS) ?? '{}')).toEqual({
      '2025': true,
    });
  });

  it('skips hydrate* and reset* actions', () => {
    const setItemSpy = jest.spyOn(Storage.prototype, 'setItem');
    const store = createTestStore(() => false);

    store.dispatch(tradeSlice.actions.hydrateTrades([{ id: 't2' }]));
    store.dispatch(tradeSlice.actions.resetTradeState());
    store.dispatch(dividendSlice.actions.hydrateDividends([{ id: 'd2' }]));
    store.dispatch(dividendSlice.actions.resetDividendState());
    store.dispatch(filingSlice.actions.hydrateLocks({ '2024': true }));
    store.dispatch(filingSlice.actions.resetFilingState());

    expect(setItemSpy).not.toHaveBeenCalled();
    setItemSpy.mockRestore();
  });

  it('does not write to localStorage when running inside GAS runtime', () => {
    const setItemSpy = jest.spyOn(Storage.prototype, 'setItem');
    const store = createTestStore(() => true);

    store.dispatch(tradeSlice.actions.addTrade({ id: 't3' }));
    store.dispatch(dividendSlice.actions.addDividend({ id: 'd3' }));
    store.dispatch(filingSlice.actions.setYearLock({ year: '2025', locked: true }));

    expect(setItemSpy).not.toHaveBeenCalled();
    setItemSpy.mockRestore();
  });
});
