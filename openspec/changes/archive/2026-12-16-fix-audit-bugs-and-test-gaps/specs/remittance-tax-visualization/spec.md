## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: Trade table and numeric traces display year-scoped assessable gain with consistent currency and FX precision

`TradeTable` SHALL compute each `SELL` row's `Assessable (THB)` strictly from remittances dated in `selectedYear`, negative USD amounts SHALL format as `-$X.XX` (minus before `$`), and tables/traces SHALL preserve up to 4-decimal FX rates and sub-cent unit prices.

#### Scenario: Cross-year sale displays zero assessable gain in its sale year when remitted next year

- **WHEN** a `2025` sale (`+$1,000` gain) has `$0` remitted in `2025` and 100% remitted in `2026` (`฿35,000`) and `selectedYear` is `2025`
- **THEN** `TradeTable` displays `฿0.00` in the `2025` `SELL` row (matching `2025` KPIs) and displays `+฿35,000.00` only when `selectedYear` is `2026`

#### Scenario: Negative USD values and 4-decimal FX/prices format accurately

- **WHEN** a component displays `-$150.00` or an FX rate of `32.0355` / unit price of `0.0025`
- **THEN** negative USD renders as `-$150.00` (never `$-150.00`) and trace/table FX rates display up to 4 decimals without truncating `32.0355` to `32.04`
