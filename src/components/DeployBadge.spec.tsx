import '@testing-library/jest-dom';
import { render } from '@testing-library/react';
import { act } from 'react';
import i18next from '../i18n/index';
import { DeployBadge } from './DeployBadge';

beforeEach(async () => {
  await act(async () => {
    await i18next.changeLanguage('th');
  });
});

describe('DeployBadge', () => {
  it('renders DEV environment with 24h dd/MM/yyyy Asia/Bangkok timestamp and warning class', () => {
    const { container } = render(
      <DeployBadge env="DEV" deployedAt="2026-12-10T05:35:00.000Z" />,
    );
    const badge = container.querySelector('.deploy-badge');
    expect(badge).not.toBeNull();
    expect(badge).toHaveClass('deploy-badge-dev');
    expect(badge!.textContent).toContain('DEV');
    expect(badge!.textContent).toContain('10/12/2026 12:35');
  });

  it('renders PRD environment with neutral class and localized title', async () => {
    await act(async () => {
      await i18next.changeLanguage('en');
    });
    const { container } = render(
      <DeployBadge env="PRD" deployedAt="2026-12-09T17:00:00.000Z" />,
    );
    const badge = container.querySelector('.deploy-badge')!;
    expect(badge).toHaveClass('deploy-badge-prd');
    expect(badge.textContent).toContain('PRD');
    expect(badge.textContent).toContain('10/12/2026 00:00');
    expect(badge.getAttribute('title')).toContain('PRD');
    expect(badge.getAttribute('title')).toContain('10/12/2026 00:00');
  });

  it('falls back to LOCAL without crashing when no props or defines are supplied', () => {
    const { container } = render(<DeployBadge />);
    const badge = container.querySelector('.deploy-badge')!;
    expect(badge).toHaveClass('deploy-badge-local');
    expect(badge.textContent).toContain('LOCAL');
  });
});
