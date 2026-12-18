import { configureStore } from '@reduxjs/toolkit';
import { authReducer } from '@/features/auth';
import { dividendReducer } from '@/features/dividends';
import { filingReducer } from '@/features/filing';
import { syncReducer } from '@/features/sync';
import { tradeReducer } from '@/features/trades';
import '@/features/sync/syncEngine';
import { persistenceMiddleware } from '@/shared/store/persistenceMiddleware';

export const store = configureStore({
  reducer: {
    auth: authReducer,
    trade: tradeReducer,
    dividend: dividendReducer,
    filing: filingReducer,
    sync: syncReducer,
  },
  middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(persistenceMiddleware),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
