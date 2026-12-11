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
      { id: 'dr1', dividendId: 'd1', amountUSD: 102, remitDate: '2026-03-15', remitFxRate: 34.4, remitTHB: 3508.8, reportableIncomeTHB: 3508.8, whtCreditTHB: 619.2 },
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
  onYearChange: () => {},
  availableYears: [2026, 2025],
  onDeleteRemittance: () => {},
  onSetRemittanceDocRef: () => {},
  pendingEntityKeys: [] as string[],
};

function renderTab(dividends: DividendRecord[], over: Partial<typeof baseProps> = {}) {
  return render(<DividendTab dividends={dividends} {...baseProps} {...over} />);
}

beforeEach(async () => {
  await act(async () => { await i18next.changeLanguage('th'); });
});

// React reports a missing-key problem once per message for the whole module
// registry, so the spy has to be installed before any render in this file.
const consoleErrors: string[] = [];
const originalConsoleError = console.error;
beforeAll(() => {
  console.error = (...args: unknown[]) => { consoleErrors.push(String(args[0])); };
});
afterAll(() => {
  console.error = originalConsoleError;
});

// ─── Requirement: Every year control is labelled ────────────────────────────

describe('DividendTab year control label', () => {
  it('labels the year selector "ปีปันผล" in Thai', () => {
    renderTab([record()]);
    expect(screen.getByLabelText('ปีปันผล:')).toBeInTheDocument();
  });

  it('labels the year selector "Dividend Year" in English', async () => {
    await act(async () => { await i18next.changeLanguage('en'); });
    renderTab([record()]);
    expect(screen.getByLabelText('Dividend Year:')).toBeInTheDocument();
  });

  it('labels the year selector in the empty state as well', () => {
    renderTab([record()], { displayYear: 2025 });
    expect(screen.getByLabelText('ปีปันผล:')).toBeInTheDocument();
  });
});

// ─── Requirement: empty state points at this tab's own control ──────────────

describe('DividendTab empty state guidance', () => {
  it('refers to the dividend year control, not the tax-year filter', () => {
    const { container } = renderTab([record()], { displayYear: 2025 });
    const hint = container.querySelector('.empty-state-desc')!;
    expect(hint.textContent).toContain('ปีปันผล');
    expect(hint.textContent).not.toContain('ปีภาษี');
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
    const keyWarnings = consoleErrors.filter(msg => msg.includes('unique "key"') || msg.includes('unique key'));
    expect(keyWarnings).toEqual([]);
  });

  it('expands one record without changing the other rows', () => {
    const { container } = renderTab([record({ id: 'd1' }), record({ id: 'd2', symbol: 'MSFT' })]);
    const before = Array.from(container.querySelectorAll('.symbol-text')).map(el => el.textContent);

    fireEvent.click(container.querySelectorAll('tbody tr.trade-row')[0]);

    const after = Array.from(container.querySelectorAll('tbody tr.trade-row .symbol-text')).map(el => el.textContent);
    expect(after).toEqual(before);
    expect(container.querySelectorAll('.remittance-history-row')).toHaveLength(1);
  });
});

describe('DividendTab — amount to declare', () => {
  it('headlines the gross figure and puts the received amount beneath it', () => {
    const { container } = renderTab([record()]);
    const card = [...container.querySelectorAll('.kpi-card')].find(c =>
      (c.querySelector('.kpi-title')?.textContent ?? '').includes('เงินได้ที่ต้องยื่น'),
    ) as HTMLElement | undefined;

    expect(card).toBeTruthy();
    expect(card!.querySelector('.kpi-value')?.textContent).toContain('5,751.50');
    expect(card!.querySelector('.kpi-sub')?.textContent).toContain('4,888.80');
  });
});

describe('DividendTab layout balance & stacked WHT cell', () => {
  it('applies the balanced 3-column grid class to its 6 KPI cards', () => {
    const { container } = renderTab([record()]);
    const grid = container.querySelector('.kpi-grid.kpi-grid-3');
    expect(grid).not.toBeNull();
    expect(grid!.querySelectorAll('.kpi-card')).toHaveLength(6);
  });

  it('shows both WHT USD amount and percentage in one stacked cell', () => {
    const { container } = renderTab([record({ whtAmountUSD: 18, whtRate: 15 })]);
    const whtCell = container.querySelector('tbody tr.trade-row td.col-wht')!;
    expect(whtCell).not.toBeNull();
    expect(whtCell.textContent).toContain('$18.00');
    expect(whtCell.textContent).toContain('15%');
  });

  it('filters dividend rows by remittance status pill and search input', () => {
    const remitted = record({ id: 'd1', symbol: 'AAPL', totalRemittedUSD: 102, remainingToRemitUSD: 0 });
    const unremitted = record({
      id: 'd2',
      symbol: 'NVDA',
      totalRemittedUSD: 0,
      remainingToRemitUSD: 50,
      remittances: [],
    });
    const { container } = renderTab([remitted, unremitted]);

    expect(container.querySelectorAll('tbody tr.trade-row')).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'ยังไม่นำเข้า' }));
    expect(container.querySelectorAll('tbody tr.trade-row')).toHaveLength(1);
    expect(container.querySelector('tbody')!.textContent).toContain('NVDA');

    fireEvent.click(screen.getByRole('button', { name: 'ทั้งหมด' }));
    fireEvent.change(screen.getByPlaceholderText('ค้นหาหุ้นหรือหมายเหตุ...'), { target: { value: 'aapl' } });
    expect(container.querySelectorAll('tbody tr.trade-row')).toHaveLength(1);
    expect(container.querySelector('tbody')!.textContent).toContain('AAPL');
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
    const confirmModal = container.querySelector('.trade-form-overlay') as HTMLElement;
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
    expect(unremittedCard.querySelector('.row-sync-pill')).toHaveTextContent(i18next.t('common:rowSyncing'));
    expect(within(unremittedCard).getByRole('button', { name: i18next.t('dividend:remitBtn') })).toBeDisabled();
    expect(within(unremittedCard).getByRole('button', { name: i18next.t('common:edit') })).toBeDisabled();
    expect(within(unremittedCard).getByRole('button', { name: i18next.t('common:delete') })).toBeDisabled();

    // Expand remitted record on desktop and verify remittance-level pending disables history buttons
    const desktopRows = container.querySelectorAll('.trade-table tbody tr.trade-row');
    fireEvent.click(desktopRows[1]);
    const historyRow = container.querySelector('.remittance-history-row') as HTMLElement;
    expect(within(historyRow).getByRole('button', { name: i18next.t('remittance:docAttach') })).toBeDisabled();
    expect(within(historyRow).getByRole('button', { name: i18next.t('common:delete') })).toBeDisabled();

    // And inside mobile card history
    const remittedCard = cards[1] as HTMLElement;
    const mobileHistory = remittedCard.querySelector('.mobile-remittance-history') as HTMLElement;
    expect(within(mobileHistory).getByRole('button', { name: i18next.t('remittance:docAttach') })).toBeDisabled();
    expect(within(mobileHistory).getByRole('button', { name: i18next.t('common:delete') })).toBeDisabled();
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
        { id: 'r-2025', dividendId: 'd-cross', amountUSD: 40, remitDate: '2025-12-01', remitFxRate: 34, remitTHB: 1360, reportableIncomeTHB: 1360, whtCreditTHB: 240 },
        { id: 'r-2026', dividendId: 'd-cross', amountUSD: 62, remitDate: '2026-02-15', remitFxRate: 35, remitTHB: 2170, reportableIncomeTHB: 2170, whtCreditTHB: 382.94 },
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
    expect(container.querySelector('.trade-form-overlay')).toBeNull();
    expect(onDelete).toHaveBeenCalledWith('d-del');

    onDelete.mockClear();
    const mobileCard = container.querySelector('.trade-cards .trade-card') as HTMLElement;
    fireEvent.click(within(mobileCard).getByRole('button', { name: i18next.t('common:delete') }));
    expect(container.querySelector('.trade-form-overlay')).toBeNull();
    expect(onDelete).toHaveBeenCalledWith('d-del');
  });
});

