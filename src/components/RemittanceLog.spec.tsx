import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { act } from 'react';
import i18next from '../i18n/index';
import { RemittanceLog } from './RemittanceLog';
import type { RealizedGainResult } from '../types/trade';

// ─── Fixtures ───────────────────────────────────────────────────────────────

const gain: RealizedGainResult = {
  sellTradeId: 'sell_allw',
  sellDate: '2026-02-13',
  symbol: 'ALLW',
  provider: 'Dime',
  sellQuantity: 7,
  sellRevenueUSD: 100,
  buyCostBasisUSD: 60,
  gainUSD: 40,
  gainPercent: 0.4,
  matchedLots: [],
  totalRemittedUSD: 75,
  remainingProceedsUSD: 25,
  taxableGainTHB: 960,
  remittances: [
    { id: 'r1', sellTradeId: 'sell_allw', amountUSD: 75, remitDate: '2026-03-09', fxRateTHB: 32 },
    {
      id: 'r2',
      sellTradeId: 'sell_allw',
      amountUSD: 180,
      remitDate: '2026-04-09',
      fxRateTHB: 32,
      unapplied: true,
    },
  ],
};

function renderLog(
  overrides: Partial<RealizedGainResult> = {},
  selectedYear = 2026,
  pendingEntityKeys: string[] = [],
) {
  const onEditRemittance = jest.fn();
  const onDeleteRemittance = jest.fn();
  const onSetDocRef = jest.fn();
  const view = render(
    <RemittanceLog
      gains={[{ ...gain, ...overrides }]}
      selectedYear={selectedYear}
      onRecordRemit={jest.fn()}
      onEditRemittance={onEditRemittance}
      onDeleteRemittance={onDeleteRemittance}
      onSetDocRef={onSetDocRef}
      pendingEntityKeys={pendingEntityKeys}
    />,
  );
  return { onEditRemittance, onDeleteRemittance, onSetDocRef, ...view };
}

beforeEach(async () => {
  await act(async () => {
    await i18next.changeLanguage('en');
  });
});

// ─── Flagged records ────────────────────────────────────────────────────────

describe('RemittanceLog — unapplied remittances', () => {
  it('keeps a flagged record listed with a marker and a reason', () => {
    const { container } = renderLog();
    const table = container.querySelector('.remit-log-table') as HTMLElement;

    expect(within(table).getByText('Not counted')).toBeInTheDocument();
    expect(within(table).getByText(/left out of every total/i)).toBeInTheDocument();
    expect(within(table).getByText('2026-04-09')).toBeInTheDocument();
  });

  it('omits flagged amounts from the footer while still counting applied ones', () => {
    const { container } = renderLog();
    const table = container.querySelector('.remit-log-table') as HTMLElement;

    // Applied: 75 USD -> 2400 THB; taxable 75 x 0.4 x 32 = 960 THB.
    const footer = within(table)
      .getByText(/^Total/)
      .closest('tr') as HTMLTableRowElement;
    expect(footer).toHaveTextContent('$75.00');
    expect(footer).toHaveTextContent('฿2,400.00');
    expect(footer).toHaveTextContent('฿960.00');
    expect(footer).not.toHaveTextContent('$180.00');
    expect(within(table).getByText(/^Total/)).toHaveTextContent('(1 remittances)');
  });

  it('passes a flagged record unchanged to the edit and delete handlers', () => {
    const { onEditRemittance, onDeleteRemittance, container } = renderLog();
    const table = container.querySelector('.remit-log-table') as HTMLElement;
    const editButtons = within(table).getAllByRole('button', { name: 'Edit' });
    const deleteButtons = within(table).getAllByRole('button', { name: 'Delete' });

    // Rows are newest-first, so the flagged record (2026-04-09) is the first row.
    fireEvent.click(editButtons[0]);
    expect(onEditRemittance).toHaveBeenCalledWith({
      id: 'r2',
      sellTradeId: 'sell_allw',
      amountUSD: 180,
      remitDate: '2026-04-09',
      fxRateTHB: 32,
      notes: undefined,
      unapplied: true,
    });

    fireEvent.click(deleteButtons[0]);
    expect(onDeleteRemittance).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'r2', amountUSD: 180 }),
    );
  });

  it('counts every record again once the flag is gone', () => {
    const { container } = renderLog({
      remittances: gain.remittances.map((r) => ({ ...r, unapplied: undefined })),
    });
    const table = container.querySelector('.remit-log-table') as HTMLElement;

    expect(within(table).queryByText('Not counted')).not.toBeInTheDocument();
    const footer = within(table)
      .getByText(/^Total/)
      .closest('tr') as HTMLTableRowElement;
    expect(footer).toHaveTextContent('$255.00');
  });
});

// ─── Evidence link ──────────────────────────────────────────────────────────

describe('RemittanceLog — evidence link', () => {
  it('opens the dialog from the paperclip and saves the link', async () => {
    const { onSetDocRef, onEditRemittance, container } = renderLog();
    const table = container.querySelector('.remit-log-table') as HTMLElement;

    const paperclips = table.querySelectorAll('.doc-link');
    expect(paperclips.length).toBe(2);
    const row = [...table.querySelectorAll('tbody tr')].find((tr) =>
      tr.textContent?.includes('2026-03-09'),
    )!;
    fireEvent.click(row.querySelector('.doc-link') as HTMLElement);

    const input = document.querySelector('#doc-ref-url') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'https://example.com/slip.pdf' } });
    fireEvent.click(document.querySelector('.doc-dialog .btn-primary') as HTMLElement);

    await waitFor(() =>
      expect(onSetDocRef).toHaveBeenCalledWith('sell_allw', 'r1', 'https://example.com/slip.pdf'),
    );
    expect(onEditRemittance).not.toHaveBeenCalled();
  });

  it('marks rows that already carry a document', () => {
    const { container } = renderLog({
      remittances: [
        {
          id: 'r1',
          sellTradeId: 'sell_allw',
          amountUSD: 75,
          remitDate: '2026-03-09',
          fxRateTHB: 32,
          docRef: 'https://example.com/a.pdf',
        },
      ],
    });
    const table = container.querySelector('.remit-log-table') as HTMLElement;

    const paperclip = table.querySelector('.doc-link') as HTMLElement;
    expect(paperclip.className).toContain('has-doc');
  });
});

describe('RemittanceLog — mobile cards, sorting & toolbar filters', () => {
  const otherGain: RealizedGainResult = {
    ...gain,
    sellTradeId: 'sell_msft',
    symbol: 'MSFT',
    provider: 'Liberator',
    remittances: [
      {
        id: 'r3',
        sellTradeId: 'sell_msft',
        amountUSD: 200,
        remitDate: '2026-05-01',
        fxRateTHB: 35,
        notes: 'wire transfer',
      },
    ],
  };

  it('renders paired .trade-cards with a counted .remit-cards-summary banner excluding unapplied rows', () => {
    const { container } = renderLog();

    const cardsWrap = container.querySelector('.trade-table-section .trade-cards') as HTMLElement;
    expect(cardsWrap).not.toBeNull();
    const cards = cardsWrap.querySelectorAll('.trade-card');
    expect(cards).toHaveLength(2);
    expect(cards[0].textContent).toContain('Not counted');
    expect(cards[0].textContent).toMatch(/left out of every total/i);

    const summaryBanner = cardsWrap.querySelector('.remit-cards-summary') as HTMLElement;
    expect(summaryBanner).not.toBeNull();
    expect(summaryBanner.textContent).toContain('$75.00');
    expect(summaryBanner.textContent).toContain('฿2,400.00');
    expect(summaryBanner.textContent).toContain('฿960.00');
    expect(summaryBanner.textContent).not.toContain('$180.00');
  });

  it('disables doc, edit, and delete buttons with syncing pill on both table rows and mobile cards when pending', () => {
    const { container } = renderLog({}, 2026, ['remit:r1']);
    const table = container.querySelector('.remit-log-table') as HTMLElement;
    const appliedRow = [...table.querySelectorAll('tbody tr')].find((tr) =>
      tr.textContent?.includes('2026-03-09'),
    ) as HTMLElement;
    expect(appliedRow.querySelector('.row-sync-pill')).not.toBeNull();
    expect(appliedRow.querySelector('.doc-link')).toBeDisabled();
    expect(appliedRow.querySelector('.btn-edit')).toBeDisabled();
    expect(appliedRow.querySelector('.btn-delete')).toBeDisabled();

    const mobileCards = container.querySelectorAll('.trade-cards .trade-card');
    const appliedCard = [...mobileCards].find((c) =>
      c.textContent?.includes('2026-03-09'),
    ) as HTMLElement;
    expect(appliedCard).toBeDefined();
    expect(appliedCard.querySelector('.row-sync-pill')).not.toBeNull();
    expect(appliedCard.querySelector('.doc-link')).toBeDisabled();
    expect(appliedCard.querySelector('.btn-edit')).toBeDisabled();
    expect(appliedCard.querySelector('.btn-delete')).toBeDisabled();
  });

  it('filters with search and select.filter-select, and recovers via Clear filters CTA with remittance empty copy', () => {
    const { container } = render(
      <RemittanceLog
        gains={[gain, otherGain]}
        selectedYear={2026}
        onRecordRemit={jest.fn()}
        onEditRemittance={jest.fn()}
        onDeleteRemittance={jest.fn()}
        onSetDocRef={jest.fn()}
      />,
    );

    expect(container.querySelector('.trade-table.remit-log-table')).not.toBeNull();
    expect(container.querySelectorAll('tbody tr')).toHaveLength(3);

    const searchInput = screen.getByPlaceholderText('Search symbol or notes...');
    fireEvent.change(searchInput, { target: { value: 'msft' } });
    expect(container.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(container.querySelector('tbody')!.textContent).toContain('MSFT');
    expect(container.querySelector('tbody')!.textContent).toContain('@ 35.00');

    fireEvent.change(searchInput, { target: { value: '' } });
    const providerSelect = container.querySelector('select.filter-select') as HTMLSelectElement;
    expect(providerSelect).not.toBeNull();
    fireEvent.change(providerSelect, { target: { value: 'Liberator' } });
    expect(container.querySelectorAll('tbody tr')).toHaveLength(1);

    // Filtered empty state with remittance-specific copy & Clear filters button
    fireEvent.change(searchInput, { target: { value: 'NONEXISTENT' } });
    expect(screen.getByText('No remittances match the current filters')).toBeInTheDocument();
    const clearBtn = screen.getByRole('button', { name: 'Clear filters' });
    fireEvent.click(clearBtn);
    expect(container.querySelectorAll('tbody tr')).toHaveLength(3);
  });

  it('sorts columns (Date, Symbol, Amount THB, Assessable THB) with .is-sorted and aria-sort', () => {
    const { container } = render(
      <RemittanceLog
        gains={[gain, otherGain]}
        selectedYear={2026}
        onRecordRemit={jest.fn()}
        onEditRemittance={jest.fn()}
        onDeleteRemittance={jest.fn()}
        onSetDocRef={jest.fn()}
      />,
    );
    const headers = Array.from(container.querySelectorAll('.remit-log-table thead th.sortable'));
    expect(headers).toHaveLength(4);
    expect(headers[0]).toHaveClass('is-sorted');
    expect(headers[0]).toHaveAttribute('aria-sort', 'descending');
    expect(headers[1]).toHaveAttribute('aria-sort', 'none');

    // Click Symbol -> ascending (ALLW before MSFT)
    fireEvent.click(headers[1]);
    expect(headers[1]).toHaveClass('is-sorted');
    expect(headers[1]).toHaveAttribute('aria-sort', 'ascending');
    const rowsBySymbol = Array.from(container.querySelectorAll('.remit-log-table tbody tr'));
    expect(rowsBySymbol[0].textContent).toContain('ALLW');
    expect(rowsBySymbol[2].textContent).toContain('MSFT');

    // Click Amount THB -> ascending (r1 2,400 THB first, r3 7,000 THB last)
    fireEvent.click(headers[2]);
    expect(headers[2]).toHaveClass('is-sorted');
    expect(headers[2]).toHaveAttribute('aria-sort', 'ascending');
    const rowsByThb = Array.from(container.querySelectorAll('.remit-log-table tbody tr'));
    expect(rowsByThb[0].textContent).toContain('2,400.00');
    expect(rowsByThb[2].textContent).toContain('7,000.00');

    // Click Assessable THB -> ascending (r1 960 THB before r3 2,800 THB)
    fireEvent.click(headers[3]);
    expect(headers[3]).toHaveClass('is-sorted');
    expect(headers[3]).toHaveAttribute('aria-sort', 'ascending');
  });
});

describe('RemittanceLog — global tax-year sync', () => {
  it('omits #remit-year-select and filters remittances strictly by selectedYear', () => {
    const { container } = render(
      <RemittanceLog
        gains={[gain]}
        selectedYear={2025}
        onRecordRemit={jest.fn()}
        onEditRemittance={jest.fn()}
        onDeleteRemittance={jest.fn()}
        onSetDocRef={jest.fn()}
      />,
    );

    expect(container.querySelector('#remit-year-select')).toBeNull();
    expect(container.querySelector('.year-filter')).toBeNull();
    expect(container.querySelectorAll('tbody tr')).toHaveLength(0);
  });
});

// ─── Tax visualization (Concept A) ──────────────────────────────────────────

function renderGains(gains: RealizedGainResult[], selectedYear = 2026) {
  return render(
    <RemittanceLog
      gains={gains}
      selectedYear={selectedYear}
      onRecordRemit={jest.fn()}
      onEditRemittance={jest.fn()}
      onDeleteRemittance={jest.fn()}
      onSetDocRef={jest.fn()}
    />,
  );
}

const profitGain: RealizedGainResult = {
  ...gain,
  remittances: [
    { id: 'p1', sellTradeId: 'sell_allw', amountUSD: 100, remitDate: '2026-03-09', fxRateTHB: 30 },
  ],
  totalRemittedUSD: 100,
  remainingProceedsUSD: 0,
};

const lossGain: RealizedGainResult = {
  ...gain,
  sellTradeId: 'sell_loss',
  symbol: 'LOSS',
  buyCostBasisUSD: 120,
  gainUSD: -20,
  gainPercent: -0.2,
  remittances: [
    { id: 'l1', sellTradeId: 'sell_loss', amountUSD: 50, remitDate: '2026-03-10', fxRateTHB: 30 },
  ],
  totalRemittedUSD: 50,
  remainingProceedsUSD: 50,
};

describe('RemittanceLog — §40(4)(g) loss clamp', () => {
  it('shows ฿0.00 assessable for a loss remittance and never styles it as a gain', () => {
    const { container } = renderGains([lossGain]);
    const cell = container.querySelector('.remit-log-table tbody .gain-cell') as HTMLElement;
    expect(cell.textContent).toBe('฿0.00');
    expect(container.querySelector('.remit-log-table tbody .gain-positive')).toBeNull();
  });

  it('does not let a loss reduce the footer and mobile assessable totals', () => {
    const { container } = renderGains([profitGain, lossGain]);
    // profit: 100 * 0.4 * 30 = 1200; loss clamps to 0 → 1,200.00
    expect(container.querySelector('.remit-log-table tfoot .gain-cell')!.textContent).toBe(
      '฿1,200.00',
    );
    expect(
      container.querySelector('.remit-cards-summary-metrics .gain-positive')!.textContent,
    ).toBe('฿1,200.00');
  });
});

describe('RemittanceLog — TaxSplitBar, sold-year chip and FIFO trace', () => {
  it('renders a TaxSplitBar in desktop rows and mobile cards', () => {
    const { container } = renderGains([profitGain, lossGain]);
    expect(container.querySelectorAll('.remit-log-table tbody .tax-split')).toHaveLength(2);
    expect(container.querySelectorAll('.trade-cards .trade-card .tax-split')).toHaveLength(2);
  });

  it('shows a [Sold YYYY] chip only for sales from an earlier year', () => {
    const cross: RealizedGainResult = {
      ...profitGain,
      sellTradeId: 'sell_old',
      sellDate: '2025-12-20',
      remittances: [
        {
          id: 'c1',
          sellTradeId: 'sell_old',
          amountUSD: 10,
          remitDate: '2026-01-05',
          fxRateTHB: 30,
        },
      ],
    };
    const { container } = renderGains([profitGain, cross]);
    const chips = container.querySelectorAll('.remit-log-table tbody .sold-year-chip');
    expect(chips).toHaveLength(1);
    expect(chips[0].textContent).toContain('2025');
  });

  it('toggles the 4-step FIFO-to-THB trace from the desktop row button', () => {
    const { container } = renderGains([profitGain]);
    const btn = container.querySelector(
      '.remit-log-table .remit-trace-toggle',
    ) as HTMLButtonElement;
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('.remit-log-table .remit-trace-pane')).toBeNull();
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(
      container.querySelectorAll('.remit-log-table .remit-trace-pane .remit-trace-step'),
    ).toHaveLength(4);
    fireEvent.click(btn);
    expect(container.querySelector('.remit-log-table .remit-trace-pane')).toBeNull();
  });

  it('toggles the trace from the mobile card button', () => {
    const { container } = renderGains([profitGain]);
    const btn = container.querySelector('.trade-cards .remit-trace-toggle') as HTMLButtonElement;
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(
      container.querySelectorAll('.trade-cards .remit-trace-pane .remit-trace-step'),
    ).toHaveLength(4);
  });
});

// ─── Monthly chart & month filtering (Concept D) ───────────────────────────

describe('RemittanceLog — MonthlyRemittanceChart & month filter', () => {
  const twoMonthGain: RealizedGainResult = {
    ...gain,
    sellTradeId: 'sell_two',
    remittances: [
      {
        id: 'm3',
        sellTradeId: 'sell_two',
        amountUSD: 100,
        remitDate: '2026-03-09',
        fxRateTHB: 30,
        notes: 'March wire',
      },
      {
        id: 'm5',
        sellTradeId: 'sell_two',
        amountUSD: 50,
        remitDate: '2026-05-15',
        fxRateTHB: 30,
        notes: 'May wire',
      },
    ],
    totalRemittedUSD: 150,
    remainingProceedsUSD: 0,
  };

  const multiYearGains: RealizedGainResult[] = [
    twoMonthGain,
    {
      ...gain,
      sellTradeId: 'sell_2025',
      sellDate: '2025-01-10',
      remittances: [
        {
          id: 'y25a',
          sellTradeId: 'sell_2025',
          amountUSD: 40,
          remitDate: '2025-03-01',
          fxRateTHB: 32,
        },
        {
          id: 'y25b',
          sellTradeId: 'sell_2025',
          amountUSD: 60,
          remitDate: '2025-07-01',
          fxRateTHB: 32,
        },
      ],
    },
  ];

  it('hides MonthlyRemittanceChart when fewer than 2 months have applied remittances (even with unapplied in a 2nd month)', () => {
    const { container } = renderLog(); // 1 applied in March + 1 unapplied in April
    expect(container.querySelector('details.monthly-remit-chart')).toBeNull();
  });

  it('expands MonthlyRemittanceChart, filters rows/cards/totals on month click, integrates with Clear filters, and resets on selectedYear change', () => {
    const { container, rerender } = render(
      <RemittanceLog
        gains={multiYearGains}
        selectedYear={2026}
        onRecordRemit={jest.fn()}
        onEditRemittance={jest.fn()}
        onDeleteRemittance={jest.fn()}
        onSetDocRef={jest.fn()}
      />,
    );

    const chartDetails = container.querySelector(
      'details.monthly-remit-chart',
    ) as HTMLDetailsElement;
    expect(chartDetails).not.toBeNull();
    expect(chartDetails.hasAttribute('open')).toBe(false);

    fireEvent.click(chartDetails.querySelector('summary')!);
    fireEvent.click(
      chartDetails.querySelector('.monthly-chart-month-btn[data-month="3"]') as HTMLButtonElement,
    );

    // Filtered to March only ($100.00 remitted, ฿1,200.00 assessable)
    expect(container.querySelectorAll('.remit-log-table tbody tr')).toHaveLength(1);
    expect(container.querySelector('.remit-log-table tbody')!.textContent).toContain('March wire');
    expect(container.querySelector('.remit-log-table tfoot')!.textContent).toContain('$100.00');
    expect(container.querySelectorAll('.trade-cards .trade-card')).toHaveLength(1);
    expect(container.querySelector('.remit-cards-summary')!.textContent).toContain('$100.00');

    // Clear filters button restores both months
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(container.querySelectorAll('.remit-log-table tbody tr')).toHaveLength(2);

    // Re-filter then switch selectedYear -> month filter resets
    fireEvent.click(
      chartDetails.querySelector('.monthly-chart-month-btn[data-month="3"]') as HTMLButtonElement,
    );
    expect(container.querySelectorAll('.remit-log-table tbody tr')).toHaveLength(1);

    rerender(
      <RemittanceLog
        gains={multiYearGains}
        selectedYear={2025}
        onRecordRemit={jest.fn()}
        onEditRemittance={jest.fn()}
        onDeleteRemittance={jest.fn()}
        onSetDocRef={jest.fn()}
      />,
    );
    expect(container.querySelectorAll('.remit-log-table tbody tr')).toHaveLength(2);
  });
});

describe('RemittanceLog number formatting (Task 8.1)', () => {
  it('renders 4-decimal FX rates (32.0355) without 2-decimal truncation in desktop table and mobile cards', () => {
    const { container } = renderLog({
      remittances: [
        {
          id: 'r_fx4',
          sellTradeId: 'sell_allw',
          amountUSD: 75,
          remitDate: '2026-03-09',
          fxRateTHB: 32.0355,
        },
      ],
    });
    expect(container.querySelector('.remit-log-table tbody')!.textContent).toContain('@ 32.0355');
    expect(container.querySelector('.remit-log-table tbody')!.textContent).not.toContain('@ 32.04');
    expect(container.querySelector('.trade-cards')!.textContent).toContain('@ 32.0355');
    expect(container.querySelector('.trade-cards')!.textContent).not.toContain('@ 32.04');
  });
});
