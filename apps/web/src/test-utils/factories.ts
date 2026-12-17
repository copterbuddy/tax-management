import { configureStore } from '@reduxjs/toolkit';
import authReducer from '../../../../src/store/authSlice';
import tradeReducer from '../../../../src/store/tradeSlice';
import dividendReducer from '../../../../src/store/dividendSlice';
import filingReducer from '../../../../src/store/filingSlice';
import syncReducer from '../../../../src/store/syncSlice';
import type {
  DividendRecord,
  DividendRemittance,
  RemittanceRecord,
  TradeTransaction,
} from '../../../../src/types/trade';
import { createPersistenceMiddleware } from '../shared/store/persistenceMiddleware';

let idCounter = 0;

export function resetTestIdCounter(): void {
  idCounter = 0;
}

export function nextTestId(prefix = 'id'): string {
  idCounter += 1;
  return `${prefix}_${idCounter}`;
}

export function makeTrade(overrides: Partial<TradeTransaction> = {}): TradeTransaction {
  return {
    id: nextTestId('trd'),
    date: '2026-01-15',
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
    ...overrides,
  };
}

export function makeRemittance(overrides: Partial<RemittanceRecord> = {}): RemittanceRecord {
  return {
    id: nextTestId('rem'),
    sellTradeId: 'trd_1',
    remitDate: '2026-03-01',
    amountUSD: 100,
    fxRateTHB: 34,
    ...overrides,
  };
}

export function makeDividend(overrides: Partial<DividendRecord> = {}): DividendRecord {
  return {
    id: nextTestId('div'),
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
    ...overrides,
  };
}

export function makeDividendRemittance(
  overrides: Partial<DividendRemittance> = {},
): DividendRemittance {
  return {
    id: nextTestId('dr'),
    dividendId: 'div_1',
    remitDate: '2026-03-01',
    amountUSD: 100,
    remitFxRate: 34,
    remitTHB: 3400,
    reportableIncomeTHB: 3400,
    whtCreditTHB: 600,
    ...overrides,
  };
}

export function createIsolatedAppStore() {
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
