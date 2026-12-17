# optimistic-crud-sync Delta

## MODIFIED Requirements

### Requirement: Immediate optimistic UI updates with serialized FIFO background sync

Single-record CRUD mutations SHALL apply optimistically to Redux and recompute affected domain summaries via a feature-registered `SyncOpHandler` Registry, enqueuing GAS writes sequentially (while retaining `runBulkSyncAction` for bulk operations and removing 20 unused `*Async` thunks), re-hydrating only touched slices, and sharing cross-slice auth events via `shared/store/events.ts`.

#### Scenario: Submitting a trade updates UI immediately and syncs sequentially in GAS

- **WHEN** running inside GAS and a user submits a BUY trade followed immediately by a SELL trade on that lot
- **THEN** both trades and updated FIFO summaries render immediately, the modals close right away, and the background queue sends `trades.create` for the BUY trade before sending `trades.create` for the SELL trade

#### Scenario: Parent record and child remittance preserve creation order

- **WHEN** a user adds a SELL trade or dividend and records a remittance on it before background sync completes
- **THEN** the FIFO sync queue completes the parent create RPC before dispatching the child remittance RPC

#### Scenario: Registering a new feature sync handler requires zero edits to central syncEngine switches

- **WHEN** a domain feature registers its `SyncOpHandler` (`applyToSnapshot`, `executeRpc`, `verifyInBootstrap`, `dependsOn`, `rollbackKind`) with `syncEngine` and executes a dividend or `docRef` mutation
- **THEN** `syncEngine` executes via the registry without editing central `switch (op.kind)` blocks and re-hydrates only the affected slice(s) while `authUnauthorized` / `appReset` live in `shared/store/events.ts`
