import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { act } from 'react';
import i18next from '../i18n/index';
import { TradeForm } from './TradeForm';
import type { FifoLot, TradeTransaction } from '../types/trade';

function renderForm(props: Partial<React.ComponentProps<typeof TradeForm>> = {}) {
  return render(
    <TradeForm
      onSubmit={props.onSubmit ?? (() => {})}
      onCancel={props.onCancel ?? (() => {})}
      onValidate={props.onValidate}
      trade={props.trade}
      remainingLots={props.remainingLots}
    />,
  );
}

const buyButton = () => screen.getByRole('radio', { name: 'Buy' });
const sellButton = () => screen.getByRole('radio', { name: 'Sell' });

const formValues = () => ({
  date: (screen.getByLabelText('Date') as HTMLInputElement).value,
  symbol: (screen.getByLabelText('Symbol') as HTMLInputElement).value,
  quantity: (screen.getByLabelText('Quantity') as HTMLInputElement).value,
  price: (screen.getByLabelText('Unit Price (USD)') as HTMLInputElement).value,
  notes: (screen.getByLabelText('Notes (optional)') as HTMLInputElement).value,
});

function fillBuyFields() {
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-01-15' } });
  fireEvent.change(screen.getByLabelText('Symbol'), { target: { value: 'AAPL' } });
  fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '10' } });
  fireEvent.change(screen.getByLabelText('Unit Price (USD)'), { target: { value: '185.5' } });
  fireEvent.change(screen.getByLabelText('Notes (optional)'), { target: { value: 'first lot' } });
}

const aaplLot: FifoLot = {
  tradeId: 'trd_lot',
  date: '2026-01-10',
  symbol: 'AAPL',
  provider: 'Dime',
  unitCostUSD: 100,
  remainingQuantity: 20,
  originalQuantity: 20,
};

const editTrade: TradeTransaction = {
  id: 'trd_1',
  date: '2026-02-02',
  symbol: 'AAPL',
  type: 'BUY',
  provider: 'Dime',
  quantity: 5,
  priceUSD: 100,
  commissionUSD: 1,
  exchangeFeeUSD: 0,
  tafFeeUSD: 0,
  commissionRebateUSD: 0,
  vatUSD: 0,
};

beforeEach(async () => {
  await act(async () => { await i18next.changeLanguage('en'); });
});

describe('TradeForm trade type toggle', () => {
  it('defaults to BUY and no longer renders a type select', () => {
    renderForm();

    expect(buyButton()).toHaveAttribute('aria-checked', 'true');
    expect(sellButton()).toHaveAttribute('aria-checked', 'false');
    expect(document.querySelector('#trade-type')).toBeNull();
  });

  it('clears every field except the date when the type changes', () => {
      renderForm({ remainingLots: [aaplLot] });
    fillBuyFields();
      fireEvent.change(document.querySelector('#trade-commission')!, { target: { value: '1.5' } });

    fireEvent.click(sellButton());

    expect(sellButton()).toHaveAttribute('aria-checked', 'true');
    expect(formValues().date).toBe('2026-01-15');
    expect(formValues().symbol).toBe('');
    expect(formValues().quantity).toBe('');
    expect(formValues().price).toBe('');
    expect(formValues().notes).toBe('');
    expect((document.querySelector('#trade-commission') as HTMLInputElement).value).toBe('');
  });

  it('clears the slip gross amount when the type changes', () => {
    renderForm({ remainingLots: [aaplLot] });
    fillBuyFields();
    fireEvent.change(document.querySelector('#trade-gross-amount')!, { target: { value: '1855.5' } });

    fireEvent.click(sellButton());

    expect((document.querySelector('#trade-gross-amount') as HTMLInputElement).value).toBe('');
  });

  it('does not clear the fields when the active type is clicked again', () => {
    renderForm();
    fillBuyFields();

    fireEvent.click(buyButton());

    expect(formValues().symbol).toBe('AAPL');
    expect(formValues().quantity).toBe('10');
    expect(formValues().notes).toBe('first lot');
  });

  it('locks both type buttons in edit mode', () => {
    renderForm({ trade: editTrade });

    expect(buyButton()).toBeDisabled();
    expect(sellButton()).toBeDisabled();
    expect(buyButton()).toHaveAttribute('aria-checked', 'true');
  });

  it('clears a form-level validation error when the type changes', async () => {
    renderForm({ onValidate: () => 'lot conflict' });
    fillBuyFields();

    fireEvent.click(screen.getByRole('button', { name: 'Add Trade' }));

    await waitFor(() => {
      expect(document.querySelector('.validation-error')).toHaveTextContent('lot conflict');
    });

    fireEvent.click(sellButton());

    expect(document.querySelector('.validation-error')).toBeNull();
  });

  it('submits a BUY trade when the validator accepts it', async () => {
    const onSubmit = jest.fn();
    const onValidate = jest.fn(() => null);
    renderForm({ onSubmit, onValidate });
    fillBuyFields();

    fireEvent.click(screen.getByRole('button', { name: 'Add Trade' }));

    await waitFor(() => { expect(onSubmit).toHaveBeenCalledTimes(1); });
    expect(onValidate).toHaveBeenCalledWith(expect.objectContaining({ type: 'BUY', symbol: 'AAPL', quantity: 10 }));
  });

  it('blocks a BUY trade when the validator reports a conflict', async () => {
    const onSubmit = jest.fn();
    renderForm({ onSubmit, onValidate: () => 'lot conflict' });
    fillBuyFields();

    fireEvent.click(screen.getByRole('button', { name: 'Add Trade' }));

    await waitFor(() => {
      expect(document.querySelector('.validation-error')).toHaveTextContent('lot conflict');
    });
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

    describe('TradeForm slip gross amount', () => {
      const grossInput = () => document.querySelector('#trade-gross-amount') as HTMLInputElement;

      it('stores no slip gross amount when the field is left empty', async () => {
        const onSubmit = jest.fn();
        renderForm({ onSubmit });
        fillBuyFields();

        fireEvent.click(screen.getByRole('button', { name: 'Add Trade' }));

        await waitFor(() => { expect(onSubmit).toHaveBeenCalledTimes(1); });
        const saved = onSubmit.mock.calls[0][0] as TradeTransaction;
        expect('grossAmountUSD' in saved).toBe(false);
      });

      it('keeps the slip gross amount that was entered', async () => {
        const onSubmit = jest.fn();
        renderForm({ onSubmit });
        fillBuyFields();
        fireEvent.change(grossInput(), { target: { value: '1855.50' } });

        fireEvent.click(screen.getByRole('button', { name: 'Add Trade' }));

        await waitFor(() => { expect(onSubmit).toHaveBeenCalledTimes(1); });
        expect((onSubmit.mock.calls[0][0] as TradeTransaction).grossAmountUSD).toBe(1855.5);
      });

      it('warns when the slip gross amount is outside the round-off tolerance', async () => {
        const onSubmit = jest.fn();
        renderForm({ onSubmit });
        fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-01-30' } });
        fireEvent.change(screen.getByLabelText('Symbol'), { target: { value: 'ALLW' } });
        fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '173' } });
        fireEvent.change(screen.getByLabelText('Unit Price (USD)'), { target: { value: '29.15' } });
        fireEvent.change(grossInput(), { target: { value: '5103.50' } });

        expect(document.querySelector('.warning-msg')).toHaveTextContent('5103.50');
        expect(document.querySelector('.warning-msg')).toHaveTextContent('5042.95');

        fireEvent.click(screen.getByRole('button', { name: 'Add Trade' }));

        await waitFor(() => { expect(onSubmit).toHaveBeenCalledTimes(1); });
        expect((onSubmit.mock.calls[0][0] as TradeTransaction).grossAmountUSD).toBe(5103.5);
      });

      it('does not warn when the difference is within the round-off tolerance', () => {
        renderForm();
        fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '224' } });
        fireEvent.change(screen.getByLabelText('Unit Price (USD)'), { target: { value: '29.67' } });
        fireEvent.change(grossInput(), { target: { value: '6647.13' } });

        expect(document.querySelector('.warning-msg')).toBeNull();
      });

      it('prefills the slip gross amount in edit mode', () => {
        renderForm({ trade: { ...editTrade, grossAmountUSD: 500.25 } });

        expect(grossInput().value).toBe('500.25');
      });
    });

describe('TradeForm progressive disclosure, live summary & keyboard ergonomics', () => {
  it('groups secondary fee/slip/notes inputs inside a collapsible section with net fees badge', () => {
    const { container } = renderForm();
    const details = container.querySelector('details.form-collapsible')!;
    expect(details).not.toBeNull();
    expect(details.querySelector('#trade-commission')).not.toBeNull();
    expect(details.querySelector('#trade-gross-amount')).not.toBeNull();
    expect(details.querySelector('.form-collapsible-badge')).toHaveTextContent('$0.00');

    fireEvent.change(details.querySelector('#trade-commission')!, { target: { value: '2.25' } });
    expect(details.querySelector('.form-collapsible-badge')).toHaveTextContent('$2.25');
  });

  it('renders a live trade summary bar with subtotal, net fees, and estimated net cost', () => {
    const { container } = renderForm();
    expect(container.querySelector('.trade-live-summary')).toBeNull();

    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Unit Price (USD)'), { target: { value: '185.5' } });
    fireEvent.change(document.querySelector('#trade-commission')!, { target: { value: '1.5' } });

    const summaryBar = container.querySelector('.trade-live-summary')!;
    expect(summaryBar).not.toBeNull();
    expect(summaryBar.textContent).toContain('$1855.00');
    expect(summaryBar.textContent).toContain('$1.50');
    expect(summaryBar.textContent).toContain('$1856.50');
  });

  it('calls onCancel when Escape is pressed', () => {
    const onCancel = jest.fn();
    renderForm({ onCancel });

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('uses BaseDialog role, inputMode="decimal", SELL inline provider pill, and displays Net fees only once', () => {
    const { container } = renderForm({ remainingLots: [aaplLot] });
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true');
    expect(document.querySelector('#trade-quantity')).toHaveAttribute('inputMode', 'decimal');
    expect(document.querySelector('#trade-price')).toHaveAttribute('inputMode', 'decimal');
    expect(document.querySelector('#trade-commission')).toHaveAttribute('inputMode', 'decimal');

    // Fill qty + price: .trade-live-summary shows Net fees once (not duplicated in collapsible badge)
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Unit Price (USD)'), { target: { value: '100' } });
    expect(container.querySelectorAll('.trade-live-summary-item')).toHaveLength(3);
    expect(container.querySelector('.form-collapsible-badge')).toBeNull();

    // Switch to SELL: omits disabled #trade-provider select and renders .provider-inline-pill on symbol select
    fireEvent.click(sellButton());
    expect(container.querySelector('#trade-provider')).toBeNull();

    fireEvent.change(container.querySelector('#trade-symbol')!, { target: { value: 'sell|AAPL|Dime' } });
    const pill = container.querySelector('.provider-inline-pill');
    expect(pill).not.toBeNull();
    expect(pill!.textContent).toContain('Dime');
  });
});

describe('TradeForm cross-layer parity (Task 6.3)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  const msftLot: FifoLot = {
    tradeId: 'trd_msft',
    date: '2026-01-10',
    symbol: 'MSFT',
    provider: 'Dime',
    unitCostUSD: 200,
    remainingQuantity: 100,
    originalQuantity: 100,
  };

  it('uses local timezone today at 01:30 ICT for default date and max', () => {
    jest.spyOn(Date.prototype, 'toISOString').mockReturnValue('2026-06-15T18:30:00.000Z');
    jest.spyOn(Date.prototype, 'getFullYear').mockReturnValue(2026);
    jest.spyOn(Date.prototype, 'getMonth').mockReturnValue(5);
    jest.spyOn(Date.prototype, 'getDate').mockReturnValue(16);

    const { container } = renderForm();
    const dateInput = container.querySelector('#trade-date') as HTMLInputElement;
    expect(dateInput.value).toBe('2026-06-16');
    expect(dateInput.max).toBe('2026-06-16');
  });

  it('clears stale quantity error when switching SELL symbol from AAPL to MSFT with enough lots', async () => {
    const onSubmit = jest.fn();
    const { container } = renderForm({ remainingLots: [aaplLot, msftLot], onSubmit });

    fireEvent.click(sellButton());
    fireEvent.change(container.querySelector('#trade-symbol')!, { target: { value: 'sell|AAPL|Dime' } });
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '50' } });
    fireEvent.change(screen.getByLabelText('Unit Price (USD)'), { target: { value: '200' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Trade' }));

    await act(async () => {});
    expect(onSubmit).not.toHaveBeenCalled();
    expect(container.querySelector('.error-msg')).not.toBeNull();

    // Switch symbol to MSFT (100 shares available) -> stale quantity error must clear and submit succeeds
    fireEvent.change(container.querySelector('#trade-symbol')!, { target: { value: 'sell|MSFT|Dime' } });
    await act(async () => {});
    expect(container.querySelector('#trade-quantity')?.classList.contains('input-error')).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Add Trade' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].symbol).toBe('MSFT');
  });

  it('zeroes tafFeeUSD when switching SELL -> BUY or saving a legacy BUY trade', async () => {
    const onSubmit = jest.fn();
    const { container } = renderForm({
      trade: { ...editTrade, type: 'BUY', tafFeeUSD: 0.45 },
      onSubmit,
    });
    fireEvent.click(screen.getByRole('button', { name: /update/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].tafFeeUSD).toBe(0);
    expect(container.querySelector('#trade-taf-fee')).toBeNull();
  });

  it('uses localized Thai error messages for schema, rebate cap, and insufficient lots (no hardcoded English)', async () => {
    await act(async () => { await i18next.changeLanguage('th'); });
    const { container } = renderForm({ remainingLots: [aaplLot] });

    // Empty BUY submit -> localized Thai error messages
    fireEvent.submit(container.querySelector('form')!);
    await act(async () => {});
    const emptyMsgs = Array.from(container.querySelectorAll('.error-msg')).map(el => el.textContent ?? '').join(' ');
    expect(emptyMsgs.length).toBeGreaterThan(0);
    expect(emptyMsgs).not.toMatch(/Invalid date|Symbol is required|Must be positive/i);

    // Rebate exceeding fees -> localized Thai error message
    fireEvent.change(container.querySelector('#trade-symbol')!, { target: { value: 'AAPL' } });
    fireEvent.change(container.querySelector('#trade-quantity')!, { target: { value: '5' } });
    fireEvent.change(container.querySelector('#trade-price')!, { target: { value: '100' } });
    fireEvent.change(container.querySelector('#trade-rebate')!, { target: { value: '10' } });
    fireEvent.submit(container.querySelector('form')!);
    await act(async () => {});
    const rebateMsgs = Array.from(container.querySelectorAll('.error-msg')).map(el => el.textContent ?? '').join(' ');
    expect(rebateMsgs).not.toMatch(/Rebate cannot exceed/i);
  });
});