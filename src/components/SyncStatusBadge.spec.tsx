import '@testing-library/jest-dom';
import { act, render, screen } from '@testing-library/react';
import '../i18n/index';
import { SyncStatusBadge } from './SyncStatusBadge';

describe('SyncStatusBadge', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('keeps a stable reserved slot without active status text when idle', () => {
    const { container } = render(
      <SyncStatusBadge pendingCount={0} lastSavedAt={null} />,
    );
    const slot = container.querySelector('.sync-status-slot');
    expect(slot).not.toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('shows syncing status with icon and count when pendingCount > 1 and transitions to saved then idle slot', () => {
    const { rerender, container } = render(
      <SyncStatusBadge pendingCount={2} lastSavedAt={null} />,
    );
    const badge = screen.getByRole('status');
    expect(badge).toHaveClass('sync-status-syncing');
    expect(badge.textContent).toContain('2');
    expect(badge.querySelector('svg[aria-hidden="true"]')).not.toBeNull();

    rerender(<SyncStatusBadge pendingCount={0} lastSavedAt={Date.now()} />);
    expect(screen.getByRole('status')).toHaveClass('sync-status-saved');

    act(() => {
      jest.advanceTimersByTime(2100);
    });
    expect(container.querySelector('.sync-status-slot')).not.toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });
});
