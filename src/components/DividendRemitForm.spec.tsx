import '@testing-library/jest-dom';
import { render, fireEvent } from '@testing-library/react';
import { act } from 'react';
import i18next from '../i18n/index';
import { DividendRemitForm } from './DividendRemitForm';

describe('DividendRemitForm submit button state', () => {
  const mockOnClose = jest.fn();
  const mockOnRemit = jest.fn();

  const dividend = {
    id: 'div-1',
    date: '2026-09-01',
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
    notes: '',
  };

  function getSubmitButton(container: HTMLElement) {
    return container.querySelector('.btn-primary') as HTMLButtonElement;
  }

  beforeEach(() => {
    mockOnClose.mockClear();
    mockOnRemit.mockClear();
  });

  test('submit disabled when amount is 0', () => {
    const { container } = render(
      <DividendRemitForm
        open={true}
        onClose={mockOnClose}
        onRemit={mockOnRemit}
        dividend={dividend}
      />,
    );
    expect(getSubmitButton(container)).toHaveAttribute('disabled');
  });

  test('submit disabled when amount is negative', () => {
    const { container } = render(
      <DividendRemitForm
        open={true}
        onClose={mockOnClose}
        onRemit={mockOnRemit}
        dividend={dividend}
      />,
    );
    fireEvent.change(container.querySelector('#dremit-amount')!, {
      target: { value: '-50' },
    });
    expect(getSubmitButton(container)).toHaveAttribute('disabled');
  });

  test('submit disabled when FX rate is 0', () => {
    const { container } = render(
      <DividendRemitForm
        open={true}
        onClose={mockOnClose}
        onRemit={mockOnRemit}
        dividend={dividend}
      />,
    );
    fireEvent.change(container.querySelector('#dremit-fx')!, {
      target: { value: '0' },
    });
    expect(getSubmitButton(container)).toHaveAttribute('disabled');
  });

  test('submit disabled when date is missing', () => {
    const { container } = render(
      <DividendRemitForm
        open={true}
        onClose={mockOnClose}
        onRemit={mockOnRemit}
        dividend={dividend}
      />,
    );
    fireEvent.change(container.querySelector('#dremit-date')!, {
      target: { value: '' },
    });
    expect(getSubmitButton(container)).toHaveAttribute('disabled');
  });

  test('submit enabled when amount, FX, and date are all valid', () => {
    const { container } = render(
      <DividendRemitForm
        open={true}
        onClose={mockOnClose}
        onRemit={mockOnRemit}
        dividend={dividend}
      />,
    );
    fireEvent.change(container.querySelector('#dremit-amount')!, {
      target: { value: '100' },
    });
    fireEvent.change(container.querySelector('#dremit-fx')!, {
      target: { value: '35' },
    });
    fireEvent.change(container.querySelector('#dremit-date')!, {
      target: { value: '2026-10-10' },
    });
    expect(getSubmitButton(container)).not.toHaveAttribute('disabled');
  });

  test('submit disabled when amount is empty string', () => {
    const { container } = render(
      <DividendRemitForm
        open={true}
        onClose={mockOnClose}
        onRemit={mockOnRemit}
        dividend={dividend}
      />,
    );
    fireEvent.change(container.querySelector('#dremit-amount')!, {
      target: { value: '' },
    });
    expect(getSubmitButton(container)).toHaveAttribute('disabled');
  });
});

  describe('DividendRemitForm pre-flight and close behaviour', () => {
    const dividend = {
      id: 'div-1',
      date: '2026-09-01',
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
      notes: '',
    };

    beforeEach(async () => {
      await act(async () => { await i18next.changeLanguage('en'); });
    });

    function fillAndSubmit(container: HTMLElement, amount: string) {
      fireEvent.change(container.querySelector('#dremit-amount')!, { target: { value: amount } });
      fireEvent.change(container.querySelector('#dremit-fx')!, { target: { value: '35' } });
      fireEvent.change(container.querySelector('#dremit-date')!, { target: { value: '2026-10-10' } });
      fireEvent.click(container.querySelector('.btn-primary')!);
    }

    it('shows the engine reason and does not submit when the amount exceeds the balance', async () => {
      const onRemit = jest.fn();
      const onClose = jest.fn();
      const { container } = render(
        <DividendRemitForm open={true} onClose={onClose} onRemit={onRemit} dividend={dividend} />,
      );

      fillAndSubmit(container, '900');

      await act(async () => {});
      const banner = container.querySelector('.form-error-banner');
      expect(banner).not.toBeNull();
      expect(banner!.textContent).toContain('850.00');
      expect(onRemit).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    });

    it('keeps the dialog open with an inline message when the submit prop returns false', async () => {
      const onRemit = jest.fn(() => false);
      const onClose = jest.fn();
      const { container } = render(
        <DividendRemitForm open={true} onClose={onClose} onRemit={onRemit} dividend={dividend} />,
      );

      fillAndSubmit(container, '100');

      await act(async () => {});
      expect(onRemit).toHaveBeenCalledTimes(1);
      expect(onClose).not.toHaveBeenCalled();
      const banner = container.querySelector('.form-error-banner');
      expect(banner).not.toBeNull();
      expect(banner!.textContent).not.toBe('');
    });

    it('closes when the submit prop accepts the remittance', async () => {
      const onRemit = jest.fn(() => true);
      const onClose = jest.fn();
      const { container } = render(
        <DividendRemitForm open={true} onClose={onClose} onRemit={onRemit} dividend={dividend} />,
      );

      fillAndSubmit(container, '100');

      await act(async () => {});
      expect(onRemit).toHaveBeenCalledWith(
        expect.objectContaining({ dividendId: 'div-1', amountUSD: 100, remitDate: '2026-10-10' }),
      );
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

describe('DividendRemitForm RHF + Zod ergonomics and BaseDialog', () => {
  const dividend = {
    id: 'div-1',
    date: '2026-09-01',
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
    notes: '',
  };

  beforeEach(async () => {
    await act(async () => { await i18next.changeLanguage('en'); });
  });

  it('defaults remitDate to today with max=today, starts numeric inputs empty with inputMode="decimal", and renders accessible BaseDialog', () => {
    const { container } = render(
      <DividendRemitForm open={true} onClose={jest.fn()} onRemit={jest.fn()} dividend={dividend} />,
    );

    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(container.querySelector('form')).not.toBeNull();

    const today = new Date().toISOString().split('T')[0];
    const dateInput = container.querySelector('#dremit-date') as HTMLInputElement;
    expect(dateInput.value).toBe(today);
    expect(dateInput.max).toBe(today);

    const amountInput = container.querySelector('#dremit-amount') as HTMLInputElement;
    const fxInput = container.querySelector('#dremit-fx') as HTMLInputElement;
    expect(amountInput.value).toBe('');
    expect(fxInput.value).toBe('');
    expect(amountInput).toHaveAttribute('inputMode', 'decimal');
    expect(fxInput).toHaveAttribute('inputMode', 'decimal');
  });

  it('submits via form Enter/submit event and localizes engine rejection without substring hacks', async () => {
    const onRemit = jest.fn(() => true);
    const { container } = render(
      <DividendRemitForm open={true} onClose={jest.fn()} onRemit={onRemit} dividend={dividend} />,
    );

    fireEvent.change(container.querySelector('#dremit-amount')!, { target: { value: '900' } });
    fireEvent.change(container.querySelector('#dremit-fx')!, { target: { value: '35' } });
    fireEvent.submit(container.querySelector('form')!);

    await act(async () => {});
    expect(onRemit).not.toHaveBeenCalled();
    expect(container.querySelector('.form-error-banner')?.textContent).toContain('850.00');
  });
});