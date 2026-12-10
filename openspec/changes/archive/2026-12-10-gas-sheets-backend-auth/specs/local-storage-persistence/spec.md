# local-storage-persistence Delta Specification

## MODIFIED Requirements

### Requirement: Domain data is persisted in localStorage under dedicated keys

When running outside Google Apps Script (local development and unit tests), the application SHALL persist domain state in browser `localStorage` under `tax_tracker_trades` (trades), `tax_tracker_gains` (realized gains and capital-gain remittances), `tax_tracker_dividends` (dividend records and dividend remittances), and `tax_tracker_year_locks` (filed year locks). When running inside Google Apps Script (`window.google.script.run` is present), domain data SHALL be hydrated from and persisted to the GAS Sheets backend via the `ApiClient` adapter using wait-for-server writes, while UI preferences (`tax_tracker_theme` and `lang`) remain in `localStorage`.

#### Scenario: Trade and dividend writes update localStorage immediately

- **WHEN** running outside Google Apps Script and a trade, remittance, dividend, or year lock is added, updated, or deleted
- **THEN** the updated array or lock map is serialized to its corresponding `localStorage` key

#### Scenario: Domain writes persist to GAS backend with wait-for-server confirmation in GAS runtime

- **WHEN** running inside Google Apps Script and an authenticated user submits a trade, remittance, dividend, or year lock mutation
- **THEN** the client dispatches the corresponding GAS RPC action, shows a saving state until the server confirms `{ ok: true }`, and updates Redux state and recomputed FIFO/dividend totals without storing domain ledger records in `localStorage`

#### Scenario: Failed GAS write preserves previous Redux state and notifies user

- **WHEN** running inside Google Apps Script and a domain mutation returns `{ ok: false }` (such as `LOCK_TIMEOUT` or `VALIDATION_ERROR`)
- **THEN** the Redux ledger state remains unchanged and an error toast is displayed so the user can retry without losing form input
