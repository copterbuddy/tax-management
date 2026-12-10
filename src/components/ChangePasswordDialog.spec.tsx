import '@testing-library/jest-dom';
import { render, fireEvent, waitFor, act } from '@testing-library/react';
import i18next from '../i18n/index';
import {
  ChangePasswordDialog,
  type ChangePasswordDialogProps,
} from './ChangePasswordDialog';

function renderDialog(overrides: Partial<ChangePasswordDialogProps> = {}) {
  const props: ChangePasswordDialogProps = {
    onSubmit: jest.fn(),
    onCancel: jest.fn(),
    ...overrides,
  };
  const utils = render(<ChangePasswordDialog {...props} />);
  return { ...utils, props };
}

beforeEach(async () => {
  await act(async () => {
    await i18next.changeLanguage('en');
  });
});

describe('ChangePasswordDialog', () => {
  it('renders current password plus two new password confirmation inputs', () => {
    const { container } = renderDialog();
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    expect(container.querySelectorAll('input[type="password"]')).toHaveLength(3);
  });

  it('validates required current password, minimum length, and matching confirmation', async () => {
    const onSubmit = jest.fn();
    const { container } = renderDialog({ onSubmit });

    // Empty submit
    fireEvent.click(container.querySelector('button[type="submit"]')!);
    await waitFor(() => {
      expect(container.textContent).toContain(i18next.t('auth:currentPasswordRequired'));
      expect(container.textContent).toContain(i18next.t('auth:passwordMinLength'));
    });
    expect(onSubmit).not.toHaveBeenCalled();

    // Mismatched confirmation
    fireEvent.change(container.querySelector('#change-current-password')!, {
      target: { value: 'oldpass123' },
    });
    fireEvent.change(container.querySelector('#change-new-password')!, {
      target: { value: 'newpass123' },
    });
    fireEvent.change(container.querySelector('#change-confirm-password')!, {
      target: { value: 'mismatch123' },
    });
    fireEvent.click(container.querySelector('button[type="submit"]')!);

    await waitFor(() => {
      expect(container.textContent).toContain(i18next.t('auth:passwordMismatch'));
    });
    expect(onSubmit).not.toHaveBeenCalled();

    // Matching new password submits
    fireEvent.change(container.querySelector('#change-confirm-password')!, {
      target: { value: 'newpass123' },
    });
    fireEvent.click(container.querySelector('button[type="submit"]')!);

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        currentPassword: 'oldpass123',
        newPassword: 'newpass123',
      });
    });
  });

  it('cancels on Cancel click, Escape key, and overlay click unless loading', () => {
    const onCancel = jest.fn();
    const { container, rerender } = renderDialog({ onCancel });

    fireEvent.click(container.querySelector('.btn-secondary')!);
    expect(onCancel).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(2);

    fireEvent.click(container.querySelector('.trade-form-overlay')!);
    expect(onCancel).toHaveBeenCalledTimes(3);

    // While loading, Escape and overlay clicks are ignored and submit is disabled
    onCancel.mockClear();
    rerender(
      <ChangePasswordDialog
        onSubmit={jest.fn()}
        onCancel={onCancel}
        loading={true}
        error="Wrong current password"
      />,
    );

    expect(container.querySelector('.validation-error[role="alert"]')?.textContent).toBe(
      'Wrong current password',
    );
    expect(container.querySelector('button[type="submit"]')).toBeDisabled();

    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.click(container.querySelector('.trade-form-overlay')!);
    expect(onCancel).not.toHaveBeenCalled();
  });
});

