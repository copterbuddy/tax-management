import '@testing-library/jest-dom';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { render, screen } from '@testing-library/react';
import '@/shared/i18n';
import { authReducer } from '@/features/auth';
import { tradeReducer } from '@/features/trades';
import { dividendReducer } from '@/features/dividends';
import { filingReducer } from '@/features/filing';
import { syncReducer } from '@/features/sync';
import { ThemeProvider } from '@/shared/context/ThemeContext';
import App from './App';

function createTestStore() {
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

describe('App', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders the application shell inside AuthGate and ThemeProvider', () => {
    const store = createTestStore();
    render(
      <Provider store={store}>
        <ThemeProvider>
          <App />
        </ThemeProvider>
      </Provider>,
    );
    expect(screen.getByRole('tablist')).toBeInTheDocument();
  });
});
