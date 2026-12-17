import '@testing-library/jest-dom';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { fireEvent, render, screen } from '@testing-library/react';
import '../shared/i18n';
import authReducer from '../../../../src/store/authSlice';
import tradeReducer from '../../../../src/store/tradeSlice';
import dividendReducer from '../../../../src/store/dividendSlice';
import filingReducer from '../../../../src/store/filingSlice';
import syncReducer from '../../../../src/store/syncSlice';
import { ThemeProvider } from '../../../../src/context/ThemeContext';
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
