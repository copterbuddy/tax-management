import '@testing-library/jest-dom';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { fireEvent, render, screen } from '@testing-library/react';
import '../../shared/i18n';
import authReducer from '../../../../../src/store/authSlice';
import tradeReducer from '../../../../../src/store/tradeSlice';
import dividendReducer, { addDividend } from '../../../../../src/store/dividendSlice';
import filingReducer from '../../../../../src/store/filingSlice';
import syncReducer from '../../../../../src/store/syncSlice';
import { DividendsPage } from './DividendsPage';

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

describe('DividendsPage (Task 12.1)', () => {
  beforeEach(async () => {
    localStorage.clear();
    const { default: i18n } = await import('../../shared/i18n');
    await i18n.changeLanguage('en');
  });

  it('renders dividend records from isolated store and opens add dividend modal', () => {
    const store = createTestStore();
    store.dispatch(
      addDividend({
        id: 'div_1',
        date: '2026-03-15',
        symbol: 'MSFT',
        country: 'US',
        grossAmountUSD: 200,
        whtRate: 15,
        whtAmountUSD: 30,
        netAmountUSD: 170,
        dividendFxRate: 35,
        grossAmountTHB: 7000,
        whtAmountTHB: 1050,
        netAmountTHB: 5950,
        totalRemittedUSD: 0,
        remainingToRemitUSD: 170,
        remittances: [],
      }),
    );

    const { container } = render(
      <Provider store={store}>
        <DividendsPage />
      </Provider>,
    );

    expect(screen.getAllByText('MSFT').length).toBeGreaterThan(0);
    fireEvent.click(container.querySelector('.btn-primary') as HTMLElement);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
