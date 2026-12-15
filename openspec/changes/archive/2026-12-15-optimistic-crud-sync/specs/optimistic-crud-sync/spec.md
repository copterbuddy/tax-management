# Spec Delta

## Purpose

Defines optimistic CRUD execution, three-layer duplicate submission prevention, a serialized FIFO Google Sheets sync queue with rollback and reconciliation, and smooth UX/UI sync feedback.

## ADDED Requirements

### Requirement: Three-layer duplicate submission prevention

All CRUD forms and confirmation dialogs SHALL prevent duplicate submissions by locking submit handlers synchronously with a ref, closing the modal immediately on valid submission, generating new record IDs once on mount rather than on submit, and deduplicating identical pending queue operations.

#### Scenario: Rapid double-click on a create form submits once with a stable draft ID

- **WHEN** a user submits a valid new trade, remittance, dividend, or dividend remittance by double-clicking or pressing Enter rapidly
- **THEN** the synchronous ref guard accepts only the first submission, reuses the mount-generated entity ID, closes the modal immediately, and enqueues at most one operation

#### Scenario: Re-submitting an existing pending operation does not duplicate queue work

- **WHEN** an operation with the same mutation kind and target entity ID is already pending in the sync queue
- **THEN** the queue rejects duplicate enqueueing so the backend never executes duplicate writes

### Requirement: Immediate optimistic UI updates with serialized FIFO background sync

Single-record CRUD mutations SHALL apply immediately to Redux state and recompute FIFO and dividend summaries while enqueuing remote writes into a sequential one-at-a-time FIFO sync queue in GAS runtime, preserving immediate localStorage persistence when running outside GAS.

#### Scenario: Submitting a trade updates UI immediately and syncs sequentially in GAS

- **WHEN** running inside GAS and a user submits a BUY trade followed immediately by a SELL trade on that lot
- **THEN** both trades and updated FIFO summaries render immediately, the modals close right away, and the background queue sends `trades.create` for the BUY trade before sending `trades.create` for the SELL trade

#### Scenario: Parent record and child remittance preserve creation order

- **WHEN** a user adds a SELL trade or dividend and records a remittance on it before background sync completes
- **THEN** the FIFO sync queue completes the parent create RPC before dispatching the child remittance RPC

### Requirement: Automatic backoff retry on transient lock contention and idempotent create conflict handling

When a queued GAS write fails with `LOCK_TIMEOUT`, the sync worker SHALL automatically retry using exponential backoff up to two times with the same entity ID; when a retried create returns `CONFLICT`, the worker SHALL treat it as already persisted without rolling back.

#### Scenario: Transient LOCK_TIMEOUT succeeds on automatic retry

- **WHEN** a queued RPC receives `LOCK_TIMEOUT` on the first attempt and succeeds on the second attempt after backoff
- **THEN** the sync worker advances the confirmed snapshot silently without surfacing an error popup

#### Scenario: Retried create receiving CONFLICT confirms persisted record

- **WHEN** an automatic or user-triggered retry of a create operation sends the original entity ID and the backend returns `CONFLICT`
- **THEN** the worker reconciles or confirms the record as saved without creating a duplicate row or rolling back the UI item

### Requirement: Definite failure rollback with selective replay and cascading dependency cancellation

When a queued write fails definitively on the server, the worker SHALL remove it, cascade-cancel any dependent queued operations that fail validation or reference the failed entity while retaining independent operations, recompute state from the confirmed snapshot keeping active tax years, and surface an error dialog.

#### Scenario: Failed insert rolls back item and preserves active tax year

- **WHEN** a queued create returns `VALIDATION_ERROR`, `FORBIDDEN`, or `INTERNAL_ERROR` (including exhausted `LOCK_TIMEOUT` retries)
- **THEN** the inserted item is removed from Redux state, FIFO/dividend summaries recompute from the confirmed snapshot while keeping `selectedTaxYear` and `displayYear`, and an error dialog notifies the user

#### Scenario: Failed update or delete restores previous confirmed record

- **WHEN** a queued update or delete fails definitively on the server
- **THEN** the pre-mutation record (and any associated remittances on failed trade/dividend deletes) is restored from the confirmed snapshot and an error dialog informs the user

#### Scenario: Failed parent trade cascades to dependent queued SELL while preserving independent dividend

- **WHEN** queued `BUY AAPL` fails definitively while `SELL AAPL` and an independent `Dividend MSFT` are queued behind it
- **THEN** selective replay removes `BUY AAPL` and cascade-cancels `SELL AAPL`, preserves and syncs `Dividend MSFT`, and reports both failed/cancelled items in the error dialog

### Requirement: Uncertain transport failure reconciliation via server bootstrap

When `GasApiClient` encounters a transport failure whose persistence outcome on Google Sheets is unknown, it SHALL tag the error as a transport failure so the sync worker reconciles via `bootstrap.loadAll` before confirming or rolling back state.

#### Scenario: Transport failure after server already saved confirms via bootstrap

- **WHEN** a create RPC succeeds on Google Sheets but `withFailureHandler` triggers due to a dropped connection, tagging `details: { transport: true }`
- **THEN** the sync worker fetches `bootstrap.loadAll`, finds the persisted entity ID on the server, confirms the confirmed snapshot without showing a failure popup, and replays any remaining pending operations

#### Scenario: Transport failure when row is absent triggers rollback and error dialog

- **WHEN** a transport failure triggers `bootstrap.loadAll` reconciliation and the target change is absent from server state
- **THEN** the sync worker treats it as failed, rolls back via selective replay, and opens the error dialog with a Retry option preserving the original entity ID

### Requirement: Drain-then-blocking execution for bulk import and clear-all operations

Destructive and bulk ledger operations (`importTrades`, `clearAllTrades`, `importDividends`, `clearAllDividends`) SHALL wait for any pending sync queue items to drain before invoking the backend and display a blocking busy indicator until confirmed or rejected.

#### Scenario: Bulk CSV import drains pending writes first

- **WHEN** a user triggers `importTrades` or `importDividends` while single-record sync items are still pending
- **THEN** the pending FIFO queue drains first, the bulk operation executes with busy status until the backend responds, and confirmed state replaces the ledger snapshot cleanly

### Requirement: Session expiration, tab unload, and safe sign-out protection

When a queued write receives `UNAUTHORIZED`, the worker SHALL abort remaining queued operations and display the unsaved operation count on the auth screen; the dashboard SHALL also warn on tab unload and drain pending operations before executing Sign Out.

#### Scenario: UNAUTHORIZED aborts remaining queue and reports unsaved count

- **WHEN** a background sync RPC fails with `UNAUTHORIZED` while additional operations remain queued
- **THEN** remaining queued operations are aborted, token and ledgers reset cleanly, and the auth screen surfaces the error along with the number of unsaved operations

#### Scenario: Sign Out drains pending queue and tab unload warns while syncing

- **WHEN** pending sync operations exist and the user clicks Sign Out or attempts to close/reload the browser tab
- **THEN** `beforeunload` prompts browser confirmation while `pendingCount > 0`, and Sign Out waits for the queue to drain before calling `auth.logout`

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
