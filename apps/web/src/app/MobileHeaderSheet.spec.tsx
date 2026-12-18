import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import i18next from '@/shared/i18n';
import { HeaderMenu } from './MobileHeaderSheet';

function MenuHarness({ signedIn = true }: { signedIn?: boolean }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <div>
      <button
        ref={triggerRef}
        type="button"
        className="header-menu-btn"
        onClick={() => setOpen(true)}
      >
        Menu
      </button>
      {open && (
        <HeaderMenu
          authUser={
            signedIn
              ? { userId: 'u1', email: 'alice@example.com', displayName: 'Alice Tax', role: 'USER' }
              : null
          }
          authLoading={false}
          theme="dark"
          density="comfortable"
          currentLang="en"
          onToggleTheme={jest.fn()}
          onToggleDensity={jest.fn()}
          onLangChange={jest.fn()}
          onChangePassword={jest.fn()}
          onSignOut={jest.fn()}
          onClose={() => setOpen(false)}
          returnFocusRef={triggerRef}
        />
      )}
    </div>
  );
}

describe('HeaderMenu / MobileHeaderSheet', () => {
  beforeEach(async () => {
    await i18next.changeLanguage('en');
  });

  it('renders preferences, account actions, and DeployBadge footer', () => {
    const { container } = render(
      <HeaderMenu
        authUser={{
          userId: 'u1',
          email: 'alice@example.com',
          displayName: 'Alice Tax',
          role: 'USER',
        }}
        authLoading={false}
        theme="dark"
        density="comfortable"
        currentLang="en"
        onToggleTheme={jest.fn()}
        onToggleDensity={jest.fn()}
        onLangChange={jest.fn()}
        onChangePassword={jest.fn()}
        onSignOut={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(container.querySelector('.header-menu-panel')).not.toBeNull();
    expect(screen.getByText('Theme')).toBeInTheDocument();
    expect(screen.getByText('Language')).toBeInTheDocument();
    expect(screen.getByText('Density')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change password' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(container.querySelector('.mobile-sheet-footer .deploy-badge')).not.toBeNull();
  });

  it('traps Tab focus inside the open menu and restores focus to trigger on Escape', () => {
    const { container } = render(<MenuHarness />);
    const trigger = screen.getByRole('button', { name: 'Menu' });
    trigger.focus();
    fireEvent.click(trigger);

    const panel = container.querySelector('.header-menu-panel') as HTMLElement;
    const focusables = panel.querySelectorAll<HTMLElement>('button:not(:disabled)');
    expect(focusables.length).toBeGreaterThan(2);
    expect(panel.contains(document.activeElement)).toBe(true);

    const first = focusables[0];
    const last = focusables[focusables.length - 1];

    last.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(first);

    first.focus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
