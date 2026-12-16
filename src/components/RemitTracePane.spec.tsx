import '@testing-library/jest-dom';
import { render } from '@testing-library/react';
import { act } from 'react';
import i18next from '../i18n/index';
import { RemitTracePane } from './RemitTracePane';
import type { RemittanceTaxBreakdown } from '../engine/taxJourney';

describe('RemitTracePane formatting (Task 8.1)', () => {
  beforeEach(async () => {
    await act(async () => {
      await i18next.changeLanguage('en');
    });
  });

  it('formats negative saleGainUSD as -$150.00 (never $-150.00) and renders 4-decimal FX 32.0355', () => {
    const breakdown: RemittanceTaxBreakdown = {
      remittanceId: 'r_trace',
      sellTradeId: 's1',
      symbol: 'ALLW',
      provider: 'Dime',
      sellDate: '2026-02-13',
      remitDate: '2026-03-09',
      amountUSD: 100,
      fxRateTHB: 32.0355,
      amountTHB: 3203.55,
      taxFreePrincipalUSD: 100,
      taxableGainUSD: 0,
      taxFreePrincipalTHB: 3203.55,
      assessableIncomeTHB: 0,
      taxableShareRatio: 0,
      gainPercent: -0.6,
      isCrossYearSale: false,
      remainingProceedsUSD: 0,
      excludedLossUSD: 50,
      outcome: 'loss',
      matchedLots: [],
      sellRevenueUSD: 100,
      buyCostBasisUSD: 250,
      saleGainUSD: -150,
      reinvestedUSD: 0,
      trancheIndex: 1,
      trancheCount: 1,
      unapplied: false,
    };

    const { container } = render(<RemitTracePane breakdown={breakdown} />);
    expect(container.textContent).toContain('-$150.00');
    expect(container.textContent).not.toContain('$-150.00');
    expect(container.textContent).toContain('32.0355');
    expect(container.textContent).not.toContain('32.04');
  });
});
