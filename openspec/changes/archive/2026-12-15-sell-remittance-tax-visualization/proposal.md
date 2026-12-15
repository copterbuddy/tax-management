# Proposal

## Why

Users currently see disconnected tabular numbers across `TradesTab`, `RemittanceLog`, and `RemitForm` without any visual explanation of how foreign-stock sales translate into Thai PND 90 assessable income:

1. **No macro "along the way" visibility**: `TradesTab` shows four KPI cards that intentionally mix two populations (`sellDate` year for Net Gain / Not Yet Remitted vs. `remitDate` year for Remitted / Assessable Income), leaving users unable to visually trace how sale proceeds split across remittances to Thailand, offshore reinvestment (`reinvestedUSD`), other-year remittances, and remaining offshore exposure.
2. **No per-remittance visual breakdown ("Tax DNA")**: Real portfolio data (`data_test/tax_tracker_gains.json`) shows ~97.9% of remitted baht can be tax-free principal recovery and only ~2.1% assessable gain, with remittance tranches spanning >100x in size. In `RemittanceLog`, each row hides `sellDate` (cross-year origin), hides FIFO `matchedLots`, and provides no visual split showing why a large THB transfer results in a small assessable figure.
3. **Existing §40(4)(g) loss-clamping bug in the UI**: `RemittanceLog.tsx` (lines 59, 102) and `RemitForm.tsx` (lines 138-139) currently compute `amountUSD * gainPercent * fxRateTHB` inline without `Math.max(0, ...)`, displaying negative taxable THB on loss remittances and subtracting capital losses from `RemittanceLog`'s footer `totalTaxable` in violation of Revenue Code §40(4)(g) and `fifoEngine.ts`.
4. **Strict UX & bundle guardrails**: Visualizations must avoid regressing the collapsed above-the-fold layout from `ux-declutter-and-responsive-overhaul`, must avoid the pitfalls of the removed `TradeTable` progress bar (`remove-trade-remittance-progress`), and must stay lean inside the single-file GAS bundle (`vite-plugin-singlefile`, currently ~663 KB) with zero charting library bloat.

## What Changes

Deliver all four visualization concepts (**A + B + C + D**) in one cohesive OpenSpec change structured as 4 sequential TDD phases:

1. **Phase 1 — Pure Engine View-Models, §40(4)(g) Loss Fix & Shared `TaxSplitBar` Primitive**:
   - Add pure `src/engine/taxJourney.ts` (zero React, Redux, DOM, or i18n imports) exporting `computeRemittanceBreakdown`, `computeYearRemittanceBreakdowns`, `computeTaxYearJourney`, and `simulateOffshoreGainTHB`, fixing loss clamping (`Math.max(0, ...)`) and extreme-loss (`gainPercent < -1`) principal bounds while conserving cross-year USD flows.
   - Add zero-dependency `src/components/TaxSplitBar.tsx` backed by light/dark `--chart-*` CSS custom properties, guaranteeing a `min-width: 4px` sliver for small positive gains (e.g. 2%), hatched `฿0.00` rendering for non-deductible losses, dashed `—` rendering for `unapplied` records, non-color-only pattern/text encoding, and external HTML labels.

2. **Phase 2 — Concept A (`RemittanceLog` Tax DNA + 4-Step FIFO Trace) & Concept C (`RemitForm` Live Split Preview)**:
   - Upgrade `RemittanceLog.tsx` desktop table rows and paired mobile `.trade-cards` with `TaxSplitBar`, cross-year `[Sold YYYY]` badges (`sellYear < remitYear`), §40(4)(g)-clamped `assessableIncomeTHB` totals, and a keyboard-accessible expandable 4-step FIFO-to-THB trace (`matchedLots` -> Sale revenue/cost/margin -> Remittance USD split -> THB conversion at remittance FX + sibling tranche/`reinvestedUSD` context).
   - Upgrade `RemitForm.tsx` `.remit-preview` with `TaxSplitBar`, clamped `฿0.00` non-deductible loss preview, and a cross-year taxation notice when `sellDate` year differs from `remitDate` year.

3. **Phase 3 — Concept B (`TradesTab` Collapsed-by-Default 3-Stage Proceeds Journey Card)**:
   - Add `src/components/ProceedsJourneyCard.tsx` on `TradesTab.tsx` directly below `.kpi-grid` as a collapsed-by-default `<details>` disclosure with a compact ~48px `<summary>` strip (mini proportional fate bar + headline figures).
   - When expanded, render a 3-stage Pool (USD) -> Proceeds Fate (USD, including a conditional 4th `Remitted in other years` lane rendered only when `> MONEY_TOLERANCE_USD`) -> Assessable Income (THB) flow on desktop and a vertical 3-step funnel on `<= 639px` mobile.
   - Default remaining offshore exposure to **USD potential gain only**, with an opt-in blank `Simulate FX (20–50)` input producing a clearly labeled simulated estimate without ever guessing an FX rate or altering official PND 90 totals.

4. **Phase 4 — Concept D (`RemittanceLog` Monthly & Cumulative Assessable Chart) & 3-Viewport E2E**:
   - Add `src/components/MonthlyRemittanceChart.tsx` at the top of `RemittanceLog.tsx` as a collapsed-by-default `<details>` disclosure rendered **only when `activeMonthCount >= 2`** (distinct months with applied remittances in `selectedYear`).
   - Render a zero-dependency fixed-`viewBox` pure-geometry SVG 12-month bar + YTD cumulative curve chart with `Assessable THB` (default) and `Total Split` (Principal + Gain) mode toggle, actual recorded THB only (no speculative what-if cap line), `unapplied` exclusion notice, tap-to-inspect inline detail strip, and click/tap month filtering synced with `Clear Filters` and tax-year changes.
   - Extend `[data-density="compact"]`, `@media (prefers-reduced-motion: reduce)`, `>= 44px` touch ergonomics, and Playwright E2E smoke tests across `desktop` (`1280x800`), `tablet` (`768x1024`), and `mobile` (`390x844`) asserting zero horizontal overflow.

## Capabilities

### New Capabilities
- `remittance-tax-visualization`: Pure engine view-models, shared `TaxSplitBar` primitive, `ProceedsJourneyCard` (macro 3-stage flow), `RemittanceLog` Tax DNA split + 4-step FIFO trace, `RemitForm` live split + cross-year notice, and `MonthlyRemittanceChart` (12-month pace + month filter).

### Modified Capabilities
- `remittance-log`: Enforce §40(4)(g) non-negative taxable THB clamping across `RemittanceLog` and `RemitForm`, add Tax DNA split bars, `[Sold YYYY]` cross-year badges, expandable 4-step FIFO traces, and optional month filtering synced with the monthly chart.
- `dashboard-tab-layout`: Define `ProceedsJourneyCard` placement and collapsed-by-default behavior strictly on `TradesTab` below `.kpi-grid` without duplicating capital-gain summaries onto other tabs.
- `visual-comfort`: Add WCAG AA `--chart-*` light/dark tokens, non-color-only patterns, `min-width: 4px` thin-slice visibility, compact density rules, reduced-motion compliance, `>= 44px` touch targets, and zero horizontal overflow for all chart containers.

## Impact

- **New Modules & Components**:
  - `src/engine/taxJourney.ts` (+ `src/engine/taxJourney.spec.ts`)
  - `src/components/TaxSplitBar.tsx` (+ `src/components/TaxSplitBar.spec.tsx`)
  - `src/components/ProceedsJourneyCard.tsx` (+ `src/components/ProceedsJourneyCard.spec.tsx`)
  - `src/components/MonthlyRemittanceChart.tsx` (+ `src/components/MonthlyRemittanceChart.spec.tsx`)
- **Updated Components, Store Wiring, Styles & Locales**:
  - `src/components/Dashboard.tsx`, `src/components/TradesTab.tsx`, `src/components/RemittanceLog.tsx`, `src/components/RemitForm.tsx`
  - `src/components/TradesTab.spec.tsx`, `src/components/RemittanceLog.spec.tsx`, `src/components/RemitForm.spec.tsx`, `src/components/Dashboard.spec.tsx`
  - `src/index.css`, `src/styles.spec.ts`
  - `src/i18n/locales/{th,en}/common.json`, `src/i18n/locales/{th,en}/remittance.json`, `src/i18n/i18n.spec.ts`
  - `e2e/responsive-smoke.spec.ts`
- **Preserved Invariants**:
  - Zero external chart libraries added; `dist/index.html` GAS single-file overhead stays ~+6–9 KB.
  - Pure `src/engine/` calculation boundary with zero React/Redux/DOM/i18n imports and strict Thai PND 90 assessable-income (not tax-payable) semantics.
  - `TradeTable.tsx` stays streamlined at 8 columns without re-introducing per-row progress bars.
  - `DividendTab.tsx` and `FilingSummarySheet.tsx` remain untouched in this change (Phase 2 reuse of `TaxSplitBar` deferred cleanly).
