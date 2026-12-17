import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import { act } from 'react';
import i18next from '../i18n/index';
import { TradesTab } from './TradesTab';
import type { OutstandingProceedsRow, TaxSummary, TradeTransaction } from '../types/trade';

// ─── Fixtures ───────────────────────────────────────────────────────────────

const outstandingRow: OutstandingProceedsRow = {
  sellTradeId: 'sell_allw',
  sellDate: '2026-02-13',
  symbol: 'ALLW',
  provider: 'Dime',
  sellRevenueUSD: 204.75,
  totalRemittedUSD: 58.32,
  reinvestedUSD: 0,
  availableBalanceUSD: 146.43,
};

const summary: TaxSummary = {
  taxYear: 2026,
  totalRevenueUSD: 4897,
  totalCostBasisUSD: 3803,
  netGainUSD: 1094,
  totalRemittedUSD: 1500,
  taxableGainUSD: 418.34,
  taxableGainTHB: 14432.7,
  excludedLossesUSD: 0,
  totalTransactions: 4,
  totalBuyCount: 2,
  totalSellCount: 2,
  totalRemittanceCount: 1,
  remittedSellCount: 1,
  totalReinvestedUSD: 0,
  unremittedUSD: 146.43,
  outstandingRows: [outstandingRow],
  providerBreakdown: [
    {
      provider: 'Dime',
      taxableGainTHB: 14432.7,
      totalRemittedUSD: 1500,
      taxableGainUSD: 696.78,
      gainInRemittancesUSD: 696.78,
      sellCount: 1,
    },
  ],
};

const trades: TradeTransaction[] = [];

function renderTab(overrides: Partial<Parameters<typeof TradesTab>[0]> = {}) {
  return render(
    <TradesTab
      trades={trades}
      gains={[]}
      summary={summary}
      selectedYear={2026}
      onEdit={() => {}}
      onDelete={() => {}}
      onAddNew={() => {}}
      onRemitGain={() => {}}
      onMarkReinvested={() => {}}
      ledgerError={null}
      onDismissLedgerError={() => {}}
      {...overrides}
    />,
  );
}

beforeEach(async () => {
  await act(async () => {
    await i18next.changeLanguage('th');
  });
});

// ─── Capital-gain summary belongs to this tab ───────────────────────────────

describe('TradesTab capital-gain summary', () => {
  it('renders the four capital-gain KPI cards', () => {
    const { container } = renderTab();
    const grid = container.querySelector('.kpi-grid:not(.kpi-provider-row)')!;
    expect(grid.querySelectorAll('.kpi-card')).toHaveLength(4);
  });

  it('omits the provider breakdown when 1 or fewer brokers have remittances', () => {
    const { container } = renderTab();
    expect(container.querySelector('.provider-breakdown')).toBeNull();
    expect(container.querySelector('.kpi-provider-row')).toBeNull();
  });

  it('renders a collapsed <details class="provider-breakdown"> when > 1 brokers have remittances', () => {
    const multiSummary = {
      ...summary,
      providerBreakdown: [
        ...summary.providerBreakdown,
        {
          provider: 'Liberator' as const,
          taxableGainTHB: 5000,
          totalRemittedUSD: 600,
          taxableGainUSD: 250,
          gainInRemittancesUSD: 250,
          sellCount: 1,
        },
      ],
    };
    const { container } = renderTab({ summary: multiSummary });
    const details = container.querySelector('details.provider-breakdown')!;
    expect(details).not.toBeNull();
    expect(details.hasAttribute('open')).toBe(false);
    expect(details.querySelector('summary .chevron-icon')).not.toBeNull();
    expect(details.textContent).toContain('Dime');
    expect(details.textContent).toContain('Liberator');
  });

  it('renders no provider breakdown when the summary has no breakdown', () => {
    const { container } = renderTab({ summary: undefined });
    expect(container.querySelector('.provider-breakdown')).toBeNull();
    expect(container.querySelector('.kpi-provider-row')).toBeNull();
    expect(container.querySelectorAll('.kpi-grid .kpi-card')).toHaveLength(4);
  });
});

// ─── Not-yet-returned card ──────────────────────────────────────────────────

describe('TradesTab not-yet-returned card', () => {
  function notReturnedCard(container: HTMLElement): Element {
    return container.querySelectorAll('.kpi-grid:not(.kpi-provider-row) .kpi-card')[3];
  }

  it('renders the summary figure verbatim without recomputing it', () => {
    const { container } = renderTab({ summary: { ...summary, unremittedUSD: 123.45 } });
    expect(notReturnedCard(container).textContent).toContain('$123.45');
  });

  it('shows $0.00 when nothing is outstanding', () => {
    const { container } = renderTab({ summary: { ...summary, unremittedUSD: 0 } });
    expect(notReturnedCard(container).textContent).toContain('$0.00');
  });

  it('describes proceeds not yet returned rather than cash sitting in an account', () => {
    const { container } = renderTab();
    const text = notReturnedCard(container).textContent ?? '';
    expect(text).toContain('ยังไม่กลับไทย');
    expect(text).not.toMatch(/บัญชี|คงเหลือใน|account/i);
  });
});

// ─── Outstanding proceeds list ──────────────────────────────────────────────

describe('TradesTab outstanding proceeds list', () => {
  it('starts collapsed with a chevron, count badge, and year in summary, and expands on click', () => {
    const { container } = renderTab();
    const section = container.querySelector('details.outstanding-proceeds') as HTMLDetailsElement;
    expect(section).not.toBeNull();
    expect(section.hasAttribute('open')).toBe(false);
    expect(section.querySelector('.outstanding-summary .chevron-icon')).not.toBeNull();
    expect(section.querySelector('h3')!.textContent).toContain('2026');
    expect(section.querySelector('.outstanding-count-badge')!.textContent).toContain('1 · $146.43');
    expect(section.textContent).toContain('ALLW');
    expect(section.textContent).toContain('146.43');

    fireEvent.click(section.querySelector('.outstanding-summary')!);
    expect(section.textContent).toContain('ALLW');
  });

  it('hides the list when nothing is outstanding', () => {
    const { container } = renderTab({
      summary: { ...summary, unremittedUSD: 0, outstandingRows: [] },
    });
    expect(container.querySelector('.outstanding-proceeds')).toBeNull();
  });

  it('emits the sell trade id when remitting a row', async () => {
    const onRemitGain = jest.fn();
    const { container } = renderTab({ onRemitGain });
    const buttons = container.querySelectorAll('.outstanding-actions .btn');
    fireEvent.click(buttons[0] as HTMLElement);
    expect(onRemitGain).toHaveBeenCalledWith('sell_allw');
  });

  it('emits the whole row when marking a row reinvested', async () => {
    const onMarkReinvested = jest.fn();
    const { container } = renderTab({ onMarkReinvested });
    const buttons = container.querySelectorAll('.outstanding-actions .btn');
    fireEvent.click(buttons[1] as HTMLElement);
    expect(onMarkReinvested).toHaveBeenCalledWith(outstandingRow);
  });
});

// ─── Remitted card ──────────────────────────────────────────────────────────

describe('TradesTab remitted card', () => {
  it('counts the remitted sales rather than the year sales', () => {
    const { container } = renderTab({
      summary: { ...summary, remittedSellCount: 3, totalSellCount: 9 },
    });
    const card = container.querySelectorAll('.kpi-grid:not(.kpi-provider-row) .kpi-card')[1];
    expect(card.textContent).toContain('3');
    expect(card.textContent).not.toMatch(/\b9\b/);
  });
});

// ─── Tax-year delegation & freshness cleanup ──────────────────────────────────

describe('TradesTab global tax year delegation', () => {
  it('renders no per-tab year selector, year-filter bar, or data-freshness text', () => {
    const { container } = renderTab();
    expect(container.querySelector('#year-select')).toBeNull();
    expect(container.querySelector('.year-filter')).toBeNull();
    expect(container.querySelector('.data-freshness')).toBeNull();
  });
});

// ─── Refused ledger write ───────────────────────────────────────────────────

describe('TradesTab ledger error banner', () => {
  const refusal = { code: 'reinvestedExceedsBalance' } as const;

  it('renders the refusal message in Thai with a dismiss control', () => {
    const onDismissLedgerError = jest.fn();
    const { container } = renderTab({ ledgerError: refusal, onDismissLedgerError });
    const banner = container.querySelector('.ledger-error')!;
    expect(banner).not.toBeNull();
    expect(banner.textContent).toContain(i18next.t('common:ledgerErrorReinvestedExceedsBalance'));

    fireEvent.click(banner.querySelector('button')!);
    expect(onDismissLedgerError).toHaveBeenCalledTimes(1);
  });

  it('renders the refusal message in English after the language switch', async () => {
    await act(async () => {
      await i18next.changeLanguage('en');
    });
    const { container } = renderTab({ ledgerError: refusal });
    expect(container.querySelector('.ledger-error')!.textContent).toContain(
      i18next.t('common:ledgerErrorReinvestedExceedsBalance'),
    );
  });

  it('leaves every figure untouched while the banner is shown', () => {
    const { container } = renderTab({ ledgerError: refusal });
    expect(container.querySelectorAll('.kpi-grid:not(.kpi-provider-row) .kpi-card')).toHaveLength(
      4,
    );
    expect(
      container.querySelectorAll('.kpi-grid:not(.kpi-provider-row) .kpi-card')[3].textContent,
    ).toContain('146.43');
    expect(container.querySelector('.outstanding-proceeds')!.textContent).toContain('146.43');
  });

  it('shows the banner even when no row is outstanding', () => {
    const { container } = renderTab({
      ledgerError: refusal,
      summary: { ...summary, unremittedUSD: 0, outstandingRows: [] },
    });
    expect(container.querySelector('.outstanding-proceeds')).toBeNull();
    expect(container.querySelector('.ledger-error')).not.toBeNull();
  });

  it('renders no banner without a refusal', () => {
    const { container } = renderTab();
    expect(container.querySelector('.ledger-error')).toBeNull();
  });
});

// ─── The card names assessable income, not tax ─────────────────────────────

describe('TradesTab — assessable-income wording', () => {
  it('titles the first card as income and never as tax', () => {
    const { container } = renderTab();
    const card = container.querySelectorAll(
      '.kpi-grid:not(.kpi-provider-row) .kpi-card',
    )[0] as HTMLElement;
    const title = card.querySelector('.kpi-title')?.textContent ?? '';

    expect(title).toContain('เงินได้ที่ต้องยื่น');
    expect(title).not.toContain('ภาษี');
  });

  it('explains the exemption and the method in the tooltip', () => {
    const { container } = renderTab();
    const card = container.querySelectorAll(
      '.kpi-grid:not(.kpi-provider-row) .kpi-card',
    )[0] as HTMLElement;
    fireEvent.click(card.querySelector('.tooltip-trigger') as HTMLElement);
    const tip = card.querySelector('.tooltip-content')?.textContent ?? '';

    expect(tip).toContain('150,000');
    expect(tip).toContain('FIFO');
    expect(tip).toContain('ไม่ใช่ภาษีที่ต้องจ่าย');
  });
});

// ─── Proceeds Journey Card (Concept B) ──────────────────────────────────────

describe('TradesTab — ProceedsJourneyCard placement & engine delegation', () => {
  it('renders details.proceeds-journey collapsed by default between .kpi-grid and .outstanding-proceeds', () => {
    const { container } = renderTab();
    const kpiGrid = container.querySelector('.kpi-grid:not(.kpi-provider-row)') as Element;
    const journeyDetails = container.querySelector(
      'details.proceeds-journey',
    ) as HTMLDetailsElement;
    const outstanding = container.querySelector('details.outstanding-proceeds') as Element;

    expect(journeyDetails).not.toBeNull();
    expect(journeyDetails.hasAttribute('open')).toBe(false);
    expect(
      Boolean(kpiGrid.compareDocumentPosition(journeyDetails) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(
      Boolean(
        journeyDetails.compareDocumentPosition(outstanding) & Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
  });

  it('uses an explicit journey prop verbatim when provided', () => {
    const explicitJourney = {
      taxYear: 2026,
      saleYearRevenueUSD: 9999,
      saleYearProfitableRevenueUSD: 9999,
      saleYearLossRevenueUSD: 0,
      fromPriorYearSalesUSD: 0,
      poolTotalUSD: 9999,
      yearRemittedUSD: 1234,
      yearRemittedFromSameYearUSD: 1234,
      yearRemittedFromPriorYearsUSD: 0,
      cohortRemittedOtherYearsUSD: 0,
      cohortReinvestedUSD: 0,
      cohortRemainingOffshoreUSD: 8765,
      fateTotalUSD: 9999,
      hasUnclampedOverflow: false,
      totalRemittedTHB: 43210,
      taxFreePrincipalTHB: 40000,
      assessableGainTHB: 3210,
      assessableGainUSD: 91.7,
      excludedLossesUSD: 0,
      cohortRemainingGainSalesUSD: 8765,
      cohortRemainingLossSalesUSD: 0,
      cohortRemainingPotentialGainUSD: 700,
      unappliedCount: 0,
      unappliedAmountUSD: 0,
      months: [],
      activeMonthCount: 1,
      showMonthlyChart: false,
    };
    const { container } = renderTab({ journey: explicitJourney });
    const summaryStrip = container.querySelector('details.proceeds-journey summary')!;
    expect(summaryStrip.textContent).toContain('฿3,210.00');
    expect(summaryStrip.textContent).toContain('$8,765.00');
  });

  it('formats negative netGainUSD and provider gainInRemittancesUSD as -$150.00 (never $-150.00)', () => {
    const negSummary = {
      ...summary,
      netGainUSD: -150,
      providerBreakdown: [
        {
          provider: 'Dime' as const,
          taxableGainTHB: 0,
          totalRemittedUSD: 100,
          taxableGainUSD: 0,
          gainInRemittancesUSD: -150,
          sellCount: 1,
        },
      ],
    };
    const { container } = renderTab({ summary: negSummary });
    expect(container.textContent).toContain('-$150.00');
    expect(container.textContent).not.toContain('$-150.00');
  });
  it('renders formatted USD gain instead of literal {formatUsd(...)} placeholder (Task 4.1)', () => {
    const multiSummary = {
      ...summary,
      providerBreakdown: [
        {
          provider: 'Dime' as const,
          totalRemittedUSD: 1000,
          taxableGainTHB: 17500,
          taxableGainUSD: 500,
          gainInRemittancesUSD: 500,
          sellCount: 1,
        },
        {
          provider: 'Liberator' as const,
          totalRemittedUSD: 500,
          taxableGainTHB: -3500,
          taxableGainUSD: -150,
          gainInRemittancesUSD: -150,
          sellCount: 1,
        },
      ],
    };
    const { container } = renderTab({ summary: multiSummary });
    expect(container.textContent).not.toContain('{formatUsd(');
    expect(container.textContent).toContain('+$500.00');
  });
});
