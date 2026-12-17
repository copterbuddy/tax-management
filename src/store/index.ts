import { configureStore } from '@reduxjs/toolkit';
import authReducer from './authSlice';
import tradeReducer from './tradeSlice';
import dividendReducer from './dividendSlice';
import filingReducer from './filingSlice';
import syncReducer from './syncSlice';

import { persistenceMiddleware } from '../../apps/web/src/shared/store/persistenceMiddleware';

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
