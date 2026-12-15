# Design

## Context

`tax-management` computes FIFO capital gains (`src/engine/fifoEngine.ts`), stores `RealizedGainResult[]` (with `matchedLots[]`, `remittances[]`, `reinvestedUSD`, and `remainingProceedsUSD`) in `tradeSlice.ts`, and distributes data from `Dashboard.tsx` into `TradesTab`, `RemittanceLog`, and `RemitForm`.

Three structural gaps prevent users from visually understanding how sales and remittances become PND 90 assessable income:

1. **Two-population KPI gap on `TradesTab`**: `TaxSummary` mixes `sellDate` cohorts (`netGainUSD`, `unremittedUSD`, `totalReinvestedUSD`) with `remitDate` inflows (`totalRemittedUSD`, `taxableGainTHB`), without showing how the two reconcile "along the way".
2. **Thin-slice & hidden-audit gap on `RemittanceLog` & `RemitForm`**: Real data (`data_test/tax_tracker_gains.json`) exhibits `2.02%–2.77%` gain margins (97.9% tax-free principal vs. 2.1% assessable THB) and 122x tranche size spreads (`$58.32` to `$7,102.84`), while `RemittanceLog` hides `sellDate` (cross-year origin) and FIFO `matchedLots`.
3. **Inline §40(4)(g) loss bug**: `RemittanceLog.tsx:59,102` and `RemitForm.tsx:138-139` compute `amountUSD * gainPercent * fxRateTHB` inline without `Math.max(0, ...)`, causing loss remittances to show negative THB and shrink `totalTaxable`.

The app builds as a single inlined HTML file (`dist/index.html`, currently ~663 KB via `vite-plugin-singlefile` for Google Apps Script `HtmlService`), runs React 19.2 + TypeScript 6 (`erasableSyntaxOnly`, `verbatimModuleSyntax`), scrolls inside `body` (`html { overflow: hidden }`), tests in Jest/jsdom without `ResizeObserver` or Canvas 2D, and enforces zero horizontal overflow across `1280x800`, `768x1024`, and `390x844` viewports.

## Goals / Non-Goals

**Goals:**
- Deliver all four visualization concepts (**A + B + C + D**) in 4 phased TDD iterations backed by a single pure view-model module (`src/engine/taxJourney.ts`) and shared zero-dependency primitives.
- Fix the §40(4)(g) negative-THB loss bug in `RemittanceLog.tsx` and `RemitForm.tsx` via the shared engine model.
- Preserve exact cross-year USD accounting conservation (`Stage 1 === Stage 2`), keep above-the-fold height lean via collapsed-by-default `<details>` panels, hide `MonthlyRemittanceChart` when `< 2` active months exist, and keep `dist/index.html` growth under ~10 KB.

**Non-Goals:**
- Adding external charting libraries (`recharts`, `chart.js`, `echarts`, `@visx/*`).
- Calculating progressive Thai personal income tax liability (150k exemption, deductions, tax brackets) or auto-fetching FX rates (`openspec/config.yaml` Scope Boundaries).
- Re-adding a per-row remittance progress bar or new column to `TradeTable.tsx`.
- Extending `TaxSplitBar` onto `DividendTab.tsx` or `FilingSummarySheet.tsx` in this change (kept clean for future Phase 2 reuse).

## Architecture & Data Flow

```text
+-----------------------------------------------------------------------------+
| Redux Store: state.trade (gains: RealizedGainResult[], selectedTaxYear)     |
+--------------------------------------+--------------------------------------+
                                       |
                                       v
+-----------------------------------------------------------------------------+
| Pure Engine: src/engine/taxJourney.ts (zero React/Redux/DOM/i18n)           |
|  - computeRemittanceBreakdown(gain, remit, trancheIndex, trancheCount)      |
|  - computeYearRemittanceBreakdowns(gains, taxYear)                          |
|  - computeTaxYearJourney(gains, taxYear) -> TaxYearJourneySummary           |
|  - simulateOffshoreGainTHB(potentialGainUSD, fxRateTHB) -> number | null    |
+--------------------------------------+--------------------------------------+
                                       | (useMemo in Dashboard.tsx)
          +----------------------------+----------------------------+
          v                            v                            v
+-------------------+      +-----------------------+      +-------------------+
| TradesTab         |      | RemitForm (Concept C) |      | RemittanceLog     |
| (Concept B)       |      | - Live TaxSplitBar    |      | (Concepts D + A)  |
| - ProceedsJourney |      | - Clamped loss THB=0  |      | - MonthlyChart    |
|   Card (<details> |      | - Cross-year notice   |      |   (collapsed,     |
|   collapsed)      |      |                       |      |    >=2 active mo) |
| - Opt-in FX input |      |                       |      | - Row TaxSplitBar |
|   (20..50)        |      |                       |      | - [Sold YYYY]     |
+-------------------+      +-----------------------+      | - 4-step Trace    |
                                                          +-------------------+
```

### Pure Types & Function Signatures (`src/engine/taxJourney.ts`)

- **`RemittanceOutcome`**: `'gain' | 'loss' | 'breakeven' | 'unapplied'` (string union per `erasableSyntaxOnly`).
- **`RemittanceTaxBreakdown`**:
  - Identity & origin: `remittanceId`, `sellTradeId`, `symbol`, `provider`, `sellDate`, `remitDate`, `isCrossYearSale`, `unapplied`, `notes?`, `docRef?`, `trancheIndex` (1-based among applied+kept tranches on the sale sorted chronologically), `trancheCount`.
  - Sale & FIFO context: `sellRevenueUSD`, `buyCostBasisUSD`, `saleGainUSD`, `gainPercent`, `matchedLots`, `reinvestedUSD`, `remainingProceedsUSD`.
  - Clamped decomposition: `amountUSD`, `fxRateTHB`, `amountTHB`, `outcome`, `taxableGainUSD`, `taxFreePrincipalUSD`, `excludedLossUSD`, `assessableIncomeTHB`, `taxFreePrincipalTHB`, `taxableShareRatio` (`[0, 1]`).
  - Math invariant for every non-unapplied item:
    - `taxableGainUSD = Math.max(0, amountUSD * gainPercent)` (note: handles `gainPercent < -1` safely).
    - `taxFreePrincipalUSD = Math.max(0, amountUSD - taxableGainUSD)`.
    - `taxFreePrincipalTHB + assessableIncomeTHB === amountTHB`.
- **`MonthlyRemittancePoint`**: `month` (`1..12`), `remitCount`, `remittedUSD`, `remittedTHB`, `principalTHB`, `assessableTHB`, `cumulativeRemittedTHB`, `cumulativePrincipalTHB`, `cumulativeAssessableTHB`, `hasCrossYearSale`, `hasLossRemittance`.
- **`TaxYearJourneySummary`**:
  - Stage 1 Pool (USD): `saleYearRevenueUSD`, `saleYearProfitableRevenueUSD`, `saleYearLossRevenueUSD`, `fromPriorYearSalesUSD`, `poolTotalUSD`.
  - Stage 2 Fate (USD): `yearRemittedUSD`, `yearRemittedFromSameYearUSD`, `yearRemittedFromPriorYearsUSD`, `cohortRemittedOtherYearsUSD`, `cohortReinvestedUSD`, `cohortRemainingOffshoreUSD`, `fateTotalUSD`, `hasUnclampedOverflow`.
  - Stage 3 Tax Result (THB & USD exposure): `totalRemittedTHB`, `taxFreePrincipalTHB`, `assessableGainTHB`, `assessableGainUSD`, `excludedLossesUSD`, `cohortRemainingGainSalesUSD`, `cohortRemainingLossSalesUSD`, `cohortRemainingPotentialGainUSD` (USD only).
  - Diagnostics & Timeline: `unappliedCount`, `unappliedAmountUSD`, `months` (length 12), `activeMonthCount`, `showMonthlyChart` (`activeMonthCount >= 2`).

## Decisions

1. **Zero-dependency React + HTML/CSS + fixed-`viewBox` inline SVG instead of charting libraries.**
   - *Rationale*: Recharts adds ~180–250 KB (+27–38% on the 663 KB GAS single-file bundle), breaks in jsdom without `ResizeObserver`, and clips Thai vowels inside SVG `<text>`; Chart.js (+70–85 KB) renders onto `<canvas>` that cannot read CSS `var(--color-*)` tokens or be asserted cleanly in jsdom. Pure HTML/CSS bars + a fixed-`viewBox` SVG monthly geometry component add only ~6–9 KB total, keep all Thai/numeric text in crisp HTML (`Sarabun`, `.mono` `tabular-nums`, `:lang(th)`), and automatically honor dark mode, compact density, and `prefers-reduced-motion`.
   - *Alternative*: `d3-scale` + `d3-shape` (~15–25 KB) — deferred unless future multi-year continuous charts are needed.

2. **Thin-slice `min-width: 4px` floor (`TaxSplitBar`) and `Assessable THB` default scale (`MonthlyRemittanceChart`).**
   - *Rationale*: Real sales (`data_test/tax_tracker_gains.json`) show ~2% gain margins. A naive proportional bar leaves 2% nearly invisible; reserving `min-width: 4px` when `taxableShareRatio > 0` keeps the gain sliver visible while placing exact `%` and THB figures outside the track. Similarly, `MonthlyRemittanceChart` defaults to `Assessable THB` (Y-axis scaled to assessable baht, with a toggle to `Total Split`) so 2% gains aren't flattened by 98% principal bars.

3. **Exact cross-year USD flow conservation via a conditional 4th Stage-2 lane (`cohortRemittedOtherYearsUSD`).**
   - *Rationale*: When viewing year `2025` after a 2025 sale was remitted in `2026`, `saleYearRevenueUSD` would exceed `yearRemittedUSD + cohortReinvestedUSD + cohortRemainingOffshoreUSD` unless `cohortRemittedOtherYearsUSD` is explicitly accounted for. Rendering that 4th lane **only when `cohortRemittedOtherYearsUSD > MONEY_TOLERANCE_USD`** keeps current-year books clean while preserving `Stage 1 === Stage 2` across all years.

4. **Collapsed-by-default `<details>` for both `ProceedsJourneyCard` and `MonthlyRemittanceChart`, plus `activeMonthCount >= 2` gating.**
   - *Rationale*: Protects the above-the-fold gains delivered by `ux-declutter-and-responsive-overhaul`. Each collapsed `<summary>` occupies ~48px with a miniature preview bar and headline metric, and hiding `MonthlyRemittanceChart` when `activeMonthCount < 2` avoids rendering sparse 12-month charts for users with only 1–2 annual remittances.

5. **USD-only offshore potential gain by default + opt-in blank FX simulator (`VALIDATION.FX_RATE_MIN..MAX` = `20..50`).**
   - *Rationale*: Per Thai Revenue Rules and `openspec/config.yaml`, THB depends on the unknown future remittance-date FX rate. Auto-guessing an FX rate or plotting a hypothetical cap line on `MonthlyRemittanceChart` risks users mistaking simulated baht for official PND 90 income.

6. **Backward-compatible optional props on `TradesTab` and `RemittanceLog`.**
   - *Rationale*: `Dashboard.tsx` computes `journey` and `breakdowns` via `useMemo` and passes them as props (`journey?: TaxYearJourneySummary`, `breakdowns?: RemittanceTaxBreakdown[]`), while `TradesTab` and `RemittanceLog` fall back to computing via `taxJourney.ts` if omitted in standalone component tests. This enforces `dashboard-tab-layout`'s pure-engine separation without breaking existing `TradesTab.spec.tsx` or `RemittanceLog.spec.tsx` test harnesses.

## Risks / Trade-offs

- **Loss-sale clamping changes `RemittanceLog` behavior on negative-gain remittances**: Any prior test or assumption expecting negative `taxableTHB` in `RemittanceLog` or `RemitForm` is intentionally corrected to `฿0.00` to match `fifoEngine.ts` and §40(4)(g); `openspec/specs/remittance-log/spec.md` is updated accordingly.
- **Over-recorded proceeds clamping**: If an external data state has `totalRemittedUSD + reinvestedUSD > sellRevenueUSD` (handled via `unapplied: true` during FIFO replay), `cohortRemainingOffshoreUSD` clamps at `0` per gain (`fifoEngine.ts:347`); `hasUnclampedOverflow` surfaces any mismatch gracefully without negative balances.
- **GAS `HtmlService` iframe scrolling & touch targets**: Interactive month selectors in `MonthlyRemittanceChart` and trace expand toggles in `RemittanceLog` avoid viewport-`fixed` hover popovers (incompatible with `body` scrolling and touch devices), using inline click/tap detail strips and `>= 44px` touch hit targets.
