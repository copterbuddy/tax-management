import '@testing-library/jest-dom';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { render, screen } from '@testing-library/react';
import '../../shared/i18n';
import { authReducer } from '@/features/auth';
import { tradeReducer } from '@/features/trades';
import { dividendReducer } from '@/features/dividends';
import { filingReducer } from '@/features/filing';
import { syncReducer } from '@/features/sync';
import { RemittancesPage } from './RemittancesPage';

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

describe('RemittancesPage (Task 12.1)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders remittance empty state in isolated store without singleton leakage', () => {
    const store = createTestStore();
    render(
      <Provider store={store}>
        <RemittancesPage />
      </Provider>,
    );

    expect(screen.getByText(/Remittance|โอนเงิน/i)).toBeInTheDocument();
  });
});
