# Design

## Context

See [proposal.md](./proposal.md) for the full problem statement and capability scope across pure calculation engines, validation schemas, Redux stores/optimistic sync, React UI forms/tables, Google Apps Script (GAS) Sheets persistence/auth, CI, and Playwright E2E coverage.

The repository uses a layered architecture:
- Pure calculation functions live under `src/engine/` with zero React/Redux/DOM imports.
- Shared constants and validation schemas live in `src/constants.ts` and `src/validation/schemas.ts`.
- Redux slices (`src/store/`) manage `localStorage` persistence locally and coordinate optimistic CRUD + FIFO background synchronization (`src/store/syncQueue.ts`, `src/store/syncSlice.ts`) against `gas-backend/src/` via `src/services/apiClient.ts`.
- Presentational components and forms live under `src/components/` and coordinate via `Dashboard.tsx`.

## Goals / Non-Goals

**Goals:**
- Ensure mathematical, date, and currency parity across `src/engine/`, `src/validation/schemas.ts`, UI forms/tables, `syncQueue`, and `gas-backend/`.
- Guarantee non-destructive `localStorage` persistence (compute before persist, per-record resilient recovery, no whole-array wipes) and block destructive deletes that break FIFO lots or orphan recorded remittances.
- Eliminate multi-tenant Google Sheets vulnerabilities (formula injection, non-atomic `replaceAllRows`, frozen-row `deleteRow` crash, session cache bypass, fail-open password reset).
- Close unit, contract, and real-browser E2E testing gaps so calculations and cross-layer contracts are verified automatically.

**Non-Goals:**
- Implementing `MailApp` `EMAIL_OTP` delivery for GAS password reset (deferred to a separate change; this change makes `PASSWORD_RESET_MODE` fail closed by defaulting to `'DISABLED'`).
- Changing documented out-of-scope tax boundaries (pre-2024 dividend exemption, foreign tax credit cap `min(foreign, Thai)`, progressive PIT brackets, PND 90 PDF generation, non-USD currencies, or automatic FX APIs).
- Making Filing Year Locks blocking (they remain advisory drift detectors while fixing drift detection and schema validation).

## Decisions

### 1. Precision, Date, and Formatting Primitives
- **Float tolerances (`src/constants.ts`)**: Introduce `QTY_EPSILON = 1e-9` for fractional share comparisons and `FLOAT_EPS = 1e-9` alongside `MONEY_TOLERANCE_USD = 0.005` for USD boundary comparisons (`available + MONEY_TOLERANCE_USD + FLOAT_EPS`) and `notionalMismatchUSD`.
  - *Alternative considered*: Switching all arithmetic to integer micro-units / `Decimal.js`. *Rationale*: `QTY_EPSILON` and `FLOAT_EPS` solve IEEE 754 representation drift (`0.3 - 0.1`, `0.7 + 0.1`, `16.805 - 5.6`) without rewriting every external numeric interface or adding external dependencies.
- **Local-timezone dates & strict calendar validation**: Add shared helpers `getLocalTodayIsoDate()` (using `getFullYear()`, `getMonth() + 1`, `getDate()` in local browser time rather than `toISOString()`) and `isValidCalendarDate(iso)` (checking `YYYY-MM-DD` round-trip through `new Date(Date.UTC(y, m - 1, d))` to reject `"2026-02-31"` and `"2026-13-01"`).
- **Currency & FX formatting**: Add/standardize `formatUsd(amount)` placing `-` before `$` (`-$150.00` instead of `$-150.00`) and preserve up to 4 decimals (`2–4` decimals) for FX rates and sub-cent unit prices in tables/traces so inline equations reconcile visually.

### 2. Capital-Gain FIFO, Reinvestment, and Delete Safety
- **Deterministic FIFO sort & symbol normalization (`src/engine/fifoEngine.ts`)**: Normalize `lotKey` with `symbol.trim().toUpperCase()` and sort trades by `a.date.localeCompare(b.date) || (a.type === b.type ? 0 : a.type === 'BUY' ? -1 : 1)`. Replace exact `>=` / `> 0` lot checks with `QTY_EPSILON` in `validateSellLots` and `processSellTrade`, snapping sub-`QTY_EPSILON` remainders to `0` so zero dust lots remain. Derive provider breakdowns dynamically from `PROVIDER_OPTIONS` and remove unused dead `computeTaxableGainsTHB`.
- **Remittance bounds & dust consistency**: Clamp `remainingProceedsUSD = Math.max(0, ...)` when applying remittances, skip gains with `balance <= MONEY_TOLERANCE_USD` consistently from both `computeGainSummary` rows and `unremittedUSD`, and reject `NaN`/non-finite inputs in `validateRemittance` and `processSellTrade`.
- **Reinvestment accumulation & replay order**:
  - In `recomputeGains` / `recomputeGainsWithModifiedRemittances` / `hydrateTrades` (`src/store/tradeSlice.ts`), replay recorded remittances **before** applying `reinvestedUSD` so shrinking a sale never turns real bank remittances `unapplied: true`. If `reinvestedUSD` exceeds remaining post-remittance revenue, clamp explicitly rather than letting `withReinvestedAmount` drop it silently or diverge from `sale_metadata`.
  - Allow `applyReinvestedAmount(gain, 0)` to clear `reinvestedUSD` regardless of current over-remitted status, and fix `withNote(gain, '')` + `syncQueue` to delete cleared notes cleanly.
  - In `MarkReinvestedDialog`, track existing `row.reinvestedUSD` and submit `existingReinvested + enteredAdditional` (with `<form noValidate>` and `step="any"`, or a clear mode toggle/reset when desired) up to `sellRevenueUSD - totalRemittedUSD` so repeated partial reinvestments accumulate cleanly instead of overwriting earlier amounts.
- **Pre-delete guards (UI + Store + `syncQueue` + GAS)**: Block deleting a `SELL` trade with `remittances.length > 0` (matching edit-SELL and delete-dividend rules) and block deleting a `BUY` trade whenever removing it causes `computeAllRealizedGains` to fail. Enforce in `Dashboard` (`confirmDelete`), `tradeSlice`, `syncQueue.applyOpToSnapshot('trade.delete')`, and GAS `ledgerService.deleteTrade`.

### 3. Dividend Gross/Net Alignment & Over-Remittance Caps
- **Gross vs Net PND 90 alignment**: Standardize UI copy and values so **Reportable Income (PND 90)** means Gross-up THB (`remitTHB + whtCreditTHB`) everywhere (`DividendTab` KPI #1, table `Reportable (THB)` column, mobile card, expanded remittance row, `DividendRemitForm` preview, and `FilingSummarySheet`), while `remitTHB` (`amountUSD * remitFxRate`) is displayed separately and clearly labeled **Net Received (THB)**.
- **Cumulative balance & proportion cap (`src/engine/dividendEngine.ts`, `gas-backend/src/schema.ts`)**:
  - Validate dividend remittances cumulatively: `totalRemittedUSD + amountUSD <= netAmountUSD + MONEY_TOLERANCE_USD + FLOAT_EPS`, rejecting `NaN` and mismatched `dividendId`.
  - Clamp `proportion = Math.min(1, amountUSD / netAmountUSD)` in `calculateWhtCredit` and `computeDividendSummary`, and cap cumulative attributed WHT credit at `whtAmountUSD` across remittances on the same dividend so half-cent tolerance never claims `> 100%` foreign tax credit.
  - Clamp `remainingToRemitUSD = Math.max(0, netAmountUSD - totalRemittedUSD)` in both `applyDividendRemittance` and `dividendSlice.applyRemoveDividendRemittanceToState`.
- **Edit/Import recomputation & DividendTab visibility**:
  - On `DividendForm` edit, recompute `remainingToRemitUSD = Math.max(0, netAmt - (editRecord?.totalRemittedUSD ?? 0))` rather than reusing stale `editRecord.remainingToRemitUSD`.
  - On `dividendSlice` `applyUpdateDividend` / `applyImportDividendsToState` and GAS `importBulkDividends`, recompute `remitTHB`, `reportableIncomeTHB`, and capped `whtCreditTHB` from updated parent amounts, enforce unique `remit.id`, and preserve existing `docRef` when incoming omits it.
  - In `DividendTab`, retain prior-year dividends with `remainingToRemitUSD > MONEY_TOLERANCE_USD` in the active year view, display year context in expanded history, and display the count of unremitted dividends under KPI #4 (`Unremitted USD`).

### 4. Unified Validation Parity Across Forms, Schemas, and GAS
- **FX rate (`> 0` + Soft Warning)**: Allow any finite positive FX rate (`fx > 0`) in `RemitForm`, `DividendForm`, `DividendRemitForm`, `src/validation/schemas.ts`, and `gas-backend/src/ledgerService.ts`. Display a localized non-blocking warning banner in all 3 forms whenever `fx < VALIDATION.FX_RATE_MIN` (`20`) or `fx > VALIDATION.FX_RATE_MAX` (`50`). Keep `[20, 50]` validation on the optional what-if `simulateOffshoreGainTHB` helper in `ProceedsJourneyCard`.
- **Dividend WHT (`0 <= whtRate < 100`)**: Enforce `0 <= whtRate < 100` (`netAmountUSD > 0`) across `DividendForm`, `src/validation/schemas.ts`, `dividendEngine`, and `gas-backend/src/ledgerService.ts`.
- **Fee rebate cap & BUY TAF**: Enforce `commissionRebateUSD <= commissionUSD + exchangeFeeUSD + tafFeeUSD + vatUSD` and `tafFeeUSD === 0` on `BUY` across `TradeForm` (clearing `tafFeeUSD` when toggled to `BUY`), `src/validation/schemas.ts`, and `gas-backend/src/ledgerService.ts`.
- **Form UX & Edit Preservation**:
  - Add `noValidate` and `step="any"` on `DividendRemitForm` and `MarkReinvestedDialog`.
  - Enforce `remitDate >= parentDate` (`sellDate` / `dividend.date`) in forms, schemas, and GAS; fix `DividendRemitForm` future-date error key.
  - Clear `TradeForm` `quantity` error when switching `SELL` symbol.
  - Align `DocRefDialog` URL check to `documentLinkSchema` (`new URL(...)` with `http:`/`https:`), reject whitespace strings in store/GAS, lock `#remit-trade` during `RemitForm` edit mode, preserve existing `docRef` when editing via `RemitForm`/`tradeSlice`/`syncQueue`/GAS `updateRemittance`, and fix `RemitForm` edit `unapplied`/Quick-fill math.

### 5. Filing Summary & Tax Journey Fixes
- Pass both capital-gain and dividend summaries/remittances into `findFilingIssues` so dividend-only years do not trigger `noData`.
- Sum `gainSummary.totalRemittedUSD + dividendSummary.totalRemittedUSD` into `buildFilingFigures.remittedUSD` and verify matching `taxYear`.
- Order `buildFilingCsv` rows as `dividendGross`, `capitalGain`, `total`, followed by a separated `dividendCredit` row, and compute exported `total` from the rounded 2-decimal components so spreadsheet AutoSums match.
- Flag `NaN`/non-finite differences in `changedFilingFields` as changed.
- In `src/engine/taxJourney.ts`, clamp `taxFreePrincipalUSD >= 0` even when `gainPercent > 1`, classify `gainUSD === 0` separately from loss sales, handle `sellRevenueUSD < 0` in Stage 1/2 without false overflow, use `reinvestedUSDOf(g)`, and reject non-`01..12` dates cleanly so `assessableGainTHB` matches `TaxSummary.taxableGainTHB`.

### 6. Resilient `localStorage` Persistence
- **Compute-before-persist**: In `tradeSlice` mutators (`applyAddTrade`, `applyUpdateTrade`, `applyDeleteTrade`, `applyImportTradesToState`), compute `recomputeGains` on candidate state **before** calling `saveTrades`/`saveGains`; wrap `buildInitialState()` in safe fallback recovery so corrupt storage cannot white-screen the app before `ErrorBoundary` mounts.
- **Load pipeline order**: Run `raw -> filterCrypto -> migrateTrade -> per-record Zod parse`, deduplicate local trade/dividend imports by ID, validate `filingSlice` year locks with Zod, run `repairRemittanceData` during dividend load/hydration, and use per-record `safeParse` so one malformed entry is logged and skipped without wiping sibling records.

### 7. GAS Security, Atomicity & Optimistic Sync Queue
- **Formula injection protection (`gas-backend/src/schema.ts`, `sheetRepo.ts`)**: Add all 7 user text columns (`trades.notes`, `remittances.notes`, `remittances.doc_ref`, `sale_metadata.note`, `dividends.notes`, `dividend_remits.notes`, `dividend_remits.doc_ref`) to `plainTextColumns`. Add `escapeCellText(v)` (prefix leading `=`, `+`, `-`, `@` with `'` on write) and `unescapeCellText(v)` (strip a single added prefix on read) so both cross-tenant formula evaluation and Sheet number/date coercion are neutralized with exact string round-trips.
- **Atomic `replaceAllRows` & locked reads (`gas-backend/src/sheetRepo.ts`, `ledgerService.ts`, `authService.ts`)**:
  - Replace `clearContent()`-before-`setValues()` in `GasSheetStore.replaceAllRows` with writing `rows` directly over `2..rows.length+1` first (formatting plain-text columns cleanly) and clearing only trailing excess rows `(rows.length + 2)..existingLastRow`.
  - Wrap `bootstrap.loadAll` and `resolveSession` in `LockService.getScriptLock()` (`withLock`), ensuring readers never observe half-rewritten tabs or stale revocation races.
- **Frozen-row delete safety (`sheetRepo.ts`)**: In `GasSheetStore.deleteRowIndices`, when `sheet.getMaxRows() - indices.length < 2` (frozen header + 0 data rows remaining), append a blank row before deleting or clear content on the remaining non-frozen row so Sheets never throws `Cannot delete all non-frozen rows`.
- **Schema/error hardening**: Validate tab headers in `readAllRows`/`setupSheets`, filter completely blank rows, reject corrupt `year_locks.figures_json` with explicit `INTERNAL_ERROR`/`VALIDATION_ERROR` instead of `฿0`, redact raw unexpected exceptions in `router.ts`, enforce server-side remaining-balance caps, guard `SELL -> BUY` on `trades.update`, verify cross-dividend unique `remit.id`, and handle omitted vs cleared `upsertSaleMeta` fields (`null`/empty deletion without ghost empty rows).
- **Auth hardening (`gas-backend/src/authService.ts`)**:
  - `resolveSession` checks authoritative `users.status === 'ACTIVE'` and `sessions.revoked === false` inside `withLock` (using `CacheService` only as a non-bypassing hint or revocable index alongside authoritative status/revocation checks so disabling an account in Sheets takes effect immediately with zero race window).
  - Prune expired/revoked `sessions` rows during auth writes and move heavy PBKDF2 hashing outside `ScriptLock` where safe (or minimize lock scope to read-check-write) to prevent multi-user `LOCK_TIMEOUT` contention.
  - Change `getPasswordResetMode()` default from `'DIRECT'` to `'DISABLED'` (returning `FORBIDDEN` unless explicitly configured to `'DIRECT'` for dev) and enforce `user.status === 'ACTIVE'` in `resetPassword`.
- **Optimistic Sync Queue (`src/store/syncQueue.ts`, `src/store/authSlice.ts`, `src/services/apiClient.ts`, `src/services/tokenStorage.ts`)**:
  - Track `retryReason?: 'auto' | 'manual'` on queued ops so `isIdempotentConflict` returns `true` only on automatic retries of uncertain attempts, never on manual user retries after a definite 1st-attempt `CONFLICT`.
  - Complete `isOpConfirmedInBootstrap` for `trade.update`, `remit.update`, `remit.setDocRef`, `saleMeta.reinvested`, `dividend.update`, `dividendRemit.setDocRef`, and `yearLock.lock` (matching payload fields/timestamps rather than `Boolean(yearLocks[year])`), and persist `replayed.survivingQueue`.
  - Enforce balance & FIFO validation inside `applyOpToSnapshot` (`trade.delete`, `remit.create`, `saleMeta.reinvested`, `dividendRemit.create`), preserve `notes` in `toRawDividendRemit`, merge incoming remittances in `runBulkSyncAction('dividends.importBulk')`, pass `relatedKeys` for parent `sellTradeId` on `remit.*`, update payload instead of dropping newer same-entity edits in `enqueueOp`, close worker-exit & bulk replay gaps, preserve `unsavedCount`/`SyncErrorDialog` on Sign Out, keep valid tokens on transient `auth.me` errors, clean orphaned tokens on failed bootstrap, fix `tokenStorage` fallback precedence, and add an RPC timeout + malformed-error guard in `GasApiClient`.

### 8. CI, Contract, and E2E Verification Infrastructure
- Add `npx tsc --noEmit -p gas-backend/tsconfig.json` and a PRD `PASSWORD_RESET_MODE !== 'DIRECT'` preflight check to `.github/workflows/deploy-gas.yml`.
- Include `src/components/**/*.{ts,tsx}` and `gas-backend/src/**/*.ts` (excluding `*.spec.*`) in `jest.config.ts` `collectCoverageFrom`.
- Add a Frontend-to-GAS contract integration test suite wiring `GasApiClient` directly to `createApiRouter`, add `GasSheetStore` unit tests mocking GAS `SpreadsheetApp` coercion/formula/frozen-row behavior, finish `authService.spec.ts` disabled-session + 24-route authz matrix tests, replace tautological/synthetic tests in `dividendEngine.spec.ts` and `tradeSlice.spec.ts`, and refresh `data_test/tax_tracker_gains.json`.
- Align Playwright browser binary configuration and add E2E functional tests verifying forms, `"Remit All"` on 3–4 decimal US dividends + 4-decimal FX, repeated partial reinvestment, `docRef` edit survival, BUY/SELL delete guards, reload persistence, and cross-view numeric parity.

## Risks / Trade-offs

- **Auth session check latency in GAS**: Verifying `users.status` and `sessions.revoked` under `ScriptLock` instead of blindly trusting `CacheService` adds a small read step per request, traded for eliminating the 1-hour disabled-account security bypass and revocation race. Keeping `sessions` pruned of expired rows bounds sheet size so `readAllRows` stays fast.
- **Per-record `localStorage` validation**: Skipping individual corrupted records instead of returning `[]` prevents catastrophic data loss on a single bad field, with a small risk of dropping one unrecoverable malformed record (mitigated by logging warnings and fixing form/schema alignment so valid user inputs never fail validation).
- **Spreadsheet formula escaping on existing sheets**: Escaping/unescaping leading `'=` / `'+'` / `'-'` / `'@'` handles new writes seamlessly; existing raw notes already written without escape characters are read back unchanged when unescaping strips only our injected sentinel or handles raw text safely.
- **Playwright Chromium version mismatch in this VM**: Updating or configuring Playwright to align with available Chromium (or documenting `npx playwright install chromium` in setup while running `--project` locally against matching binary in CI) ensures CI and local dev run smoothly.
