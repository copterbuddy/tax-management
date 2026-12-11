# dividend-tracker Specification

## Purpose

Manages foreign dividend records and their remittance tracking on the Dividends tab: recording dividends against symbols held in BUY trades, applying country default withholding rates with user override, preventing edits or deletions once remitted, and managing dividend remittance history.

## Requirements

### Requirement: DividendTab displays KPI summary, year filter, and expandable remittance history

When dividend records exist, `DividendTab` SHALL display a dividend-year selector, the six dividend KPI cards, and the dividend list (table on desktop, cards on mobile) with expandable remittance history per record and document-attachment and delete actions on each remittance in both desktop and mobile layouts. Records with zero remittances (`remittances.length === 0`) SHALL NOT show an expand indicator or expand an empty remittance history pane. When no dividend records exist, it SHALL render an empty state with an action to add a dividend.

#### Scenario: Empty state shown when no dividend records exist

- **WHEN** the dividend record list is empty
- **THEN** `DividendTab` renders the empty-state prompt and an add-dividend button

#### Scenario: Expanding a record reveals its remittance history

- **WHEN** the user expands a dividend record that has recorded remittances on desktop
- **THEN** the remittance rows for that dividend are displayed with remittance date, USD amount, remittance FX rate, reportable THB, WHT credit THB, document link action, and delete action

#### Scenario: Expanding a record on mobile reveals its remittance history

- **WHEN** the user clicks the remittance history button inside a mobile dividend card (`.trade-card`) that has recorded remittances
- **THEN** the remittance entries for that dividend are rendered inside the mobile card with remittance date, USD amount, remittance FX rate, reportable THB, WHT credit THB, document link action, and delete action

#### Scenario: Unremitted dividend rows do not expand

- **WHEN** a dividend record has `remittances.length === 0`
- **THEN** the desktop row does not render an expand chevron and clicking the row does not render `.remittance-history-row`
- **AND** the mobile card does not render a remittance history toggle button

### Requirement: DividendForm links to BUY symbols and applies country default WHT

`DividendForm` SHALL let the user select a stock symbol from symbols present in `BUY` trades (`getAvailableSymbols`), select a country (`US`, `UK`, `SG`, `OTHER`), auto-fill the default WHT rate from `COUNTRY_WHT_INFO` (`US` 15%, `UK` 0%, `SG` 0%, `OTHER` 0%) while allowing overrides from 0 to 100%, and compute immutable THB snapshots (`grossAmountTHB`, `whtAmountTHB`, `netAmountTHB`) at `dividendFxRate`.

#### Scenario: Selecting a country sets its default WHT rate and allows override

- **WHEN** the user selects `US` in `DividendForm`
- **THEN** `whtRate` defaults to `15`
- **AND** the user can override it to `30` when no W-8BEN applies

#### Scenario: Saving computes THB snapshots from dividend-date FX

- **WHEN** a dividend of `grossAmountUSD: 100`, `whtRate: 15`, `dividendFxRate: 34` is saved
- **THEN** `whtAmountUSD` is `15`, `netAmountUSD` is `85`, `grossAmountTHB` is `3400`, `whtAmountTHB` is `510`, and `netAmountTHB` is `2890`

### Requirement: Remittance status reflects remaining balance and allows partial remittances

Each dividend record SHALL track `totalRemittedUSD` and `remainingToRemitUSD` so the UI displays remitted, partially remitted, or unremitted status and allows recording multiple partial remittances until `remainingToRemitUSD` reaches zero.

#### Scenario: Partial remittance updates status and remaining balance

- **WHEN** a dividend with `netAmountUSD: 85` has a remittance of `50` recorded
- **THEN** `totalRemittedUSD` becomes `50`, `remainingToRemitUSD` becomes `35`, and the record status is partial

### Requirement: Dividends with recorded remittances cannot be edited or deleted directly

Attempting to edit or delete a dividend record that already has one or more remittances (`remittances.length > 0`) SHALL be blocked with an alert instructing the user to remove the remittances first. Deleting a remittance SHALL restore `remainingToRemitUSD` and allow editing or deleting the dividend once no remittances remain.

#### Scenario: Edit and delete are blocked while remittances exist

- **WHEN** the user clicks edit or delete on a dividend record with `remittances.length > 0`
- **THEN** an alert is shown and the edit form or delete confirmation dialog does not open

#### Scenario: Deleting the last remittance unblocks the dividend

- **WHEN** all remittances on a dividend record are deleted
- **THEN** `remainingToRemitUSD` returns to `netAmountUSD`
- **AND** the dividend record can be edited or deleted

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
