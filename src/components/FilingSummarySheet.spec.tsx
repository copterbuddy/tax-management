import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import i18next from '../i18n/index';
import { FilingSummarySheet } from './FilingSummarySheet';
import type { FilingFigures } from '../engine/filingSummary';

const figures: FilingFigures = {
  year: 2026,
  dividendGrossTHB: 15.94,
  dividendCreditTHB: 2.39,
  capitalGainTHB: 10958.25,
  totalAssessableTHB: 10974.19,
  remittedUSD: 15881.86,
};

beforeEach(async () => {
  await act(async () => {
    await i18next.changeLanguage('th');
  });
});

describe('FilingSummarySheet', () => {
  it('reports the year and the figures a return asks for', () => {
    render(
      <FilingSummarySheet
        figures={figures}
        issues={[]}
        onExport={() => {}}
        onClose={() => {}}
        onLock={() => {}}
        onUnlock={() => {}}
      />,
    );

    expect(screen.getByRole('heading', { name: /2569|2026/ })).toBeInTheDocument();
    expect(screen.getByText('฿15.94')).toBeInTheDocument();
    expect(screen.getAllByText('฿2.39').length).toBeGreaterThan(0);
    expect(screen.getByText('฿10,958.25')).toBeInTheDocument();
    expect(screen.getByText('฿10,974.19')).toBeInTheDocument();
  });

  it('says the year is ready when nothing blocks it', () => {
    render(
      <FilingSummarySheet
        figures={figures}
        issues={[]}
        onExport={() => {}}
        onClose={() => {}}
        onLock={() => {}}
        onUnlock={() => {}}
      />,
    );
    expect(screen.getByText(/พร้อมยื่น/)).toBeInTheDocument();
  });

  it('lists blocking issues instead of the ready line', () => {
    render(
      <FilingSummarySheet
        figures={figures}
        issues={[{ code: 'unapplied', count: 2 }]}
        onExport={() => {}}
        onClose={() => {}}
        onLock={() => {}}
        onUnlock={() => {}}
      />,
    );

    expect(screen.getByText(/2 รายการนำเข้า/)).toBeInTheDocument();
    expect(screen.queryByText(/พร้อมยื่น/)).toBeNull();
  });

  it('translates the issues into English', async () => {
    await act(async () => {
      await i18next.changeLanguage('en');
    });
    render(
      <FilingSummarySheet
        figures={figures}
        issues={[{ code: 'noData', count: 0 }]}
        onExport={() => {}}
        onClose={() => {}}
        onLock={() => {}}
        onUnlock={() => {}}
      />,
    );

    expect(screen.getByText(/No remittances recorded for 2026/)).toBeInTheDocument();
  });

  it('separates withholding tax credit below total assessable income', () => {
    const { container } = render(
      <FilingSummarySheet
        figures={figures}
        issues={[]}
        onExport={() => {}}
        onClose={() => {}}
        onLock={() => {}}
        onUnlock={() => {}}
      />,
    );

    const assessableSection = container.querySelector('.filing-figures')!;
    const creditSection = container.querySelector('.filing-credit-section')!;
    expect(assessableSection).not.toBeNull();
    expect(creditSection).not.toBeNull();
    expect(assessableSection.textContent).not.toContain('฿2.39');
    expect(creditSection.textContent).toContain('฿2.39');
  });

  it('calls export and header close without a duplicate footer Close button', () => {
    const onExport = jest.fn();
    const onClose = jest.fn();
    const { container } = render(
      <FilingSummarySheet
        figures={figures}
        issues={[]}
        onExport={onExport}
        onClose={onClose}
        onLock={() => {}}
        onUnlock={() => {}}
      />,
    );

    const footerButtons = container.querySelectorAll('.form-actions button');
    expect(footerButtons).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: /CSV/ }));
    fireEvent.click(container.querySelector('.btn-close') as HTMLElement);

    expect(onExport).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

// ─── Locked year ────────────────────────────────────────────────────────────

describe('FilingSummarySheet — year lock', () => {
  const locked = { lockedAt: '2027-03-01T10:00:00.000Z', figures };

  it('offers to lock when the year is not locked', () => {
    render(
      <FilingSummarySheet
        figures={figures}
        issues={[]}
        onLock={() => {}}
        onUnlock={() => {}}
        onExport={() => {}}
        onClose={() => {}}
      />,
    );
    expect(screen.getByRole('button', { name: /ล็อกปีนี้/ })).toBeInTheDocument();
  });

  it('reports the lock date and that the figures still match', () => {
    render(
      <FilingSummarySheet
        figures={figures}
        issues={[]}
        locked={locked}
        onLock={() => {}}
        onUnlock={() => {}}
        onExport={() => {}}
        onClose={() => {}}
      />,
    );
    expect(screen.getByText(/2027-03-01/)).toBeInTheDocument();
    expect(screen.getByText(/ยังตรงกับที่ยื่นไว้/)).toBeInTheDocument();
  });

  it('names the field that moved since filing', () => {
    const moved = { ...figures, capitalGainTHB: 11000, totalAssessableTHB: 11015.94 };
    render(
      <FilingSummarySheet
        figures={moved}
        issues={[]}
        locked={locked}
        onLock={() => {}}
        onUnlock={() => {}}
        onExport={() => {}}
        onClose={() => {}}
      />,
    );
    expect(document.querySelector('.filing-lock-warn')?.textContent).toMatch(/กำไรจากเงินลงทุน/);
    expect(screen.queryByText(/ยังตรงกับที่ยื่นไว้/)).toBeNull();
  });

  it('unlocks through the button', () => {
    const onUnlock = jest.fn();
    render(
      <FilingSummarySheet
        figures={figures}
        issues={[]}
        locked={locked}
        onLock={() => {}}
        onUnlock={onUnlock}
        onExport={() => {}}
        onClose={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /ปลดล็อก/ }));
    expect(onUnlock).toHaveBeenCalledTimes(1);
  });

  it('dismisses on Escape key and backdrop click', () => {
    const onClose = jest.fn();
    const { container } = render(
      <FilingSummarySheet
        figures={figures}
        issues={[]}
        onLock={() => {}}
        onUnlock={() => {}}
        onExport={() => {}}
        onClose={onClose}
      />,
    );
    expect(container.querySelector('.dialog-surface .trade-form')).not.toBeNull();
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.click(container.querySelector('.dialog-overlay')!);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('copies formatted filing figures to clipboard and updates button label', () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    render(
      <FilingSummarySheet
        figures={figures}
        issues={[]}
        onLock={() => {}}
        onUnlock={() => {}}
        onExport={() => {}}
        onClose={() => {}}
      />,
    );

    const copyBtn = screen.getByRole('button', { name: /คัดลอกตัวเลข/ });
    fireEvent.click(copyBtn);

    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toContain('2026');
    expect(screen.getByRole('button', { name: /คัดลอกแล้ว/ })).toBeInTheDocument();
  });

  it('orders copied summary lines with total assessable income before withholding tax credit', () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    render(
      <FilingSummarySheet
        figures={figures}
        issues={[]}
        onLock={() => {}}
        onUnlock={() => {}}
        onExport={() => {}}
        onClose={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /คัดลอกตัวเลข/ }));
    const copiedText = writeText.mock.calls[0][0] as string;
    const totalIdx = copiedText.indexOf(i18next.t('common:filingTotal'));
    const creditIdx = copiedText.indexOf(i18next.t('common:filingDividendCredit'));
    expect(totalIdx).toBeGreaterThan(-1);
    expect(creditIdx).toBeGreaterThan(totalIdx);
  });

  it('flags drift warning instead of match when locked snapshot contains NaN', () => {
    const corruptLocked = {
      lockedAt: '2027-03-01T10:00:00.000Z',
      figures: { ...figures, capitalGainTHB: Number.NaN },
    };
    render(
      <FilingSummarySheet
        figures={figures}
        issues={[]}
        locked={corruptLocked}
        onLock={() => {}}
        onUnlock={() => {}}
        onExport={() => {}}
        onClose={() => {}}
      />,
    );

    expect(document.querySelector('.filing-lock-warn')?.textContent).toMatch(/กำไรจากเงินลงทุน/);
    expect(screen.queryByText(/ยังตรงกับที่ยื่นไว้/)).toBeNull();
  });
});
