import '@testing-library/jest-dom';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { fireEvent, render, screen } from '@testing-library/react';
import '../../shared/i18n';
import { authReducer } from '@/features/auth';
import { tradeReducer } from '@/features/trades';
import { dividendReducer } from '@/features/dividends';
import { filingReducer } from '@/features/filing';
import { syncReducer } from '@/features/sync';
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
