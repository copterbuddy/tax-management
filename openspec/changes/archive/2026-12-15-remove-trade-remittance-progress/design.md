# Design

## Context

`TradeTable` (`src/components/TradeTable.tsx`) currently displays a 9-column desktop table and paired mobile cards (`.trade-cards`):

- **Desktop header** (line 300): `<th className="num col-optional col-remitted">{t('trade:colRemitted')}</th>`
- **Desktop cell** (lines 379-388): `<td className="num remit-cell col-optional col-remitted">` rendering `.remit-progress-wrap` with `.remit-progress`, `.remit-bar` (`totalRemittedUSD / sellRevenueUSD`), and `.remit-text` (`$${gain.totalRemittedUSD.toFixed(0)} / $${gain.sellRevenueUSD.toFixed(0)}`) on `SELL` rows, or `-` on `BUY` rows.
- **Expandable detail row** (line 129): `<td colSpan={9}>` spanning all 9 columns.
- **Mobile card row** (lines 487-495): a `.trade-card-row` with `t('trade:remittedLabel')` and an inline `.remit-progress` / `.remit-bar` alongside `$remitted / $revenue`.
- **Stylesheet** (`src/index.css`): `.col-optional { display: table-cell; }` (line 1176), `@media (max-width: 767px) { .col-remitted { display: none; } }` (lines 1178-1180), and the `Remittance Progress Bar` block (lines 1297-1334: `.remit-progress-wrap`, `.remit-progress`, `.remit-bar`, `.remit-text`). Immediately adjacent at lines 1182-1184 is `.col-tablet-hide`, which is used by `DividendTab.tsx`.
- **Locales**: `colRemitted` (line 16) and `remittedLabel` (line 47) exist in both `src/i18n/locales/th/trade.json` and `src/i18n/locales/en/trade.json`. (`dividend.json` also defines `colRemitted`, which is still used by `DividendTab.tsx` line 632.)

In practice, the progress bar causes confusion because `fifoEngine.ts` tracks unreturned sale proceeds as `sellRevenueUSD - totalRemittedUSD - reinvestedUSD`, whereas the bar only divides `totalRemittedUSD / sellRevenueUSD`. It also displays on capital-loss `SELL` rows, rounds to whole dollars (`.toFixed(0)`), and stays empty (`-`) on every `BUY` row while already hidden below `768px`.

## Goals / Non-Goals

**Goals:**
- Remove the `Remitted` column and progress bar from both the desktop table and mobile `.trade-cards` in `src/components/TradeTable.tsx`.
- Update `.trade-detail-row` `colSpan` from `9` to `8` so expanded fee/note panes span the 8-column table cleanly.
- Remove dead `.col-optional`, `.col-remitted`, and `.remit-progress*` / `.remit-text` CSS rules from `src/index.css`, and remove unused `colRemitted` / `remittedLabel` keys from `th/trade.json` and `en/trade.json`.
- Update unit tests (`src/components/TradeTable.spec.tsx`, `src/styles.spec.ts`) following TDD so the 8-column layout and cleanup are verified automatically.

**Non-Goals:**
- Modifying `TradesTab.tsx` (4 KPI cards, collapsible `Outstanding Proceeds` panel with `Remit` and `Mark reinvested` actions, or multi-broker `Provider Breakdown`).
- Modifying `RemittanceLog.tsx`, `DividendTab.tsx` (including `dividend:colRemitted` and `.col-tablet-hide`), `fifoEngine.ts`, or `tradeSlice.ts`.
- Removing `totalRemittedUSD` or `reinvestedUSD` from `RealizedGainResult` or any engine/tax calculation.

## Decisions

1. **Remove the entire `Remitted` column and mobile card row (Option A) rather than replacing it with text/badges or moving it into the detail row.**
   - *Rationale*: `BUY` rows never have remittances, so a dedicated column leaves half the table with `-`. Meanwhile, `TradesTab` KPI cards, the collapsible Outstanding Proceeds panel (which accounts for both `totalRemittedUSD` and `reinvestedUSD`), `TradeTable`'s `Assessable (THB)` column, and `RemittanceLog` already provide clearer, accurate remittance visibility and actions. Dropping the column also frees horizontal room across tablet and desktop viewports (`768px+`).
   - *Alternatives considered*:
     - *Option B (Replace progress bar with status badge + `$remitted / $remaining` like `DividendTab`)* — rejected because `TradeTable` mixes `BUY` and `SELL` rows, and Outstanding Proceeds already exposes actionable balances per sale.
     - *Option C (Move remitted progress into the expandable detail row)* — rejected because the progress bar itself is unused/misleading without `reinvestedUSD`, and remittance history belongs in `RemittanceLog`.

2. **Delete unused CSS rules and `trade` locale keys rather than leaving dormant styles or translations.**
   - *Rationale*: Verified via codebase search that `.col-optional`, `.col-remitted`, `.remit-progress-wrap`, `.remit-progress`, `.remit-bar`, `.remit-text`, `trade:colRemitted`, and `trade:remittedLabel` have zero remaining callers outside `TradeTable.tsx` and `TradeTable.spec.tsx`. Keeping `.col-tablet-hide` (`src/index.css` lines 1182-1184) preserves `DividendTab`'s tablet column hiding, and keeping `dividend:colRemitted` preserves `DividendTab` mobile card labels.

3. **Keep `specs/visual-comfort/spec.md` conflict-free with `ux-declutter-and-responsive-overhaul`.**
   - *Rationale*: `openspec/changes/ux-declutter-and-responsive-overhaul` is still unarchived on disk and modifies `Trade table supports quick search, type filtering, stacked cells, and expandable row details`. Retiring `Remittance progress label is not clipped by the progress bar track` (`## REMOVED Requirements`) and adding `Trade table omits the remitted column and progress bar` (`## ADDED Requirements`) avoids conflicting requirement deltas between changes.

## Risks / Trade-offs

- **Existing test update**: `src/components/TradeTable.spec.tsx` (lines 143-179) currently asserts `.remit-progress-wrap`, `.remit-progress`, and `.remit-text` (`$3000 / $6636`). That test will be replaced with tests verifying the 8-column header structure, `colSpan="8"`, absence of `.remit-progress*` elements across desktop and mobile views, and preservation of `Assessable (THB)`.
- **E2E tests**: Verified `e2e/responsive-smoke.spec.ts` does not query `.remit-progress*` or `TradeTable`'s `Remitted` column (line 185 only checks `.trade-table tbody tr.row-sell`), so existing E2E smoke tests remain compatible and will be re-run to confirm zero layout regressions.
