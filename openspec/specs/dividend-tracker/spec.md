# dividend-tracker Specification

## Purpose

Manages foreign dividend records and their remittance tracking on the Dividends tab: recording dividends against symbols held in BUY trades, applying country default withholding rates with user override, preventing edits or deletions once remitted, and managing dividend remittance history.

## Requirements

### Requirement: DividendTab displays KPI summary, year filter, and expandable remittance history

When dividend records exist, `DividendTab` SHALL scope displayed year-remitted summaries to the synchronized header Global Tax Year while keeping prior-year dividends that still have unremitted balance (`remainingToRemitUSD > MONEY_TOLERANCE_USD`) visible in the table and mobile cards so users can remit them without switching years. It SHALL display 4 consolidated engine-backed KPI cards (`Reportable Income THB` Gross PND 90 with Net Received sub-line, `WHT Tax Credit THB` with WHT USD sub-line, `Gross Dividends USD` with Remitted sub-line, and `Unremitted USD` with the **count of dividends that still have unremitted balance** rather than remitted-in-year `recordCount`), render the desktop list inside an 8-column responsive stacked table using gross reportable THB (`remitTHB + whtCreditTHB`) in `Reportable THB`, render `.trade-cards` inside `.trade-table-section` on mobile (`<= 639px`) with `WHT%` and `WHT USD` combined in one card row, and provide keyboard-accessible expand buttons (`aria-expanded`) for records with `remittances.length > 0` showing remittance year badges in expanded history. Records with zero remittances SHALL NOT show an expand control or expand an empty pane. When no dividend records exist, it SHALL render an empty state with an action to add a dividend.

#### Scenario: DividendTab renders 4 consolidated KPI cards and 8 responsive desktop columns

- **WHEN** `DividendTab` renders with dividend records
- **THEN** `.kpi-grid` displays 4 KPI cards prioritizing THB filing figures first
- **AND** `.trade-table` renders 8 stacked/responsive columns without inline `width` styles overflowing `768px` tablet widths
- **AND** `.trade-cards` is nested inside `.trade-table-section`

#### Scenario: Prior-year partially remitted dividend stays visible and unremitted count matches KPI #4

- **WHEN** a 2025 dividend has `$60` remaining unremitted (`$40` remitted in 2025) and `displayYear` is `2026`
- **THEN** the table/mobile list keeps that dividend visible with a Remit action and `$0.00` remitted in 2026
- **AND** KPI #4 displays the unremitted USD balance along with the count of unremitted dividends (`>= 1`), never `0 records` while unremitted USD is positive

#### Scenario: Expanding a record via keyboard or card button reveals its remittance history

- **WHEN** the user activates the expand button (`aria-expanded`) on a remitted dividend row on desktop or mobile
- **THEN** the remittance rows/entries for that dividend become visible with remittance date (showing year context when spanning years), USD amount, FX rate, reportable gross THB, net received THB, WHT credit THB, document link action, and delete action

#### Scenario: Unremitted dividend rows do not expand

- **WHEN** a dividend record has `remittances.length === 0`
- **THEN** no expand button is rendered and clicking the row does not render `.remittance-history-row`

### Requirement: DividendForm links to BUY symbols and applies country default WHT

`DividendForm` SHALL render inside `BaseDialog` using `react-hook-form` and `zodResolver` within a `<form noValidate>` element (supporting Enter-to-submit and localized field-level inline errors), read active language reactively from `useTranslation().i18n`, link to trimmed uppercase symbols present in `BUY` trades (`getAvailableSymbols`), select country (`US`, `UK`, `SG`, `OTHER`), auto-fill default WHT rate from `COUNTRY_WHT_INFO` while enforcing `0 <= whtRate < 100` (so `netAmountUSD > 0` always holds), accept any finite positive `dividendFxRate` (`> 0`) while rendering a non-blocking soft warning when outside `20–50` THB/USD, use empty placeholders with `inputMode="decimal"` rather than literal `0` defaults for numeric entry, recompute `remainingToRemitUSD = Math.max(0, netAmt - totalRemittedUSD)` when editing, and compute immutable THB snapshots (`grossAmountTHB`, `whtAmountTHB`, `netAmountTHB`) at `dividendFxRate`.

#### Scenario: Invalid fields show localized inline field errors and Enter submits valid form

- **WHEN** `DividendForm` is submitted via keyboard `Enter` with missing or invalid inputs (including `whtRate >= 100`)
- **THEN** localized field-level inline errors appear without hardcoded English strings or broken `.form-error-banner` markup
- **AND** when valid, pressing `Enter` saves the dividend record and closes the dialog

#### Scenario: Editing an unremitted dividend recalculates remainingToRemitUSD

- **WHEN** an unremitted dividend with Gross `$100` (`netAmountUSD = 85`, `remainingToRemitUSD = 85`) is edited to Gross `$50` (`netAmountUSD = 42.50`)
- **THEN** the saved dividend updates `remainingToRemitUSD` to `42.50` (never leaving stale `85`)

#### Scenario: Out-of-band FX rate displays soft warning without blocking submission

- **WHEN** the user enters `dividendFxRate` `52.50` (`> 0`, outside `20–50`)
- **THEN** `DividendForm` renders a non-blocking warning banner and allows saving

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

`DividendRemitForm` SHALL render inside `BaseDialog` using `react-hook-form` and `zodResolver` within a `<form noValidate>` element, use `step="any"` with `inputMode="decimal"` on `#dremit-amount` and `#dremit-fx` so 3–4 decimal "Remit All" USD amounts and 4-decimal BOT FX rates submit cleanly in real browsers, default `remitDate` to local-timezone today's date (`YYYY-MM-DD`) with `max={today}`, reject `remitDate < dividend.date` and future dates with accurate localized error keys, accept any finite positive `remitFxRate` with a non-blocking soft warning outside `20–50`, show both Gross PND 90 Reportable Income and Net Received THB in its live preview, and preserve the `dividend-remit-submit-state` button disabled contract whenever `amountUSD <= 0`, `remitFxRate <= 0`, or `remitDate` is empty.

#### Scenario: Opening DividendRemitForm defaults remitDate to today and supports Enter submission

- **WHEN** `DividendRemitForm` opens for a dividend with remaining balance
- **THEN** `remitDate` defaults to local today (`max={today}`)
- **AND** pressing `Enter` when valid submits the remittance and invokes `onRemit`

#### Scenario: Remit All submits fractional 3–4 decimal US dividends and 4-decimal FX in browser

- **WHEN** a US dividend has Gross `$10.15` and 15% WHT (`netAmountUSD = 8.6275`) and the user clicks "Remit All" with `remitFxRate = 32.0355`
- **THEN** HTML5 step validation does not block submission (`noValidate` + `step="any"`) and the remittance saves with `amountUSD: 8.6275` and `remitFxRate: 32.0355`

#### Scenario: Future date displays future-date error rather than required error

- **WHEN** a user submits `DividendRemitForm` with `remitDate` tomorrow
- **THEN** the error displays the localized future-date message rather than `"Remittance date is required"`
