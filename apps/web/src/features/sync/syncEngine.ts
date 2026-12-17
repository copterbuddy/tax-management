import { registerSyncHandlers } from '../../shared/store/syncRuntime';
import { dividendSyncHandlers } from '../dividends';
import { filingSyncHandlers } from '../filing';
import { remittanceSyncHandlers } from '../remittances';
import { tradeSyncHandlers } from '../trades';

registerSyncHandlers([
  ...tradeSyncHandlers,
  ...remittanceSyncHandlers,
  ...dividendSyncHandlers,
  ...filingSyncHandlers,
]);

export {
  SYNC_OP_REGISTRY,
  applyOpToSnapshot,
  cloneSnapshot,
  drainSyncQueue,
  enqueueOptimisticOp,
  registerSyncHandlers,
  retryFailedSyncOp,
  runBulkSyncAction,
  selectiveReplay,
  setSyncRetryDelaysForTest,
  type BulkSyncAction,
  type EnqueueOptimisticInput,
  type OwningSlice,
  type SnapshotApplyResult,
  type SyncDispatch,
  type SyncOpHandler,
} from '../../shared/store/syncRuntime';
