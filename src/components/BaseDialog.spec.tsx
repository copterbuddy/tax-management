import i18next from '../i18n/index';
import { act } from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { BaseDialog } from './BaseDialog';

function DialogHarness({ role = 'dialog' as 'dialog' | 'alertdialog' }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <div>
      <button ref={triggerRef} type="button" onClick={() => setOpen(true)}>
        Open Dialog
      </button>
      <BaseDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Dialog Title"
        role={role}
        size="sm"
        returnFocusRef={triggerRef}
        footer={
          <>
            <button type="button" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="button" onClick={() => setOpen(false)}>
              Confirm
            </button>
          </>
        }
      >
        <input type="text" aria-label="First Field" />
      </BaseDialog>
    </div>
  );
}

describe('BaseDialog', () => {
  beforeEach(async () => {
    await act(async () => {
      await i18next.changeLanguage('en');
    });
  });
  it('renders nothing when open is false', () => {
    render(
      <BaseDialog open={false} onClose={jest.fn()} title="Hidden">
        <p>Body</p>
      </BaseDialog>,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('sets role, aria-modal, aria-labelledby, sticky header/footer classes, and no inline width style', () => {
    const { container } = render(
      <BaseDialog
        open={true}
        onClose={jest.fn()}
        title="Accessible Title"
        role="alertdialog"
        size="md"
        footer={<button type="button">Done</button>}
      >
        <p>Content</p>
      </BaseDialog>,
    );

    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    const titleId = dialog.getAttribute('aria-labelledby');
    expect(titleId).toBeTruthy();
    expect(container.querySelector(`#${CSS.escape(titleId!)}`)?.textContent).toBe(
      'Accessible Title',
    );

    expect(container.querySelector('.dialog-header')).not.toBeNull();
    expect(container.querySelector('.dialog-body')).not.toBeNull();
    expect(container.querySelector('.dialog-footer')).not.toBeNull();

    const surface = container.querySelector('.dialog-surface') as HTMLElement;
    expect(surface).not.toBeNull();
    expect(surface.style.width).toBe('');
  });

  it('traps Tab and Shift+Tab inside the dialog and restores focus to trigger on Escape', () => {
    const { container } = render(<DialogHarness />);
    const trigger = screen.getByRole('button', { name: 'Open Dialog' });
    trigger.focus();
    fireEvent.click(trigger);

    const surface = container.querySelector('.dialog-surface') as HTMLElement;
    expect(surface.contains(document.activeElement)).toBe(true);

    const closeBtn = screen.getByRole('button', { name: /close/i });
    const confirmBtn = screen.getByRole('button', { name: 'Confirm' });

    confirmBtn.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(closeBtn);

    closeBtn.focus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(confirmBtn);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('dismisses on backdrop overlay click but ignores clicks inside the surface', () => {
    const onClose = jest.fn();
    const { container } = render(
      <BaseDialog open={true} onClose={onClose} title="Backdrop Test">
        <p>Body</p>
      </BaseDialog>,
    );

    fireEvent.click(container.querySelector('.dialog-surface')!);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(container.querySelector('.dialog-overlay')!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders cleanly with zero .trade-* classes by default', () => {
    const { container } = render(
      <BaseDialog open={true} onClose={jest.fn()} title="Clean Dialog">
        <p>Body</p>
      </BaseDialog>,
    );

    expect(container.querySelectorAll('[class*="trade-"]')).toHaveLength(0);
  });
});
