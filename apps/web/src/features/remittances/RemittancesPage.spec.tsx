import '@testing-library/jest-dom';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { render, screen } from '@testing-library/react';
import '../../shared/i18n';
import authReducer from '../../../../../src/store/authSlice';
import tradeReducer from '../../../../../src/store/tradeSlice';
import dividendReducer from '../../../../../src/store/dividendSlice';
import filingReducer from '../../../../../src/store/filingSlice';
import syncReducer from '../../../../../src/store/syncSlice';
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
