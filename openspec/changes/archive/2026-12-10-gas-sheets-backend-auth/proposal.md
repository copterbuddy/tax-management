# Proposal

## Why

The application currently stores all tax ledger data exclusively in browser `localStorage`, which ties data to a single browser, breaks when third-party storage is restricted inside the Google Apps Script (`*.googleusercontent.com`) iframe, and cannot support multiple independent users. Deploying a shared Google Apps Script backend backed by a private central Google Sheet with authentication and row-level authorization allows multiple users to sign up, log in from any device, and manage their own isolated tax records safely while keeping client-side FIFO and dividend tax calculations fast and unchanged.

## What Changes

- Introduce a TypeScript-authored Google Apps Script backend (`gas-backend/`) bundled to `gas-deploy/server.js` and deployed as a single shared Web App (`Execute as: Me`, `Who has access: Anyone`) backed by one private Google Spreadsheet (`SHEET_ID` stored in `PropertiesService.getScriptProperties()`).
- Add self-service user authentication and row-level authorization (`auth.signup`, `auth.login`, `auth.me`, `auth.logout`, `auth.changePassword`, and dev-phase `auth.resetPassword` designed with an extension point for future email OTP verification).
- Add a centralized 8-tab Google Sheets schema (`users`, `sessions`, `trades`, `remittances`, `sale_metadata`, `dividends`, `dividend_remits`, `year_locks`) with `setupSheets()` initialization, Plain Text formatting for date/ID columns, `LockService` write protection, and `CacheService` session caching.
- Add a single-entry GAS RPC endpoint (`api(request)`) exposing `bootstrap.loadAll` and per-entity CRUD / import-safe bulk actions (`trades.*`, `remittances.*`, `saleMeta.*`, `dividends.*`, `dividendRemits.*`, `yearLocks.*`) strictly filtered by server-verified `user_id`.
- Add a frontend `ApiClient` abstraction (`GasApiClient` for GAS runtime + `LocalApiClient` fallback for local dev/Jest), Redux `authSlice`, async ledger thunks with wait-for-server feedback, and localized Login / Sign Up / Forgot Password / Change Password UI (`auth` i18n namespace).
- Keep all pure tax calculation logic in `src/engine/` on the client so FIFO matching, dividend WHT credits, and annual summaries remain fast, deterministic, and single-source-of-truth.

## Capabilities

### New Capabilities

- `gas-user-auth`: Multi-user authentication, session management, password change/reset (dev-phase direct reset with future email-verification hook), and server-enforced row-level authorization in the Google Apps Script backend and React auth UI.
- `gas-sheets-ledger-api`: Single-entry Google Apps Script RPC backend and 8-tab Google Sheets persistence layer for trades, capital-gain remittances, sale metadata, dividends, dividend remittances, and filing year locks, with concurrency locking and import-safe bulk operations.

### Modified Capabilities

- `local-storage-persistence`: Route domain ledger reads/writes through an environment-aware persistence adapter so GAS runtime loads from and writes to the GAS Sheets backend (`Wait-for-Server`), while local dev and Jest tests continue using `localStorage` fallback without breaking existing client-side invariants.
- `app-shell-preferences`: Register the `auth` i18n namespace (`th`/`en`) alongside `common`, `trade`, `remittance`, and `dividend` for localized authentication and account management UI.

## Impact

- **New backend workspace**: `gas-backend/src/` (TypeScript backend modules + Jest unit tests using an `InMemorySheetStore`) and build script outputting `gas-deploy/server.js`.
- **Frontend state & services**: New `src/services/apiClient.ts`, `src/store/authSlice.ts`, async hydration and CRUD thunks in `src/store/tradeSlice.ts`, `src/store/dividendSlice.ts`, and `src/store/filingSlice.ts`.
- **Frontend UI & i18n**: Auth gate wrapper in `src/App.tsx`, Login / Sign Up / Forgot Password / Change Password components, user menu & sign-out controls in `src/components/Dashboard.tsx`, and `src/i18n/locales/{th,en}/auth.json`.
- **Deployment & configuration**: `package.json` build scripts for bundling `gas-backend/` alongside `vite-plugin-singlefile`, and `gas-deploy/` deployment flow via `clasp push` / `clasp deploy` with `Execute as: Me` + `SHEET_ID` in Script Properties.
- **Unchanged core**: `src/engine/` (`fifoEngine.ts`, `dividendEngine.ts`, `filingSummary.ts`) requires zero formula changes.
