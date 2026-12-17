# dividend-date-validation Specification

## Purpose

Ensures dividend receipt dates entered in `DividendForm` cannot be set in the future, rejecting tomorrow or later dates with a localized validation error while accepting today and past dates.

## Requirements

### Requirement: DividendForm date input max attribute set to today

All date-entry forms (`TradeForm`, `RemitForm`, `DividendForm`, and `DividendRemitForm`) SHALL derive `today` in the user's **local timezone** (`YYYY-MM-DD`) rather than UTC (`toISOString`), and SHALL set their date input `max` attribute equal to local today's date so Thai users between 00:00 and 06:59 ICT are never blocked from entering today's transactions.

#### Scenario: date input renders with max attribute

- **WHEN** `DividendForm` (or `TradeForm`, `RemitForm`, `DividendRemitForm`) renders at `01:30 ICT` (`18:30 UTC` previous day)
- **THEN** `max` and default date values equal the local ICT calendar date (`YYYY-MM-DD`) rather than UTC yesterday

### Requirement: Future date submission is rejected with validation error

When the user saves any trade, dividend, or remittance form with a date exceeding local today, an invalid calendar date, or a remittance date earlier than its parent sale/dividend date (`remitDate < sellDate` or `remitDate < dividend.date`), the form and schema SHALL display an accurate localized validation error and SHALL NOT submit.

#### Scenario: future date is rejected

- **WHEN** `DividendForm` or `DividendRemitForm` has date set to tomorrow
- **AND** the user clicks Save
- **THEN** an error banner or inline field error displays the localized future-date validation message (not `"required"`)
- **AND** `onClose` SHALL NOT be called

#### Scenario: Pre-sale or pre-dividend remittance date is rejected

- **WHEN** a user submits a capital-gain remittance with `remitDate < sellDate` or a dividend remittance with `remitDate < dividend.date`
- **THEN** form and schema validation reject the remittance with a localized message so prior-year sales/dividends are never misclassified

### Requirement: Today's and past dates are accepted

When the user saves a dividend form with a date equal to today or earlier, the form SHALL accept the date and proceed to `onSave`.

#### Scenario: today's date is accepted

- **WHEN** the DividendForm has date set to today
- **AND** the user clicks Save
- **THEN** no future-date validation error SHALL appear
- **AND** `onSave` SHALL be called with the record

#### Scenario: past date is accepted

- **WHEN** the DividendForm has date set to yesterday
- **AND** the user clicks Save
- **THEN** no future-date validation error SHALL appear
- **AND** `onSave` SHALL be called with the record

### Requirement: Date-future error message localized

When a date-future validation error is displayed, the message SHALL respect the current UI locale (Thai or English).

#### Scenario: error message in Thai

- **WHEN** the UI language is Thai
- **AND** a future date is submitted
- **THEN** the error banner SHALL display "วันที่ได้รับไม่สามารถเลือกเกินวันปัจจุบันได้"

#### Scenario: error message in English

- **WHEN** the UI language is English
- **AND** a future date is submitted
- **THEN** the error banner SHALL display "Date received cannot be later than today"
