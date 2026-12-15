# Proposal

## Why

The `Remitted` (`นำเข้าแล้ว`) column and progress bar in `TradeTable` are impractical and misleading in real-world usage:

1. **Ignores offshore reinvestment (`reinvestedUSD`)**: `fifoEngine.ts` computes a sale's unreturned balance as `sellRevenueUSD - totalRemittedUSD - reinvestedUSD`, whereas the progress bar tracks only `totalRemittedUSD / sellRevenueUSD`. A sale settled via offshore reinvestment shows `$0` remaining in the Outstanding Proceeds panel while its table row still displays an incomplete progress bar, contradicting the summary.
2. **Shown on non-taxable loss rows**: `SELL` trades with a capital loss carry no Thai assessable income (`loss` in the adjacent column), yet the progress bar still renders as if remittance follow-up is pending.
3. **Whole-dollar rounding hides sub-dollar balances**: `.toFixed(0)` in `.remit-text` can display `$100 / $100` while cents remain outstanding, creating a false impression that proceeds are settled.
4. **Low-signal column clutter**: All `BUY` rows render `-` in this column, and the column is already hidden on viewports `<= 767px` via `.col-remitted`. Meanwhile, actual remittance status, remaining proceeds, and recording actions are already handled clearly by the `TradesTab` KPI cards, the collapsible Outstanding Proceeds panel (`Remit` / `Mark reinvested`), the `Assessable (THB)` column, and `RemittanceLog`.

## What Changes

- Remove the `Remitted` (`นำเข้าแล้ว`) desktop table column (`<th>` and `<td>` containing `.remit-progress-wrap`, `.remit-progress`, `.remit-bar`, and `.remit-text`) from `src/components/TradeTable.tsx`, reducing the desktop table from 9 to 8 columns (`Date`, `Symbol`, `Type`, `Qty`, `Total (USD)`, `Gain (USD)`, `Assessable (THB)`, `Actions`) and updating `.trade-detail-row`'s `<td colSpan={9}>` to `<td colSpan={8}>`.
- Remove the `Remitted` (`นำเข้าแล้ว`) progress bar row (`remittedLabel` and `.remit-progress`) from mobile `.trade-cards` in `src/components/TradeTable.tsx`.
- Remove unused CSS rules from `src/index.css`: `.col-optional`, `@media (max-width: 767px) { .col-remitted { display: none; } }`, and the `Remittance Progress Bar` block (`.remit-progress-wrap`, `.remit-progress`, `.remit-bar`, `.remit-text`), while preserving `.col-tablet-hide` (used by `DividendTab`).
- Remove unused i18n keys `colRemitted` and `remittedLabel` from `src/i18n/locales/th/trade.json` and `src/i18n/locales/en/trade.json` (preserving `colRemitted` in `dividend.json`).
- Update `src/components/TradeTable.spec.tsx` and `src/styles.spec.ts` to verify the 8-column desktop table, `colSpan="8"` on expanded detail rows, absence of remittance progress bars on desktop and mobile, and removal of the unused CSS selectors.
- Keep everything else on `TradesTab` unchanged: the 4 KPI cards, the collapsible Outstanding Proceeds panel (`Remit` / `Mark reinvested` actions), multi-broker Provider Breakdown, the `Assessable (THB)` column, and the `RemittanceLog` tab.

## Capabilities

### New Capabilities
<!-- None — this change streamlines an existing table view. -->

### Modified Capabilities
- `visual-comfort`: Retire `Remittance progress label is not clipped by the progress bar track` and add `Trade table omits the remitted column and progress bar`.

## Impact

- **Affected**:
  - `src/components/TradeTable.tsx`
  - `src/components/TradeTable.spec.tsx`
  - `src/index.css`
  - `src/styles.spec.ts`
  - `src/i18n/locales/th/trade.json`
  - `src/i18n/locales/en/trade.json`
  - `openspec/specs/visual-comfort/spec.md`
- **Unaffected**:
  - `src/components/TradesTab.tsx` (4 KPI cards, collapsible Outstanding Proceeds panel, multi-broker Provider Breakdown)
  - `src/components/RemittanceLog.tsx`
  - `src/components/DividendTab.tsx` (and `src/i18n/locales/{th,en}/dividend.json`)
  - `src/engine/fifoEngine.ts` and `src/store/tradeSlice.ts` (`totalRemittedUSD`, `reinvestedUSD`, and remittance totals remain untouched)
  - `e2e/responsive-smoke.spec.ts`
