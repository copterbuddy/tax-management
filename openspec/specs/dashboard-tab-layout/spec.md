# dashboard-tab-layout Specification

## Purpose

Defines how the dashboard is divided into tabs: where the tab navigation sits, which summary numbers
each tab shows, which year control each tab exposes and how it is labelled, and what a tab tells the
user when it has no rows for the selected period.

## Requirements

### Requirement: Tab navigation precedes all tab content

The dashboard SHALL render its tab navigation above all tab-specific content, directly below the page
header. No summary card, year control, or table belonging to a tab SHALL be rendered above the tab
navigation.

#### Scenario: Tab nav is the first content element after the header

- **WHEN** the dashboard renders
- **THEN** the tab navigation appears before any summary card, year selector, or table in document order

#### Scenario: Switching tabs does not require scrolling past another tab's summary

- **WHEN** the user switches from the Trades tab to the Dividend tab
- **THEN** the first dividend summary card follows the tab navigation with no capital-gain card or
  per-provider card in between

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

### Requirement: Tab summaries are computed outside the components

A figure shown on a tab's summary card SHALL come from the calculation engine. A component SHALL NOT
derive a summary total by combining other summary fields.

#### Scenario: No arithmetic in the card

- **WHEN** a summary card's value is traced back to its source
- **THEN** it reads a single field of the tab's summary and performs no subtraction or addition of its own

### Requirement: Outstanding proceeds are resolved from the Trades tab

The list of gains that still hold unreturned proceeds, and the actions that resolve them, SHALL sit on
the Trades tab, next to the capital-gain summary cards they explain.

#### Scenario: List accompanies the cards

- **WHEN** the Trades tab renders and at least one gain has an outstanding balance
- **THEN** the list appears on that tab and its rows' actions update the same figures the cards show

### Requirement: The realised-gain card describes this year's sales only

The net gain/loss card SHALL read the engine-provided realized gain of every sale dated in the selected
tax year. Its title and tooltip SHALL state that the figure covers the year's sales regardless of
remittance status, that each sale counts at its full figure rather than pro rata, and that the tax
figure comes from remittances on the other cards, so the cards do not sum to it.

#### Scenario: A profitable sale that was never remitted moves the card

- **WHEN** the selected year contains a profitable sale with no remittance
- **THEN** the card's figure includes that sale's gain

#### Scenario: The card states its own basis

- **WHEN** the card's title and tooltip are inspected in either language
- **THEN** they say the figure covers this year's sales and does not depend on whether they were remitted

#### Scenario: The card does not imply the cards sum to the tax figure

- **WHEN** the card's tooltip is inspected in either language
- **THEN** it states that the tax figure is computed from remittances and therefore differs from the sum of the
  sale figures

### Requirement: The remitted card counts remittances dated in the tax year

The total-remitted card SHALL read the engine-provided total of every remittance dated in the selected
tax year, whatever year the sale it belongs to was made in. Its subtitle SHALL report the number of
distinct sales those remittances belong to, and its title and tooltip SHALL state that it counts money
remitted during that year.

#### Scenario: A remittance against an earlier year's sale is included

- **WHEN** the selected year contains a remittance belonging to a sale made in an earlier year
- **THEN** the card's figure includes it

#### Scenario: The subtitle counts the sales behind the remittances

- **WHEN** the year's remittances belong to three sales
- **THEN** the subtitle reports three, and not the number of sales dated in the year

#### Scenario: The card states its own basis

- **WHEN** the card's title and tooltip are inspected in either language
- **THEN** they say the figure counts remittances dated in the selected tax year, not lifetime remittances

### Requirement: A provider card states the population of each figure

Every provider card SHALL read its figures from one engine-provided provider entry, and its labels
SHALL state that the remitted, taxable and gain figures are those of the remittances dated in the
selected tax year. A gain represented by those remittances SHALL NOT be labelled as a net gain of the
sale year.

#### Scenario: Provider labels name the remittance population

- **WHEN** a provider card renders
- **THEN** its remitted label and its gain label both describe the remittances dated in the selected year

#### Scenario: The gain label is not a sale-year net gain

- **WHEN** a provider card's labels are inspected in either language
- **THEN** no label presents the figure as the provider's net gain or profit on its sales

### Requirement: A tab's empty state points at the control that filters that tab

When a tab has no rows for the selected tax year, the guidance it shows SHALL reference the header Global Tax Year selector. When search or filter controls match zero rows within a populated year, the filtered-empty state SHALL display tab-appropriate copy and a Clear Filters button.

#### Scenario: Empty year state references the global tax year selector

- **WHEN** `TradesTab`, `DividendTab`, or `RemittanceLog` has no records for the selected global tax year
- **THEN** the empty state guidance refers to the global Tax Year selector

#### Scenario: Filtered-empty state shows tab-specific copy and Clear Filters action

- **WHEN** search or filter selections in `TradeTable`, `DividendTab`, or `RemittanceLog` hide all rows
- **THEN** the empty state renders tab-specific no-match copy and a Clear Filters button that resets active search and filter controls

### Requirement: Summary cards use only defined visual variants

Every summary card SHALL be rendered with one of the visual variants the card component defines. A
variant the component does not define SHALL NOT be requested. Every variant that signals a state —
positive, negative, highlight and warning — SHALL have a corresponding rule in the stylesheet, so
that requesting it always produces a visible treatment. Variants that mean "no special treatment" are
not required to carry a rule of their own.

#### Scenario: Unremitted dividend card is marked as a warning

- **WHEN** the total unremitted dividend amount is greater than zero
- **THEN** the unremitted dividend card carries the warning variant and is visually distinguished
  from a default card

#### Scenario: No undefined variant is requested

- **WHEN** any dashboard tab renders
- **THEN** every summary card's requested variant is one the card component defines

#### Scenario: State-signalling variants are styled

- **WHEN** the stylesheet is inspected
- **THEN** the positive, negative, highlight and warning variants each have a rule

### Requirement: Expanding one dividend's remittance history does not disturb other rows

Each dividend record SHALL be rendered as a single stable list entry, together with its remittance
history when that history is expanded, so that expanding or collapsing one record leaves every other
row's identity and content unchanged.

#### Scenario: Expanding one row keeps the others stable

- **WHEN** the user expands the remittance history of one dividend record
- **THEN** that record's row and its history render as one entry, and every other row is unchanged and
  still listed exactly once

#### Scenario: Rendering several records produces no list-identity warning

- **WHEN** the Dividend tab renders more than one dividend record
- **THEN** the application emits no missing-key or duplicate-key warning

### Requirement: The capital-gain card names assessable income, not tax payable

The first capital-gain summary card SHALL be titled as assessable income, in both languages, and SHALL NOT be titled as tax. Its tooltip SHALL state that the figure is assessable income before the 150,000 baht exemption, before other income and before progressive rates — that it is not the tax payable — and SHALL state how the figure is computed: the gain portion of each remittance converted at the remittance-date rate, matched by FIFO lots, with exchange-rate differences not treated as income.

#### Scenario: The card is titled as income in Thai

- **WHEN** the Trades tab renders in Thai
- **THEN** the card title reads "เงินได้ที่ต้องยื่น (ประมาณการ)"
- **AND** the title does not contain the word "ภาษี"

#### Scenario: The card is titled as income in English

- **WHEN** the Trades tab renders in English
- **THEN** the card title reads "Assessable Income (est.)"
- **AND** it does not claim to be tax payable

#### Scenario: The tooltip carries the three caveats

- **WHEN** the card's tooltip is read
- **THEN** it states that the figure is before the 150,000 baht exemption and other income
- **AND** it states that the figure is not the tax payable
- **AND** it states the computation: gain portion of each remittance at the remittance-date rate, FIFO lots, exchange-rate differences not treated as income

#### Scenario: Retitling changes no figure

- **WHEN** the card is retitled
- **THEN** the value it displays is unchanged from the computed assessable gain for the selected year

### Requirement: The active tab is addressable in the URL

The dashboard SHALL read the active tab from the URL fragment on load and SHALL write the fragment when the user switches tabs, using a history replacement rather than a new history entry. An empty or unrecognised fragment SHALL open the Trades tab.

#### Scenario: Reload restores the tab

- **WHEN** the app is loaded with the fragment `#dividends`
- **THEN** the Dividend tab is active
- **AND** the Trades tab content is not rendered

#### Scenario: Switching tabs updates the fragment

- **WHEN** the user selects the Remittances tab
- **THEN** the fragment becomes `#remittances`
- **AND** no page reload occurs

#### Scenario: An unknown fragment falls back to Trades

- **WHEN** the app is loaded with no fragment, or with a fragment that names no tab
- **THEN** the Trades tab is active

#### Scenario: Back and forward move between tabs

- **WHEN** the user navigates back to a previous fragment
- **THEN** the tab that fragment names becomes active

### Requirement: A single labeled global tax-year selector synchronizes all tabs and filing summary

The dashboard header SHALL render one visibly labeled Global Tax Year selector (`Tax Year` in English, `ปีภาษี` in Thai) populated with the sorted union of years across trades, capital-gain remittances, dividends, and the current calendar year. Changing this selector SHALL update `selectedTaxYear` for Trades, `displayYear` for Dividends, the filtered year for `RemittanceLog`, and `FilingSummarySheet` simultaneously, and per-tab `.year-filter` bars and the Trades-only `.data-freshness` indicator SHALL NOT be rendered.

#### Scenario: Changing the global tax year updates all three tabs and Filing Summary together

- **WHEN** the user changes the header Global Tax Year selector from `2026` to `2025`
- **THEN** Trades KPIs/table, Dividends KPIs/table, Remittance Log rows/totals, and the `FilingSummarySheet` year all update to `2025`

#### Scenario: Tabs do not render redundant per-tab year bars or data-freshness dots

- **WHEN** `TradesTab`, `DividendTab`, or `RemittanceLog` renders
- **THEN** no per-tab `.year-filter` row or `.data-freshness` indicator is rendered inside tab content

### Requirement: Proceeds journey disclosure belongs to TradesTab and starts collapsed

`ProceedsJourneyCard` SHALL render only while the Trades tab is active, positioned below the four capital-gain KPI cards and above `.outstanding-proceeds`. It SHALL start collapsed by default (`<details className="proceeds-journey">` without the `open` attribute) so `TradeTable` stays compact above the fold, SHALL read all Stage 1–3 figures exclusively from the engine-computed `TaxYearJourneySummary` (never deriving summary math inline in the component), and SHALL NOT render on the Dividends or Remittances tabs.

#### Scenario: Proceeds journey card stays scoped to TradesTab and collapsed initially

- **WHEN** `Dashboard` renders the Trades tab
- **THEN** `details.proceeds-journey` renders below the 4 capital-gain KPI cards without the `open` attribute
- **AND** switching to the Dividends or Remittances tab does not render `details.proceeds-journey`
