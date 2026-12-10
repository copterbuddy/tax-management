import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import '../i18n/index';
import { SyncErrorDialog } from './SyncErrorDialog';
import type { SyncFailureNotice } from '../store/syncSlice';

function makeNotice(overrides: Partial<SyncFailureNotice> = {}): SyncFailureNotice {
  return {
    id: 'err_1',
    op: {
      opId: 'op_1',
      kind: 'trade.create',
      entityKey: 'trade:trd_1',
      entityId: 'trd_1',
      label: 'BUY AAPL (10)',
      payload: {} as never,
      attempts: 1,
    },
    rollbackKind: 'removed',
    error: { code: 'LOCK_TIMEOUT', message: 'Busy' },
    retryable: true,
    cascadedLabels: [],
    createdAt: '2026-12-10T00:00:00Z',
    ...overrides,
  };
}

describe('SyncErrorDialog', () => {
  it('renders alertdialog with queue count, cascaded items, and triggers Retry and Dismiss', () => {
    const onRetry = jest.fn();
    const onDismiss = jest.fn();

    render(
      <SyncErrorDialog
        errors={[
          makeNotice({ id: 'err_1', cascadedLabels: ['SELL AAPL (5)'] }),
          makeNotice({ id: 'err_2' }),
        ]}
        onRetry={onRetry}
        onDismiss={onDismiss}
      />,
    );

    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    expect(screen.getByText('SELL AAPL (5)')).toBeInTheDocument();

    const buttons = screen.getAllByRole('button');
    // Retry button is the primary button at the end
    fireEvent.click(buttons[buttons.length - 1]);
    expect(onRetry).toHaveBeenCalledWith('err_1');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onDismiss).toHaveBeenCalledWith('err_1');
  });
});
