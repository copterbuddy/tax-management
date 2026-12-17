import type { UnknownAction } from '@reduxjs/toolkit';
import type { ApiClient, ApiResponse, BootstrapData } from '../../../../../src/services/apiTypes';
import type {
  ConfirmedLedgerSnapshot,
  PendingSyncOp,
  RollbackOutcomeKind,
  SyncOpKind,
  SyncOpPayloadMap,
} from '../../../../../src/store/syncSlice';

export type OwningSlice = 'trade' | 'dividend' | 'filing';

export type SyncDispatch = (action: UnknownAction) => unknown;

export type SnapshotApplyResult =
  { ok: true; next: ConfirmedLedgerSnapshot } | { ok: false; reason: string };

export interface SyncOpHandler<K extends SyncOpKind = SyncOpKind> {
  kind: K;
  owningSlices: readonly OwningSlice[];
  rollbackKind: RollbackOutcomeKind;
  isCreate?: boolean;
  applyToSnapshot: (
    next: ConfirmedLedgerSnapshot,
    payload: SyncOpPayloadMap[K],
  ) => SnapshotApplyResult;
  applyLocal: (dispatch: SyncDispatch, payload: SyncOpPayloadMap[K]) => void;
  executeRpc: (client: ApiClient, payload: SyncOpPayloadMap[K]) => Promise<ApiResponse<unknown>>;
  verifyInBootstrap: (
    payload: SyncOpPayloadMap[K],
    data: BootstrapData,
    entityId: string,
  ) => boolean;
  dependsOn: (payload: SyncOpPayloadMap[K], failedOp: PendingSyncOp) => boolean;
}

export function approxEqual(a: number | undefined, b: number | undefined): boolean {
  if (a === undefined && b === undefined) return true;
  if (a === undefined || b === undefined) return false;
  return Math.abs(a - b) <= 1e-6;
}
