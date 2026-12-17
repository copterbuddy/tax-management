import '@testing-library/jest-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { act } from 'react';
import i18next from '../i18n/index';
import { TradeTable } from './TradeTable';
import { calculateBuyCostUSD, calculateSellRevenueUSD } from '../engine/fifoEngine';
import type { TradeTransaction } from '../types/trade';

function makeTrade(overrides: Partial<TradeTransaction>): TradeTransaction {
  return {
    id: 'trade-1',
    date: '2026-05-18',
    symbol: 'ALLW',
    type: 'SELL',
    provider: 'Dime',
    quantity: 224,
    priceUSD: 29.67,
    commissionUSD: 9.97,
    exchangeFeeUSD: 0.14,
    tafFeeUSD: 0.05,
    commissionRebateUSD: 0,
    vatUSD: 0.7,
    ...overrides,
  };
}

function renderTable(trades: TradeTransaction[]) {
  return render(
    <TradeTable
      trades={trades}
      gains={[]}
      selectedYear={2026}
      onEdit={() => {}}
      onDelete={() => {}}
      onAddNew={() => {}}
    />,
  );
}

function desktopTotals(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('.trade-table tbody tr:not(.trade-detail-row)')).map(
    (row) => row.querySelector('.col-total')!.textContent!.trim(),
  );
}

function mobileTotals(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('.trade-card')).map((card) => {
    const rows = Array.from(card.querySelectorAll('.trade-card-row'));
    const totalRow = rows.find(
      (row) => row.querySelector('.card-label')?.textContent === 'Total (USD)',
    )!;
    return totalRow.querySelector('.card-value')!.textContent!.trim();
  });
}

beforeEach(async () => {
  await act(async () => {
    await i18next.changeLanguage('en');
  });
});

describe('TradeTable totals match the engine', () => {
  it('shows a BUY total equal to the cost FIFO uses for that lot', () => {
    const trade = makeTrade({
      id: 'buy-1',
      type: 'BUY',
      quantity: 173,
      priceUSD: 29.15,
      commissionUSD: 0,
      exchangeFeeUSD: 0,
      tafFeeUSD: 0,
      vatUSD: 0,
      grossAmountUSD: 5042.93,
    });
    const { container } = renderTable([trade]);

    expect(desktopTotals(container)).toEqual([`$${calculateBuyCostUSD(trade).toFixed(2)}`]);
    expect(desktopTotals(container)).toEqual(['$5042.93']);
  });

  it('shows a SELL total equal to the revenue used for the gain, in both layouts', () => {
    const trade = makeTrade({ id: 'sell-1', grossAmountUSD: 6647.13 });
    const { container } = renderTable([trade]);

    const expected = `$${calculateSellRevenueUSD(trade).toFixed(2)}`;
    expect(desktopTotals(container)).toEqual([expected]);
    expect(mobileTotals(container)).toEqual([expected]);
    expect(expected).toBe('$6636.27');
  });

  it('includes VAT, TAF, and the rebate in the expanded mobile fee figure without duplicating it when collapsed', () => {
    const trade = makeTrade({ id: 'sell-2', grossAmountUSD: 6647.13 });
    const { container } = renderTable([trade]);
    const card = container.querySelector('.trade-card') as HTMLElement;
    expect(card.querySelector('.mobile-trade-detail')).toBeNull();

    // Collapsed summary rows must not duplicate Total Fees (USD)
    const collapsedFeeRow = Array.from(card.querySelectorAll('.trade-card-row')).find(
      (row) => row.querySelector('.card-label')?.textContent === 'Total Fees (USD)',
    );
    expect(collapsedFeeRow).toBeUndefined();

    fireEvent.click(within(card).getByRole('button', { name: /Details/i }));
    const detail = card.querySelector('.mobile-trade-detail') as HTMLElement;
    const detailFeeRow = Array.from(detail.querySelectorAll('.trade-card-row')).find(
      (row) => row.querySelector('.card-label')?.textContent === 'Total Fees (USD)',
    )!;

    // 9.97 + 0.14 + 0.05 + 0.70 − 0
    expect(detailFeeRow.querySelector('.card-value')).toHaveTextContent('$10.86');
  });
});

describe('TradeTable fallback highlight', () => {
  it('marks a trade with no slip gross amount and explains the derivation', () => {
    const { container } = renderTable([makeTrade({ id: 'no-gross' })]);

    const span = container.querySelector('.trade-table tbody .value-fallback')!;
    expect(span).toHaveTextContent('$6635.22');
    expect(span).toHaveAttribute(
      'title',
      'Calculated from 224 × $29.67 — no contract-note gross amount recorded for this trade.',
    );
    expect(container.querySelector('.trade-card .value-fallback')).toHaveTextContent('$6635.22');
  });

  it('leaves a slip-backed trade in the standard colour with no explanation', () => {
    const { container } = renderTable([makeTrade({ id: 'with-gross', grossAmountUSD: 6647.13 })]);

    expect(container.querySelector('.value-fallback')).toBeNull();
    expect(container.querySelector('.trade-table tbody span[title]')).toBeNull();
    expect(desktopTotals(container)).toEqual(['$6636.27']);
  });

  it('adds no extra focusable element for the fallback warning', () => {
    const fallbackView = renderTable([makeTrade({ id: 'no-gross' })]);
    const fallbackRow = fallbackView.container.querySelector('.trade-table tbody tr')!;
    const fallbackFocusables = fallbackRow.querySelectorAll(
      'button, a, input, select, textarea, [tabindex]',
    ).length;

    const slipView = renderTable([makeTrade({ id: 'with-gross', grossAmountUSD: 6647.13 })]);
    const slipRow = slipView.container.querySelector('.trade-table tbody tr')!;
    const slipFocusables = slipRow.querySelectorAll(
      'button, a, input, select, textarea, [tabindex]',
    ).length;

    expect(fallbackFocusables).toBe(3); // row expand button + edit + delete
    expect(fallbackFocusables).toBe(slipFocusables);
  });
});

describe('TradeTable visual foundation', () => {
  it('renders 8 desktop columns without a Remitted column or progress bar across BUY, profitable SELL, and loss SELL rows', () => {
    const buy = makeTrade({ id: 'buy-1', type: 'BUY', symbol: 'AAPL', date: '2026-01-10' });
    const sellProfit = makeTrade({
      id: 'sell-profit',
      type: 'SELL',
      symbol: 'ALLW',
      date: '2026-05-18',
    });
    const sellLoss = makeTrade({
      id: 'sell-loss',
      type: 'SELL',
      symbol: 'NVDA',
      date: '2026-06-01',
    });

    const { container } = render(
      <TradeTable
        trades={[buy, sellProfit, sellLoss]}
        gains={[
          {
            sellTradeId: 'sell-profit',
            sellDate: '2026-05-18',
            symbol: 'ALLW',
            provider: 'Dime',
            sellQuantity: 224,
            sellRevenueUSD: 6636.27,
            buyCostBasisUSD: 5000,
            gainUSD: 1636.27,
            gainPercent: 0.25,
            matchedLots: [],
            totalRemittedUSD: 2514.35,
            remainingProceedsUSD: 4121.92,
            remittances: [
              {
                id: 'r-mock-1',
                sellTradeId: 'sell-profit',
                amountUSD: 2514.35,
                remitDate: '2026-06-15',
                fxRateTHB: 40,
              },
            ],
            taxableGainTHB: 25143.5,
          },
          {
            sellTradeId: 'sell-loss',
            sellDate: '2026-06-01',
            symbol: 'NVDA',
            provider: 'Dime',
            sellQuantity: 10,
            sellRevenueUSD: 400,
            buyCostBasisUSD: 500,
            gainUSD: -100,
            gainPercent: -0.25,
            matchedLots: [],
            totalRemittedUSD: 200,
            remainingProceedsUSD: 200,
            remittances: [],
            taxableGainTHB: 0,
          },
        ]}
        selectedYear={2026}
        onEdit={() => {}}
        onDelete={() => {}}
        onAddNew={() => {}}
      />,
    );

    const headers = Array.from(container.querySelectorAll('.trade-table thead th')).map((th) =>
      th.textContent!.replace(/[▲▼]/g, '').trim(),
    );
    expect(headers).toEqual([
      'Date',
      'Symbol',
      'Type',
      'Qty',
      'Total (USD)',
      'Gain (USD)',
      'Assessable (THB)',
      'Actions',
    ]);

    expect(container.querySelector('.remit-progress-wrap')).toBeNull();
    expect(container.querySelector('.remit-progress')).toBeNull();
    expect(container.querySelector('.remit-bar')).toBeNull();
    expect(container.querySelector('.remit-text')).toBeNull();

    const tbodyText = container.querySelector('.trade-table tbody')!.textContent!;
    expect(tbodyText).toContain('+฿25,143.50');
    expect(tbodyText).toContain('Loss');
  });

  it('renders expanded detail row spanning all 8 columns', () => {
    const { container } = renderTable([makeTrade({ id: 'span-1' })]);
    const expandBtn = container.querySelector(
      '.trade-table tbody tr button.row-expand-btn',
    ) as HTMLButtonElement;
    fireEvent.click(expandBtn);
    expect(container.querySelector('.trade-detail-row td')).toHaveAttribute('colSpan', '8');
  });

  it('omits Remitted progress row on mobile trade cards while keeping Gain and Assessable (THB)', () => {
    const sellProfit = makeTrade({
      id: 'sell-profit',
      type: 'SELL',
      symbol: 'ALLW',
      date: '2026-05-18',
    });
    const { container } = render(
      <TradeTable
        trades={[sellProfit]}
        gains={[
          {
            sellTradeId: 'sell-profit',
            sellDate: '2026-05-18',
            symbol: 'ALLW',
            provider: 'Dime',
            sellQuantity: 224,
            sellRevenueUSD: 6636.27,
            buyCostBasisUSD: 5000,
            gainUSD: 1636.27,
            gainPercent: 0.25,
            matchedLots: [],
            totalRemittedUSD: 2514.35,
            remainingProceedsUSD: 4121.92,
            remittances: [
              {
                id: 'r-mock-2',
                sellTradeId: 'sell-profit',
                amountUSD: 2514.35,
                remitDate: '2026-06-15',
                fxRateTHB: 40,
              },
            ],
            taxableGainTHB: 25143.5,
          },
        ]}
        selectedYear={2026}
        onEdit={() => {}}
        onDelete={() => {}}
        onAddNew={() => {}}
      />,
    );

    const card = container.querySelector('.trade-cards .trade-card.card-sell') as HTMLElement;
    expect(card).not.toBeNull();
    expect(card.querySelector('.remit-progress')).toBeNull();

    const labels = Array.from(card.querySelectorAll('.card-label')).map((el) =>
      el.textContent?.trim(),
    );
    expect(labels).toContain('Gain (USD)');
    expect(labels).toContain('Assessable (THB)');
    expect(labels).not.toContain('Remitted');
    expect(card.textContent).toContain('+฿25,143.50');
  });

  it('renders monochrome SVG icons for edit and delete actions and omits buys/sells subtitle', () => {
    const { container } = renderTable([makeTrade({ id: 'svg-1' })]);
    const actionSvgs = container.querySelectorAll(
      '.trade-table .actions-cell button svg[aria-hidden="true"]',
    );
    expect(actionSvgs).toHaveLength(2);
    const countText = container.querySelector('.trade-count')!.textContent!;
    expect(countText).not.toContain('buys');
    expect(countText).not.toContain('sells');
  });
});

describe('TradeTable progressive disclosure, sorting, and quick filters', () => {
  it('expands itemized fee breakdown via leading keyboard-accessible button and collapses on second click', () => {
    const trade = makeTrade({
      id: 'exp-1',
      grossAmountUSD: 6647.13,
      notes: 'Dime slip #42',
    });
    const { container } = renderTable([trade]);

    expect(container.querySelector('.trade-detail-row')).toBeNull();

    const row = container.querySelector('.trade-table tbody tr')!;
    const expandBtn = row.querySelector('button.row-expand-btn') as HTMLButtonElement;
    expect(expandBtn).not.toBeNull();
    expect(expandBtn).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(expandBtn);
    expect(expandBtn).toHaveAttribute('aria-expanded', 'true');

    const detail = container.querySelector('.trade-detail-row')!;
    expect(detail).not.toBeNull();
    expect(detail.textContent).toContain('$6647.13');
    expect(detail.textContent).toContain('$9.97');
    expect(detail.textContent).toContain('$10.86');
    expect(detail.textContent).toContain('Dime slip #42');

    fireEvent.click(expandBtn);
    expect(expandBtn).toHaveAttribute('aria-expanded', 'false');
    expect(container.querySelector('.trade-detail-row')).toBeNull();
  });

  it('filters trades by search query, type pills, and select.filter-select and restores with Clear filters', () => {
    const t1 = makeTrade({
      id: 'b1',
      type: 'BUY',
      symbol: 'AAPL',
      provider: 'Dime',
      notes: 'core holding',
    });
    const t2 = makeTrade({
      id: 's1',
      type: 'SELL',
      symbol: 'NVDA',
      provider: 'Liberator',
      notes: 'trim',
    });
    const { container } = renderTable([t1, t2]);

    expect(container.querySelectorAll('.trade-table tbody tr')).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Buy' }));
    expect(container.querySelectorAll('.trade-table tbody tr')).toHaveLength(1);
    expect(container.querySelector('.trade-table tbody')!.textContent).toContain('AAPL');

    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    const providerSelect = container.querySelector(
      'select.filter-select.provider-filter',
    ) as HTMLSelectElement;
    expect(providerSelect).not.toBeNull();
    fireEvent.change(providerSelect, { target: { value: 'Liberator' } });
    expect(container.querySelectorAll('.trade-table tbody tr')).toHaveLength(1);
    expect(container.querySelector('.trade-table tbody')!.textContent).toContain('NVDA');

    fireEvent.change(screen.getByPlaceholderText('Search symbol or notes...'), {
      target: { value: 'MISSING' },
    });
    expect(screen.getByText('No trades match the current filters')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(container.querySelectorAll('.trade-table tbody tr')).toHaveLength(2);
  });

  it('sorts Date, Symbol, Total (USD), and Gain (USD) with .is-sorted and aria-sort', () => {
    const low = makeTrade({
      id: 's1',
      date: '2026-02-01',
      symbol: 'NVDA',
      quantity: 1,
      priceUSD: 100,
      grossAmountUSD: 100,
      commissionUSD: 0,
      exchangeFeeUSD: 0,
      tafFeeUSD: 0,
      vatUSD: 0,
    });
    const high = makeTrade({
      id: 's2',
      date: '2026-01-10',
      symbol: 'AAPL',
      quantity: 5,
      priceUSD: 200,
      grossAmountUSD: 1000,
      commissionUSD: 0,
      exchangeFeeUSD: 0,
      tafFeeUSD: 0,
      vatUSD: 0,
    });
    const { container } = render(
      <TradeTable
        trades={[low, high]}
        gains={[
          {
            sellTradeId: 's1',
            sellDate: '2026-02-01',
            symbol: 'NVDA',
            provider: 'Dime',
            sellQuantity: 1,
            sellRevenueUSD: 100,
            buyCostBasisUSD: 80,
            gainUSD: 20,
            gainPercent: 0.2,
            matchedLots: [],
            totalRemittedUSD: 0,
            remainingProceedsUSD: 100,
            remittances: [],
            taxableGainTHB: 0,
          },
          {
            sellTradeId: 's2',
            sellDate: '2026-01-10',
            symbol: 'AAPL',
            provider: 'Dime',
            sellQuantity: 5,
            sellRevenueUSD: 1000,
            buyCostBasisUSD: 500,
            gainUSD: 500,
            gainPercent: 0.5,
            matchedLots: [],
            totalRemittedUSD: 0,
            remainingProceedsUSD: 1000,
            remittances: [],
            taxableGainTHB: 0,
          },
        ]}
        selectedYear={2026}
        onEdit={() => {}}
        onDelete={() => {}}
        onAddNew={() => {}}
      />,
    );

    const headers = Array.from(container.querySelectorAll('.trade-table thead th.sortable'));
    expect(headers).toHaveLength(4);
    expect(headers[0]).toHaveClass('is-sorted');
    expect(headers[0]).toHaveAttribute('aria-sort', 'ascending');
    expect(headers[1]).toHaveAttribute('aria-sort', 'none');
    expect(headers[2]).toHaveAttribute('aria-sort', 'none');
    expect(headers[3]).toHaveAttribute('aria-sort', 'none');

    fireEvent.click(headers[1]);
    expect(headers[1]).toHaveClass('is-sorted');
    expect(headers[1]).toHaveAttribute('aria-sort', 'ascending');
    expect(headers[0]).not.toHaveClass('is-sorted');

    fireEvent.click(headers[2]); // Total USD ascending -> s1 ($100) then s2 ($1000)
    expect(headers[2]).toHaveClass('is-sorted');
    expect(headers[2]).toHaveAttribute('aria-sort', 'ascending');
    expect(desktopTotals(container)).toEqual(['$100.00', '$1000.00']);

    fireEvent.click(headers[3]); // Gain USD ascending -> +$20 then +$500
    expect(headers[3]).toHaveClass('is-sorted');
    expect(headers[3]).toHaveAttribute('aria-sort', 'ascending');
  });

  it('expands itemized fee breakdown, fallback note, and trade notes inside mobile card on toggle', () => {
    const trade = makeTrade({
      id: 'mob-exp-1',
      grossAmountUSD: undefined,
      commissionRebateUSD: 0.5,
      notes: 'Mobile Dime slip #99',
    });
    const { container } = renderTable([trade]);

    const mobileCard = container.querySelector('.trade-cards .trade-card') as HTMLElement;
    expect(mobileCard).not.toBeNull();
    expect(mobileCard.querySelector('.mobile-trade-detail')).toBeNull();

    const toggleBtn = within(mobileCard).getByRole('button', { name: /Details/i });
    fireEvent.click(toggleBtn);

    const detail = mobileCard.querySelector('.mobile-trade-detail') as HTMLElement;
    expect(detail).not.toBeNull();
    expect(detail.textContent).toContain('$9.97');
    expect(detail.textContent).toContain('$0.70');
    expect(detail.textContent).toContain('$0.14');
    expect(detail.textContent).toContain('$0.05');
    expect(detail.textContent).toContain('-$0.50');
    expect(detail.textContent).toContain('$10.36');
    expect(detail.textContent).toContain('Mobile Dime slip #99');
    expect(detail.textContent).toContain('Calculated from 224 × $29.67');

    fireEvent.click(toggleBtn);
    expect(mobileCard.querySelector('.mobile-trade-detail')).toBeNull();
  });
});

describe('TradeTable year-scoped Assessable (THB)', () => {
  const crossYearSell = makeTrade({
    id: 'sell-2025',
    date: '2025-11-01',
    type: 'SELL',
    symbol: 'NVDA',
    quantity: 10,
    priceUSD: 200,
    grossAmountUSD: 2000,
    commissionUSD: 0,
    exchangeFeeUSD: 0,
    tafFeeUSD: 0,
    vatUSD: 0,
  });

  const crossYearGain = {
    sellTradeId: 'sell-2025',
    sellDate: '2025-11-01',
    symbol: 'NVDA',
    provider: 'Dime' as const,
    sellQuantity: 10,
    sellRevenueUSD: 2000,
    buyCostBasisUSD: 1000,
    gainUSD: 1000,
    gainPercent: 0.5,
    matchedLots: [],
    totalRemittedUSD: 2000,
    remainingProceedsUSD: 0,
    remittances: [
      {
        id: 'rem-2026',
        sellTradeId: 'sell-2025',
        amountUSD: 2000,
        remitDate: '2026-03-15',
        fxRateTHB: 35,
      },
      {
        id: 'rem-unapplied-2025',
        sellTradeId: 'sell-2025',
        amountUSD: 500,
        remitDate: '2025-12-20',
        fxRateTHB: 34,
        unapplied: true,
      },
    ],
    taxableGainTHB: 35000,
  };

  it('shows ฿0.00 in both desktop and mobile views for a 2025 sale whose remittance arrives in 2026 (ignoring unapplied)', () => {
    const { container } = render(
      <TradeTable
        trades={[crossYearSell]}
        gains={[crossYearGain]}
        selectedYear={2025}
        onEdit={() => {}}
        onDelete={() => {}}
        onAddNew={() => {}}
      />,
    );

    const desktopRow = container.querySelector('.trade-table tbody tr:not(.trade-detail-row)')!;
    const cells = desktopRow.querySelectorAll('td');
    expect(cells[6].textContent?.trim()).toBe('฿0.00');
    expect(desktopRow.textContent).not.toContain('35,000.00');

    const card = container.querySelector('.trade-cards .trade-card.card-sell')!;
    const assessableRow = Array.from(card.querySelectorAll('.trade-card-row')).find(
      (row) => row.querySelector('.card-label')?.textContent === 'Assessable (THB)',
    )!;
    expect(assessableRow.querySelector('.card-value')?.textContent?.trim()).toBe('฿0.00');
    expect(card.textContent).not.toContain('35,000.00');
  });

  it('displays +฿35,000.00 for a 2025 cross-year sale when viewing 2026 in both desktop and mobile views', () => {
    const { container } = render(
      <TradeTable
        trades={[crossYearSell]}
        gains={[crossYearGain]}
        selectedYear={2026}
        onEdit={() => {}}
        onDelete={() => {}}
        onAddNew={() => {}}
      />,
    );

    const desktopRow = container.querySelector('.trade-table tbody tr:not(.trade-detail-row)')!;
    expect(desktopRow).not.toBeNull();
    expect(desktopRow.querySelectorAll('td')[6].textContent?.trim()).toBe('+฿35,000.00');

    const card = container.querySelector('.trade-cards .trade-card.card-sell')!;
    const assessableRow = Array.from(card.querySelectorAll('.trade-card-row')).find(
      (row) => row.querySelector('.card-label')?.textContent === 'Assessable (THB)',
    )!;
    expect(assessableRow.querySelector('.card-value')?.textContent?.trim()).toBe('+฿35,000.00');
  });

  it('formats negative gainUSD as -$150.00 (never $-150.00) and preserves sub-cent priceUSD 0.0025', () => {
    const lossSell = makeTrade({
      id: 'loss-sell',
      date: '2026-06-01',
      symbol: 'PENNY',
      type: 'SELL',
      quantity: 10000,
      priceUSD: 0.0025,
      grossAmountUSD: undefined,
      commissionUSD: 0,
      exchangeFeeUSD: 0,
      tafFeeUSD: 0,
      commissionRebateUSD: 0,
      vatUSD: 0,
    });
    const lossGain = {
      sellTradeId: 'loss-sell',
      symbol: 'PENNY',
      provider: 'Dime' as const,
      sellDate: '2026-06-01',
      sellQuantity: 10000,
      buyCostBasisUSD: 175,
      sellRevenueUSD: 25,
      gainUSD: -150,
      gainPercent: -150 / 175,
      matchedLots: [],
      remittances: [],
      totalRemittedUSD: 0,
      remainingProceedsUSD: 25,
      taxableGainTHB: 0,
    };

    const { container } = render(
      <TradeTable
        trades={[lossSell]}
        gains={[lossGain]}
        selectedYear={2026}
        onEdit={() => {}}
        onDelete={() => {}}
        onAddNew={() => {}}
      />,
    );

    const row = container.querySelector('.trade-table tbody tr:not(.trade-detail-row)')!;
    expect(row.textContent).toContain('-$150.00');
    expect(row.textContent).not.toContain('$-150.00');
    expect(row.textContent).toContain('$0.0025');

    const card = container.querySelector('.trade-cards .trade-card.card-sell')!;
    expect(card.textContent).toContain('-$150.00');
    expect(card.textContent).not.toContain('$-150.00');
    expect(card.textContent).toContain('$0.0025');
  });
});

describe('Render-time FIFO performance (Task 4.1)', () => {
  it('does not invoke computeAllRealizedGains during TradeTable render', () => {
    const fifoEngine = require('../engine/fifoEngine');
    const spy = jest.spyOn(fifoEngine, 'computeAllRealizedGains');
    try {
      const buy = makeTrade({ id: 'b-perf', type: 'BUY', quantity: 10 });
      const sell = makeTrade({ id: 's-perf', date: '2026-03-15', type: 'SELL', quantity: 5 });
      renderTable([buy, sell]);
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});
