# Proposal

## Why

A full audit of the UI components and test suite revealed several user-facing bugs—most visibly on mobile viewports—that slipped past the existing Jest unit tests:

1. **Broken Dividend remittance history on mobile (`< 640px`)**: Clicking the `ประวัติการนำเข้า` / `Remittance History` button inside a mobile dividend card toggles the chevron state (`▶` / `▼`) but renders nothing, leaving mobile users unable to inspect remittance history, attach supporting documents, or delete dividend remittances.
2. **Duplicate delete confirmation dialog**: Deleting an unremitted dividend opens `ConfirmDialog` inside `DividendTab` and then opens a second identical `ConfirmDialog` inside `Dashboard`.
3. **Desktop/mobile parity & sync-guard gaps**:
   - Mobile dividend cards and expanded dividend remittance rows ignore `pendingEntityKeys` (actions stay enabled and no syncing pill is shown while saving).
   - Desktop dividend rows with zero remittances still show an expand chevron and open an empty table.
   - Cross-year partial dividend remittances sum all years in table/card rows instead of scoping to `displayYear`, disagreeing with the annual KPI cards.
   - Mobile trade cards cannot expand to view fee breakdowns and notes (unlike desktop rows).
4. **Six missing i18n keys rendering raw key names in the UI**: `common:colActions` (`DividendTab`), `common:syncRowPending` (`DividendTab`, `RemittanceLog`), and `common:available`, `common:noLotsAvailable`, `common:insufficientLots` (`TradeForm`, where `t(...) ?? '...'` never falls back because `i18next.t` returns the key string).

These bugs escaped testing because `jsdom` does not evaluate CSS `@media` rules (both desktop and mobile DOM trees stay mounted simultaneously), component tests only queried the desktop table or mocked parent callbacks, and no test asserted i18n key existence.

## What Changes

- **Fix Dividend & Trade UI parity and interaction bugs**:
  - Render expandable remittance history inside mobile dividend cards (with date, USD amount, FX rate, reportable THB, WHT credit THB, doc-ref button, and delete button), sharing logic with desktop.
  - Respect `pendingEntityKeys` in mobile dividend cards and inside expanded remittance history rows.
  - Disable row expansion and hide the expand chevron on desktop dividend rows when `remittances.length === 0`.
  - Scope per-row and per-card dividend reportable income and WHT credit to `displayYear` so they match `computeDividendSummary`.
  - Remove the duplicate `ConfirmDialog` in `DividendTab` for deleting a dividend so `Dashboard` owns the single confirmation flow (matching Trades and Remittances).
  - Add an expandable details toggle on mobile `TradeTable` cards showing fee breakdown and notes.
- **Fix all missing i18n keys**:
  - Replace `common:colActions` with `common:actions` in `DividendTab`.
  - Replace `common:syncRowPending` with `common:rowSyncing` in `DividendTab` and `RemittanceLog`.
  - Add missing keys for `TradeForm` (`trade:available`, `trade:noLotsAvailable`, `trade:insufficientLots` in both `th` and `en` locales) and remove broken `??` fallbacks.
- **Harden Jest tests**:
  - Add an automated i18n key integrity test verifying every `t('ns:key')` call in `src/` exists in both `th` and `en` locale bundles.
  - Add scoped `within()` tests covering both desktop table and mobile card containers in `DividendTab.spec.tsx` and `TradeTable.spec.tsx`, plus a `Dashboard.spec.tsx` integration test for single-confirm dividend deletion.
- **Add Playwright real-browser smoke suite (Option 2)**:
  - Install `@playwright/test` and configure `playwright.config.ts` with two viewport projects: `desktop` (`1280x800`) and `mobile` (`390x844`) running against `vite preview` (which bypasses `AuthGate` via `!isGasRuntime()` and uses deterministic `localStorage` seeding).
  - Add focused E2E smoke specs covering critical desktop & mobile journeys (dividend remittance history visibility & actions, single-confirm dividend deletion, trade creation & mobile fee/notes expansion, remittance log, mobile header sheet).
  - Run the Playwright smoke suite in `.github/workflows/deploy-gas.yml` inside the `verify` job before any GAS deployment.

## Capabilities

### New Capabilities
- `e2e-responsive-smoke-tests`: Real-browser Playwright E2E smoke test suite validating critical user journeys and CSS `@media` visibility across desktop (`1280x800`) and mobile (`390x844`) viewports against the built Vite web app.

### Modified Capabilities
- `dividend-tracker`: Require full desktop/mobile parity for remittance history and pending-sync guards, non-expandable unremitted rows, single-dialog deletion confirmation, and `displayYear`-scoped row/card reportable totals.
- `engineering-standards`: Require automated i18n key integrity checks across `th`/`en` locales, scoped desktop+mobile parity assertions in Jest for dual-layout views, mobile detail parity in `TradeTable`, and real-browser Playwright smoke verification.
- `gas-cicd-pipeline`: Require the Playwright desktop+mobile smoke suite to pass in the `verify` job before `deploy-dev` or `deploy-prd` may run.

## Impact

- **UI Components**: `src/components/DividendTab.tsx`, `src/components/TradeTable.tsx`, `src/components/RemittanceLog.tsx`, `src/components/TradeForm.tsx`, `src/index.css`
- **Locales**: `src/i18n/locales/th/trade.json`, `src/i18n/locales/en/trade.json`
- **Unit & Integration Tests**: `src/i18n/i18n.spec.ts` (new), `src/components/DividendTab.spec.tsx`, `src/components/TradeTable.spec.tsx`, `src/components/Dashboard.spec.tsx`
- **E2E Tests & Tooling**: `package.json`, `playwright.config.ts` (new), `e2e/*.spec.ts` (new), `.gitignore` (Playwright report/results artifacts)
- **CI Pipeline**: `.github/workflows/deploy-gas.yml`
