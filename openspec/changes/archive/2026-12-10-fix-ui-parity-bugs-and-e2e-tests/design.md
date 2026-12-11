# Design

## Context

The application renders paired desktop (`table.trade-table`) and mobile (`div.trade-cards`) DOM trees simultaneously and toggles visibility via `@media (max-width: 639px)` / `@media (min-width: 640px)` in `src/index.css`. Because Jest runs in `jsdom`, CSS media queries are not evaluated: both trees remain visible to Testing Library queries, allowing mobile-only omissions (broken mobile dividend remittance history, missing `pendingEntityKeys` guards, missing trade card details) to pass undetected. Separately, `i18next.t()` silently returns missing key strings, and `DividendTab` duplicates a delete confirmation dialog already owned by `Dashboard`.

When built and served via `vite preview`, `isGasRuntime()` in `src/services/apiClient.ts` evaluates to `false`, so `AuthGate` renders `Dashboard` directly backed by `localStorage` (`tax_tracker_trades`, `tax_tracker_remittances`, `tax_tracker_dividends`). This enables deterministic real-browser Playwright smoke tests without a live GAS backend.

## Goals / Non-Goals

**Goals:**
- Achieve full functional parity between desktop tables and mobile cards in `DividendTab` and `TradeTable` (expandable remittance history with docRef/delete, pending-sync guards, and expandable trade fee breakdown/notes).
- Eliminate the double `ConfirmDialog` on dividend deletion, prevent expanding unremitted dividend rows, and align per-row/per-card dividend reportable THB and WHT credit with `displayYear`.
- Eliminate all six missing i18n keys and prevent future regressions with an automated static i18n integrity test.
- Add a fast, deterministic Playwright E2E smoke suite running in real Chromium across `desktop` (`1280x800`) and `mobile` (`390x844`) viewports, wired into the CI `verify` job.

**Non-Goals:**
- Migrating existing Jest unit tests to Vitest (Jest stays as the fast unit/logic/store runner).
- Testing live Google Apps Script authentication or Google Sheets network sync in Playwright (covered by existing unit/integration tests).
- Refactoring `RemittanceLog` from a horizontally scrollable table to mobile cards (it intentionally keeps `display: table` on mobile via `.trade-table.remit-log-table`).

## Decisions

### 1. Shared state & parity helpers inside `DividendTab` and `TradeTable`
- **Decision**: Keep desktop and mobile views inside `DividendTab.tsx` and `TradeTable.tsx`, but share per-record derived helpers:
  - In `DividendTab.tsx`:
    - `isDividendPending(recordId)`: checks `pendingEntityKeys.includes('dividend:' + recordId)`.
    - `isRemitPending(recordId, remitId)`: checks `isDividendPending(recordId) || pendingEntityKeys.includes('dividendRemit:' + remitId)`.
    - `yearRemittances`: `record.remittances.filter(r => r.remitDate.startsWith(String(displayYear)))` used for row/card reportable THB and WHT credit totals so they agree with `computeDividendSummary`.
    - Desktop rows only attach `onClick` expansion, `.trade-row-clickable`, and chevron icons when `record.remittances.length > 0`.
    - Mobile `.trade-card` renders a `.mobile-remittance-history` list directly below the toggle button whenever `expandedId === record.id && record.remittances.length > 0`, showing each remittance's date, USD amount, FX rate, reportable THB, WHT credit THB, doc-ref button, and delete button—with `isRemitPending` disabling actions.
    - Mobile `.trade-card` header also respects `isDividendPending(record.id)` by showing the `row-sync-pill` and disabling remit/edit/delete buttons.
  - In `TradeTable.tsx`:
    - Mobile `.trade-card` adds a toggle button reusing `expandedId` to expand an inline `.mobile-trade-detail` block displaying gross amount, fee breakdown (commission, VAT, exchange fee, TAF fee, rebate, total fees), notes, and fallback note.
  - All new mobile card detail/history styles are placed inside `@media (max-width: 639px)` (or scoped under `.trade-cards` / `.trade-card`) so nothing leaks onto desktop.
- **Alternative considered**: Replacing CSS media-query hiding with JS `useMediaQuery` conditional rendering. Rejected because it risks hydration/resize flicker and requires larger CSS/test churn; keeping paired DOM + real-browser Playwright visibility assertions solves the testing blind spot cleanly.

### 2. Single owner for Dividend delete confirmation
- **Decision**: Remove `deleteConfirm` state and its `<ConfirmDialog>` from `DividendTab.tsx`, and have desktop/mobile delete buttons call `onDelete(record.id)` directly. `Dashboard.tsx` already guards `remittances.length > 0` and opens `dividendDeleteConfirm`'s `<ConfirmDialog>`—matching `TradeTable` (`onDelete` -> `Dashboard.deleteConfirmId`) and `RemittanceLog` (`onDeleteRemittance` -> `Dashboard.deleteRemitConfirm`).
- **Keep**: `deleteRemitConfirm` stays in `DividendTab.tsx` because `Dashboard.handleDeleteDividendRemittance` enqueues deletion immediately without its own dialog.

### 3. Static i18n key integrity test (`src/i18n/i18n.spec.ts`)
- **Decision**: Add a Jest spec that walks `src/**/*.{ts,tsx}` (excluding `*.spec.*`), extracts static `t('<ns>:<key>')` calls, and asserts every `<ns>:<key>` exists as a non-empty string in both `src/i18n/locales/th/<ns>.json` and `src/i18n/locales/en/<ns>.json`.
- Fix the 6 missing keys:
  - `DividendTab.tsx`: `common:colActions` -> `common:actions`, `common:syncRowPending` -> `common:rowSyncing`.
  - `RemittanceLog.tsx`: `common:syncRowPending` -> `common:rowSyncing`.
  - `TradeForm.tsx`: move `common:available`, `common:noLotsAvailable`, `common:insufficientLots` to `trade:available`, `trade:noLotsAvailable` (with `{{symbol}}` / `{{provider}}` interpolation), and `trade:insufficientLots`, define them in `th/trade.json` and `en/trade.json`, and remove the dead `??` fallbacks.

### 4. Playwright E2E smoke suite (`playwright.config.ts` + `e2e/`)
- **Decision**: Add `@playwright/test` as a devDependency with script `"test:e2e": "playwright test"`.
- **Configuration**:
  - `testDir: './e2e'` (excluded from Jest's `**/*.spec.ts` via `testPathIgnorePatterns: ['/node_modules/', '/e2e/']` in `jest.config.ts` so Jest never tries to execute Playwright specs!).
  - `webServer`: `npm run preview -- --port 4173 --strictPort` targeting `http://localhost:4173`.
  - Two viewport projects:
    - `desktop`: `use: { browserName: 'chromium', viewport: { width: 1280, height: 800 } }`
    - `mobile`: `use: { browserName: 'chromium', viewport: { width: 390, height: 844 }, hasTouch: true }`
  - Test data seeding helper (`e2e/fixtures.ts`) injects valid `tax_tracker_trades`, `tax_tracker_remittances`, and `tax_tracker_dividends` JSON into `localStorage` via `page.addInitScript` before navigation.
- **CI integration**: In `.github/workflows/deploy-gas.yml`, inside the `verify` job after `npm run build`, add:
  - `npx playwright install --with-deps chromium`
  - `npm run test:e2e`

## Risks / Trade-offs

- **CI runtime increase**: Installing Chromium and running Playwright adds ~30–60s to the `verify` job. Mitigation: install only `chromium` (not Firefox/WebKit) and keep the E2E suite focused on 5–8 high-signal smoke journeys.
- **Jest vs Playwright file pattern collision**: `jest.config.ts` uses `testMatch: ['**/*.spec.ts', '**/*.spec.tsx']`, which would pick up `e2e/*.spec.ts` unless excluded. Mitigation: explicitly add `testPathIgnorePatterns: ['/node_modules/', '/e2e/']` to `jest.config.ts` and exclude `e2e/` from `tsconfig.app.json` if needed so `npm run build` stays clean.
- **Cross-year dividend display nuance**: When a dividend is partially remitted across two years, scoping row/card `reportableIncomeTHB` and `whtCreditTHB` to `displayYear` aligns with the KPI cards, while `totalRemittedUSD` and `remainingToRemitUSD` remain lifetime totals for that dividend record (so the user still knows how much remains to remit).
