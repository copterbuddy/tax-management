import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import i18next from '../i18n/index';
import { TabNav } from './TabNav';

describe('TabNav', () => {
  beforeEach(async () => {
    await i18next.changeLanguage('en');
  });

  it('renders all 3 tabs with aria-selected on active tab and triggers onSelect', () => {
    const onSelect = jest.fn();
    render(<TabNav activeTab="dividends" onSelect={onSelect} />);

    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(3);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'false');
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
    expect(tabs[2]).toHaveAttribute('aria-selected', 'false');

    fireEvent.click(tabs[2]);
    expect(onSelect).toHaveBeenCalledWith('remittances');
  });
});
