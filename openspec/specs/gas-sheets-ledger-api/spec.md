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

The backend SHALL persist source records in one private Google Spreadsheet referenced via build-time injected `GAS_SHEET_ID` (with no fallback to `ScriptProperties`) across 8 tabs (`users`, `sessions`, `trades`, `remittances`, `sale_metadata`, `dividends`, `dividend_remits`, `year_locks`) without storing derived FIFO outputs. Date (`YYYY-MM-DD`), ID, and ALL user-controlled text columns (`trades.notes`, `remittances.notes`, `remittances.doc_ref`, `sale_metadata.note`, `dividends.notes`, `dividend_remits.notes`, `dividend_remits.doc_ref`) SHALL use Plain Text (`@`) formatting AND escape/unescape leading formula triggers (`=`, `+`, `-`, `@`) so cross-tenant spreadsheet formula injection and leading-zero/date auto-coercion are prevented. Sheet readers SHALL validate header alignment against schema definitions, skip blank rows, handle frozen-row `deleteRowIndices` safely when `maxRows === 2` (never throwing `Cannot delete all non-frozen rows`), surface an explicit error on corrupt `year_locks.figures_json` rather than returning `฿0`, and redact raw unexpected `err.message` details on `INTERNAL_ERROR`.

#### Scenario: Spreadsheet initialization creates all 8 tabs idempotently

- **WHEN** the script owner runs `setupSheets()` against a blank, partially initialized, or header-drifted spreadsheet
- **THEN** all missing tabs among the 8 required tabs are created with their header rows and Plain Text formatting on date, ID, and user text columns without overwriting existing data, and schema header mismatches are detected before positional decoding

#### Scenario: Formula-like or numeric-looking notes never evaluate cross-tenant formulas or corrupt text

- **WHEN** User B submits `notes: '=TEXTJOIN("|", TRUE, users!A2:E100)'`, `"001234"`, `"1/2"`, or `"+500 wire"`
- **THEN** Google Sheets stores the cell safely as literal plain text without evaluating cross-tab formulas or stripping leading zeros, and reads back the exact user string

#### Scenario: Deleting the last non-frozen row does not fail or leave partial cascades

- **WHEN** `remittances` or `sale_metadata` has `maxRows === 2` (header + 1 row) and a delete clears that row
- **THEN** `GasSheetStore.deleteRowIndices` clears content or appends a blank row before deleting rather than throwing `Cannot delete all non-frozen rows`

#### Scenario: Corrupt year_locks figures_json fails explicitly and INTERNAL_ERROR hides internals

- **WHEN** `year_locks.figures_json` contains invalid JSON or an unexpected `SpreadsheetApp` exception occurs
- **THEN** decoding surfaces a clear error instead of returning `฿0.00`, and `router.ts` returns a sanitized `INTERNAL_ERROR` message without leaking spreadsheet IDs

#### Scenario: Missing injected Sheet ID fails fast without ScriptProperties fallback

- **WHEN** `GasSheetStore` is instantiated without an explicit test `spreadsheetId` and build-time `__GAS_SHEET_ID__` is empty
- **THEN** opening the spreadsheet throws `ApiError('INTERNAL_ERROR')` even if `SHEET_ID` exists in `ScriptProperties`

### Requirement: Bootstrap loads all source ledger records for the authenticated user in one request

The backend SHALL provide `bootstrap.loadAll` to return all `trades`, `remittances`, `saleMetadata`, `dividends`, `dividendRemits`, and `yearLocks` belonging solely to `ctx.userId` in a single RPC response so the client can hydrate Redux state and recompute FIFO and dividend summaries locally.

#### Scenario: Bootstrap isolates user data across multiple accounts

- **WHEN** User A and User B both have stored trades, dividends, and year locks and User A calls `bootstrap.loadAll`
- **THEN** the response contains only User A's records across all 6 ledger collections and excludes every record owned by User B

### Requirement: Trades, capital-gain remittances, and sale metadata support user-scoped CRUD and safe bulk import

The backend SHALL provide `trades.create`, `trades.update`, `trades.delete`, `trades.importBulk`, `trades.clearAll`, `remittances.create`, `remittances.update`, `remittances.delete`, `remittances.setDocRef`, and `saleMeta.upsert`. Every write SHALL validate finite positive FX rates (`fx > 0`), calendar dates, `commissionRebateUSD <= totalFees`, BUY `tafFeeUSD === 0`, URL bounds, ownership of parent `sellTradeId` records, and server-side remaining proceeds / reinvested caps (`<= sellRevenueUSD - remitted + MONEY_TOLERANCE_USD`). `trades.delete` SHALL reject deleting a `SELL` trade that has linked remittances or deleting a `BUY` trade that would break user FIFO lot coverage; `trades.update` changing `SELL -> BUY` SHALL reject if remittances exist or clean orphaned `sale_metadata`; `trades.importBulk` SHALL preserve surviving sale remittances and metadata while dropping omitted sales; `remittances.update` SHALL preserve existing `docRef` when omitted; and `saleMeta.upsert` SHALL handle omitted vs cleared `note`/`reinvestedUSD` cleanly without leaving empty rows.

#### Scenario: Deleting a sell trade removes its dependent remittances and metadata

- **WHEN** an authenticated user calls `trades.delete` on an unremitted `SELL` trade that has `sale_metadata`
- **THEN** the trade row and its `sale_metadata` row are removed cleanly while a `SELL` with recorded remittances or a `BUY` needed for FIFO is rejected with `VALIDATION_ERROR`
- **AND** converting an unremitted `SELL` to `BUY` via `trades.update` removes any orphaned `sale_metadata` row

#### Scenario: Remittance update preserves docRef and server enforces balance caps

- **WHEN** `remittances.update` omits `docRef` while updating FX or notes, or `remittances.create` / `saleMeta.upsert` exceeds remaining proceeds
- **THEN** `docRef` is preserved from the existing row and over-budget remittance/reinvested writes return `VALIDATION_ERROR`

#### Scenario: Bulk trade import preserves remittances for surviving sales

- **WHEN** an authenticated user calls `trades.importBulk` with a trade list that retains an existing sell trade ID and omits a removed sell trade ID
- **THEN** the user's trades are replaced with the incoming list, remittances and sale metadata for the retained sell trade are preserved, and remittances for the omitted sell trade are removed

### Requirement: Dividends, dividend remittances, and filing year locks support user-scoped CRUD and merge-safe import

The backend SHALL provide `dividends.create`, `dividends.update`, `dividends.delete`, `dividends.importBulk`, `dividends.clearAll`, `dividendRemits.create`, `dividendRemits.delete`, `dividendRemits.setDocRef`, `yearLocks.lock`, and `yearLocks.unlock`. Dividend writes SHALL enforce `0 <= whtRate < 100` (`netAmountUSD > 0`), finite positive FX (`> 0`), consistent reference THB snapshots, unique `remit.id` values across all dividends, and cumulative remaining-balance caps (`totalRemittedUSD + amountUSD <= netAmountUSD + MONEY_TOLERANCE_USD`) with capped WHT proportions (`<= 1.0`). Deleting a dividend SHALL cascade-delete its `dividend_remits` rows (or stay blocked once remitted per UI/store), `dividends.importBulk` SHALL merge existing remittances cleanly while preserving existing `docRef` when omitted and recomputing WHT credit on parent changes, and `yearLocks.lock` SHALL assert `figures.year === year`.

#### Scenario: Server rejects over-remittance, duplicate remit.id across dividends, and whtRate 100

- **WHEN** concurrent or stale clients attempt to remit past `netAmountUSD + 0.005`, submit `whtRate: 100`, or reuse a `remit.id` across two dividends
- **THEN** the backend rejects the invalid write with `VALIDATION_ERROR`/`CONFLICT` rather than enabling 200% WHT credit claims or orphaned un-deletable rows

#### Scenario: Bulk dividend import merges previously recorded remittances

- **WHEN** an authenticated user calls `dividends.importBulk` containing a dividend ID that already has recorded remittances in `dividend_remits` with `docRef`
- **THEN** existing remittances for that dividend ID are preserved and merged with any incoming remittances (preserving existing `docRef` when incoming omits it)

#### Scenario: Clearing all trades or dividends affects only the caller's rows

- **WHEN** User A calls `trades.clearAll` or `dividends.clearAll`
- **THEN** only rows with `user_id === User A` are deleted and all rows belonging to User B remain intact

### Requirement: Concurrent write operations are serialized with script-level locking

Every write action (`create`, `update`, `delete`, `upsert`, `importBulk`, `clearAll`, `signup`, `login`, `logout`, `changePassword`, `resetPassword`, `lock`, `unlock`) AND multi-tab/cache-backed read actions (`bootstrap.loadAll`, session resolution) SHALL synchronize cleanly under `LockService.getScriptLock()` (releasing in `finally` and returning `LOCK_TIMEOUT` on lock contention). `GasSheetStore.replaceAllRows` SHALL overwrite rows in place and clear only trailing excess rows rather than executing a full-tab `clearContent()` across all users before rewriting.

#### Scenario: Concurrent bootstrap read during bulk import never sees a blanked sheet

- **WHEN** User B executes `trades.importBulk` or `auth.changePassword` (`replaceAllRows`) while User A calls `bootstrap.loadAll` or `auth.me`
- **THEN** `replaceAllRows` never blanks all rows before rewriting, `LockService` serializes reads and writes consistently, and User A never receives an empty ledger or spurious `UNAUTHORIZED`

#### Scenario: Lock contention returns a recoverable timeout error

- **WHEN** a write request cannot acquire the script lock within the configured wait timeout
- **THEN** the backend does not mutate any sheet rows and returns `{ ok: false, error: { code: "LOCK_TIMEOUT" } }`
