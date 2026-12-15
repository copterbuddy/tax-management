## REMOVED Requirements

### Requirement: Remittance progress label is not clipped by the progress bar track

**Reason**: The `Remitted` column and progress bar are removed from `TradeTable` because the bar does not account for `reinvestedUSD`, appears on non-taxable loss rows and empty `BUY` rows, and duplicates clearer remittance workflows in `TradesTab` KPIs, the collapsible Outstanding Proceeds panel, and `RemittanceLog`.

## ADDED Requirements

### Requirement: Trade table omits the remitted column and progress bar

`TradeTable` SHALL render an 8-column desktop table (`Date`, `Symbol`, `Type`, `Qty`, `Total (USD)`, `Gain (USD)`, `Assessable (THB)`, `Actions`) with expandable detail rows spanning 8 columns (`colSpan={8}`), and SHALL NOT render a `Remitted` column or remittance progress bar (`.remit-progress-wrap`, `.remit-progress`, `.remit-bar`) in desktop rows or paired mobile `.trade-card` items. `TradesTab` KPI cards, the collapsible Outstanding Proceeds panel, and `RemittanceLog` SHALL remain unchanged.

#### Scenario: Desktop SELL row renders 8 columns without a remitted progress bar

- **WHEN** `TradeTable` renders a `SELL` trade with realized gain and prior remittances
- **THEN** `.trade-table thead th` contains 8 column headers ending with `Assessable (THB)` and `Actions` and omitting `Remitted`
- **AND** no `.remit-progress-wrap`, `.remit-progress`, or `.remit-bar` element is rendered in the desktop table while `Assessable (THB)` still displays accurately

#### Scenario: Expandable detail row spans all 8 columns

- **WHEN** a user expands a row in `TradeTable`
- **THEN** `.trade-detail-row td` has `colSpan="8"` matching the 8-column desktop header

#### Scenario: Mobile trade card omits the remitted progress row

- **WHEN** `TradeTable` renders paired `.trade-cards` for a `SELL` trade with realized gain
- **THEN** the card displays `Gain (USD)` and `Assessable (THB)` without any `.remit-progress` bar or `Remitted` progress row
