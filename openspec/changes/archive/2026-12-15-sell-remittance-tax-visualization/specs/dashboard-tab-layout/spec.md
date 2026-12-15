## ADDED Requirements

### Requirement: Proceeds journey disclosure belongs to TradesTab and starts collapsed

`ProceedsJourneyCard` SHALL render only while the Trades tab is active, positioned below the four capital-gain KPI cards and above `.outstanding-proceeds`. It SHALL start collapsed by default (`<details className="proceeds-journey">` without the `open` attribute) so `TradeTable` stays compact above the fold, SHALL read all Stage 1–3 figures exclusively from the engine-computed `TaxYearJourneySummary` (never deriving summary math inline in the component), and SHALL NOT render on the Dividends or Remittances tabs.

#### Scenario: Proceeds journey card stays scoped to TradesTab and collapsed initially

- **WHEN** `Dashboard` renders the Trades tab
- **THEN** `details.proceeds-journey` renders below the 4 capital-gain KPI cards without the `open` attribute
- **AND** switching to the Dividends or Remittances tab does not render `details.proceeds-journey`
