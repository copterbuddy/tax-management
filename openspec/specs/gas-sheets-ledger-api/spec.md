# gas-sheets-ledger-api Specification

## Purpose

Defines the single-entry Google Apps Script RPC backend and 8-tab central Google Sheets database contract for bootstrapping and performing concurrency-safe, user-scoped CRUD and bulk import operations on tax ledger records.

## Requirements

### Requirement: Single-entry RPC envelope standardizes requests, responses, and error codes

All client-to-backend calls SHALL route through a single global entry point accepting `{ action, token, payload }` and returning either `{ ok: true, data }` or `{ ok: false, error: { code, message, details? } }`. Standardized error codes SHALL include `UNAUTHORIZED`, `FORBIDDEN`, `VALIDATION_ERROR`, `CONFLICT`, `NOT_FOUND`, `LOCK_TIMEOUT`, and `INTERNAL_ERROR`.

#### Scenario: Unknown action returns a structured validation error

- **WHEN** a client sends a request whose `action` is not registered in the router
- **THEN** the backend returns `{ ok: false, error: { code: "VALIDATION_ERROR", message: ... } }` without throwing an unhandled exception

### Requirement: Central Google Sheet stores normalized source records across 8 tabs with text-safe formatting

The backend SHALL persist source records in one private Google Spreadsheet referenced via build-time injected `GAS_SHEET_ID` (with no fallback to `ScriptProperties`) across 8 tabs (`users`, `sessions`, `trades`, `remittances`, `sale_metadata`, `dividends`, `dividend_remits`, `year_locks`) without storing derived FIFO outputs. Date (`YYYY-MM-DD`) and ID columns SHALL use Plain Text (`@`) formatting and normalize date cells on read to avoid timezone shifts.

#### Scenario: Spreadsheet initialization creates all 8 tabs idempotently

- **WHEN** the script owner runs `setupSheets()` against a blank or partially initialized spreadsheet
- **THEN** all missing tabs among the 8 required tabs are created with their header rows and Plain Text formatting on date and ID columns without overwriting existing data

#### Scenario: Missing injected Sheet ID fails fast without ScriptProperties fallback

- **WHEN** `GasSheetStore` is instantiated without an explicit test `spreadsheetId` and build-time `__GAS_SHEET_ID__` is empty
- **THEN** opening the spreadsheet throws `ApiError('INTERNAL_ERROR')` even if `SHEET_ID` exists in `ScriptProperties`

### Requirement: Bootstrap loads all source ledger records for the authenticated user in one request

The backend SHALL provide `bootstrap.loadAll` to return all `trades`, `remittances`, `saleMetadata`, `dividends`, `dividendRemits`, and `yearLocks` belonging solely to `ctx.userId` in a single RPC response so the client can hydrate Redux state and recompute FIFO and dividend summaries locally.

#### Scenario: Bootstrap isolates user data across multiple accounts

- **WHEN** User A and User B both have stored trades, dividends, and year locks and User A calls `bootstrap.loadAll`
- **THEN** the response contains only User A's records across all 6 ledger collections and excludes every record owned by User B

### Requirement: Trades, capital-gain remittances, and sale metadata support user-scoped CRUD and safe bulk import

The backend SHALL provide `trades.create`, `trades.update`, `trades.delete`, `trades.importBulk`, `trades.clearAll`, `remittances.create`, `remittances.update`, `remittances.delete`, `remittances.setDocRef`, and `saleMeta.upsert`. Every write SHALL validate required fields and FX/URL bounds, verify ownership of parent `sellTradeId` records, cascade-delete orphaned remittances and sale metadata when a trade is deleted, and preserve surviving sale remittances and metadata on `trades.importBulk`.

#### Scenario: Deleting a sell trade removes its dependent remittances and metadata

- **WHEN** an authenticated user calls `trades.delete` for a sell trade they own that has linked remittances and sale metadata
- **THEN** the trade row, its linked `remittances` rows, and its `sale_metadata` row are removed while other trades remain intact

#### Scenario: Bulk trade import preserves remittances for surviving sales

- **WHEN** an authenticated user calls `trades.importBulk` with a trade list that retains an existing sell trade ID and omits a removed sell trade ID
- **THEN** the user's trades are replaced with the incoming list, remittances and sale metadata for the retained sell trade are preserved, and remittances for the omitted sell trade are removed

### Requirement: Dividends, dividend remittances, and filing year locks support user-scoped CRUD and merge-safe import

The backend SHALL provide `dividends.create`, `dividends.update`, `dividends.delete`, `dividends.importBulk`, `dividends.clearAll`, `dividendRemits.create`, `dividendRemits.delete`, `dividendRemits.setDocRef`, `yearLocks.lock`, and `yearLocks.unlock`. Deleting a dividend SHALL cascade-delete its `dividend_remits` rows, and `dividends.importBulk` SHALL merge existing remittances for retained dividend IDs so recorded remittances are never wiped by an import.

#### Scenario: Bulk dividend import merges previously recorded remittances

- **WHEN** an authenticated user calls `dividends.importBulk` containing a dividend ID that already has recorded remittances in `dividend_remits`
- **THEN** existing remittances for that dividend ID are preserved and merged with any incoming remittances (with incoming records winning on matching remittance IDs)

#### Scenario: Clearing all trades or dividends affects only the caller's rows

- **WHEN** User A calls `trades.clearAll` or `dividends.clearAll`
- **THEN** only rows with `user_id === User A` are deleted and all rows belonging to User B remain intact

### Requirement: Concurrent write operations are serialized with script-level locking

Every write action (`create`, `update`, `delete`, `upsert`, `importBulk`, `clearAll`, `signup`, `login`, `logout`, `changePassword`, `resetPassword`, `lock`, `unlock`) SHALL acquire `LockService.getScriptLock()` before reading/mutating sheet rows and release the lock in a `finally` block. If the lock cannot be acquired within the timeout window, the backend SHALL return error code `LOCK_TIMEOUT`.

#### Scenario: Lock contention returns a recoverable timeout error

- **WHEN** a write request cannot acquire the script lock within the configured wait timeout
- **THEN** the backend does not mutate any sheet rows and returns `{ ok: false, error: { code: "LOCK_TIMEOUT" } }`
