import '@testing-library/jest-dom';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { fireEvent, render, screen } from '@testing-library/react';
import '../shared/i18n';
import { authReducer } from '@/features/auth';
import { tradeReducer } from '@/features/trades';
import { dividendReducer } from '@/features/dividends';
import { filingReducer } from '@/features/filing';
import { syncReducer } from '@/features/sync';
import { ThemeProvider } from '@/shared/context/ThemeContext';
import { AppShell } from './AppShell';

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

describe('AppShell (Task 12.1)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders header navigation, switches tabs cleanly, and uses fresh store per test', () => {
    const store = createTestStore();
    render(
      <Provider store={store}>
        <ThemeProvider>
          <AppShell />
        </ThemeProvider>
      </Provider>,
    );

    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(3);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');

    fireEvent.click(tabs[1]);
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');

    fireEvent.click(tabs[2]);
    expect(tabs[2]).toHaveAttribute('aria-selected', 'true');
  });
});
