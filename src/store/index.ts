import { configureStore } from '@reduxjs/toolkit';
import authReducer from './authSlice';
import tradeReducer from './tradeSlice';
import dividendReducer from './dividendSlice';
import filingReducer from './filingSlice';

export const store = configureStore({
  reducer: {
    auth: authReducer,
    trade: tradeReducer,
    dividend: dividendReducer,
    filing: filingReducer,
  },
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
