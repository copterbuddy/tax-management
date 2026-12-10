# Tasks

## 1. Backend Workspace & GAS Build Pipeline

- [x] 1.1 Create `gas-backend/` TypeScript workspace (`gas-backend/tsconfig.json`, `gas-backend/src/types.ts` defining the shared RPC envelope, error codes, and payload contracts reusing `src/types/trade.ts`) and verify `npx tsc --noEmit -p gas-backend/tsconfig.json` exits 0
- [x] 1.2 Add a backend bundling script (Vite library/esbuild config + `npm run build:gas` in `package.json`) that builds `dist/index.html` and compiles `gas-backend/src/index.ts` into `gas-deploy/server.js` with top-level global functions `doGet`, `api`, and `setupSheets`, and verify the emitted `gas-deploy/server.js` declares all three global functions

## 2. Google Sheets Schema, Repository Layer & Crypto

- [x] 2.1 Implement `gas-backend/src/schema.ts` defining all 8 tab names, exact column orders, Plain Text (`@`) date/ID column indexes, and row-to-entity / entity-to-row serializers with defensive `Date`-to-`YYYY-MM-DD` normalization, and verify unit tests in `gas-backend/src/schema.spec.ts` pass via `npm test`
- [x] 2.2 Implement `gas-backend/src/sheetRepo.ts` defining `SheetStore`, `LockProvider`, `CacheProvider`, `GasSheetStore` (using `SpreadsheetApp.openById(SHEET_ID)`, `LockService`, `CacheService`, and idempotent `setupSheets()`), and `InMemorySheetStore` for tests, and verify `gas-backend/src/sheetRepo.spec.ts` passes (including lock contention returning `LOCK_TIMEOUT` and `setupSheets()` idempotency)
- [x] 2.3 Implement `gas-backend/src/crypto.ts` with `CryptoProvider` (GAS `Utilities` adapter + Node `crypto` adapter), PBKDF2-HMAC-SHA256 (10,000 iterations), SHA-256 token hashing, random salt/token generation, and constant-time equality, and verify `gas-backend/src/crypto.spec.ts` passes

## 3. Backend Authentication, Session & Authorization

- [x] 3.1 Implement `gas-backend/src/authService.ts` supporting `auth.signup` (self-service `ACTIVE` user, duplicate email `CONFLICT`, password length validation), `auth.login` (constant-time hash check, hashed session persistence + cache), `auth.me`, `auth.logout` (session revocation + cache eviction), `auth.changePassword` (current password verification + revoke other sessions), and dev-phase `auth.resetPassword` (`PASSWORD_RESET_MODE = DIRECT`, optional `verificationCode` hook, revokes all sessions), and verify `gas-backend/src/authService.spec.ts` passes
- [x] 3.2 Implement `gas-backend/src/authzGuard.ts` (`requireAuth`, `assertOwnership`) and `gas-backend/src/router.ts` (single-entry `api(request)` envelope, public vs protected route dispatch, structured error mapping) plus `gas-backend/src/index.ts` exposing `doGet`, `api`, and `setupSheets`, and verify `gas-backend/src/authzGuard.spec.ts` covers expired/revoked tokens, unknown actions, and server-derived `userId` ignoring spoofed client `userId`

## 4. Backend Ledger CRUD & Import-Safe Bulk API

- [x] 4.1 Implement `bootstrap.loadAll` and trade/remittance/sale-metadata handlers (`trades.create`, `trades.update`, `trades.delete`, `trades.importBulk`, `trades.clearAll`, `remittances.create`, `remittances.update`, `remittances.delete`, `remittances.setDocRef`, `saleMeta.upsert`) in `gas-backend/src/ledgerService.ts` with server-side validation, `LockService` wrapping, cascade delete, and `trade-import-safety` preservation, and verify `gas-backend/src/ledgerService.trades.spec.ts` passes (including cross-user isolation where User B cannot read/update/delete User A's records)
- [x] 4.2 Implement dividend, dividend-remittance, and year-lock handlers (`dividends.create`, `dividends.update`, `dividends.delete`, `dividends.importBulk`, `dividends.clearAll`, `dividendRemits.create`, `dividendRemits.delete`, `dividendRemits.setDocRef`, `yearLocks.lock`, `yearLocks.unlock`) in `gas-backend/src/ledgerService.ts` with merge-safe `dividend-import-safety` and cascade delete, and verify `gas-backend/src/ledgerService.dividends.spec.ts` passes (including `clearAll` scoping only to `ctx.userId`)

## 5. Frontend ApiClient, Token Storage & Redux Persistence Adapter

- [x] 5.1 Implement `src/services/tokenStorage.ts` (iframe-safe `localStorage` -> `sessionStorage` -> in-memory fallback) and `src/services/apiClient.ts` (`ApiClient` interface, `GasApiClient` wrapping `window.google.script.run.api`, `LocalApiClient` fallback for local dev/Jest, and runtime detector), and verify `src/services/apiClient.spec.ts` passes
- [x] 5.2 Create `src/store/authSlice.ts` and register it in `src/store/index.ts` with async thunks for `initAuthSession`, `signup`, `login`, `logout`, `changePassword`, `resetPassword`, and automatic logout/reset on `UNAUTHORIZED` responses, and verify `src/store/authSlice.spec.ts` passes
- [x] 5.3 Add hydration reducers (`hydrateTrades`, `hydrateDividends`, `hydrateLocks`) and wait-for-server async persistence thunks to `src/store/tradeSlice.ts`, `src/store/dividendSlice.ts`, and `src/store/filingSlice.ts` so GAS runtime persists via `apiClient` while local/Jest runtime preserves existing synchronous `localStorage` behavior, and verify all existing and new slice tests pass via `npm test`

## 6. Auth UI, Account Menu & i18n

- [x] 6.1 Create `src/i18n/locales/th/auth.json` and `src/i18n/locales/en/auth.json`, register the `auth` namespace in `src/i18n/index.ts`, and verify all auth UI strings resolve in both `'th'` and `'en'` without missing-key fallbacks
- [x] 6.2 Build `src/components/AuthScreen.tsx` (tabbed/switchable Login, Sign Up, and dev-phase Forgot Password forms with 2-field password confirmation via `react-hook-form` + `zodResolver`, plus language/theme switcher) and `src/components/ChangePasswordDialog.tsx` (current password + 2-field new password confirmation), and verify `src/components/AuthScreen.spec.tsx` and `src/components/ChangePasswordDialog.spec.tsx` pass
- [x] 6.3 Wrap `Dashboard` with an `AuthGate` in `src/App.tsx` (active in GAS runtime; bypassed or toggleable in local fallback), wire wait-for-server saving indicators and error toasts in `src/components/Dashboard.tsx`, and add the authenticated user display name, Change Password trigger, and Sign Out button in the Dashboard header, verifying `src/components/Dashboard.spec.tsx` passes

## 7. Integration Verification & GAS Deployment Readiness

- [x] 7.1 Run the full quality gate (`npm test`, `npm run lint`, `npm run build`, and `npm run build:gas`) and confirm zero errors across frontend, backend, and singlefile/GAS bundles
- [x] 7.2 Document the GAS setup & deployment steps (creating the private Sheet, setting `SHEET_ID` in Script Properties, running `setupSheets()`, configuring `Execute as: Me` + `Who has access: Anyone`, and running `clasp push` + `clasp deploy -i <DEPLOYMENT_ID>`) in `gas-deploy/README.md` and remove legacy `gas-deploy/รหัส.js` once `gas-deploy/server.js` supersedes it

## Workflow follow-up

- Run `openspec-apply-change` when ready to implement these tasks.
- Archive the change with `openspec-archive-change` after implementation and verification are complete.
