import '@testing-library/jest-dom';
import { render, screen, act, fireEvent, within } from '@testing-library/react';
import i18next from '../i18n/index';
import { DividendTab } from './DividendTab';
import type { DividendRecord } from '../types/trade';

// ─── Fixtures ───────────────────────────────────────────────────────────────

function record(over: Partial<DividendRecord> = {}): DividendRecord {
  return {
    id: 'd1',
    date: '2026-02-20',
    symbol: 'AAPL',
    country: 'US',
    grossAmountUSD: 120,
    whtRate: 15,
    whtAmountUSD: 18,
    netAmountUSD: 102,
    dividendFxRate: 34.2,
    grossAmountTHB: 4104,
    whtAmountTHB: 615.6,
    netAmountTHB: 3488.4,
    totalRemittedUSD: 102,
    remainingToRemitUSD: 0,
    remittances: [
      {
        id: 'dr1',
        dividendId: 'd1',
        amountUSD: 102,
        remitDate: '2026-03-15',
        remitFxRate: 34.4,
        remitTHB: 3508.8,
        reportableIncomeTHB: 3508.8,
        whtCreditTHB: 619.2,
      },
    ],
    ...over,
  };
}

const SUMMARY = {
  totalGrossUSD: 200,
  totalWhtUSD: 30,
  totalRemittedUSD: 142,
  totalReportableIncomeTHB: 4888.8,
  totalWhtCreditTHB: 862.7,
  totalGrossEquivalentTHB: 5751.5,
  totalUnremittedUSD: 49.25,
  recordCount: 2,
  remittedCount: 2,
};

const baseProps = {
  displayYear: 2026,
  summary: SUMMARY,
  onAdd: () => {},
  onEdit: () => {},
  onDelete: () => {},
  onRemit: () => {},
  onDeleteRemittance: () => {},
  onSetRemittanceDocRef: () => {},
  pendingEntityKeys: [] as string[],
};

function renderTab(dividends: DividendRecord[], over: Partial<typeof baseProps> = {}) {
  return render(<DividendTab dividends={dividends} {...baseProps} {...over} />);
}

beforeEach(async () => {
  await act(async () => {
    await i18next.changeLanguage('th');
  });
});

// React reports a missing-key problem once per message for the whole module
// registry, so the spy has to be installed before any render in this file.
const consoleErrors: string[] = [];
const originalConsoleError = console.error;
beforeAll(() => {
  console.error = (...args: unknown[]) => {
    consoleErrors.push(String(args[0]));
  };
});
afterAll(() => {
  console.error = originalConsoleError;
});

// ─── Requirement: Global tax year delegates out of tab ───────────────────────

describe('DividendTab global tax year delegation', () => {
  it('renders no per-tab year selector when records are populated', () => {
    const { container } = renderTab([record()]);
    expect(container.querySelector('#dividend-year-select')).toBeNull();
    expect(container.querySelector('.year-filter')).toBeNull();
  });

  it('renders no per-tab year selector in the empty state either', () => {
    const { container } = renderTab([record()], { displayYear: 2025 });
    expect(container.querySelector('#dividend-year-select')).toBeNull();
    expect(container.querySelector('.year-filter')).toBeNull();
  });
});

// ─── Requirement: empty state points at the global tax-year control ──────────

describe('DividendTab empty state guidance', () => {
  it('refers to the global tax-year control in Thai and English', async () => {
    const { container, rerender } = renderTab([record()], { displayYear: 2025 });
    const hint = container.querySelector('.empty-state-desc')!;
    expect(hint.textContent).toContain('ปีภาษี');
    expect(hint.textContent).not.toContain('ปีปันผล');

    await act(async () => {
      await i18next.changeLanguage('en');
    });
    rerender(<DividendTab dividends={[record()]} {...baseProps} displayYear={2025} />);
    expect(container.querySelector('.empty-state-desc')!.textContent).toContain('Tax Year');
  });
});

// ─── Requirement: Summary cards use only defined variants ───────────────────

describe('DividendTab KPI variants', () => {
  it('marks the unremitted card as a warning when there is unremitted income', () => {
    const { container } = renderTab([record()]);
    const cards = Array.from(container.querySelectorAll('.kpi-grid .kpi-card'));
    const unremitted = cards[cards.length - 1];
    expect(unremitted.classList.contains('kpi-warning')).toBe(true);
  });

  it('does not mark the unremitted card as a warning when nothing is unremitted', () => {
    const { container } = renderTab([record()], { summary: { ...SUMMARY, totalUnremittedUSD: 0 } });
    const cards = Array.from(container.querySelectorAll('.kpi-grid .kpi-card'));
    const unremitted = cards[cards.length - 1];
    expect(unremitted.classList.contains('kpi-warning')).toBe(false);
  });
});

// ─── Requirement: expanding one row does not disturb other rows ─────────────

describe('DividendTab list identity', () => {
  it('renders every record exactly once and emits no key warning', () => {
    const { container } = renderTab([
      record({ id: 'd1' }),
      record({ id: 'd2', symbol: 'MSFT' }),
      record({ id: 'd3', symbol: 'NVDA' }),
    ]);

    const rows = container.querySelectorAll('tbody tr.trade-row');
    expect(rows).toHaveLength(3);
    expect(container.querySelectorAll('.symbol-text')).toHaveLength(3);

    // Captured since beforeAll — React only reports this message once per run.
    const keyWarnings = consoleErrors.filter(
      (msg) => msg.includes('unique "key"') || msg.includes('unique key'),
    );
    expect(keyWarnings).toEqual([]);
  });

  it('expands one record without changing the other rows', () => {
    const { container } = renderTab([record({ id: 'd1' }), record({ id: 'd2', symbol: 'MSFT' })]);
    const before = Array.from(container.querySelectorAll('.symbol-text')).map(
      (el) => el.textContent,
    );

    fireEvent.click(container.querySelectorAll('tbody tr.trade-row')[0]);

    const after = Array.from(container.querySelectorAll('tbody tr.trade-row .symbol-text')).map(
      (el) => el.textContent,
    );
    expect(after).toEqual(before);
    expect(container.querySelectorAll('.remittance-history-row')).toHaveLength(1);
  });
});

describe('DividendTab — amount to declare', () => {
  it('headlines the gross figure and puts the received amount beneath it', () => {
    const { container } = renderTab([record()]);
    const card = [...container.querySelectorAll('.kpi-card')].find((c) =>
      (c.querySelector('.kpi-title')?.textContent ?? '').includes('เงินได้ที่ต้องยื่น'),
    ) as HTMLElement | undefined;

    expect(card).toBeTruthy();
    expect(card!.querySelector('.kpi-value')?.textContent).toContain('5,751.50');
    expect(card!.querySelector('.kpi-sub')?.textContent).toContain('4,888.80');
  });
});

describe('DividendTab layout balance & consolidated 4 KPI cards', () => {
  it('renders 4 engine-backed KPI cards in .kpi-grid (PND 90 THB first) and places .trade-cards inside .trade-table-section', () => {
    const { container } = renderTab([record()]);
    expect(container.querySelector('.kpi-grid.kpi-grid-3')).toBeNull();

    const cards = Array.from(container.querySelectorAll('.kpi-grid .kpi-card'));
    expect(cards).toHaveLength(4);

    // 1. Reportable Income THB (highlight)
    expect(cards[0].classList.contains('kpi-highlight')).toBe(true);
    expect(cards[0].querySelector('.kpi-value')?.textContent).toContain('5,751.50');
    expect(cards[0].querySelector('.kpi-sub')?.textContent).toContain('4,888.80');

    // 2. WHT Tax Credit THB (subValue displays withheld USD)
    expect(cards[1].querySelector('.kpi-value')?.textContent).toContain('862.70');
    expect(cards[1].querySelector('.kpi-sub')?.textContent).toContain('$30.00');

    // 3. Gross Dividends USD (subValue displays remitted USD)
    expect(cards[2].querySelector('.kpi-value')?.textContent).toContain('$200.00');
    expect(cards[2].querySelector('.kpi-sub')?.textContent).toContain('$142.00');

    // 4. Unremitted USD (warning when > 0)
    expect(cards[3].querySelector('.kpi-value')?.textContent).toContain('$49.25');
    expect(cards[3].classList.contains('kpi-warning')).toBe(true);

    // .trade-cards sits inside .trade-table-section
    expect(container.querySelector('.trade-table-section .trade-cards')).not.toBeNull();
  });

  it('shows both WHT USD amount and percentage in one stacked cell', () => {
    const { container } = renderTab([record({ whtAmountUSD: 18, whtRate: 15 })]);
    const whtCell = container.querySelector('tbody tr.trade-row td.col-wht')!;
    expect(whtCell).not.toBeNull();
    expect(whtCell.textContent).toContain('$18.00');
    expect(whtCell.textContent).toContain('15%');
  });

  it('filters dividend rows by status select, search input, and Clear filters recovery', () => {
    const remitted = record({
      id: 'd1',
      symbol: 'AAPL',
      totalRemittedUSD: 102,
      remainingToRemitUSD: 0,
    });
    const unremitted = record({
      id: 'd2',
      symbol: 'NVDA',
      totalRemittedUSD: 0,
      remainingToRemitUSD: 50,
      remittances: [],
    });
    const { container } = renderTab([remitted, unremitted]);

    expect(container.querySelectorAll('tbody tr.trade-row')).toHaveLength(2);

    const statusSelect = container.querySelector('select.filter-select') as HTMLSelectElement;
    expect(statusSelect).not.toBeNull();
    fireEvent.change(statusSelect, { target: { value: 'UNREMITTED' } });
    expect(container.querySelectorAll('tbody tr.trade-row')).toHaveLength(1);
    expect(container.querySelector('tbody')!.textContent).toContain('NVDA');

    fireEvent.change(statusSelect, { target: { value: 'ALL' } });
    const searchInput = screen.getByPlaceholderText('ค้นหาหุ้นหรือหมายเหตุ...');
    fireEvent.change(searchInput, { target: { value: 'aapl' } });
    expect(container.querySelectorAll('tbody tr.trade-row')).toHaveLength(1);
    expect(container.querySelector('tbody')!.textContent).toContain('AAPL');

    fireEvent.change(searchInput, { target: { value: 'NOPE' } });
    expect(screen.getByText('ไม่พบรายการปันผลที่ตรงกับตัวกรอง')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'ล้างตัวกรอง' }));
    expect(container.querySelectorAll('tbody tr.trade-row')).toHaveLength(2);
  });

  it('uses monochrome SVG icon badge in empty state', () => {
    const { container } = renderTab([]);
    expect(container.querySelector('.empty-icon-badge svg[aria-hidden="true"]')).not.toBeNull();
  });
});

describe('DividendTab mobile parity, sync guards, unremitted rows & displayYear totals', () => {
  it('renders remittance history inside mobile card when toggling the history button and supports doc-ref and delete actions', () => {
    const onDeleteRemittance = jest.fn();
    const onSetRemittanceDocRef = jest.fn();
    const { container } = renderTab([record()], { onDeleteRemittance, onSetRemittanceDocRef });

    const mobileCard = container.querySelector('.trade-cards .trade-card') as HTMLElement;
    expect(mobileCard).not.toBeNull();
    expect(mobileCard.querySelector('.mobile-remittance-history')).toBeNull();

    const toggleBtn = within(mobileCard).getByRole('button', { name: /ประวัติการนำเข้า/ });
    fireEvent.click(toggleBtn);

    const history = mobileCard.querySelector('.mobile-remittance-history') as HTMLElement;
    expect(history).not.toBeNull();
    expect(history.textContent).toContain('2026-03-15');
    expect(history.textContent).toContain('$102.00');
    expect(history.textContent).toContain('34.40');
    expect(history.textContent).toContain('฿3,508.80');
    expect(history.textContent).toContain('฿619.20');

    // Doc-ref button opens DocRefDialog
    const docBtn = within(history).getByRole('button', { name: i18next.t('remittance:docAttach') });
    fireEvent.click(docBtn);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: i18next.t('common:cancel') }));

    // Delete remittance button opens confirmation dialog and triggers callback
    const deleteBtn = within(history).getByRole('button', { name: i18next.t('common:delete') });
    fireEvent.click(deleteBtn);
    const confirmModal = container.querySelector('.dialog-overlay') as HTMLElement;
    expect(confirmModal).not.toBeNull();
    fireEvent.click(within(confirmModal).getByRole('button', { name: i18next.t('common:delete') }));
    expect(onDeleteRemittance).toHaveBeenCalledWith('d1', 'dr1');
  });

  it('disables actions and shows syncing pill on mobile cards and expanded remittance history when pending', () => {
    const unremitted = record({
      id: 'd-unremit',
      totalRemittedUSD: 0,
      remainingToRemitUSD: 102,
      remittances: [],
    });
    const remitted = record({ id: 'd-remit' });

    const { container } = renderTab([unremitted, remitted], {
      pendingEntityKeys: ['dividend:d-unremit', 'dividendRemit:dr1'],
    });

    const cards = container.querySelectorAll('.trade-cards .trade-card');
    const unremittedCard = cards[0] as HTMLElement;
    expect(unremittedCard.querySelector('.row-sync-pill')).toHaveTextContent(
      i18next.t('common:rowSyncing'),
    );
    expect(
      within(unremittedCard).getByRole('button', { name: i18next.t('dividend:remitBtn') }),
    ).toBeDisabled();
    expect(
      within(unremittedCard).getByRole('button', { name: i18next.t('common:edit') }),
    ).toBeDisabled();
    expect(
      within(unremittedCard).getByRole('button', { name: i18next.t('common:delete') }),
    ).toBeDisabled();

    // Expand remitted record on desktop and verify remittance-level pending disables history buttons
    const desktopRows = container.querySelectorAll('.trade-table tbody tr.trade-row');
    fireEvent.click(desktopRows[1]);
    const historyRow = container.querySelector('.remittance-history-row') as HTMLElement;
    expect(
      within(historyRow).getByRole('button', { name: i18next.t('remittance:docAttach') }),
    ).toBeDisabled();
    expect(
      within(historyRow).getByRole('button', { name: i18next.t('common:delete') }),
    ).toBeDisabled();

    // And inside mobile card history
    const remittedCard = cards[1] as HTMLElement;
    const mobileHistory = remittedCard.querySelector('.mobile-remittance-history') as HTMLElement;
    expect(
      within(mobileHistory).getByRole('button', { name: i18next.t('remittance:docAttach') }),
    ).toBeDisabled();
    expect(
      within(mobileHistory).getByRole('button', { name: i18next.t('common:delete') }),
    ).toBeDisabled();
  });

  it('does not expand unremitted dividend rows on desktop and hides the chevron', () => {
    const unremitted = record({
      id: 'd-empty',
      totalRemittedUSD: 0,
      remainingToRemitUSD: 102,
      remittances: [],
    });
    const { container } = renderTab([unremitted]);

    const row = container.querySelector('.trade-table tbody tr.trade-row') as HTMLElement;
    expect(row.classList.contains('trade-row-clickable')).toBe(false);
    expect(row.querySelector('.dividend-expand-indicator')).toBeNull();

    fireEvent.click(row);
    expect(container.querySelector('.remittance-history-row')).toBeNull();
  });

  it('scopes row and mobile card reportable THB and WHT credit to displayYear for cross-year partial remittances', () => {
    const crossYear = record({
      id: 'd-cross',
      date: '2025-11-10',
      totalRemittedUSD: 102,
      remainingToRemitUSD: 0,
      remittances: [
        {
          id: 'r-2025',
          dividendId: 'd-cross',
          amountUSD: 40,
          remitDate: '2025-12-01',
          remitFxRate: 34,
          remitTHB: 1360,
          reportableIncomeTHB: 1360,
          whtCreditTHB: 240,
        },
        {
          id: 'r-2026',
          dividendId: 'd-cross',
          amountUSD: 62,
          remitDate: '2026-02-15',
          remitFxRate: 35,
          remitTHB: 2170,
          reportableIncomeTHB: 2170,
          whtCreditTHB: 382.94,
        },
      ],
    });
    const { container } = renderTab([crossYear], { displayYear: 2026 });

    const desktopRow = container.querySelector('.trade-table tbody tr.trade-row') as HTMLElement;
    expect(desktopRow.textContent).toContain('฿2,170.00');
    expect(desktopRow.textContent).toContain('฿382.94');
    expect(desktopRow.textContent).not.toContain('฿3,530.00');

    const mobileCard = container.querySelector('.trade-cards .trade-card') as HTMLElement;
    expect(mobileCard.textContent).toContain('฿2,170.00');
    expect(mobileCard.textContent).toContain('฿382.94');
    expect(mobileCard.textContent).not.toContain('฿3,530.00');
  });

  it('delegates dividend delete directly to onDelete on desktop and mobile without rendering a duplicate ConfirmDialog', () => {
    const onDelete = jest.fn();
    const unremitted = record({
      id: 'd-del',
      totalRemittedUSD: 0,
      remainingToRemitUSD: 102,
      remittances: [],
    });
    const { container } = renderTab([unremitted], { onDelete });

    const desktopRow = container.querySelector('.trade-table tbody tr.trade-row') as HTMLElement;
    fireEvent.click(within(desktopRow).getByRole('button', { name: i18next.t('common:delete') }));
    expect(container.querySelector('.dialog-overlay')).toBeNull();
    expect(onDelete).toHaveBeenCalledWith('d-del');

    onDelete.mockClear();
    const mobileCard = container.querySelector('.trade-cards .trade-card') as HTMLElement;
    fireEvent.click(within(mobileCard).getByRole('button', { name: i18next.t('common:delete') }));
    expect(container.querySelector('.dialog-overlay')).toBeNull();
    expect(onDelete).toHaveBeenCalledWith('d-del');
  });
});

describe('DividendTab Phase 5 — 8-column responsive layout, sorting & disabled discoverability', () => {
  it('renders 8 responsive desktop columns without inline widths, marks WHT Credit .col-tablet-hide, and combines mobile WHT cleanly', () => {
    const { container } = renderTab([record()]);

    const headers = Array.from(container.querySelectorAll('.trade-table thead th'));
    expect(headers).toHaveLength(8);
    headers.forEach((th) => {
      expect((th as HTMLElement).style.width).toBe('');
    });
    expect(headers[6]).toHaveClass('col-tablet-hide');
    expect(container.querySelector('tbody tr.trade-row td.col-tablet-hide')).not.toBeNull();

    // Symbol + country flag/code stacked
    const firstRow = container.querySelector('tbody tr.trade-row') as HTMLElement;
    expect(firstRow.textContent).toContain('AAPL');
    expect(firstRow.textContent).toContain('US');

    // Mobile card combines WHT USD + % in one row and drops .trade-card-divider
    const mobileCard = container.querySelector('.trade-cards .trade-card') as HTMLElement;
    expect(mobileCard.querySelector('.trade-card-divider')).toBeNull();
    expect(mobileCard.textContent).toContain('$18.00 (15%)');
  });

  it('provides keyboard-accessible .row-expand-btn on remitted rows and omits it on unremitted rows', () => {
    const remitted = record({ id: 'd-rem', symbol: 'AAPL' });
    const unremitted = record({
      id: 'd-unrem',
      symbol: 'NVDA',
      totalRemittedUSD: 0,
      remainingToRemitUSD: 21.25,
      remittances: [],
    });
    const { container } = renderTab([remitted, unremitted]);

    const rows = container.querySelectorAll('tbody tr.trade-row');
    const expandBtn = rows[0].querySelector('button.row-expand-btn') as HTMLButtonElement;
    expect(expandBtn).not.toBeNull();
    expect(expandBtn).toHaveAttribute('aria-expanded', 'false');
    expect(rows[1].querySelector('button.row-expand-btn')).toBeNull();

    fireEvent.click(expandBtn);
    expect(expandBtn).toHaveAttribute('aria-expanded', 'true');
    expect(container.querySelectorAll('.remittance-history-row')).toHaveLength(1);
    expect(container.querySelector('.remittance-history-row td')).toHaveAttribute('colSpan', '8');
  });

  it('sorts Date, Symbol, Net/Gross USD, and Reportable THB columns with .is-sorted and aria-sort', () => {
    const dEarly = record({
      id: 'd1',
      date: '2026-01-10',
      symbol: 'NVDA',
      netAmountUSD: 50,
      grossAmountUSD: 60,
    });
    const dLate = record({
      id: 'd2',
      date: '2026-05-20',
      symbol: 'AAPL',
      netAmountUSD: 200,
      grossAmountUSD: 240,
    });
    const { container } = renderTab([dEarly, dLate]);

    const sortHeaders = Array.from(container.querySelectorAll('.trade-table thead th.sortable'));
    expect(sortHeaders).toHaveLength(4);
    expect(sortHeaders[0]).toHaveClass('is-sorted');
    expect(sortHeaders[0]).toHaveAttribute('aria-sort', 'descending');

    fireEvent.click(sortHeaders[1]); // Symbol -> AAPL before NVDA
    expect(sortHeaders[1]).toHaveClass('is-sorted');
    expect(sortHeaders[1]).toHaveAttribute('aria-sort', 'ascending');
    const symbols = Array.from(container.querySelectorAll('tbody tr.trade-row .symbol-text')).map(
      (el) => el.textContent,
    );
    expect(symbols).toEqual(['AAPL', 'NVDA']);

    fireEvent.click(sortHeaders[2]); // Net USD ascending -> 50 before 200
    expect(sortHeaders[2]).toHaveClass('is-sorted');
    expect(sortHeaders[2]).toHaveAttribute('aria-sort', 'ascending');
    const orderedAfterNet = Array.from(
      container.querySelectorAll('tbody tr.trade-row .symbol-text'),
    ).map((el) => el.textContent);
    expect(orderedAfterNet).toEqual(['NVDA', 'AAPL']);

    fireEvent.click(sortHeaders[3]); // Reportable THB
    expect(sortHeaders[3]).toHaveClass('is-sorted');
    expect(sortHeaders[3]).toHaveAttribute('aria-sort', 'ascending');
  });

  it('keeps visible disabled Edit and Delete buttons with explanatory tooltip on remitted dividends', () => {
    const onEdit = jest.fn();
    const onDelete = jest.fn();
    const { container } = renderTab([record()], { onEdit, onDelete });

    const desktopRow = container.querySelector('tbody tr.trade-row') as HTMLElement;
    const dEdit = within(desktopRow).getByRole('button', { name: i18next.t('common:edit') });
    const dDel = within(desktopRow).getByRole('button', { name: i18next.t('common:delete') });
    expect(dEdit).toBeDisabled();
    expect(dDel).toBeDisabled();
    expect(dEdit).toHaveAttribute('title', i18next.t('dividend:hasRemittance'));
    expect(dDel).toHaveAttribute('title', i18next.t('dividend:hasRemittance'));
    fireEvent.click(dEdit);
    fireEvent.click(dDel);

    const mobileCard = container.querySelector('.trade-cards .trade-card') as HTMLElement;
    const mEdit = within(mobileCard).getByRole('button', { name: i18next.t('common:edit') });
    const mDel = within(mobileCard).getByRole('button', { name: i18next.t('common:delete') });
    expect(mEdit).toBeDisabled();
    expect(mDel).toBeDisabled();
    expect(mEdit).toHaveAttribute('title', i18next.t('dividend:hasRemittance'));

    expect(onEdit).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
  });
});

describe('DividendTab Gross/Net parity, prior-year partial visibility & KPI #4 unremitted count (Task 2.3)', () => {
  it('displays Gross PND 90 THB (฿4,128.00) in desktop row, mobile card, and expanded history matching KPI Card #1', async () => {
    const { computeDividendSummary } = await import('../engine/dividendEngine');
    const aapl = record();
    const summary = computeDividendSummary([aapl], 2026);
    const { container } = renderTab([aapl], { summary });

    const kpi0 = container.querySelectorAll('.kpi-grid .kpi-card')[0];
    expect(kpi0.querySelector('.kpi-value')?.textContent).toContain('฿4,128.00');
    expect(kpi0.querySelector('.kpi-sub')?.textContent).toContain('฿3,508.80');

    // Desktop Reportable cell (column index 5) headlines Gross ฿4,128.00
    const rowCells = container.querySelectorAll('.trade-table tbody tr.trade-row td');
    expect(rowCells[5].textContent).toContain('฿4,128.00');

    // Mobile card Reportable row shows Gross ฿4,128.00
    const mobileCard = container.querySelector('.trade-cards .trade-card') as HTMLElement;
    const cardRows = Array.from(mobileCard.querySelectorAll('.trade-card-row'));
    const reportableCardRow = cardRows.find((r) =>
      r.textContent?.includes(i18next.t('dividend:colReportable')),
    );
    expect(reportableCardRow?.textContent).toContain('฿4,128.00');

    // Expanded desktop history row shows Gross ฿4,128.00
    fireEvent.click(container.querySelector('.trade-table tbody tr.trade-row')!);
    const historyRow = container.querySelector('.remittance-history-row tbody tr') as HTMLElement;
    expect(historyRow.querySelectorAll('td')[3].textContent).toContain('฿4,128.00');
  });

  it('keeps prior-year partially remitted dividends visible in 2026 with Remit action and year badge in history', async () => {
    const { computeDividendSummary } = await import('../engine/dividendEngine');
    const priorPartial = record({
      id: 'd-2025-part',
      date: '2025-11-01',
      grossAmountUSD: 117.65,
      whtRate: 15,
      whtAmountUSD: 17.65,
      netAmountUSD: 100,
      totalRemittedUSD: 40,
      remainingToRemitUSD: 60,
      remittances: [
        {
          id: 'r-2025',
          dividendId: 'd-2025-part',
          amountUSD: 40,
          remitDate: '2025-12-01',
          remitFxRate: 34,
          remitTHB: 1360,
          reportableIncomeTHB: 1360,
          whtCreditTHB: 240,
        },
      ],
    });
    const summary = computeDividendSummary([priorPartial], 2026);
    const { container } = renderTab([priorPartial], { displayYear: 2026, summary });

    const rows = container.querySelectorAll('.trade-table tbody tr.trade-row');
    expect(rows).toHaveLength(1);
    expect(
      within(rows[0] as HTMLElement).getByRole('button', { name: i18next.t('dividend:remitBtn') }),
    ).toBeEnabled();

    // Expanded history tags 2025 remittance with year context badge
    fireEvent.click(rows[0]);
    const historyText = container.querySelector('.remittance-history-row')?.textContent ?? '';
    expect(historyText).toContain('2025');
  });

  it('counts unremitted dividends rather than remitted-in-year recordCount under KPI #4', async () => {
    const { computeDividendSummary } = await import('../engine/dividendEngine');
    const unremittedList = [1, 2, 3].map((i) =>
      record({
        id: `d-u${i}`,
        date: '2026-01-10',
        grossAmountUSD: 100,
        whtAmountUSD: 15,
        netAmountUSD: 85,
        totalRemittedUSD: 0,
        remainingToRemitUSD: 85,
        remittances: [],
      }),
    );
    const summary = computeDividendSummary(unremittedList, 2026);
    expect(summary.recordCount).toBe(0);
    const { container } = renderTab(unremittedList, { displayYear: 2026, summary });
    const kpi4 = container.querySelectorAll('.kpi-grid .kpi-card')[3];
    expect(kpi4.querySelector('.kpi-value')?.textContent).toContain('$255.00');
    expect(kpi4.querySelector('.kpi-sub')?.textContent).toContain('3');
    expect(kpi4.querySelector('.kpi-sub')?.textContent).not.toContain('0 ');
  });

  it('renders 4-decimal remittance FX rate (32.0355) without 2-decimal truncation', () => {
    const rec = record({
      remittances: [
        {
          id: 'dr_fx4',
          dividendId: 'd1',
          amountUSD: 102,
          remitDate: '2026-03-15',
          remitFxRate: 32.0355,
          remitTHB: 3267.621,
          reportableIncomeTHB: 3267.621,
          whtCreditTHB: 576.639,
        },
      ],
    });
    const { container } = renderTab([rec]);
    fireEvent.click(container.querySelector('.trade-row-clickable')!);
    expect(container.textContent).toContain('32.0355');
    expect(container.textContent).not.toContain('32.04');

    expect(container.querySelector('.trade-cards')!.textContent).toContain('@ 32.0355');
    expect(container.querySelector('.trade-cards')!.textContent).not.toContain('32.04');
  });
});
