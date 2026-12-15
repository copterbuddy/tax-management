# Tasks

## 1. Phase 1 — Pure Engine View-Models, Loss Clamping Fix & Shared `TaxSplitBar` Primitive (TDD)

- [x] 1.1 Write failing unit tests first (`npm test` must fail before implementation):
  - `src/engine/taxJourney.spec.ts` (new): verify `computeRemittanceBreakdown` and `computeYearRemittanceBreakdowns` across:
    - Profitable remittance (`gainPercent = 0.02`, checking `taxFreePrincipalTHB + assessableIncomeTHB === amountTHB`),
    - Loss sale and extreme loss (`gainPercent = -1.25` -> `outcome: 'loss'`, `taxableGainUSD = 0`, `assessableIncomeTHB = 0`, `taxFreePrincipalUSD === amountUSD`, `excludedLossUSD = 625`),
    - Zero-gain (`gainUSD === 0`) and zero-revenue (`sellRevenueUSD <= 0`) breakeven safety (no `NaN`),
    - `unapplied: true` classification and exclusion from applied sums,
    - Cross-year origin (`isCrossYearSale: true` when `sellDate` year !== `remitDate` year) and multi-tranche `trancheIndex` / `trancheCount`.
  - Verify `computeTaxYearJourney` and `simulateOffshoreGainTHB`:
    - Exact Stage 1 === Stage 2 USD conservation across current-year sales, cross-year prior sales (`fromPriorYearSalesUSD`), `cohortRemittedOtherYearsUSD` (e.g., 2025 sale remitted in 2026), `cohortReinvestedUSD`, and `cohortRemainingOffshoreUSD`,
    - Zero-remittance year and loss-only offshore exposure (`cohortRemainingPotentialGainUSD = 0`),
    - `months[0..11]`, cumulative totals excluding `unapplied`, `activeMonthCount`, and `showMonthlyChart === (activeMonthCount >= 2)`,
    - `simulateOffshoreGainTHB` valid inside `20..50` and `null` outside bounds (`< 20` or `> 50` or non-finite).
  - `src/components/TaxSplitBar.spec.tsx` (new): verify `'gain'` thin-slice (`min-width: 4px` for 2% gain), external `%` and THB labels outside the track, hatched `'loss'` (`฿0.00`), dashed `'unapplied'` (`—`), `'breakeven'`, and `role="img"` / `aria-label` accessibility.
  - `src/styles.spec.ts`: assert `:root` and `[data-theme="dark"]` define `--chart-*` tokens, `.tax-split-gain` enforces `min-width: 4px`, `.tax-split-track--loss` and `.tax-split-track--unapplied` rules exist, and `[data-density="compact"]` covers `.proceeds-journey`, `.monthly-remit-chart`, and `.remit-trace-pane`.
  - Run `npm test` to confirm all new assertions fail (TDD Red).
- [x] 1.2 Implement `src/engine/taxJourney.ts` (zero React, Redux, DOM, or i18n imports; TS 6 `erasableSyntaxOnly` compliant).
- [x] 1.3 Implement `src/components/TaxSplitBar.tsx` and add `--chart-*`, `.tax-split-*`, and compact-density CSS tokens/rules in `src/index.css` plus required locale keys in `src/i18n/locales/{th,en}/remittance.json` and `common.json` (zero emojis).
- [x] 1.4 Run `npm test` and `npm run lint` to verify Phase 1 passes cleanly and refactor.

## 2. Phase 2 — Concept A (`RemittanceLog` Tax DNA + 4-Step FIFO Trace) & Concept C (`RemitForm` Live Preview) (TDD)

- [x] 2.1 Write failing unit tests first (`npm test` must fail before implementation):
  - `src/components/RemittanceLog.spec.tsx`:
    - Verify §40(4)(g) loss fix: a loss remittance row displays `฿0.00` assessable THB (never negative, not styled `.gain-positive`) and footer/mobile summary `totalTaxable` never subtracts losses from gains.
    - Verify `TaxSplitBar` renders in both desktop table rows and paired mobile `.trade-cards` (`<= 639px` parity).
    - Verify `[Sold YYYY]` cross-year chip appears only when `sellDate` year < `remitDate` year.
    - Verify keyboard-accessible `button[aria-expanded]` on both desktop rows and mobile cards toggles the 4-step FIFO-to-THB trace (matched `matchedLots`, sale revenue/cost/margin, USD split with `trancheIndex`/`trancheCount` & `reinvestedUSD`, and THB conversion at `fxRateTHB`).
  - `src/components/RemitForm.spec.tsx`:
    - Verify `.remit-preview` renders `TaxSplitBar` alongside the 3-column summary when positive `amountUSD` and `fxRateTHB` are entered,
    - Verify loss-sale preview clamps assessable THB to `฿0.00` with non-deductible §40(4)(g) text,
    - Verify cross-year notice renders when `sellDate` year !== `remitDate` year.
  - Run `npm test` to confirm new Phase 2 assertions fail (TDD Red).
- [x] 2.2 Update `src/components/RemittanceLog.tsx` (consuming `computeYearRemittanceBreakdowns` / optional `breakdowns` prop, adding `TaxSplitBar`, `[Sold YYYY]` badge, clamped totals, expandable 4-step FIFO trace on desktop & mobile, and `.remit-trace-pane` CSS) and `src/components/RemitForm.tsx` (consuming `computeRemittanceBreakdown`, rendering `TaxSplitBar`, clamped loss copy, and cross-year notice).
- [x] 2.3 Add/update TH & EN strings in `src/i18n/locales/{th,en}/remittance.json` (`i18n.spec.ts` green, no emojis, no "tax payable" misstatements).
- [x] 2.4 Run `npm test` and `npm run lint` to verify Phase 2 passes cleanly and refactor.

## 3. Phase 3 — Concept B (`TradesTab` Collapsed-by-Default 3-Stage Proceeds Journey Card) (TDD)

- [x] 3.1 Write failing unit tests first (`npm test` must fail before implementation):
  - `src/components/ProceedsJourneyCard.spec.tsx` (new):
    - Verify `<details className="proceeds-journey">` renders **collapsed by default** (no `open` attribute) with a compact `<summary>` strip showing miniature fate bar and headline figures.
    - Verify expanding reveals Stage 1 (Pool USD: current-year profitable/loss sales + cross-year prior sales), Stage 2 (Fate USD: remitted, conditional `Remitted in other years` lane shown ONLY when `> MONEY_TOLERANCE_USD`, `reinvestedUSD`, and still-offshore gain/loss split), and Stage 3 (Actual Principal vs. Assessable THB + USD-only remaining potential gain by default + PND 90 assessable-income caveat).
    - Verify opt-in blank `Simulate FX (20–50)` input computes badged simulated THB only for valid `20..50` entries, ignores invalid input cleanly without altering official totals, and handles zero-remittance years cleanly.
  - `src/components/TradesTab.spec.tsx` & `src/components/Dashboard.spec.tsx`:
    - Verify `ProceedsJourneyCard` renders inside `TradesTab` below `.kpi-grid` and above `.outstanding-proceeds`, reads memoized engine-computed `TaxYearJourneySummary` from `Dashboard.tsx` (never duplicating onto `Dividends` or `Remittances` tabs), and updates when Global Tax Year changes.
  - Run `npm test` to confirm new Phase 3 assertions fail (TDD Red).
- [x] 3.2 Implement `src/components/ProceedsJourneyCard.tsx`, wire `computeTaxYearJourney` in `Dashboard.tsx` (`useMemo`) -> `TradesTab.tsx`, and add responsive desktop/tablet/mobile (`390px` 3-step funnel) CSS and compact-density styles in `src/index.css` plus TH/EN keys in `common.json` / `remittance.json`.
- [x] 3.3 Run `npm test` and `npm run lint` to verify Phase 3 passes cleanly and refactor.

## 4. Phase 4 — Concept D (`RemittanceLog` Monthly Chart) & 3-Viewport Responsive Verification (TDD)

- [x] 4.1 Write failing unit & E2E tests first:
  - `src/components/MonthlyRemittanceChart.spec.tsx` (new):
    - Verify hidden (`null`) when `activeMonthCount < 2` (including `1` applied month + `1` `unapplied` month).
    - Verify renders as collapsed-by-default `<details className="monthly-remit-chart">` when `activeMonthCount >= 2`.
    - Verify fixed-`viewBox` pure-geometry SVG renders 12 monthly bars + cumulative YTD line in `Assessable THB` mode by default, switches to `Total Split` (Principal + Gain) on toggle, renders no speculative what-if cap line, shows `unapplied` exclusion notice when applicable, displays inline tap-to-inspect monthly summary, and invokes month filter toggle on bar click/tap.
  - `src/components/RemittanceLog.spec.tsx`: verify clicking a month in `MonthlyRemittanceChart` filters table rows/cards and counted totals to that month, integrates with `Clear Filters`, and resets on `selectedYear` change.
  - `e2e/responsive-smoke.spec.ts`: add end-to-end assertions across `desktop` (`1280x800`), `tablet` (`768x1024`), and `mobile` (`390x844`) for collapsed `ProceedsJourneyCard` expand + FX simulator, `RemittanceLog` `TaxSplitBar` + expandable 4-step FIFO trace, collapsed `MonthlyRemittanceChart` expand + month filter, and zero horizontal overflow (`scrollWidth <= innerWidth`) across all tabs and viewports.
  - Run `npm test` to confirm new Phase 4 unit tests fail (TDD Red).
- [x] 4.2 Implement `src/components/MonthlyRemittanceChart.tsx`, integrate month filtering + `Clear Filters` into `src/components/RemittanceLog.tsx` (passing `journey` from `Dashboard.tsx`), and add responsive CSS (`>= 44px` touch targets, `[data-density="compact"]`, `prefers-reduced-motion`) and TH/EN i18n copy.
- [x] 4.3 Run all final verification gates and confirm zero regressions:
  - `npm test` (all Jest suites including `taxJourney.spec.ts`, `TaxSplitBar.spec.tsx`, `ProceedsJourneyCard.spec.tsx`, `MonthlyRemittanceChart.spec.tsx`, `RemittanceLog.spec.tsx`, `RemitForm.spec.tsx`, `TradesTab.spec.tsx`, `Dashboard.spec.tsx`, `styles.spec.ts`, `i18n.spec.ts` green)
  - `npm run lint` (`0` errors)
  - `npm run build` and `npm run build:gas` (clean Vite + GAS single-file bundle, verifying minimal bundle size impact)
  - `CI=true npm run test:e2e` (all `desktop`, `tablet`, and `mobile` Playwright specs pass with zero horizontal overflow)
