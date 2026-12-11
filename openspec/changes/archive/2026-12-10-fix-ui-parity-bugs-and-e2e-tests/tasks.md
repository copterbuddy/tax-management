# Tasks

## 1. i18n Key Integrity Guard & Missing Key Fixes (TDD)

- [x] 1.1 Write failing unit test `src/i18n/i18n.spec.ts` that scans all `src/**/*.{ts,tsx}` (excluding `*.spec.*`) for static `t('<ns>:<key>')` calls and asserts every referenced key exists as a non-empty string in both `src/i18n/locales/th/<ns>.json` and `src/i18n/locales/en/<ns>.json`; run `npm test` to confirm it fails on the 6 missing keys (`common:colActions`, `common:syncRowPending`, `common:available`, `common:noLotsAvailable`, `common:insufficientLots`)
- [x] 1.2 Fix missing i18n keys in `src/components/DividendTab.tsx` (`common:colActions` -> `common:actions`, `common:syncRowPending` -> `common:rowSyncing`) and `src/components/RemittanceLog.tsx` (`common:syncRowPending` -> `common:rowSyncing`)
- [x] 1.3 Add `available`, `noLotsAvailable` (interpolated with `{{symbol}}` and `{{provider}}`), and `insufficientLots` to `src/i18n/locales/th/trade.json` and `src/i18n/locales/en/trade.json`, update `src/components/TradeForm.tsx` to use `t('trade:...')` without dead `??` fallbacks, and verify `npm test` passes

## 2. DividendTab Mobile Parity, Pending Guards, Unremitted Rows & DisplayYear Totals (TDD)

- [x] 2.1 Write failing scoped (`within`) Jest tests in `src/components/DividendTab.spec.tsx` covering:
  - Mobile card (`.trade-cards .trade-card`): clicking the remittance history toggle renders each remittance's date, USD amount, FX rate, reportable THB, WHT credit THB, doc-ref button, and delete button (and clicking doc-ref/delete opens the respective dialog/callback)
  - Mobile card & expanded remittance rows: `pendingEntityKeys` containing `dividend:<id>` or `dividendRemit:<remitId>` disables remit/edit/delete/doc-ref buttons and renders the `common:rowSyncing` pill
  - Desktop unremitted row (`remittances.length === 0`): no expand chevron is shown and clicking the row does not render `.remittance-history-row`
  - Cross-year partial remittance (e.g., remittances in `2025` and `2026` with `displayYear: 2026`): both desktop row and mobile card display reportable THB and WHT credit THB summed only for `2026`
  - Run `npm test` to confirm all new tests fail
- [x] 2.2 Implement the fixes in `src/components/DividendTab.tsx` and add mobile-scoped remittance history styles inside `@media (max-width: 639px)` in `src/index.css`
- [x] 2.3 Run `npm test` to confirm all `DividendTab.spec.tsx` tests pass and refactor shared pending/remittance formatting helpers cleanly

## 3. Single Delete Confirmation for Dividends (TDD)

- [x] 3.1 Write failing tests:
  - In `src/components/DividendTab.spec.tsx`: clicking delete on an unremitted dividend (both desktop and mobile) invokes `onDelete(record.id)` directly without rendering an internal `ConfirmDialog`
  - In `src/components/Dashboard.spec.tsx`: clicking delete on an unremitted dividend in the Dividends tab opens exactly one `ConfirmDialog`, and confirming it dispatches deletion with no second confirmation dialog appearing
  - Run `npm test` to confirm failure
- [x] 3.2 Remove the redundant `deleteConfirm` state and `<ConfirmDialog>` from `src/components/DividendTab.tsx` (retaining `deleteRemitConfirm` for dividend remittance deletion) and verify `npm test` passes

## 4. TradeTable Mobile Card Detail Parity (TDD)

- [x] 4.1 Write failing scoped (`within`) Jest tests in `src/components/TradeTable.spec.tsx` verifying that mobile `.trade-card` renders a details toggle that expands/collapses gross amount, fee breakdown (commission, VAT, exchange fee, TAF fee, rebate, total fees), fallback gross note, and `trade.notes`
- [x] 4.2 Implement the expandable mobile detail block in `src/components/TradeTable.tsx` and add mobile-scoped styling inside `@media (max-width: 639px)` in `src/index.css`; verify `npm test` passes

## 5. Playwright Real-Browser E2E Smoke Suite (Desktop 1280px & Mobile 390px)

- [x] 5.1 Install `@playwright/test` as a devDependency, add `"test:e2e": "playwright test"` to `package.json`, ignore `playwright-report/` and `test-results/` in `.gitignore`, and exclude `/e2e/` from `jest.config.ts` (`testPathIgnorePatterns`) and `tsconfig.app.json` so Jest and Vite build remain unaffected
- [x] 5.2 Create `playwright.config.ts` with `testDir: './e2e'`, `webServer` running `npm run preview -- --port 4173 --strictPort`, and two Chromium projects: `desktop` (`1280x800`) and `mobile` (`390x844`, `hasTouch: true`)
- [x] 5.3 Create deterministic localStorage seeding helpers in `e2e/fixtures.ts` (trades with notes/fees, capital-gain remittances, remitted & unremitted dividends)
- [x] 5.4 Write Playwright E2E smoke specs in `e2e/responsive-smoke.spec.ts` covering both `desktop` and `mobile` projects:
  - Responsive layout switch: `.trade-table` visible & `.trade-cards` hidden on desktop; `.trade-cards` visible & `.trade-table` hidden on mobile
  - Dividend remittance history: expanding a remitted dividend reveals visible remittance date, USD amount, reportable THB, WHT credit THB, doc-ref dialog, and delete action on both desktop and mobile
  - Unremitted dividend: cannot be expanded, and deleting it shows exactly one confirmation dialog and removes the record on confirm
  - Trade details: expanding a trade row (desktop) or trade card (mobile) reveals visible fee breakdown and notes
  - Remittance Log tab & Mobile header sheet (`MobileHeaderSheet` opens on `390x844`; desktop header controls visible on `1280x800`)
- [x] 5.5 Run `npm run build` and `npm run test:e2e` locally to verify both `desktop` and `mobile` Playwright projects pass

## 6. CI Pipeline Integration & Final Verification

- [x] 6.1 Update `.github/workflows/deploy-gas.yml` `verify` job to install Playwright Chromium (`npx playwright install --with-deps chromium`) and run `npm run test:e2e` after `npm run build`
- [x] 6.2 Run full quality gates (`npm test`, `npm run lint`, `npm run build`, `npm run test:e2e`) and confirm all pass with zero warnings or regressions
