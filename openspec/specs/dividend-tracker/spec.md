# dividend-tracker Specification

## Purpose

Manages foreign dividend records and their remittance tracking on the Dividends tab: recording dividends against symbols held in BUY trades, applying country default withholding rates with user override, preventing edits or deletions once remitted, and managing dividend remittance history.

## Requirements

### Requirement: DividendTab displays KPI summary, year filter, and expandable remittance history

When dividend records exist, `DividendTab` SHALL scope displayed summaries and year-filtered remittance columns to the synchronized header Global Tax Year, display 4 consolidated engine-backed KPI cards (`Reportable Income THB` with Net Received sub-line, `WHT Tax Credit THB` with WHT USD sub-line, `Gross Dividends USD` with Remitted sub-line, and `Unremitted USD` with record count), render the desktop list inside an 8-column responsive stacked table (combining `Symbol` + `Country`, `Net / Gross USD`, `WHT USD + %`, `Remitted / Remaining USD`, `Reportable THB`, `.col-tablet-hide` `WHT Credit THB`, and `Actions`, with zero hardcoded pixel widths), render `.trade-cards` inside `.trade-table-section` on mobile (`<= 639px`) with `WHT%` and `WHT USD` combined in one card row, and provide keyboard-accessible expand buttons (`aria-expanded`) for records with `remittances.length > 0`. Records with zero remittances SHALL NOT show an expand control or expand an empty pane. When no dividend records exist, it SHALL render an empty state with an action to add a dividend.

#### Scenario: DividendTab renders 4 consolidated KPI cards and 8 responsive desktop columns

- **WHEN** `DividendTab` renders with dividend records
- **THEN** `.kpi-grid` displays 4 KPI cards prioritizing THB filing figures first
- **AND** `.trade-table` renders 8 stacked/responsive columns without inline `width` styles overflowing `768px` tablet widths
- **AND** `.trade-cards` is nested inside `.trade-table-section`

#### Scenario: Expanding a record via keyboard or card button reveals its remittance history

- **WHEN** the user activates the expand button (`aria-expanded`) on a remitted dividend row on desktop or mobile
- **THEN** the remittance rows/entries for that dividend become visible with remittance date, USD amount, FX rate, reportable THB, WHT credit THB, document link action, and delete action

#### Scenario: Unremitted dividend rows do not expand

- **WHEN** a dividend record has `remittances.length === 0`
- **THEN** no expand button is rendered and clicking the row does not render `.remittance-history-row`

### Requirement: DividendForm links to BUY symbols and applies country default WHT

`DividendForm` SHALL render inside `BaseDialog` using `react-hook-form` and `zodResolver` within a `<form>` element (supporting Enter-to-submit and localized field-level inline errors), read active language reactively from `useTranslation().i18n`, link to symbols present in `BUY` trades (`getAvailableSymbols`), select country (`US`, `UK`, `SG`, `OTHER`), auto-fill default WHT rate from `COUNTRY_WHT_INFO` while allowing 0–100% override, use empty placeholders with `inputMode="decimal"` rather than literal `0` defaults for numeric entry, and compute immutable THB snapshots (`grossAmountTHB`, `whtAmountTHB`, `netAmountTHB`) at `dividendFxRate`.

#### Scenario: Invalid fields show localized inline field errors and Enter submits valid form

- **WHEN** `DividendForm` is submitted via keyboard `Enter` with missing or invalid inputs
- **THEN** localized field-level inline errors appear without hardcoded English strings or broken `.form-error-banner` markup
- **AND** when valid, pressing `Enter` saves the dividend record and closes the dialog

### Requirement: Remittance status reflects remaining balance and allows partial remittances

Each dividend record SHALL track `totalRemittedUSD` and `remainingToRemitUSD` so the UI displays remitted, partially remitted, or unremitted status and allows recording multiple partial remittances until `remainingToRemitUSD` reaches zero.

#### Scenario: Partial remittance updates status and remaining balance

- **WHEN** a dividend with `netAmountUSD: 85` has a remittance of `50` recorded
- **THEN** `totalRemittedUSD` becomes `50`, `remainingToRemitUSD` becomes `35`, and the record status is partial

### Requirement: Dividends with recorded remittances cannot be edited or deleted directly

Edit and delete buttons on dividend records with one or more remittances (`remittances.length > 0`) SHALL remain visible in a `disabled` state with an explanatory localized tooltip/title (`aria-disabled` / `disabled`) so users discover upfront that remittances must be deleted first, and attempting to edit or delete a remitted dividend via handler invocation SHALL still be blocked with an in-app toast notification.

#### Scenario: Remitted dividend displays disabled Edit and Delete controls with explanatory tooltip

- **WHEN** a dividend record has `remittances.length > 0`
- **THEN** its Edit and Delete controls render disabled with an explanatory localized tooltip instead of disappearing silently

### Requirement: Cross-year dividend row and card totals match displayYear

When a dividend has remittances spanning multiple calendar years, the reportable income THB and WHT credit THB displayed in its table row and mobile card for the selected `displayYear` SHALL sum only remittances whose `remitDate` falls in `displayYear`, matching `computeDividendSummary`.

#### Scenario: Cross-year partial remittances scope row and card totals to displayYear

- **WHEN** a dividend has one remittance in `2025` and another remittance in `2026`, and `displayYear` is `2026`
- **THEN** the table row and mobile card reportable income THB and WHT credit THB sum only the `2026` remittance(s), matching the `2026` KPI summary

### Requirement: Pending sync guards apply to desktop, mobile, and expanded remittance rows

While `pendingEntityKeys` contains `dividend:<id>` or `dividendRemit:<remitId>`, action buttons for that record in desktop rows, mobile cards, and expanded remittance history rows SHALL be disabled and display the translated `common:rowSyncing` indicator.

#### Scenario: Pending sync disables actions across desktop, mobile, and remittance history

- **WHEN** `pendingEntityKeys` contains `dividend:<id>` or `dividendRemit:<remitId>`
- **THEN** the remit, edit, delete, and remittance-history doc-ref/delete buttons for that record are disabled in both desktop and mobile layouts
- **AND** the syncing pill displays the translated `common:rowSyncing` label

### Requirement: Deleting an unremitted dividend requires exactly one confirmation

Clicking the delete action on an unremitted dividend record in `DividendTab` (on either desktop or mobile) SHALL delegate directly to `onDelete(id)` so `Dashboard` presents a single `ConfirmDialog` rather than prompting twice.

#### Scenario: Deleting a dividend opens only one confirmation dialog

- **WHEN** the user clicks delete on an unremitted dividend record in `Dashboard`
- **THEN** exactly one `ConfirmDialog` is displayed
- **AND** confirming that dialog dispatches the delete operation without opening a second confirmation dialog

### Requirement: DividendRemitForm uses schema validation with today date default and accessible form submission

`DividendRemitForm` SHALL render inside `BaseDialog` using `react-hook-form` and `zodResolver` within a `<form>` element, default `remitDate` to today's date (`YYYY-MM-DD`) with `max={today}`, use empty numeric placeholders with `inputMode="decimal"`, map validation failures through structured error keys/codes rather than Thai message substring checks, and preserve the `dividend-remit-submit-state` button disabled contract whenever `amountUSD <= 0`, `remitFxRate <= 0`, or `remitDate` is empty.

#### Scenario: Opening DividendRemitForm defaults remitDate to today and supports Enter submission

- **WHEN** `DividendRemitForm` opens for a dividend with remaining balance
- **THEN** `remitDate` defaults to today (`max={today}`)
- **AND** pressing `Enter` when valid submits the remittance and invokes `onRemit`
