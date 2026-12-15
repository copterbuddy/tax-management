## MODIFIED Requirements

### Requirement: RemittanceLog displays all capital-gain remittances filtered by remittance year

`RemittanceLog` SHALL flatten remittances across all `RealizedGainResult` entries via the pure `src/engine/taxJourney.ts` view-model, filter them by the synchronized header Global Tax Year prop (and optional active month filter from `MonthlyRemittanceChart`), sort newest-first by `remitDate` by default while supporting user-selectable column sorting (`.is-sorted` / `aria-sort`), display date, symbol, provider, cross-year `[Sold YYYY]` origin badge (`sellDate` year < `remitDate` year), USD amount, live-computed THB amount (`amountUSD * fxRateTHB`), FX rate, gain percentage, `TaxSplitBar`, §40(4)(g)-clamped taxable THB (`Math.max(0, amountUSD * gainPercent) * fxRateTHB`), notes, document attachment action, and edit/delete actions, provide an expandable 4-step FIFO-to-THB trace per row/card, and render a paired desktop table (`>= 640px`) and mobile `.trade-cards` view + counted totals summary bar (`<= 639px`) with full `pendingEntityKeys` guard parity. Loss remittances SHALL display `฿0.00` assessable THB and SHALL NOT subtract losses from `totalTaxable`.

#### Scenario: Loss remittance clamps row taxable THB to zero and preserves footer totalTaxable

- **WHEN** the selected year contains one profitable remittance (`+฿4,409.51` assessable THB) and one loss remittance (`gainUSD = -100`, `amountUSD = 500`, `fxRateTHB = 34.0`)
- **THEN** the loss row displays `฿0.00` assessable THB (never a negative baht figure) and is styled as a non-deductible loss rather than `.gain-positive`
- **AND** the footer and mobile summary `totalTaxable` remain `฿4,409.51` (agreeing with `TaxSummary.taxableGainTHB`)

#### Scenario: Cross-year remittances show origin badge and expandable FIFO trace

- **WHEN** a `2026` remittance originates from a `2025` sale and the user expands its row in `RemittanceLog`
- **THEN** `[Sold 2025]` and `TaxSplitBar` appear on the row and mobile card, and the expanded pane shows the matched FIFO buy lots, sale gain %, remittance split, and THB conversion

---

### Requirement: RemitForm previews THB impact and supports full-remaining shortcut

`RemitForm` SHALL render inside `BaseDialog`, list sales with positive `remainingProceedsUSD` (plus the target sale when editing an existing remittance), use empty placeholders with `inputMode="decimal"` rather than literal `0` defaults, offer a shortcut button to fill `remainingProceedsUSD`, surface a cross-year notice when `sellDate` year differs from `remitDate` year, and display a compact 3-column live summary strip alongside `TaxSplitBar` using §40(4)(g)-clamped `computeRemittanceBreakdown` whenever positive USD amount and FX rate are entered.

#### Scenario: RemitForm displays clamped ฿0.00 preview and hatched TaxSplitBar for loss sales

- **WHEN** `RemitForm` opens on a loss sale (`gainPercent < 0`) and the user enters a positive USD amount and FX rate
- **THEN** the live preview displays `TaxSplitBar` in loss state, `$0.00` taxable gain USD, and `฿0.00` assessable THB with a non-deductible §40(4)(g) explanation
- **AND** when `sellDate` is in `2025` and `remitDate` is in `2026`, the form displays a cross-year tax-year notice
