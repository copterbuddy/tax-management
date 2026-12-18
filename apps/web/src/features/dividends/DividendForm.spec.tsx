import i18next from '@/shared/i18n';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { DividendForm } from './DividendForm';

// ─── Unit test for DividendForm modal display ───────────────────────────────────

describe('DividendForm modal display', () => {
  const mockOnClose = jest.fn();

  beforeEach(async () => {
    mockOnClose.mockClear();
    await act(async () => {
      await i18next.changeLanguage('en');
    });
  });

  test('renders overlay when open=true', () => {
    render(
      <DividendForm
        open={true}
        onClose={mockOnClose}
        onSave={() => {}}
        editRecord={undefined}
        availableSymbols={['AAPL', 'MSFT']}
      />,
    );

    // Modal should have role="dialog"
    const dialog = screen.getByRole('dialog');
    expect(dialog).not.toBeNull();
  });

  test('returns null when open=false', () => {
    render(
      <DividendForm
        open={false}
        onClose={mockOnClose}
        onSave={() => {}}
        editRecord={undefined}
        availableSymbols={[]}
      />,
    );

    // No modal should be rendered
    const dialog = screen.queryByRole('dialog');
    expect(dialog).toBeNull();
  });

  test('clicking modal content does not close modal', () => {
    render(
      <DividendForm
        open={true}
        onClose={mockOnClose}
        onSave={() => {}}
        editRecord={undefined}
        availableSymbols={[]}
      />,
    );

    // Click on the modal content
    const modal = screen.getByRole('dialog');
    fireEvent.click(modal);

    // onClose should NOT be called
    expect(mockOnClose).not.toHaveBeenCalled();
  });

  test('modal has proper accessibility attributes', () => {
    render(
      <DividendForm
        open={true}
        onClose={mockOnClose}
        onSave={() => {}}
        editRecord={undefined}
        availableSymbols={[]}
      />,
    );

    const modal = screen.getByRole('dialog');
    expect(modal).toHaveAttribute('aria-modal', 'true');
  });

  test('date field defaults to today when opening for new dividend', () => {
    render(
      <DividendForm
        open={true}
        onClose={mockOnClose}
        onSave={() => {}}
        editRecord={undefined}
        availableSymbols={[]}
      />,
    );

    const dateInput = screen.getByLabelText(/date/i) as HTMLInputElement;
    const today = new Date().toISOString().split('T')[0];
    expect(dateInput.value).toBe(today);
  });

  test('date field shows editRecord date when editing existing dividend', () => {
    const existingRecord = {
      id: 'div_1',
      date: '2026-03-15',
      symbol: 'AAPL',
      country: 'US' as const,
      grossAmountUSD: 1000,
      whtRate: 15,
      whtAmountUSD: 150,
      netAmountUSD: 850,
      dividendFxRate: 35,
      grossAmountTHB: 35000,
      whtAmountTHB: 5250,
      netAmountTHB: 29750,
      totalRemittedUSD: 0,
      remainingToRemitUSD: 850,
      remittances: [],
    };

    render(
      <DividendForm
        open={true}
        onClose={mockOnClose}
        onSave={() => {}}
        editRecord={existingRecord}
        availableSymbols={[]}
      />,
    );

    const dateInput = screen.getByLabelText(/date/i) as HTMLInputElement;
    expect(dateInput.value).toBe('2026-03-15');
  });

  // ─── Date Validation Tests ──────────────────────────────────────────────

  test('date input has max attribute set to today', () => {
    render(
      <DividendForm
        open={true}
        onClose={mockOnClose}
        onSave={() => {}}
        editRecord={undefined}
        availableSymbols={[]}
      />,
    );

    const dateInput = screen.getByLabelText(/date/i) as HTMLInputElement;
    const today = new Date().toISOString().split('T')[0];
    expect(dateInput.max).toBe(today);
  });

  test('rejects future date with validation error', async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = tomorrow.toISOString().split('T')[0];

    render(
      <DividendForm
        open={true}
        onClose={mockOnClose}
        onSave={() => {}}
        editRecord={undefined}
        availableSymbols={['AAPL']}
      />,
    );

    const dateInput = screen.getByLabelText(/date/i) as HTMLInputElement;
    fireEvent.change(dateInput, { target: { value: tomorrowStr } });

    const saveBtn = screen.getByRole('button', { name: /บันทึก|Save/i });
    fireEvent.click(saveBtn);

    // wait for state update and error render
    await act(async () => {});

    // i18n not configured in test — check for key
    expect(
      screen.getByText(
        /dividend:formDateFutureError|วันที่ได้รับไม่สามารถเลือกเกินวันปัจจุบันได้|Date received cannot be later than today/i,
      ),
    ).toBeInTheDocument();
    expect(mockOnClose).not.toHaveBeenCalled();
  });

  test('accepts today as valid date', async () => {
    const today = new Date().toISOString().split('T')[0];

    render(
      <DividendForm
        open={true}
        onClose={mockOnClose}
        onSave={() => {}}
        editRecord={undefined}
        availableSymbols={['AAPL']}
      />,
    );

    const dateInput = screen.getByLabelText(/date/i) as HTMLInputElement;
    expect(dateInput.value).toBe(today);

    const symbolSelect = screen.getByLabelText(/symbol/i) as HTMLSelectElement;
    fireEvent.change(symbolSelect, { target: { value: 'AAPL' } });

    const grossInput = screen.getByLabelText(/gross|จำนวนเงินปันผล/i) as HTMLInputElement;
    fireEvent.change(grossInput, { target: { value: '100' } });

    const fxInput = screen.getByLabelText(/fx|fx rate/i) as HTMLInputElement;
    fireEvent.change(fxInput, { target: { value: '35' } });

    const saveBtn = screen.getByRole('button', { name: /บันทึก|Save/i });
    fireEvent.click(saveBtn);

    await act(async () => {});

    expect(
      screen.queryByText(
        /วันที่ได้รับไม่สามารถเลือกเกินวันปัจจุบันได้|Date received cannot be later than today/i,
      ),
    ).not.toBeInTheDocument();
  });

  test('accepts past date as valid', async () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().split('T')[0];

    render(
      <DividendForm
        open={true}
        onClose={mockOnClose}
        onSave={() => {}}
        editRecord={undefined}
        availableSymbols={['AAPL']}
      />,
    );

    const dateInput = screen.getByLabelText(/date/i) as HTMLInputElement;
    fireEvent.change(dateInput, { target: { value: yesterdayStr } });

    const symbolSelect = screen.getByLabelText(/symbol/i) as HTMLSelectElement;
    fireEvent.change(symbolSelect, { target: { value: 'AAPL' } });

    const grossInput = screen.getByLabelText(/gross|จำนวนเงินปันผล/i) as HTMLInputElement;
    fireEvent.change(grossInput, { target: { value: '100' } });

    const fxInput = screen.getByLabelText(/fx|fx rate/i) as HTMLInputElement;
    fireEvent.change(fxInput, { target: { value: '35' } });

    const saveBtn = screen.getByRole('button', { name: /บันทึก|Save/i });
    fireEvent.click(saveBtn);

    await act(async () => {});

    expect(
      screen.queryByText(
        /วันที่ได้รับไม่สามารถเลือกเกินวันปัจจุบันได้|Date received cannot be later than today/i,
      ),
    ).not.toBeInTheDocument();
  });
});

describe('DividendForm RHF + Zod ergonomics and BaseDialog', () => {
  beforeEach(async () => {
    const { default: i18next } = await import('@/shared/i18n');
    await act(async () => {
      await i18next.changeLanguage('en');
    });
  });

  it('starts gross and FX empty with inputMode="decimal" and updates country WHT rate on country change', async () => {
    const { container } = render(
      <DividendForm
        open={true}
        onClose={jest.fn()}
        onSave={jest.fn()}
        availableSymbols={['AAPL']}
      />,
    );

    const gross = container.querySelector('#div-gross') as HTMLInputElement;
    const fx = container.querySelector('#div-fx') as HTMLInputElement;
    const wht = container.querySelector('#div-wht') as HTMLInputElement;

    expect(gross.value).toBe('');
    expect(fx.value).toBe('');
    expect(gross).toHaveAttribute('inputMode', 'decimal');
    expect(fx).toHaveAttribute('inputMode', 'decimal');
    expect(wht).toHaveAttribute('inputMode', 'decimal');
    expect(wht.value).toBe('15');

    fireEvent.change(container.querySelector('#div-country')!, { target: { value: 'SG' } });
    await act(async () => {});
    expect(wht.value).toBe('0');
  });

  it('shows inline .error-msg validation messages in active language on form submit and reacts to language change', async () => {
    const { default: i18next } = await import('@/shared/i18n');
    const onSave = jest.fn();
    const { container } = render(
      <DividendForm open={true} onClose={jest.fn()} onSave={onSave} availableSymbols={['AAPL']} />,
    );

    const form = container.querySelector('form')!;
    expect(form).not.toBeNull();
    fireEvent.submit(form);

    await act(async () => {});
    expect(container.querySelectorAll('.error-msg').length).toBeGreaterThanOrEqual(2);
    expect(onSave).not.toHaveBeenCalled();

    // Reactive country note when switching language without remounting
    await act(async () => {
      await i18next.changeLanguage('th');
    });
    expect(container.textContent).toMatch(/สหรัฐ|ภาษีหัก|US|WHT/);
  });
});

describe('DividendForm cross-layer parity (Task 6.3)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  beforeEach(async () => {
    const { default: i18next } = await import('@/shared/i18n');
    await act(async () => {
      await i18next.changeLanguage('en');
    });
  });

  it('uses local timezone today at 01:30 ICT for default date and max', () => {
    jest.spyOn(Date.prototype, 'toISOString').mockReturnValue('2026-06-15T18:30:00.000Z');
    jest.spyOn(Date.prototype, 'getFullYear').mockReturnValue(2026);
    jest.spyOn(Date.prototype, 'getMonth').mockReturnValue(5);
    jest.spyOn(Date.prototype, 'getDate').mockReturnValue(16);

    const { container } = render(
      <DividendForm
        open={true}
        onClose={jest.fn()}
        onSave={jest.fn()}
        availableSymbols={['AAPL']}
      />,
    );
    const dateInput = container.querySelector('#div-date') as HTMLInputElement;
    expect(dateInput.value).toBe('2026-06-16');
    expect(dateInput.max).toBe('2026-06-16');
  });

  it('rejects whtRate = 100 (Decision 2.2) and blocks submission', async () => {
    const onSave = jest.fn();
    const { container } = render(
      <DividendForm open={true} onClose={jest.fn()} onSave={onSave} availableSymbols={['AAPL']} />,
    );

    fireEvent.change(container.querySelector('#div-symbol')!, { target: { value: 'AAPL' } });
    fireEvent.change(container.querySelector('#div-wht')!, { target: { value: '100' } });
    fireEvent.change(container.querySelector('#div-gross')!, { target: { value: '100' } });
    fireEvent.change(container.querySelector('#div-fx')!, { target: { value: '35' } });
    fireEvent.submit(container.querySelector('form')!);

    await act(async () => {});
    expect(onSave).not.toHaveBeenCalled();
    expect(container.querySelectorAll('.error-msg').length).toBeGreaterThanOrEqual(1);
  });

  it('displays non-blocking soft warning for FX outside 20-50 and allows submit', async () => {
    const onSave = jest.fn();
    const { container } = render(
      <DividendForm open={true} onClose={jest.fn()} onSave={onSave} availableSymbols={['AAPL']} />,
    );

    fireEvent.change(container.querySelector('#div-symbol')!, { target: { value: 'AAPL' } });
    fireEvent.change(container.querySelector('#div-gross')!, { target: { value: '100' } });
    fireEvent.change(container.querySelector('#div-fx')!, { target: { value: '60' } });

    expect(container.querySelector('.form-warning[role="status"]')).not.toBeNull();
    fireEvent.submit(container.querySelector('form')!);

    await act(async () => {});
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0].dividendFxRate).toBe(60);
  });

  it('recalculates remainingToRemitUSD cleanly when editing grossAmountUSD or whtRate', async () => {
    const onSave = jest.fn();
    const editRecord = {
      id: 'div_edit',
      date: '2026-03-15',
      symbol: 'AAPL',
      country: 'US' as const,
      grossAmountUSD: 1000,
      whtRate: 15,
      whtAmountUSD: 150,
      netAmountUSD: 850,
      dividendFxRate: 35,
      grossAmountTHB: 35000,
      whtAmountTHB: 5250,
      netAmountTHB: 29750,
      totalRemittedUSD: 500,
      remainingToRemitUSD: 350,
      remittances: [],
    };
    const { container } = render(
      <DividendForm
        open={true}
        onClose={jest.fn()}
        onSave={onSave}
        editRecord={editRecord}
        availableSymbols={['AAPL']}
      />,
    );

    fireEvent.change(container.querySelector('#div-gross')!, { target: { value: '1200' } });
    fireEvent.submit(container.querySelector('form')!);

    await act(async () => {});
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0].netAmountUSD).toBeCloseTo(1020, 2);
    expect(onSave.mock.calls[0][0].remainingToRemitUSD).toBeCloseTo(520, 2);
  });
});
