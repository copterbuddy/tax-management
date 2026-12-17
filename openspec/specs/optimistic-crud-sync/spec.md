# Spec Delta

## Purpose

Defines optimistic CRUD execution, three-layer duplicate submission prevention, a serialized FIFO Google Sheets sync queue with rollback and reconciliation, and smooth UX/UI sync feedback.

## Requirements

### Requirement: Three-layer duplicate submission prevention

All CRUD forms and confirmation dialogs SHALL prevent duplicate submissions by locking submit handlers synchronously with a ref, closing the modal immediately on valid submission, generating new record IDs once on mount rather than on submit, and deduplicating identical pending queue operations.

#### Scenario: Rapid double-click on a create form submits once with a stable draft ID

- **WHEN** a user submits a valid new trade, remittance, dividend, or dividend remittance by double-clicking or pressing Enter rapidly
- **THEN** the synchronous ref guard accepts only the first submission, reuses the mount-generated entity ID, closes the modal immediately, and enqueues at most one operation

#### Scenario: Re-submitting an existing pending operation does not duplicate queue work

- **WHEN** an operation with the same mutation kind and target entity ID is already pending in the sync queue
- **THEN** the queue rejects duplicate enqueueing so the backend never executes duplicate writes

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

### Requirement: Automatic backoff retry on transient lock contention and idempotent create conflict handling

When a queued GAS write fails with `LOCK_TIMEOUT`, the sync worker SHALL automatically retry using exponential backoff up to two times with the same entity ID; when an **automatic backoff retry** (or uncertain timeout retry) of a create returns `CONFLICT`, the worker SHALL treat it as already persisted without rolling back. However, when a create operation failed with a definite 1st-attempt `CONFLICT` and rolled back, a subsequent **user-triggered manual retry** returning `CONFLICT` again SHALL NOT be treated as idempotent success and SHALL keep the failure reported without committing rejected state.

#### Scenario: Transient LOCK_TIMEOUT succeeds or confirms on automatic backoff CONFLICT

- **WHEN** a queued `*.create` receives `LOCK_TIMEOUT` on attempt 1 and an automatic backoff retry returns `CONFLICT` (because attempt 1 actually committed)
- **THEN** the sync worker confirms the record as saved without rolling back

#### Scenario: Manual retry after a definite CONFLICT does not false-confirm rejected state

- **WHEN** a 1st-attempt `*.create` fails with `CONFLICT`, rolls back, and the user clicks Retry which also receives `CONFLICT`
- **THEN** the sync worker keeps it failed rather than falsely committing the rejected entity into UI and `confirmedSnapshot`

### Requirement: Definite failure rollback with selective replay and cascading dependency cancellation

When a queued write fails definitively on the server, the worker SHALL remove it, cascade-cancel any dependent queued operations that fail validation or reference the failed entity while retaining independent operations, recompute state from the confirmed snapshot keeping active tax years, and surface an error dialog. `applyOpToSnapshot` SHALL enforce parent/balance/FIFO checks for `trade.delete`, `remit.create`, `saleMeta.reinvested`, and `dividendRemit.create`; `toRawDividendRemit` SHALL preserve `notes`; `enqueueOptimisticOp` SHALL persist `replayed.survivingQueue` (or reject invalid queued writes without dispatching broken RPCs) and update pending `(kind, entityId)` payloads cleanly; `Dashboard` SHALL pass `relatedKeys` for parent `sellTradeId` on `remit.*`; and worker loop exits and bulk sync completions SHALL preserve/replay concurrent optimistic operations without stranding queued items.

#### Scenario: Failed insert rolls back item and preserves active tax year

- **WHEN** a queued create returns `VALIDATION_ERROR`, `FORBIDDEN`, or `INTERNAL_ERROR` (including exhausted `LOCK_TIMEOUT` retries)
- **THEN** the inserted item is removed from Redux state, FIFO/dividend summaries recompute from the confirmed snapshot while keeping `selectedTaxYear` and `displayYear`, and an error dialog notifies the user

#### Scenario: Failed parent delete restores state and cancels invalid queued child ops

- **WHEN** `dividendRemit.delete` fails while a queued `dividendRemit.create` depends on the freed balance (or `remit.delete` fails before `saleMeta.reinvested`, or `trade.delete` fails FIFO)
- **THEN** selective replay checks balance/FIFO constraints inside `applyOpToSnapshot`, rolls back invalid dependent queued ops instead of over-remitting or exceeding 100% WHT credit, and preserves valid `notes` via `toRawDividendRemit`

#### Scenario: Failed update or delete restores previous confirmed record

- **WHEN** a queued update or delete fails definitively on the server
- **THEN** the pre-mutation record (and any associated remittances on failed trade/dividend deletes) is restored from the confirmed snapshot and an error dialog informs the user

#### Scenario: Failed parent trade cascades to dependent queued SELL while preserving independent dividend

- **WHEN** queued `BUY AAPL` fails definitively while `SELL AAPL` and an independent `Dividend MSFT` are queued behind it
- **THEN** selective replay removes `BUY AAPL` and cascade-cancels `SELL AAPL`, preserves and syncs `Dividend MSFT`, and reports both failed/cancelled items in the error dialog

#### Scenario: Concurrent subscriber enqueues, rapid same-entity edits, and parent trade locks work safely

- **WHEN** a user edits a remittance while parent `sellTradeId` is locked via `relatedKeys`, submits two distinct edits back-to-back while in-flight, or enqueues during worker completion/bulk execution
- **THEN** no newer edit is silently dropped, no item is stranded in `sync.queue`, and bulk completions respect pending optimistic ops

### Requirement: Uncertain transport failure reconciliation via server bootstrap

When `GasApiClient` encounters a transport failure (or exceeds its bounded RPC timeout or receives a malformed error envelope), it SHALL tag the error appropriately so the sync worker reconciles via `bootstrap.loadAll` across creates, updates (`trade.update`, `remit.update`, `remit.setDocRef`, `saleMeta.reinvested`, `dividend.update`, `dividendRemit.setDocRef`), deletes, and `yearLock.lock` value/timestamp matches before confirming or rolling back state, and SHALL persist any updated `replayed.survivingQueue`.

#### Scenario: Transport failure after server already saved confirms creates, updates, and re-locks accurately

- **WHEN** a `remit.update`, `remit.setDocRef`, `saleMeta.reinvested`, `dividend.update`, or `yearLock.lock` succeeds on Google Sheets before a transport failure
- **THEN** `isOpConfirmedInBootstrap` matches the target server fields/timestamps (never falling through to `default: false` or blind `Boolean(yearLocks[year])`), confirms the snapshot without a false rollback dialog, and saves `replayed.survivingQueue`

#### Scenario: Transport failure when row or update is absent triggers rollback and error dialog

- **WHEN** a transport failure triggers `bootstrap.loadAll` reconciliation and the target change (including a failed re-lock of an already-locked year) is absent from server state
- **THEN** the sync worker treats it as failed, rolls back via selective replay, and opens the error dialog with a Retry option preserving the original entity ID

#### Scenario: Hung GAS RPC times out safely without freezing Sign Out or FIFO queue

- **WHEN** `google.script.run` neither resolves nor rejects within the configured RPC timeout
- **THEN** `GasApiClient` rejects with a timeout transport error so reconciliation and queue progress resume

### Requirement: Drain-then-blocking execution for bulk import and clear-all operations

Destructive and bulk ledger operations (`importTrades`, `clearAllTrades`, `importDividends`, `clearAllDividends`) SHALL wait for any pending sync queue items to drain before invoking the backend, display a blocking busy indicator until confirmed or rejected, merge incoming remittances cleanly during `dividends.importBulk`, and persist locally when running outside GAS mode.

#### Scenario: Bulk CSV import drains pending writes first and preserves incoming dividend remittances

- **WHEN** a user triggers `importTrades` or `importDividends` (with embedded remittances) while single-record sync items are still pending
- **THEN** the pending FIFO queue drains first, the bulk operation executes with busy status until the backend responds, incoming dividend remittances are preserved in confirmed state and Redux, and local-mode calls persist to `localStorage`

### Requirement: Session expiration, tab unload, and safe sign-out protection

When a queued write receives `UNAUTHORIZED`, the worker SHALL abort remaining queued operations and display the unsaved operation count on the auth screen; the dashboard SHALL also warn on tab unload and drain pending operations before executing Sign Out without erasing `unsavedCount` or unacknowledged `SyncErrorDialog` notices, while transient non-`UNAUTHORIZED` `auth.me` errors preserve valid tokens, failed bootstraps clean up unhydrated tokens, and `tokenStorage` respects fallback precedence across `localStorage` and `sessionStorage`.

#### Scenario: UNAUTHORIZED aborts remaining queue and reports unsaved count

- **WHEN** a background sync RPC fails with `UNAUTHORIZED` while additional operations remain queued
- **THEN** remaining queued operations are aborted, token and ledgers reset cleanly, and the auth screen surfaces the error along with the number of unsaved operations (even if triggered near Sign Out)

#### Scenario: Sign Out drains pending queue and preserves error visibility; token storage avoids stale reads

- **WHEN** pending sync operations exist and the user clicks Sign Out, or `localStorage.setItem` throws quota error after `sessionStorage` stores a refreshed token
- **THEN** `beforeunload` warns while `pendingCount > 0`, Sign Out drains before `auth.logout` without silently wiping unacknowledged rollback errors or `UNAUTHORIZED` counts, transient `auth.me` errors do not delete valid tokens, and `getStoredToken()` returns the freshest stored token

### Requirement: Smooth visual sync feedback and scoped row-level locking

The dashboard header SHALL display a fixed-height `SyncStatusBadge` transitioning smoothly between syncing, saved, and idle, while rows with pending sync operations show a subtle syncing indicator and disable only their own edit, delete, and remittance actions while respecting `prefers-reduced-motion`.

#### Scenario: Header badge updates without layout shift and row locks are scoped

- **WHEN** a record is pending sync in GAS mode
- **THEN** `SyncStatusBadge` displays syncing progress smoothly inside a fixed-height container transitioning to a temporary saved state upon completion, only the pending row's edit/delete/remit buttons are disabled with a syncing indicator, and other rows plus Add buttons remain fully interactive

### Requirement: Blocking error recovery dialog with retry and localization

When background sync rolls back one or more operations, `Dashboard` SHALL display a blocking localized `SyncErrorDialog` listing the human-readable item, rollback result, cascaded items, and error reason in a non-overwriting queue with a one-click Retry action and Close button.

#### Scenario: Sequential failures queue in SyncErrorDialog and Retry reuses original entity ID

- **WHEN** two background operations fail back-to-back across tabs
- **THEN** `SyncErrorDialog` retains both error entries in its queue without overwriting, shows localized Thai or English failure and rollback details, and allows retrying retryable operations with their exact original IDs or closing the dialog via button or Escape
