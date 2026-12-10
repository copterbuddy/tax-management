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

  it('renders nothing when idle with no recent save', () => {
    const { container } = render(
      <SyncStatusBadge pendingCount={0} lastSavedAt={null} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('shows syncing status with count when pendingCount > 1 and transitions to saved then idle', () => {
    const { rerender, container } = render(
      <SyncStatusBadge pendingCount={2} lastSavedAt={null} />,
    );
    expect(screen.getByRole('status')).toHaveClass('sync-status-syncing');
    expect(screen.getByRole('status').textContent).toContain('2');

    rerender(<SyncStatusBadge pendingCount={0} lastSavedAt={Date.now()} />);
    expect(screen.getByRole('status')).toHaveClass('sync-status-saved');

    act(() => {
      jest.advanceTimersByTime(2100);
    });
    expect(container.firstChild).toBeNull();
  });
});
