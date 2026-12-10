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
});
