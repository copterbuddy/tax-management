import '@testing-library/jest-dom';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { fireEvent, render, screen } from '@testing-library/react';
import '../../shared/i18n';
import authReducer from '../../../../../src/store/authSlice';
import tradeReducer, { addTrade } from '../../../../../src/store/tradeSlice';
import dividendReducer from '../../../../../src/store/dividendSlice';
import filingReducer from '../../../../../src/store/filingSlice';
import syncReducer from '../../../../../src/store/syncSlice';
import { TradesPage } from './TradesPage';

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

describe('TradesPage (Task 12.1)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders trades KPIs, opens add trade modal, and displays added trades from isolated store', () => {
    const store = createTestStore();
    store.dispatch(
      addTrade({
        id: 't_buy_1',
        date: '2026-01-10',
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
      }),
    );

    render(
      <Provider store={store}>
        <TradesPage onGoToRemittances={jest.fn()} />
      </Provider>,
    );

    expect(screen.getAllByText('AAPL').length).toBeGreaterThan(0);
    const addBtn = screen.getByRole('button', { name: /\+ Add|เพิ่มรายการ/i });
    fireEvent.click(addBtn);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
