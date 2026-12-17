# local-storage-persistence Delta

## MODIFIED Requirements

### Requirement: Domain data is persisted in localStorage under dedicated keys

Outside GAS, domain state SHALL persist under `tax_tracker_trades`, `tax_tracker_gains`, `tax_tracker_dividends`, and `tax_tracker_year_locks` via Redux `createListenerMiddleware` backed by `shared/lib/storage.ts` (never inside pure slice reducers). Inside GAS, single-record mutations sync sequentially via the queue while bulk actions stay drain-then-blocking, keeping only UI preferences (`tax_tracker_theme`, `tax_tracker_density`, `lang`) in `localStorage`.

#### Scenario: Trade and dividend writes update localStorage immediately

- **WHEN** running outside Google Apps Script and a trade, remittance, dividend, or year lock is added, updated, or deleted
- **THEN** the pure slice reducer updates Redux state without direct `localStorage.setItem` I/O, and the persistence listener middleware writes the updated array or lock map via `shared/lib/storage.ts`

#### Scenario: Domain writes persist to GAS backend with wait-for-server confirmation in GAS runtime

- **WHEN** running inside Google Apps Script and an authenticated user submits a bulk import or clear-all ledger mutation
- **THEN** the client drains pending sync operations, dispatches the GAS RPC action, shows a busy state until `{ ok: true }`, and updates Redux state without storing domain ledger records in `localStorage`

#### Scenario: Failed GAS write preserves previous Redux state and notifies user

- **WHEN** running inside Google Apps Script and a blocking bulk import or clear-all mutation returns `{ ok: false }` (such as `LOCK_TIMEOUT` or `VALIDATION_ERROR`)
- **THEN** the previous confirmed Redux ledger state remains intact and an error notice is displayed so the user can retry

#### Scenario: Single-record GAS writes apply optimistically and sync sequentially

- **WHEN** running inside Google Apps Script and an authenticated user submits a single-record trade, remittance, dividend, or year lock mutation
- **THEN** the modal closes immediately, Redux state and recomputed FIFO/dividend totals update optimistically without storing domain records in `localStorage`, and a serialized FIFO background queue persists the change to the GAS backend

#### Scenario: Failed single-record GAS write rolls back optimistic state and notifies user via error dialog

- **WHEN** running inside Google Apps Script and a queued single-record mutation fails definitively (or fails `bootstrap.loadAll` reconciliation after a transport failure)
- **THEN** Redux state rolls back to the confirmed snapshot replayed without the failed operation (and invalidated dependents), preserves active tax years, and displays a blocking error recovery dialog with retry and close actions

#### Scenario: Slice reducers remain pure while listener middleware persists local mutations

- **WHEN** slice reducers are invoked directly in unit tests or outside GAS
- **THEN** reducers perform zero `localStorage.setItem` side effects and preference keys (`tax_tracker_theme`, `tax_tracker_density`, `lang`) also route through `shared/lib/storage.ts`
