import '../i18n/index';
import { render, screen, fireEvent } from '@testing-library/react';
import { ConfirmDialog } from './ConfirmDialog';

describe('ConfirmDialog', () => {
  it('invokes onConfirm only once on rapid double-click', () => {
    const onConfirm = jest.fn();
    const onCancel = jest.fn();

    render(
      <ConfirmDialog
        message="Delete item?"
        confirmLabel="Delete"
        cancelLabel="Cancel"
        onConfirm={onConfirm}
        onCancel={onCancel}
        danger
      />,
    );

    const btn = screen.getByRole('button', { name: 'Delete' });
    fireEvent.click(btn);
    fireEvent.click(btn);

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('renders via BaseDialog as role="alertdialog" without inline fixed width and calls onCancel on Escape', () => {
    const onCancel = jest.fn();
    const { container } = render(
      <ConfirmDialog
        message="Delete item?"
        onConfirm={jest.fn()}
        onCancel={onCancel}
      />,
    );

    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    const surface = container.querySelector('.trade-form-modal') as HTMLElement;
    expect(surface).not.toBeNull();
    expect(surface.style.width).toBe('');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
