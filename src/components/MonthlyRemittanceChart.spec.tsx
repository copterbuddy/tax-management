import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import { act } from 'react';
import i18next from '../i18n/index';
import { computeTaxYearJourney } from '../engine/taxJourney';
import type { RealizedGainResult, RemittanceRecord } from '../types/trade';
import { MonthlyRemittanceChart } from './MonthlyRemittanceChart';

function makeRemit(
  id: string,
  remitDate: string,
  amountUSD: number,
  fxRateTHB = 35,
  unapplied = false,
): RemittanceRecord {
  return {
    id,
    sellTradeId: 's1',
    amountUSD,
    remitDate,
    fxRateTHB,
    ...(unapplied ? { unapplied: true } : {}),
  };
}

function makeGainWithRemits(remittances: RemittanceRecord[]): RealizedGainResult {
  return {
    sellTradeId: 's1',
    sellDate: '2026-01-10',
    symbol: 'AAPL',
    provider: 'Dime',
    sellQuantity: 10,
    sellRevenueUSD: 2000,
    buyCostBasisUSD: 1600,
    gainUSD: 400,
    gainPercent: 0.2,
    matchedLots: [],
    totalRemittedUSD: remittances.filter((r) => !r.unapplied).reduce((s, r) => s + r.amountUSD, 0),
    remainingProceedsUSD: 0,
    remittances,
    taxableGainTHB: 0,
  };
}

beforeEach(async () => {
  await act(async () => {
    await i18next.changeLanguage('en');
  });
});

describe('MonthlyRemittanceChart', () => {
  it('returns null when fewer than 2 active months exist, including 1 applied + 1 unapplied month', () => {
    const emptyJourney = computeTaxYearJourney([makeGainWithRemits([])], 2026);
    const { container: c0 } = render(
      <MonthlyRemittanceChart
        journey={emptyJourney}
        selectedMonth={null}
        onSelectMonth={jest.fn()}
      />,
    );
    expect(c0.firstChild).toBeNull();

    const singleAppliedPlusUnapplied = computeTaxYearJourney(
      [
        makeGainWithRemits([
          makeRemit('r1', '2026-03-01', 200),
          makeRemit('r2', '2026-05-01', 100, 35, true),
        ]),
      ],
      2026,
    );
    const { container: c1 } = render(
      <MonthlyRemittanceChart
        journey={singleAppliedPlusUnapplied}
        selectedMonth={null}
        onSelectMonth={jest.fn()}
      />,
    );
    expect(c1.firstChild).toBeNull();
  });

  it('renders collapsed by default when >= 2 active months exist and expands to show 12-month fixed-viewBox SVG', () => {
    const journey = computeTaxYearJourney(
      [
        makeGainWithRemits([
          makeRemit('r1', '2026-03-05', 300),
          makeRemit('r2', '2026-05-12', 200),
        ]),
      ],
      2026,
    );
    const { container } = render(
      <MonthlyRemittanceChart journey={journey} selectedMonth={null} onSelectMonth={jest.fn()} />,
    );
    const details = container.querySelector('details.monthly-remit-chart') as HTMLDetailsElement;
    expect(details).not.toBeNull();
    expect(details.hasAttribute('open')).toBe(false);

    fireEvent.click(details.querySelector('summary')!);
    const svg = details.querySelector('svg.monthly-chart-svg') as SVGSVGElement;
    expect(svg).not.toBeNull();
    expect(svg.getAttribute('viewBox')).toBeTruthy();
    expect(svg.querySelectorAll('text')).toHaveLength(0);
    expect(svg.querySelectorAll('.monthly-chart-bar-group')).toHaveLength(12);
    expect(svg.querySelector('polyline.monthly-chart-cumulative-line')).not.toBeNull();
    expect(details.querySelectorAll('.monthly-chart-whatif-line')).toHaveLength(0);
  });

  it('defaults to Assessable THB mode and switches cleanly to Total Split (Principal + Gain)', () => {
    const journey = computeTaxYearJourney(
      [
        makeGainWithRemits([
          makeRemit('r1', '2026-03-05', 300),
          makeRemit('r2', '2026-05-12', 200),
        ]),
      ],
      2026,
    );
    const { container } = render(
      <MonthlyRemittanceChart journey={journey} selectedMonth={null} onSelectMonth={jest.fn()} />,
    );
    const details = container.querySelector('details.monthly-remit-chart')!;
    fireEvent.click(details.querySelector('summary')!);

    const modeButtons = details.querySelectorAll('.monthly-chart-mode-btn');
    expect(modeButtons).toHaveLength(2);
    expect(modeButtons[0]).toHaveAttribute('aria-pressed', 'true');
    expect(modeButtons[1]).toHaveAttribute('aria-pressed', 'false');
    expect(details.querySelectorAll('.monthly-chart-bar-principal')).toHaveLength(0);

    fireEvent.click(modeButtons[1]);
    expect(modeButtons[0]).toHaveAttribute('aria-pressed', 'false');
    expect(modeButtons[1]).toHaveAttribute('aria-pressed', 'true');
    expect(details.querySelectorAll('.monthly-chart-bar-principal').length).toBeGreaterThan(0);
  });

  it('shows unapplied exclusion notice only when unappliedCount > 0', () => {
    const cleanJourney = computeTaxYearJourney(
      [
        makeGainWithRemits([
          makeRemit('r1', '2026-03-05', 300),
          makeRemit('r2', '2026-05-12', 200),
        ]),
      ],
      2026,
    );
    const { container: cleanContainer } = render(
      <MonthlyRemittanceChart
        journey={cleanJourney}
        selectedMonth={null}
        onSelectMonth={jest.fn()}
      />,
    );
    fireEvent.click(cleanContainer.querySelector('details.monthly-remit-chart summary')!);
    expect(cleanContainer.querySelector('.monthly-chart-unapplied-note')).toBeNull();

    const withUnapplied = computeTaxYearJourney(
      [
        makeGainWithRemits([
          makeRemit('r1', '2026-03-05', 300),
          makeRemit('r2', '2026-05-12', 200),
          makeRemit('r3', '2026-06-01', 150, 35, true),
        ]),
      ],
      2026,
    );
    const { container: noisyContainer } = render(
      <MonthlyRemittanceChart
        journey={withUnapplied}
        selectedMonth={null}
        onSelectMonth={jest.fn()}
      />,
    );
    fireEvent.click(noisyContainer.querySelector('details.monthly-remit-chart summary')!);
    expect(noisyContainer.querySelector('.monthly-chart-unapplied-note')).not.toBeNull();
  });

  it('toggles month selection and displays inline inspector for the active month', () => {
    const journey = computeTaxYearJourney(
      [
        makeGainWithRemits([
          makeRemit('r1', '2026-03-05', 300, 35),
          makeRemit('r2', '2026-05-12', 200, 35),
        ]),
      ],
      2026,
    );
    const onSelectMonth = jest.fn();
    const { container, rerender } = render(
      <MonthlyRemittanceChart
        journey={journey}
        selectedMonth={null}
        onSelectMonth={onSelectMonth}
      />,
    );
    fireEvent.click(container.querySelector('details.monthly-remit-chart summary')!);

    const marchBtn = container.querySelector(
      '.monthly-chart-month-btn[data-month="3"]',
    ) as HTMLButtonElement;
    const febBtn = container.querySelector(
      '.monthly-chart-month-btn[data-month="2"]',
    ) as HTMLButtonElement;
    expect(marchBtn).not.toBeDisabled();
    expect(febBtn).toBeDisabled();

    fireEvent.click(marchBtn);
    expect(onSelectMonth).toHaveBeenCalledWith(3);

    rerender(
      <MonthlyRemittanceChart journey={journey} selectedMonth={3} onSelectMonth={onSelectMonth} />,
    );
    const inspector = container.querySelector('.monthly-chart-inspector') as HTMLElement;
    expect(inspector).not.toBeNull();
    // March: 300 * 0.2 * 35 = 2,100.00 THB
    expect(inspector.textContent).toContain('฿2,100.00');

    fireEvent.click(
      container.querySelector('.monthly-chart-month-btn[data-month="3"]') as HTMLButtonElement,
    );
    expect(onSelectMonth).toHaveBeenLastCalledWith(null);
  });
});
