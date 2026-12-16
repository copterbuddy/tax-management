# remittance-tax-visualization Specification

## Purpose

Provides cohesive macro ("along the way") and micro (per-remittance transaction) visualizations explaining how foreign-stock sales, offshore reinvestments, and remittances to Thailand translate into PND 90 assessable income (THB), backed by pure calculation view-models and zero-dependency UI components.

## Requirements

### Requirement: Pure engine computes clamped per-remittance tax breakdowns

`src/engine/taxJourney.ts` SHALL expose pure functions (`computeRemittanceBreakdown`, `computeYearRemittanceBreakdowns`) that derive each remittance's complete tax decomposition without React, Redux, DOM, or i18n dependencies. For any remittance with `amountUSD` and `fxRateTHB`, `taxableGainUSD` SHALL be clamped via `Math.min(amountUSD, Math.max(0, amountUSD * gainPercent))`, `taxFreePrincipalUSD` SHALL be `Math.max(0, amountUSD - taxableGainUSD)` (so loss sales, extreme losses where `gainPercent < -1`, and corrupted `gainPercent > 1` inputs never yield negative `taxFreePrincipalUSD` or `taxFreePrincipalTHB`), `assessableIncomeTHB` SHALL be `taxableGainUSD * fxRateTHB`, `taxFreePrincipalTHB` SHALL be `taxFreePrincipalUSD * fxRateTHB`, `excludedLossUSD` SHALL track `Math.max(0, -(amountUSD * gainPercent))`, and `outcome` SHALL classify `'gain' | 'loss' | 'breakeven' | 'unapplied'`. Each breakdown SHALL carry origin context (`sellDate`, `isCrossYearSale`, `sellRevenueUSD`, `buyCostBasisUSD`, `saleGainUSD`, `gainPercent`, `matchedLots`, `reinvestedUSD`, `remainingProceedsUSD`, `trancheIndex`, and `trancheCount`).

#### Scenario: Profitable remittance splits principal and assessable gain accurately

- **WHEN** a remittance of `$1,000` at `35.00` THB/USD comes from a sale with `gainPercent = 0.02` (2%)
- **THEN** `outcome` is `'gain'`, `taxableGainUSD` is `20`, `taxFreePrincipalUSD` is `980`, `assessableIncomeTHB` is `700`, `taxFreePrincipalTHB` is `34300`, `taxableShareRatio` is `0.02`, and `taxFreePrincipalTHB + assessableIncomeTHB === 35000`

#### Scenario: Loss and extreme-loss remittances clamp assessable THB to zero

- **WHEN** a remittance of `$500` at `34.00` THB/USD belongs to a loss sale with `gainPercent = -1.25`
- **THEN** `outcome` is `'loss'`, `taxableGainUSD` is `0`, `assessableIncomeTHB` is `0`, `taxFreePrincipalUSD` is `500`, `taxFreePrincipalTHB` is `17000`, and `excludedLossUSD` is `625`

#### Scenario: Zero-gain, zero-revenue, and unapplied remittances produce safe non-NaN results

- **WHEN** a sale has `gainUSD === 0` or `sellRevenueUSD <= 0`, or a remittance carries `unapplied: true`, or `gainPercent > 1`
- **THEN** `assessableIncomeTHB` and `taxFreePrincipalTHB` are non-negative with no `NaN` values, `unapplied` classifies as `'unapplied'`, and `computeYearRemittanceBreakdowns` flags `isCrossYearSale` as `true` whenever `sellDate.slice(0, 4) !== remitDate.slice(0, 4)`

### Requirement: Pure engine computes cross-year-conserving tax-year proceeds journey and monthly timeline

`src/engine/taxJourney.ts` SHALL expose `computeTaxYearJourney(gains, taxYear)` returning a `TaxYearJourneySummary` and `simulateOffshoreGainTHB(potentialGainUSD, fxRateTHB)` respecting `VALIDATION.FX_RATE_MIN` (`20`) and `VALIDATION.FX_RATE_MAX` (`50`). `TaxYearJourneySummary` SHALL classify breakeven sales (`gainUSD === 0`) consistently outside loss-sale revenue buckets, use `reinvestedUSDOf(g)` for non-negative reinvested handling, handle negative `sellRevenueUSD` (fees exceeding notional) without tripping false overflow or breaking Stage 1/2 reconciliation, reject invalid calendar-month dates cleanly so Stage 3 `assessableGainTHB` always equals `TaxSummary.taxableGainTHB`, report remaining offshore potential gain strictly in USD (`cohortRemainingPotentialGainUSD`) without inventing an FX rate, exclude `unapplied: true` remittances from all totals and timeline buckets (while reporting `unappliedCount` and `unappliedAmountUSD`), and compute 12 chronological monthly buckets (`months[0..11]`), `activeMonthCount`, and `showMonthlyChart === (activeMonthCount >= 2)`.

#### Scenario: Cross-year cohort remittance conserves USD flows across stages

- **WHEN** a 2025 sale of `$10,000` is fully remitted in 2026 and `computeTaxYearJourney(gains, 2025)` is evaluated
- **THEN** `saleYearRevenueUSD` is `10000`, `yearRemittedUSD` is `0`, `cohortRemittedOtherYearsUSD` is `10000`, `cohortRemainingOffshoreUSD` is `0`, and `Stage 1 Pool === Stage 2 Fate` holds exactly

#### Scenario: Breakeven sales and negative-revenue sales conserve totals without false overflow

- **WHEN** a year includes a breakeven sale (`gainUSD === 0`) or a small fractional sale whose fees exceed notional (`sellRevenueUSD < 0`)
- **THEN** breakeven revenue is excluded from loss-only buckets and Stage 1/2 conservation holds without falsely flagging `hasUnclampedOverflow`

#### Scenario: Monthly chart visibility threshold requires at least two active months

- **WHEN** all applied remittances in `2026` occur within a single calendar month (plus any `unapplied` remittance in another month)
- **THEN** `activeMonthCount` is `1` and `showMonthlyChart` is `false`
- **AND** once a second applied remittance occurs in a different calendar month of `2026`, `activeMonthCount` becomes `2` and `showMonthlyChart` becomes `true`

#### Scenario: Opt-in offshore FX simulation validates bounds

- **WHEN** `simulateOffshoreGainTHB(400, 34.5)` is called vs `simulateOffshoreGainTHB(400, 15)`
- **THEN** `34.5` returns `13800` and out-of-range `15` (outside `20..50`) returns `null`

### Requirement: TaxSplitBar communicates principal vs assessable split across all remittance outcomes

`TaxSplitBar` SHALL render a reusable, zero-dependency proportional split indicator supporting `'gain'`, `'loss'`, `'breakeven'`, and `'unapplied'` outcomes with color-blind-safe differentiation (color + fill pattern + external text labels) and accessible `role="img"` semantics. Positive gains smaller than visually detectable width (such as `2%`) SHALL preserve a minimum `4px` visible gain sliver on `'gain'` tracks, exact `%` and THB figures SHALL render outside the bar track (never clipped), `'loss'` outcomes SHALL render a hatched pattern labeled `฿0.00`, and `'unapplied'` outcomes SHALL render a dashed hollow track labeled `—`.

#### Scenario: Small gain percentage preserves a visible sliver without clipping labels

- **WHEN** `TaxSplitBar` renders a `'gain'` breakdown with `taxableShareRatio = 0.02` (`+฿4,409.51` assessable out of `฿216,873.30`)
- **THEN** the assessable segment renders with a minimum `4px` visual floor class/style (`min-width: 4px`)
- **AND** the percentage (`2.0%`) and THB labels sit outside the bar track container

#### Scenario: Loss and unapplied states render distinct non-color indicators

- **WHEN** `TaxSplitBar` renders `'loss'` vs `'unapplied'` outcomes
- **THEN** `'loss'` applies the hatched `.tax-split-track--loss` variant and displays `฿0.00` assessable
- **AND** `'unapplied'` applies the dashed `.tax-split-track--unapplied` variant and displays `—`

---

### Requirement: TradesTab renders a collapsed-by-default 3-stage Proceeds Journey card

`TradesTab` SHALL render `ProceedsJourneyCard` inside a collapsed-by-default `<details className="proceeds-journey">` disclosure directly below `.kpi-grid` and above `.outstanding-proceeds`, keeping `TradeTable` above the fold. Its compact `<summary>` strip (~48px height) SHALL present the title, miniature proportional fate bar, and headline figures (`Assessable THB` / `Still Offshore USD`). Expanding it SHALL reveal the 3-stage Pool (USD) -> Fate (USD, showing `Remitted in other years` only when `cohortRemittedOtherYearsUSD > MONEY_TOLERANCE_USD`) -> Thai Assessable Income (THB) flow on desktop and a vertical 3-step funnel on `<= 639px` mobile. Potential taxable gain on remaining offshore proceeds SHALL default to USD only; an optional blank `Simulate FX (20–50)` input MAY compute a clearly badged simulated THB estimate locally without persisting or modifying PND 90 figures, and copy SHALL carry the PND 90 assessable-income caveat (never claiming tax payable).

#### Scenario: Proceeds Journey card starts collapsed and expands on demand

- **WHEN** `TradesTab` renders for a selected tax year
- **THEN** `details.proceeds-journey` does not have the `open` attribute by default and its `<summary>` shows a compact miniature bar and headline summary
- **AND** clicking `<summary>` opens the 3-stage flow showing USD potential gain for remaining offshore proceeds without any auto-guessed THB projection

#### Scenario: Conditional other-year remittance bucket appears only when non-zero

- **WHEN** `cohortRemittedOtherYearsUSD` is `0` vs `$500.00`
- **THEN** the `Remitted in other years` lane is omitted when `0` and rendered when `$500.00`

#### Scenario: Opt-in FX simulation renders badged estimate within 20-50 bounds

- **WHEN** the user expands `ProceedsJourneyCard` and enters `34.00` into the optional FX simulation input while offshore potential gain is `$400.00`
- **THEN** a clearly badged simulated estimate (`฿13,600.00`) appears without modifying the year's actual YTD assessable total or `TaxSummary`

---

### Requirement: RemittanceLog renders per-remittance Tax DNA and an expandable 4-step FIFO-to-THB trace

`RemittanceLog` SHALL display `TaxSplitBar` (principal vs. assessable gain, clamped loss `฿0.00`, or `unapplied` `—`) and a `[Sold YYYY]` origin badge on cross-year rows (`isCrossYearSale === true`) in both desktop table rows (`>= 640px`) and paired mobile `.trade-cards` (`<= 639px`). Each row and mobile card SHALL include a keyboard-accessible expand button (`aria-expanded`) that toggles a 4-step FIFO-to-THB computation trace detailing: (1) matched FIFO buy lots (`matchedLots`), (2) sale proceeds, cost basis, gain USD, and `gainPercent`, (3) this remittance's USD principal vs. taxable gain split (plus sibling tranche index/count and `reinvestedUSD` context), and (4) THB conversion at `fxRateTHB`.

#### Scenario: Cross-year remittance displays origin badge and Tax DNA split bar

- **WHEN** `RemittanceLog` renders a `2026` remittance originating from a `2025` sale with `20%` gain margin
- **THEN** the row and mobile card display the `[Sold 2025]` badge and `TaxSplitBar` showing `80%` tax-free principal and `20%` assessable gain

#### Scenario: Expanding a remittance row reveals the 4-step FIFO trace

- **WHEN** the user activates the row expand button (`aria-expanded`) on a remittance row or mobile card
- **THEN** `aria-expanded` flips to `"true"` and the expanded trace displays matched FIFO buy lots, sale net revenue/cost/margin, USD principal vs. gain split (with tranche count and `reinvestedUSD`), and the final THB assessable calculation

---

### Requirement: RemitForm displays live TaxSplitBar preview and cross-year taxation notice

`RemitForm` SHALL upgrade `.remit-preview` to render `TaxSplitBar` alongside the clamped USD/THB breakdown whenever positive `amountUSD` and `fxRateTHB` are entered, show `฿0.00` assessable income with a non-deductible §40(4)(g) note for loss sales, and display a cross-year taxation notice whenever the selected sale's `sellDate` year differs from the entered `remitDate` year.

#### Scenario: Entering a loss sale remittance shows ฿0.00 assessable and hatched bar

- **WHEN** a user selects a loss sale in `RemitForm` and enters positive `amountUSD` and `fxRateTHB`
- **THEN** `.remit-preview` renders the loss-state `TaxSplitBar` and `฿0.00` assessable income with a §40(4)(g) non-deductible note (never a negative THB figure)

#### Scenario: Selecting a prior-year sale displays cross-year tax-year notice

- **WHEN** a user selects a `2025` sale while `remitDate` is in `2026`
- **THEN** `RemitForm` displays a clear notice stating the sale from `2025` counts toward tax year `2026`

---

### Requirement: RemittanceLog renders a collapsed-by-default Monthly and Cumulative Assessable chart when at least two distinct months have applied remittances

`RemittanceLog` SHALL render `MonthlyRemittanceChart` inside a collapsed-by-default `<details className="monthly-remit-chart">` disclosure above the log table ONLY when the selected tax year has applied remittances in at least 2 distinct calendar months (`activeMonthCount >= 2`). The chart SHALL use a zero-dependency fixed-`viewBox` pure-geometry SVG plotting 12 monthly bars and a YTD cumulative line using actual recorded THB only (never a speculative what-if cap line), default to `Assessable THB` with a segmented toggle to `Total Split`, show an `unapplied` exclusion notice when applicable, support inline tap-to-inspect monthly summary details, and filter the `RemittanceLog` table/cards when a month bar is clicked/tapped (integrated with `Clear Filters` and reset on Global Tax Year change).

#### Scenario: Chart is omitted for zero or single-month remittance years

- **WHEN** `selectedYear` has applied remittances in only `1` calendar month (even if an `unapplied` remittance exists in a second month)
- **THEN** `MonthlyRemittanceChart` is not rendered

#### Scenario: Chart starts collapsed when >= 2 months exist and filters table on month click

- **WHEN** `selectedYear` has applied remittances in March and May, the user expands `.monthly-remit-chart`, and clicks the March bar
- **THEN** `.monthly-remit-chart` initially lacked `open` before interaction, expands to show the 12-month SVG chart, displays the March inspection summary, and filters `RemittanceLog` rows and counted totals to March
- **AND** clicking `Clear Filters` or switching the Global Tax Year clears the month filter

### Requirement: Trade table and numeric traces display year-scoped assessable gain with consistent currency and FX precision

`TradeTable` SHALL compute each `SELL` row's `Assessable (THB)` strictly from remittances dated in `selectedYear`, negative USD amounts SHALL format as `-$X.XX` (minus before `$`), and tables/traces SHALL preserve up to 4-decimal FX rates and sub-cent unit prices.

#### Scenario: Cross-year sale displays zero assessable gain in its sale year when remitted next year

- **WHEN** a `2025` sale (`+$1,000` gain) has `$0` remitted in `2025` and 100% remitted in `2026` (`฿35,000`) and `selectedYear` is `2025`
- **THEN** `TradeTable` displays `฿0.00` in the `2025` `SELL` row (matching `2025` KPIs) and displays `+฿35,000.00` only when `selectedYear` is `2026`

#### Scenario: Negative USD values and 4-decimal FX/prices format accurately

- **WHEN** a component displays `-$150.00` or an FX rate of `32.0355` / unit price of `0.0025`
- **THEN** negative USD renders as `-$150.00` (never `$-150.00`) and trace/table FX rates display up to 4 decimals without truncating `32.0355` to `32.04`
