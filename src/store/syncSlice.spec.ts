import reducer, {
  completeOp,
  createEmptySnapshot,
  dismissSyncError,
  enqueueOp,
  incrementOpAttempts,
  replaceQueueAfterFailure,
  seedConfirmedSnapshot,
  setBulkBusy,
  setInFlightOpId,
  type PendingSyncOp,
  type SyncFailureNotice,
} from './syncSlice';
import { authUnauthorized } from '../../apps/web/src/shared/store/events';

function makeOp(overrides: Partial<PendingSyncOp> = {}): PendingSyncOp {
  return {
    opId: 'op_1',
    kind: 'trade.delete',
    entityKey: 'trade:t1',
    entityId: 't1',
    label: 'Delete AAPL',
    payload: { id: 't1' },
    attempts: 0,
    ...overrides,
  };
}

describe('syncSlice', () => {
  it('enqueues ops, deduplicates identical duplicates, and completes ops', () => {
    let state = reducer(undefined, seedConfirmedSnapshot(createEmptySnapshot()));
    const op1 = makeOp({ opId: 'op_1' });
    const opDup = makeOp({ opId: 'op_2' });

    state = reducer(state, enqueueOp(op1));
    state = reducer(state, enqueueOp(opDup));
    expect(state.queue).toHaveLength(1);

    state = reducer(state, setInFlightOpId('op_1'));
    state = reducer(state, incrementOpAttempts('op_1'));
    expect(state.queue[0].attempts).toBe(1);

    state = reducer(
      state,
      completeOp({
        opId: 'op_1',
        confirmedSnapshot: createEmptySnapshot(),
        now: 123456,
      }),
    );
    expect(state.queue).toHaveLength(0);
    expect(state.inFlightOpId).toBeNull();
    expect(state.lastSavedAt).toBe(123456);
  });

  it('tracks failure notices, dismisses them, toggles bulkBusy, and clears queue on authUnauthorized', () => {
    let state = reducer(undefined, setBulkBusy(true));
    expect(state.bulkBusy).toBe(true);

    const notice: SyncFailureNotice = {
      id: 'err_1',
      op: makeOp(),
      rollbackKind: 'restoredDelete',
      error: { code: 'CONFLICT', message: 'Conflict' },
      retryable: false,
      cascadedLabels: [],
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    state = reducer(
      state,
      replaceQueueAfterFailure({
        queue: [],
        confirmedSnapshot: createEmptySnapshot(),
        failureNotice: notice,
      }),
    );
    expect(state.errorQueue).toHaveLength(1);

    state = reducer(state, dismissSyncError('err_1'));
    expect(state.errorQueue).toHaveLength(0);

    state = reducer(state, enqueueOp(makeOp()));
    state = reducer(state, authUnauthorized({ code: 'UNAUTHORIZED', message: 'Expired' }));
    expect(state.queue).toHaveLength(0);
    expect(state.bulkBusy).toBe(false);
  });
});
