import '@testing-library/jest-dom';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { fireEvent, render, screen } from '@testing-library/react';
import '../../shared/i18n';
import authReducer from '../../../../../src/store/authSlice';
import tradeReducer from '../../../../../src/store/tradeSlice';
import dividendReducer from '../../../../../src/store/dividendSlice';
import filingReducer from '../../../../../src/store/filingSlice';
import syncReducer from '../../../../../src/store/syncSlice';
import { FilingTrigger } from './FilingTrigger';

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

describe('FilingTrigger (Task 12.1)', () => {
  beforeEach(async () => {
    localStorage.clear();
    const { default: i18n } = await import('../../shared/i18n');
    await i18n.changeLanguage('en');
  });

  it('opens FilingSummarySheet modal for the selected tax year', () => {
    const store = createTestStore();
    render(
      <Provider store={store}>
        <FilingTrigger taxYear={2026} />
      </Provider>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Filing|ยื่นภาษี/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
