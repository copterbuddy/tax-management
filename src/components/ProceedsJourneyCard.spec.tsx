import '@testing-library/jest-dom';
import { fireEvent, render, within } from '@testing-library/react';
import { act } from 'react';
import i18next from '../i18n/index';
import type { TaxYearJourneySummary } from '../engine/taxJourney';
import { ProceedsJourneyCard } from './ProceedsJourneyCard';

function makeJourney(overrides: Partial<TaxYearJourneySummary> = {}): TaxYearJourneySummary {
  return {
    taxYear: 2026,
    saleYearRevenueUSD: 2000,
    saleYearProfitableRevenueUSD: 1500,
    saleYearLossRevenueUSD: 500,
    fromPriorYearSalesUSD: 300,
    poolTotalUSD: 2300,
    yearRemittedUSD: 1000,
    yearRemittedFromSameYearUSD: 700,
    yearRemittedFromPriorYearsUSD: 300,
    cohortRemittedOtherYearsUSD: 0,
    cohortReinvestedUSD: 200,
    cohortRemainingOffshoreUSD: 1100,
    fateTotalUSD: 2300,
    hasUnclampedOverflow: false,
    totalRemittedTHB: 35000,
    taxFreePrincipalTHB: 33600,
    assessableGainTHB: 1400,
    assessableGainUSD: 40,
    excludedLossesUSD: 0,
    cohortRemainingGainSalesUSD: 900,
    cohortRemainingLossSalesUSD: 200,
    cohortRemainingPotentialGainUSD: 400,
    unappliedCount: 0,
    unappliedAmountUSD: 0,
    months: [],
    activeMonthCount: 0,
    showMonthlyChart: false,
    ...overrides,
  };
}

beforeEach(async () => {
  await act(async () => {
    await i18next.changeLanguage('en');
  });
});

describe('ProceedsJourneyCard', () => {
  it('starts collapsed by default with miniature fate bar and headline figures in <summary>', () => {
    const { container } = render(<ProceedsJourneyCard journey={makeJourney()} />);
    const details = container.querySelector('details.proceeds-journey') as HTMLDetailsElement;
    expect(details).not.toBeNull();
    expect(details.hasAttribute('open')).toBe(false);

    const summary = details.querySelector('summary.proceeds-journey-summary') as HTMLElement;
    expect(summary).not.toBeNull();
    expect(summary.querySelector('.journey-mini-bar')).not.toBeNull();
    expect(summary.textContent).toContain('2026');
    expect(summary.textContent).toContain('฿1,400.00');
    expect(summary.textContent).toContain('$1,100.00');
  });

  it('reveals 3 stages (Pool USD, Fate USD, Tax Result) when expanded and omits other-years lane when zero', () => {
    const { container } = render(
      <ProceedsJourneyCard
        journey={makeJourney({ cohortRemittedOtherYearsUSD: 0, excludedLossesUSD: 25 })}
      />,
    );
    const details = container.querySelector('details.proceeds-journey') as HTMLDetailsElement;
    fireEvent.click(details.querySelector('summary')!);

    const stages = details.querySelectorAll('.journey-stage');
    expect(stages).toHaveLength(3);

    // Stage 1 — Pool (USD)
    expect(stages[0].textContent).toContain('$2,300.00');
    expect(stages[0].textContent).toContain('$1,500.00');
    expect(stages[0].textContent).toContain('$500.00');
    expect(stages[0].textContent).toContain('$300.00');

    // Stage 2 — Fate (USD), conditional other-years omitted when 0
    expect(stages[1].textContent).toContain('$1,000.00');
    expect(stages[1].querySelector('.journey-lane-other-years')).toBeNull();
    expect(stages[1].textContent).toContain('$200.00');
    expect(stages[1].textContent).toContain('$1,100.00');

    // Stage 3 — Tax Result & PND 90 caveat, USD-only potential gain without guessed THB
    expect(stages[2].textContent).toContain('฿33,600.00');
    expect(stages[2].textContent).toContain('฿1,400.00');
    expect(stages[2].textContent).toContain('$25.00');
    expect(stages[2].textContent).toContain('$400.00');
    expect(stages[2].querySelector('.journey-sim-result')).toBeNull();
    const caveat = stages[2].querySelector('.journey-caveat') as HTMLElement;
    expect(caveat.textContent).toContain('PND 90');
    expect(caveat.textContent).toMatch(/not tax payable/i);
  });

  it('renders the conditional Remitted in other years lane when cohortRemittedOtherYearsUSD > MONEY_TOLERANCE_USD', () => {
    const { container } = render(
      <ProceedsJourneyCard journey={makeJourney({ cohortRemittedOtherYearsUSD: 500 })} />,
    );
    const details = container.querySelector('details.proceeds-journey') as HTMLDetailsElement;
    fireEvent.click(details.querySelector('summary')!);
    const lane = details.querySelector('.journey-lane-other-years') as HTMLElement;
    expect(lane).not.toBeNull();
    expect(lane.textContent).toContain('$500.00');
  });

  it('computes a badged FX simulation for 20..50 without altering official totals, and ignores out-of-range inputs', () => {
    const { container } = render(
      <ProceedsJourneyCard journey={makeJourney({ cohortRemainingPotentialGainUSD: 400 })} />,
    );
    const details = container.querySelector('details.proceeds-journey') as HTMLDetailsElement;
    fireEvent.click(details.querySelector('summary')!);

    const fxInput = details.querySelector('.journey-fx-input') as HTMLInputElement;
    expect(fxInput).not.toBeNull();
    expect(fxInput.value).toBe('');
    expect(fxInput).toHaveAttribute('inputMode', 'decimal');

    fireEvent.change(fxInput, { target: { value: '34' } });
    const simResult = details.querySelector('.journey-sim-result') as HTMLElement;
    expect(simResult).not.toBeNull();
    expect(within(simResult).getByText(/฿13,600\.00/)).toBeInTheDocument();
    expect(simResult.querySelector('.journey-sim-badge')).not.toBeNull();
    // Official assessable total stays unchanged
    expect(details.querySelector('summary')!.textContent).toContain('฿1,400.00');

    // Out-of-range values produce no simulation result
    fireEvent.change(fxInput, { target: { value: '15' } });
    expect(details.querySelector('.journey-sim-result')).toBeNull();
    fireEvent.change(fxInput, { target: { value: '55' } });
    expect(details.querySelector('.journey-sim-result')).toBeNull();
  });

  it('handles zero-remittance and Thai localization cleanly', async () => {
    await act(async () => {
      await i18next.changeLanguage('th');
    });
    const zeroJourney = makeJourney({
      yearRemittedUSD: 0,
      yearRemittedFromSameYearUSD: 0,
      yearRemittedFromPriorYearsUSD: 0,
      totalRemittedTHB: 0,
      taxFreePrincipalTHB: 0,
      assessableGainTHB: 0,
      assessableGainUSD: 0,
      cohortRemainingPotentialGainUSD: 0,
    });
    const { container } = render(<ProceedsJourneyCard journey={zeroJourney} />);
    const details = container.querySelector('details.proceeds-journey') as HTMLDetailsElement;
    fireEvent.click(details.querySelector('summary')!);
    expect(details.textContent).not.toContain('NaN');
    expect(details.querySelector('.journey-caveat')!.textContent).toContain('ภ.ง.ด.90');
  });
});
