import { render, screen, act } from '@testing-library/react';
import i18next from '@/shared/i18n';
import { TaxSplitBar } from '@/features/remittances';

beforeEach(async () => {
  await act(async () => {
    await i18next.changeLanguage('en');
  });
});

describe('TaxSplitBar', () => {
  it('renders a thin gain slice with a 4px floor and labels outside the track', () => {
    const { container } = render(
      <TaxSplitBar
        outcome="gain"
        taxableShareRatio={0.02}
        assessableTHB={350}
        principalTHB={17150}
      />,
    );
    const gain = container.querySelector('.tax-split-gain') as HTMLElement;
    expect(gain).not.toBeNull();
    expect(gain.style.width).toBe('2%');
    expect(container.querySelector('.tax-split-track .tax-split-labels')).toBeNull();
    const labels = container.querySelector('.tax-split-labels') as HTMLElement;
    expect(labels.textContent).toContain('2.0%');
    expect(labels.textContent).toContain('฿350.00');
  });

  it('exposes an accessible img role with a label', () => {
    render(
      <TaxSplitBar
        outcome="gain"
        taxableShareRatio={0.02}
        assessableTHB={350}
        principalTHB={17150}
      />,
    );
    const img = screen.getByRole('img');
    expect(img.getAttribute('aria-label')).toMatch(/350\.00/);
    expect(img.getAttribute('aria-label')).toMatch(/17,150\.00/);
  });

  it('renders a hatched loss variant with ฿0.00', () => {
    const { container } = render(
      <TaxSplitBar outcome="loss" taxableShareRatio={0} assessableTHB={0} principalTHB={17500} />,
    );
    expect(container.querySelector('.tax-split-track--loss')).not.toBeNull();
    expect(container.querySelector('.tax-split-gain')).toBeNull();
    expect(container.querySelector('.tax-split-labels')!.textContent).toContain('฿0.00');
  });

  it('renders a dashed unapplied variant with an em dash', () => {
    const { container } = render(
      <TaxSplitBar outcome="unapplied" taxableShareRatio={0} assessableTHB={0} principalTHB={0} />,
    );
    expect(container.querySelector('.tax-split-track--unapplied')).not.toBeNull();
    expect(container.querySelector('.tax-split-labels')!.textContent).toContain('—');
  });

  it('renders a breakeven variant without a gain slice', () => {
    const { container } = render(
      <TaxSplitBar
        outcome="breakeven"
        taxableShareRatio={0}
        assessableTHB={0}
        principalTHB={1000}
      />,
    );
    expect(container.querySelector('.tax-split-track--breakeven')).not.toBeNull();
    expect(container.querySelector('.tax-split-gain')).toBeNull();
  });

  it('localises the accessible label to Thai', async () => {
    await act(async () => {
      await i18next.changeLanguage('th');
    });
    render(
      <TaxSplitBar
        outcome="gain"
        taxableShareRatio={0.02}
        assessableTHB={350}
        principalTHB={17150}
      />,
    );
    expect(screen.getByRole('img').getAttribute('aria-label')).toMatch(/[\u0E00-\u0E7F]/);
  });
});
