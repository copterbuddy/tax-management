## REMOVED Requirements

### Requirement: Six-card KPI grids use a balanced 3-column desktop layout

**Reason**: Replaced by a unified 4-card KPI rhythm across both `TradesTab` and `DividendTab` (`2x2` on mobile/tablet, `4`-column on desktop), reducing vertical bloat above the fold.

## ADDED Requirements

### Requirement: KPI grids maintain a 4-card desktop and 2-column tablet/mobile layout

`TradesTab` and `DividendTab` SHALL each display 4 primary KPI cards using `.kpi-grid` (`4` columns on desktop `>= 1024px`, `2` columns on tablet `640px–1023px` and mobile `<= 639px` down to `360px` viewports) so summary figures remain compact above the primary data list.

#### Scenario: Mobile viewport keeps KPIs in a compact 2-column grid

- **WHEN** `TradesTab` or `DividendTab` renders at `390x844`
- **THEN** `.kpi-grid` arranges cards in two columns rather than stacking four or six full-width cards vertically

### Requirement: Touch targets and mobile surfaces avoid nested-box clutter

On mobile viewports (`<= 639px`), `.trade-table-section` SHALL remove outer card border, shadow, and extra horizontal padding around `.trade-cards` so cards do not nest inside outer bordered boxes. Interactive buttons and controls (`>= 44px` hit target via dimensions or `::after` hit area on mobile/coarse pointers) SHALL meet touch ergonomics, `TabNav` SHALL fit `360px` viewports cleanly without clipping tab labels, and `Toast` auto-dismiss timers SHALL pause while hovered or focused.

#### Scenario: Mobile card list avoids nested box-in-box borders

- **WHEN** `TradeTable`, `DividendTab`, or `RemittanceLog` renders `.trade-cards` at `<= 639px`
- **THEN** the enclosing `.trade-table-section` does not apply an outer card border or shadow around `.trade-cards`

#### Scenario: Toast pauses auto-dismiss on hover or focus

- **WHEN** a `Toast` notice is displayed and the user hovers over or focuses within it
- **THEN** the auto-dismiss timer pauses until hover/focus leaves

## MODIFIED Requirements

### Requirement: Typography loads Thai-friendly sans and tabular monospace fonts

The HTML entry point SHALL load `Sarabun` for Thai/English prose and `JetBrains Mono` for numeric/tabular values, `src/index.css` SHALL define `.mono` as a top-level utility applying `JetBrains Mono` and `font-variant-numeric: tabular-nums` to all `.mono` elements across tables, dialogs, and summaries, and `.kpi-value` SHALL scale cleanly with `clamp()` and `white-space: nowrap` instead of breaking mid-number with `word-break: break-all`.

#### Scenario: Top-level mono utility applies tabular monospace font

- **WHEN** `src/index.css` is inspected
- **THEN** `.mono` is defined as a top-level class (not nested inside another selector) with `JetBrains Mono` and `font-variant-numeric: tabular-nums`

#### Scenario: KPI values do not split mid-digit on narrow cards

- **WHEN** `src/index.css` is inspected for `.kpi-value`
- **THEN** `.kpi-value` uses responsive `clamp()` font sizing and `white-space: nowrap` rather than `word-break: break-all`

### Requirement: KPI variants maintain calm hierarchy without noisy full-card gradients

State-signalling KPI variants (`positive`, `negative`, `highlight`, `warning`) SHALL each have a distinct stylesheet rule in `src/index.css` with clean surfaces and subtle accent borders, and non-interactive `.kpi-card` elements SHALL NOT apply hover elevation (`translateY`) that implies clickability.

#### Scenario: Non-interactive KPI cards do not lift on hover

- **WHEN** `src/index.css` is inspected for `.kpi-card:hover`
- **THEN** `.kpi-card` does not apply `transform: translateY(...)`

### Requirement: UI chrome uses consistent monochrome SVG icons

Navigation tabs, theme toggle, KPI icons, toolbar buttons, empty states, and locale labels across all five translation namespaces SHALL use crisp monochrome SVG icons (`aria-hidden="true"`) from `src/components/Icons.tsx` and SHALL NOT embed decorative emojis inside translated button/heading strings.

#### Scenario: Locale bundles contain no decorative UI emojis

- **WHEN** `src/i18n/locales/{th,en}/*.json` are inspected
- **THEN** UI labels, tab names, headings, and button strings contain no decorative emojis (`📊`, `➕`, `✏️`, `💰`, `🏦`, `💡`, `💾`, `🧾`, `👁️`, `⚠️`, `✅`, `▶`, `▼`)

### Requirement: Trade table supports quick search, type filtering, stacked cells, and expandable row details

`TradeTable` SHALL reduce horizontal column density by stacking `Symbol` with `Provider` and `Quantity` with `Unit Price`, provide a keyboard-accessible leading expand button (`aria-expanded`) that toggles itemized fee breakdown, slip gross amount, and notes (without duplicating `Total Fees` across collapsed/expanded mobile card sections or repeating `buys / sells` counts in the table subtitle), support sorting by Date, Symbol, Amount, and Gain, and provide a responsive search input, type filter, provider `<select>`, and Clear Filters reset action.

#### Scenario: Keyboard user expands trade row details via button

- **WHEN** a user activates the row expand button (`aria-expanded`) in `TradeTable` on desktop or mobile
- **THEN** the itemized fee breakdown, gross amount, and notes toggle open and `aria-expanded` updates accordingly

### Requirement: TradeForm groups secondary fee/slip fields into a collapsible section and shows a live total summary

`TradeForm` SHALL separate primary inputs from secondary fee/slip/notes fields inside `<details className="form-collapsible">`, show live `Net fees` once inside the live summary bar (and in the collapsible header only when collapsed), lock `TradeTypeToggle` when editing an existing trade, omit the redundant disabled `Provider` `<select>` in SELL mode (showing the selected symbol's provider as an inline read-only badge), leave empty numeric inputs blank with placeholders instead of literal `0` defaults, and attach `inputMode="decimal"` to numeric fields.

#### Scenario: TradeForm SELL mode displays inline provider badge without disabled dropdown

- **WHEN** `TradeForm` is in SELL mode
- **THEN** no disabled `Provider` `<select>` is rendered and the selected symbol's provider displays inline next to the symbol field

### Requirement: All modal dialogs share consistent padded body containers, close button styling, and Escape dismissal

All application dialogs and sheets (`TradeForm`, `RemitForm`, `DividendForm`, `DividendRemitForm`, `MarkReinvestedDialog`, `DocRefDialog`, `ConfirmDialog`, `ChangePasswordDialog`, `SyncErrorDialog`, and `FilingSummarySheet`) SHALL render through one shared `BaseDialog` primitive providing `role="dialog"` (or `"alertdialog"`), `aria-modal="true"`, keyboard focus trapping, focus restoration on close, sticky header and action footer, `Escape` and backdrop dismissal, responsive bottom/full-height `100dvh` sheet sizing on `<= 639px`, and zero hardcoded inline pixel widths (`width: 400`) or missing legacy CSS classes.

#### Scenario: Dialogs trap focus and present uniform full-height sheet on mobile

- **WHEN** any form or dialog opens via `BaseDialog`
- **THEN** focus moves inside the dialog, stays trapped while open, restores on close, and uses responsive `BaseDialog` layout without `.modal-content` divergence or inline fixed widths

### Requirement: Tooltip trigger uses a monochrome SVG info icon

`Tooltip` SHALL render `IconInfo` (`<svg aria-hidden="true">`) as its default trigger icon, expose at least a `44x44px` interactive hit area on touch viewports, and clamp popover horizontal alignment within viewport bounds so edge tooltips never clip off-screen.

#### Scenario: Edge tooltip clamps inside viewport boundaries

- **WHEN** a `Tooltip` near the left or right viewport edge is opened
- **THEN** `.tooltip-popover` positions itself within the viewport without horizontal clipping

### Requirement: RemittanceLog stacks related columns, stays visible on mobile, and supports quick filtering

`RemittanceLog` SHALL stack `Symbol` with `Provider` and `Amount (THB)` with its `@ FX` rate on desktop (`>= 640px`), render paired mobile cards (`.trade-cards`) with a counted-totals summary banner on mobile (`<= 639px`) instead of forcing horizontal table scrolling, support column sorting, and provide a responsive toolbar with search, provider `<select>` filter, and Clear Filters recovery.

#### Scenario: Mobile RemittanceLog renders cards and counted totals summary without horizontal table scroll

- **WHEN** `RemittanceLog` renders at `390x844`
- **THEN** `.trade-cards` and a counted totals summary are visible and `.remit-log-table` is hidden

### Requirement: Outstanding proceeds panel is collapsible with a header summary badge

On `TradesTab`, `.outstanding-proceeds` SHALL render as a collapsible `<details>` container **collapsed by default** (without the `open` attribute) whose `<summary>` header shows a chevron indicator, heading, count, and total outstanding USD badge so users can expand and act on pending proceeds on demand without pushing the trade table below the fold.

#### Scenario: Outstanding proceeds starts collapsed and expands on demand

- **WHEN** `TradesTab` renders with outstanding rows
- **THEN** `.outstanding-proceeds` is a `<details>` element closed by default showing count and total USD in `<summary>`
- **AND** clicking `<summary>` expands the list with Remit and Mark Reinvested actions

### Requirement: DividendTab supports quick search and remittance-status filtering

`DividendTab` SHALL provide a responsive search input (symbol or notes), a compact remittance-status `<select>` filter (`All`, `Remitted`, `Partial`, `Not remitted`), and a Clear Filters recovery button in its filtered-empty state, resetting when the Global Tax Year changes.

#### Scenario: Filtered-empty DividendTab displays dividend-specific message and Clear Filters button

- **WHEN** search or status filter matches zero dividend records
- **THEN** `DividendTab` shows a dividend-specific no-match message and a Clear Filters button

### Requirement: Table headers stay sticky and highlight the active sort column

`.trade-table-section` SHALL use `overflow: clip` (never `overflow: hidden`) so `.trade-table thead th` with `position: sticky; top: 0` remains sticky during vertical scrolling, and `TradeTable`, `DividendTab`, and `RemittanceLog` SHALL mark active sortable columns with `.is-sorted` and `aria-sort` (`ascending` or `descending`).

#### Scenario: Table wrapper clipping preserves sticky headers across all tabs

- **WHEN** `src/index.css` is inspected for `.trade-table-section`
- **THEN** it uses `overflow: clip` rather than `overflow: hidden` so `.trade-table thead th` sticks properly

### Requirement: Users can toggle between Comfortable and Compact display density

`HeaderMenu` SHALL provide the `Comfortable` / `Compact` density segmented control, setting `data-density` on `document.documentElement`, persisting to `localStorage` (`tax_tracker_density`), and scaling spacing across KPI cards, tables, mobile `.trade-card` items, toolbars, collapsible panels, and dialog forms without hiding any data fields.

#### Scenario: Compact density adjusts both desktop tables and mobile cards

- **WHEN** `data-density="compact"` is active
- **THEN** spacing scales down consistently across KPIs, desktop tables, mobile `.trade-card` items, toolbars, and dialog inputs
