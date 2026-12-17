# gas-sheets-ledger-api Delta

## MODIFIED Requirements

### Requirement: Central Google Sheet stores normalized source records across 8 tabs with text-safe formatting

The backend SHALL persist normalized source records across the 8 Google Sheet tabs via build-time `GAS_SHEET_ID` using domain-scoped services and per-entity mappers, Plain Text (`@`) formatting, and formula escaping. `SheetStore.readAllRows()` SHALL attach physical 1-based `rowNumber` before blank filtering so writes/deletes never shift onto wrong rows, `deserializeUserRow` SHALL fail closed (`DISABLED`), and `router.ts` SHALL log redacted unexpected exceptions.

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
- **THEN** decoding surfaces a clear error instead of returning `฿0.00`, and `router.ts` logs the redacted error context via `console.error` while returning a sanitized `INTERNAL_ERROR` message

#### Scenario: Missing injected Sheet ID fails fast without ScriptProperties fallback

- **WHEN** `GasSheetStore` is instantiated without an explicit test `spreadsheetId` and build-time `__GAS_SHEET_ID__` is empty
- **THEN** opening the spreadsheet throws `ApiError('INTERNAL_ERROR')` even if `SHEET_ID` exists in `ScriptProperties`

#### Scenario: Interior blank rows never shift updates or deletes onto another user's row

- **WHEN** a sheet tab contains an interior blank row above a target record (simulated in `InMemorySheetStore` and `GasSheetStore`) and `updateRowAt` or `deleteRowNumbers` executes
- **THEN** the backend targets the record's exact physical `rowNumber` and never mutates or deletes an adjacent user's row

#### Scenario: Unknown user status deserializes as DISABLED

- **WHEN** `users.status` contains an empty or unrecognized string
- **THEN** `deserializeUserRow` maps the account to `DISABLED` instead of defaulting open to `ACTIVE`

### Requirement: Trades, capital-gain remittances, and sale metadata support user-scoped CRUD and safe bulk import

The backend SHALL provide trades, remittances, and `saleMeta` endpoints validated through `@tax/contracts` with shared `+ FLOAT_EPS` tolerance parity, `docRef` preservation, and ownership checks. `trades.update` SHALL verify full-set FIFO lot coverage and ensure recorded remittances + `reinvestedUSD` do not exceed updated sale proceeds before persisting changes.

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

#### Scenario: Reducing BUY or SELL trade quantities in trades.update blocks FIFO breakage or remittance overflow

- **WHEN** an authenticated user calls `trades.update` reducing a `BUY` quantity below downstream `SELL` demand or reducing a `SELL` proceeds below recorded remittances + `reinvestedUSD`
- **THEN** the backend rejects the update with `VALIDATION_ERROR` and leaves existing sheet rows untouched

### Requirement: Dividends, dividend remittances, and filing year locks support user-scoped CRUD and merge-safe import

The backend SHALL provide dividends, `dividendRemits`, and advisory `yearLocks` endpoints validated via `@tax/contracts` with `+ FLOAT_EPS` parity. `dividends.importBulk` SHALL build and pre-validate all merged `dividends` and `dividend_remits` rows in memory BEFORE mutating either sheet tab so validation errors never cause torn partial writes.

#### Scenario: Server rejects over-remittance, duplicate remit.id across dividends, and whtRate 100

- **WHEN** concurrent or stale clients attempt to remit past `netAmountUSD + MONEY_TOLERANCE_USD + FLOAT_EPS`, submit `whtRate: 100`, or reuse a `remit.id` across two dividends
- **THEN** the backend rejects the invalid write with `VALIDATION_ERROR`/`CONFLICT` rather than enabling over-claims

#### Scenario: Bulk dividend import merges previously recorded remittances

- **WHEN** an authenticated user calls `dividends.importBulk` containing a dividend ID that already has recorded remittances in `dividend_remits` with `docRef`
- **THEN** existing remittances for that dividend ID are preserved and merged with any incoming remittances (preserving existing `docRef` when incoming omits it)

#### Scenario: Clearing all trades or dividends affects only the caller's rows

- **WHEN** User A calls `trades.clearAll` or `dividends.clearAll`
- **THEN** only rows with `user_id === User A` are deleted and all rows belonging to User B remain intact

#### Scenario: Invalid merged remittance during dividends.importBulk leaves both sheets untouched

- **WHEN** `dividends.importBulk` encounters a cumulative over-remittance or duplicate `remit.id` after merging existing `dividend_remits`
- **THEN** pre-validation throws `VALIDATION_ERROR`/`CONFLICT` before writing either `dividends` or `dividend_remits` sheets (zero torn writes)
