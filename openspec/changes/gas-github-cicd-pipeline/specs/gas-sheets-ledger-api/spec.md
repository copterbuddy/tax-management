# gas-sheets-ledger-api Delta Specification

## MODIFIED Requirements

### Requirement: Central Google Sheet stores normalized source records across 8 tabs with text-safe formatting

The backend SHALL persist source records in one private Google Spreadsheet referenced via build-time injected `GAS_SHEET_ID` (with no fallback to `ScriptProperties`) across 8 tabs (`users`, `sessions`, `trades`, `remittances`, `sale_metadata`, `dividends`, `dividend_remits`, `year_locks`) without storing derived FIFO outputs. Date (`YYYY-MM-DD`) and ID columns SHALL use Plain Text (`@`) formatting and normalize date cells on read to avoid timezone shifts.

#### Scenario: Spreadsheet initialization creates all 8 tabs idempotently

- **WHEN** the script owner runs `setupSheets()` against a blank or partially initialized spreadsheet
- **THEN** all missing tabs among the 8 required tabs are created with their header rows and Plain Text formatting on date and ID columns without overwriting existing data

#### Scenario: Missing injected Sheet ID fails fast without ScriptProperties fallback

- **WHEN** `GasSheetStore` is instantiated without an explicit test `spreadsheetId` and build-time `__GAS_SHEET_ID__` is empty
- **THEN** opening the spreadsheet throws `ApiError('INTERNAL_ERROR')` even if `SHEET_ID` exists in `ScriptProperties`
