# Design

## Context

See `proposal.md` for motivation and scope, and `specs/` for normative behavioral requirements.

Today, `tax-management` is a React 19 + Redux Toolkit + TypeScript 6 application built via Vite 8 + `vite-plugin-singlefile` into a single `dist/index.html` and deployed to Google Apps Script (`gas-deploy/`) via `clasp`. All tax calculations (`src/engine/fifoEngine.ts`, `src/engine/dividendEngine.ts`, `src/engine/filingSummary.ts`) are pure functions with no DOM or storage dependencies, while `src/store/{tradeSlice,dividendSlice,filingSlice}.ts` synchronously persist to `localStorage`.

Because Google Apps Script Web Apps run inside a sandboxed `*.googleusercontent.com` iframe (where third-party `localStorage` may be restricted) and have distinct execution-identity semantics (`Execute as: Me` vs `Execute as: User`), adding multi-user Google Sheets persistence with authentication requires a server-side backend boundary in GAS paired with an async client adapter.

## Goals / Non-Goals

**Goals:**
- Deploy one shared GAS Web App (`Execute as: Me`, `Who has access: Anyone`) backed by one private central Google Spreadsheet (`SHEET_ID` in `PropertiesService.getScriptProperties()`) that end users cannot open directly in Google Drive.
- Keep `src/engine/` completely pure and client-side so FIFO matching, dividend WHT credits, and tax-year switching remain instantaneous and single-source-of-truth.
- Author the GAS backend in TypeScript (`gas-backend/src/`) sharing domain interfaces from `src/types/trade.ts` and constants from `src/constants.ts`, unit-tested via Jest against an `InMemorySheetStore`, and bundled into `gas-deploy/server.js`.
- Preserve full local development (`npm run dev`) and existing Jest unit tests via a `LocalApiClient` fallback when `window.google.script.run` is absent.
- Design `auth.resetPassword` so switching from dev-phase `DIRECT` mode to `EMAIL_OTP` verification later requires no client/server envelope refactor.

**Non-Goals:**
- Moving FIFO or dividend tax calculation formulas into Google Apps Script.
- Building an Admin management UI or approval queue in this change (the `role` and `status` columns are included in `users` for forward compatibility only).
- Email delivery / OTP verification for password reset (explicitly deferred to a post-dev phase).
- Supporting offline-first conflict resolution / background sync queues.

## Decisions

### D1. Execution Topology: Central Private Sheet + `Execute as: Me` + Custom Auth (Model A)
- **Choice:** Deploy as `Execute as: Me` + `Who has access: Anyone`, with custom Email/Password sign up, opaque session tokens, and row-level `user_id` isolation in one central Google Sheet owned privately by the script owner.
- **Rationale:** Under `Execute as: User`, the script inherits the end user's Drive permissions — accessing a central Sheet would require granting every user Drive Edit permission (exposing all other users' tax records), whereas per-user Sheets in each user's Drive trigger Google's "Unverified App" OAuth warning and cannot support non-Google sign-up or centralized administration.
- **Alternative considered:** Per-user Drive Sheet (`Execute as: User` + `UserProperties` storing each user's `spreadsheetId`). Rejected because the user requires a single shared backend + central Sheet with custom sign-up/authorization.

### D2. Thin GAS Backend vs Fat GAS Backend (Option 1)
- **Choice:** Thin GAS Backend handles Authentication, Authorization, input validation, `LockService` concurrency, and Google Sheets CRUD for source records only. Client-side `src/engine/` continues computing `RealizedGainResult`, `remainingLots`, `taxSummaries`, and dividend THB/WHT totals after hydration and after every confirmed write.
- **Rationale:** Avoids duplicating complex Thai Revenue Code 40(4)(g) FIFO logic across runtimes, preserves existing engine unit tests untouched, and eliminates 0.5–1.5s round-trip latency when switching tax years or tabs.
- **Alternative considered:** Fat GAS Backend computing FIFO on the server. Rejected due to unnecessary round-trip latency on UI filtering/year switching and redundant engine deployment.

### D3. Normalized 8-Tab Sheet Schema (Source Data Only) + Text-Safe Serialization
- **Choice:** Persist 8 normalized tabs (`users`, `sessions`, `trades`, `remittances`, `sale_metadata`, `dividends`, `dividend_remits`, `year_locks`) rather than JSON blobs per user or derived `RealizedGainResult` rows.
  - `users`: `user_id | email | display_name | password_hash | password_salt | role | status | created_at | updated_at`
  - `sessions`: `token_hash | user_id | expires_at | revoked | created_at`
  - `trades`: `id | user_id | date | symbol | type | provider | quantity | price_usd | gross_amount_usd | commission_usd | exchange_fee_usd | taf_fee_usd | commission_rebate_usd | vat_usd | notes | updated_at`
  - `remittances`: `id | user_id | sell_trade_id | amount_usd | remit_date | fx_rate_thb | notes | doc_ref | updated_at`
  - `sale_metadata`: `sell_trade_id | user_id | reinvested_usd | note | updated_at`
  - `dividends`: `id | user_id | date | symbol | country | gross_amount_usd | wht_rate | wht_amount_usd | net_amount_usd | dividend_fx_rate | notes | updated_at`
  - `dividend_remits`: `id | user_id | dividend_id | amount_usd | remit_date | remit_fx_rate | notes | doc_ref | updated_at`
  - `year_locks`: `user_id | tax_year | locked_at | figures_json`
- **Rationale:** Storing raw source rows avoids 50,000-character Google Sheets cell limits on JSON blobs, keeps data inspectable/backupable in Sheets, and ensures `unapplied` flags and FIFO matches are always recomputed accurately by `fifoEngine`. Formatting date/ID columns as Plain Text (`@`) and normalizing `Date` values defensively on read eliminates UTC+7 off-by-one-day bugs.
- **Alternative considered:** Single JSON document cell per user. Rejected due to the 50k char/cell Google Sheets limit and coarse-grained write contention.

### D4. TypeScript Backend (`gas-backend/`) Bundled to `gas-deploy/server.js` (Approach 2)
- **Choice:** Author backend modules in `gas-backend/src/` (`index.ts`, `router.ts`, `crypto.ts`, `authService.ts`, `authzGuard.ts`, `ledgerService.ts`, `sheetRepo.ts`, `schema.ts`) behind a `SheetStore` + `LockProvider` + `CacheProvider` abstraction, and bundle into `gas-deploy/server.js` using Vite/esbuild (IIFE/global output exposing top-level `doGet`, `api`, `setupSheets` functions required by Apps Script's V8 runtime).
- **Rationale:** Reuses TypeScript interfaces from `src/types/trade.ts` and bounds from `src/constants.ts`, prevents schema drift, and enables fast Jest tests (`InMemorySheetStore`) covering auth, ownership isolation, cascade deletes, and import safety without needing a live GAS deployment.
- **Alternative considered:** Plain `.js` files written directly in `gas-deploy/`. Rejected because security-critical auth/ownership logic is harder to test and keep type-aligned without TypeScript + Jest.

### D5. Password Hashing, Session Storage, and Dev-Phase Reset Extension Point
- **Choice:**
  - **Hashing:** Pure-TypeScript PBKDF2-HMAC-SHA256 (10,000 iterations) built atop a `CryptoProvider` (using `Utilities.computeHmacSha256Signature` in GAS and Node `crypto` in Jest) with a 16-byte random salt per user and constant-time comparison.
  - **Sessions:** 32-byte random opaque token returned to client; only `SHA-256(token)` is persisted in `sessions` (30-day TTL) and cached in `CacheService.getScriptCache()` (1-hour TTL) to avoid reading the `sessions` tab on every RPC call.
  - **Client token persistence:** Storage helper tries `localStorage` -> `sessionStorage` -> in-memory fallback so iframe storage restrictions never crash login.
  - **Password reset (`auth.resetPassword`):** Controlled by `PASSWORD_RESET_MODE` Script Property defaulting to `'DIRECT'` during dev phase (accepts `{ email, newPassword, verificationCode? }`, resets hash + salt, revokes all active user sessions). When upgraded later to `'EMAIL_OTP'`, the same endpoint validates `verificationCode` without changing the RPC envelope.

### D6. Single-Entry RPC Envelope, Bootstrap Hydration, and Wait-for-Server UX
- **Choice:** Expose a single GAS entry point `api(requestJson)` with `{ action, token, payload }` -> `{ ok: true, data } | { ok: false, error: { code, message, details? } }`. On login or reload with a valid token, call `bootstrap.loadAll` once to fetch all 6 user-scoped collections and hydrate Redux slices (`hydrateTrades`, `hydrateDividends`, `hydrateLocks`). Subsequent mutations use async thunks with **Wait-for-Server** (disable submit / show saving indicator until `{ ok: true }`, revert/toast on error).
- **Rationale:** `bootstrap.loadAll` cuts cold-start login from 6 sequential GAS calls (~6s) to 1 call (~1s). Wait-for-Server prevents inconsistent financial/FIFO state if a write fails due to `LOCK_TIMEOUT` or validation errors.

```text
  [React UI / AuthGate]
          |
  [Redux Store: authSlice, tradeSlice, dividendSlice, filingSlice]
          |  (pure tax math stays in src/engine/*)
          v
  [src/services/apiClient.ts]
    |-- GAS runtime   --> GasApiClient (google.script.run.api)
    |-- Local / Jest  --> LocalApiClient (localStorage fallback)
          |
          v  (GAS runtime only)
  [gas-deploy/server.js] (bundled from gas-backend/src/*)
    api() -> Router -> AuthzGuard (Cache/Sessions) -> Service (LockService) -> SheetRepo
          |
          v
  [Private Google Sheet (SHEET_ID in ScriptProperties, 8 tabs)]
```

## Risks / Trade-offs

- **[Risk] Dev-phase `DIRECT` password reset allows anyone who knows a user's email to reset their password** → Explicitly documented as dev-phase only (`PASSWORD_RESET_MODE = 'DIRECT'`), displays a visible dev-mode notice on the Forgot Password screen, revokes all existing sessions on reset, and reserves `verificationCode?` in the contract for immediate upgrade to `EMAIL_OTP` before production launch with real user data.
- **[Risk] Google Sheets write contention under concurrent users** → All mutating actions acquire `LockService.getScriptLock()` (`waitLock(10000)`) and release in `finally`; on contention, return `LOCK_TIMEOUT` and surface a retryable toast without losing form state.
- **[Risk] GAS cold start and ~0.5–1.5s per-call latency** → Batch initial load into `bootstrap.loadAll`, cache verified sessions in `CacheService`, and keep all read-only tab switching / year filtering / FIFO calculations 100% local in Redux + `src/engine/`.
- **[Risk] Google Sheets auto-coercing `YYYY-MM-DD` strings into `Date` objects** → `setupSheets()` formats date and ID columns as Plain Text (`@`), writes prepend/set text formatting, and `SheetRepo` defensively normalizes any `Date` cell back to `YYYY-MM-DD` using the spreadsheet timezone.
- **[Risk] Bundled GAS server losing top-level global function names (`doGet`, `api`, `setupSheets`)** → Configure the backend bundle build so top-level GAS entry functions are explicitly emitted in global scope and verified by a build smoke test.

## Migration Plan

1. Create a new private Google Spreadsheet in the owner's Drive (do not share it) and copy its Spreadsheet ID.
2. In the Google Apps Script project (`Project Settings -> Script Properties`), set `SHEET_ID = <spreadsheet-id>` (and optionally `PASSWORD_RESET_MODE = DIRECT`).
3. Run `npm run build:gas` to build both `dist/index.html` (`vite-plugin-singlefile`) and `gas-deploy/server.js` (`gas-backend/`), then `clasp push`.
4. Open the Apps Script Editor once and execute `setupSheets()` to create all 8 tabs with headers and Plain Text formatting.
5. Update the existing Web App deployment (`Manage deployments -> Edit`) to:
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
   and run `clasp deploy -i <DEPLOYMENT_ID>`.
6. **Rollback:** If deployment fails, redeploy the previous working GAS version (`@3`) via `Manage deployments` — existing `localStorage` data in users' browsers remains untouched.
