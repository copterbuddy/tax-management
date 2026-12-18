import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import '@/shared/i18n';
import { Toast } from './Toast';

describe('Toast roles, dismissal & pause-on-hover/focus timer', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('uses role="alert" for warnings/errors and role="status" for info, and dismisses on close button', () => {
    const onDismiss = jest.fn();
    const { rerender } = render(
      <Toast notice={{ message: 'Watch out', variant: 'warning' }} onDismiss={onDismiss} />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Watch out');

    rerender(<Toast notice={{ message: 'Saved', variant: 'info' }} onDismiss={onDismiss} />);
    expect(screen.getByRole('status')).toHaveTextContent('Saved');

    fireEvent.click(screen.getByRole('button'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('auto-dismisses after 5000ms when uninterrupted', () => {
    const onDismiss = jest.fn();
    render(<Toast notice={{ message: 'Auto close', variant: 'info' }} onDismiss={onDismiss} />);

    act(() => {
      jest.advanceTimersByTime(4999);
    });
    expect(onDismiss).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('pauses auto-dismiss on mouse hover and resumes when mouse leaves', () => {
    const onDismiss = jest.fn();
    render(<Toast notice={{ message: 'Hover pause', variant: 'warning' }} onDismiss={onDismiss} />);
    const banner = screen.getByRole('alert');

    act(() => {
      jest.advanceTimersByTime(2000);
    });
    fireEvent.mouseEnter(banner);

    act(() => {
      jest.advanceTimersByTime(6000);
    });
    expect(onDismiss).not.toHaveBeenCalled();

    fireEvent.mouseLeave(banner);
    act(() => {
      jest.advanceTimersByTime(2999);
    });
    expect(onDismiss).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('pauses auto-dismiss on focus and resumes on blur', () => {
    const onDismiss = jest.fn();
    render(<Toast notice={{ message: 'Focus pause', variant: 'error' }} onDismiss={onDismiss} />);
    const banner = screen.getByRole('alert');
    const closeBtn = screen.getByRole('button');

    act(() => {
      jest.advanceTimersByTime(1000);
    });
    fireEvent.focus(closeBtn);

    act(() => {
      jest.advanceTimersByTime(6000);
    });
    expect(onDismiss).not.toHaveBeenCalled();

    fireEvent.blur(banner);
    act(() => {
      jest.advanceTimersByTime(4000);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
