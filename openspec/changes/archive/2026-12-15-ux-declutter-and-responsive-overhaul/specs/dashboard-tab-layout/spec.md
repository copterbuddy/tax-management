## REMOVED Requirements

### Requirement: The tax-year control is shown only where it applies

**Reason**: Superseded by a single synchronized Global Tax Year selector in the dashboard header so Trades, Dividends, Remittances, and `FilingSummarySheet` always share a consistent tax year and reclaim ~56px of vertical space per tab.

### Requirement: Every year control is labelled with the period it filters

**Reason**: Replaced by the single labeled Global Tax Year selector in the dashboard header; tabs no longer render separate uncoordinated year selectors.

## ADDED Requirements

### Requirement: A single labeled global tax-year selector synchronizes all tabs and filing summary

The dashboard header SHALL render one visibly labeled Global Tax Year selector (`Tax Year` in English, `ปีภาษี` in Thai) populated with the sorted union of years across trades, capital-gain remittances, dividends, and the current calendar year. Changing this selector SHALL update `selectedTaxYear` for Trades, `displayYear` for Dividends, the filtered year for `RemittanceLog`, and `FilingSummarySheet` simultaneously, and per-tab `.year-filter` bars and the Trades-only `.data-freshness` indicator SHALL NOT be rendered.

#### Scenario: Changing the global tax year updates all three tabs and Filing Summary together

- **WHEN** the user changes the header Global Tax Year selector from `2026` to `2025`
- **THEN** Trades KPIs/table, Dividends KPIs/table, Remittance Log rows/totals, and the `FilingSummarySheet` year all update to `2025`

#### Scenario: Tabs do not render redundant per-tab year bars or data-freshness dots

- **WHEN** `TradesTab`, `DividendTab`, or `RemittanceLog` renders
- **THEN** no per-tab `.year-filter` row or `.data-freshness` indicator is rendered inside tab content

## MODIFIED Requirements

### Requirement: Capital-gain summary belongs to the Trades tab

The four capital-gain summary cards (assessable income, total remitted, realised gain, not yet remitted) and any per-provider breakdown SHALL render only while the Trades tab is active and SHALL NOT render while the Dividend or Remittances tab is active. When `<= 1` provider has remittances dated in the selected tax year, the per-provider breakdown SHALL NOT be rendered. When `> 1` providers have remittances in the selected tax year, the per-provider breakdown SHALL appear inside a compact collapsible disclosure (`<details className="provider-breakdown">`) with one summary entry per provider that has a remittance in that year.

#### Scenario: Single-provider year omits redundant provider breakdown

- **WHEN** the Trades tab is active and only one provider has remittances in the selected tax year
- **THEN** the four primary capital-gain KPI cards render and `.provider-breakdown` is not rendered

#### Scenario: Multi-provider year renders compact collapsible provider breakdown

- **WHEN** the Trades tab is active and two or more providers have remittances in the selected tax year
- **THEN** `.provider-breakdown` renders a collapsible breakdown containing only those providers

#### Scenario: Dividend and Remittances tabs show no capital-gain cards

- **WHEN** the Dividend or Remittances tab is active
- **THEN** no capital-gain summary card and no per-provider breakdown is present in the rendered output

### Requirement: The not-yet-remitted card reports proceeds not yet returned to Thailand

The capital-gain "not yet remitted" card SHALL display the engine-provided outstanding-proceeds figure for the selected tax year. Its concise title and tooltip SHALL describe sale proceeds that have not been returned to Thailand without repeating a sentence-length subtitle or implying offshore cash custody.

#### Scenario: Card shows the engine figure cleanly without verbose subtitle clutter

- **WHEN** the Trades tab renders for a tax year whose outstanding proceeds are `0`
- **THEN** the card displays `$0.00` without sentence-length explanatory prose inside the card body
- **AND** its title and tooltip describe proceeds not yet returned to Thailand without implying offshore cash accounts

### Requirement: A tab's empty state points at the control that filters that tab

When a tab has no rows for the selected tax year, the guidance it shows SHALL reference the header Global Tax Year selector. When search or filter controls match zero rows within a populated year, the filtered-empty state SHALL display tab-appropriate copy and a Clear Filters button.

#### Scenario: Empty year state references the global tax year selector

- **WHEN** `TradesTab`, `DividendTab`, or `RemittanceLog` has no records for the selected global tax year
- **THEN** the empty state guidance refers to the global Tax Year selector

#### Scenario: Filtered-empty state shows tab-specific copy and Clear Filters action

- **WHEN** search or filter selections in `TradeTable`, `DividendTab`, or `RemittanceLog` hide all rows
- **THEN** the empty state renders tab-specific no-match copy and a Clear Filters button that resets active search and filter controls
