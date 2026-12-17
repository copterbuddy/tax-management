# dividend-tax-calculation Specification

## Purpose

Defines how foreign dividend income is converted into the taxable Thai-baht figure and the
withholding-tax credit a taxpayer may claim, so the numbers a user copies into their annual
tax return are correct and demonstrably so.

## Requirements

### Requirement: Reportable dividend income uses the remittance-date exchange rate

The system SHALL convert a remittance's dividend income at the exchange rate in effect on the **remittance date**, never at the dividend-payment-date rate. It SHALL report two figures for the selected year: the **gross dividend** of the remitted slice (`remitTHB + whtCreditTHB`, i.e., `grossEquivalentTHB`) — the amount a Thai PND 90 return asks for — and the **net THB actually received** (`amountUSD * remitFxRate`), which is the gross amount less the withholding credit. Across all summary cards, table columns, remittance previews, and filing views, the gross figure SHALL be the one presented as the reportable income to declare, and the net figure SHALL be labeled distinctly as net received.

#### Scenario: Full remittance where both exchange rates differ

- **WHEN** a dividend of USD 1,000 gross is received with 15% withheld tax leaving USD 850 net, recorded at an exchange rate of 30 THB per USD
- **AND** the full USD 850 is later remitted into Thailand at an exchange rate of 31 THB per USD
- **THEN** the net received amount of that remittance is 26,350 THB
- **AND** the reportable gross dividend of the same remittance is 31,000 THB
- **AND** neither figure is 25,500 THB

#### Scenario: Reported income is independent of the dividend-date exchange rate

- **WHEN** two dividend records have identical gross, withholding, net and remittance amounts and identical remittance-date exchange rates, but different dividend-date exchange rates
- **THEN** both records produce the same net received amount and the same gross reportable dividend

#### Scenario: Reported income equals actual received amount

- **WHEN** a remittance of USD 500 is recorded at an exchange rate of 31 THB per USD
- **THEN** the net received amount is 15,500 THB

#### Scenario: Gross exceeds the received amount by the withholding credit

- **WHEN** a remittance reports 13.548745 THB net received and a withholding credit of 2.390955 THB
- **THEN** its reportable gross dividend is 15.9397 THB
- **AND** the difference equals the withholding credit

#### Scenario: Both figures are labelled by basis

- **WHEN** the dividend summary, dividend table, or `DividendRemitForm` preview renders
- **THEN** the gross dividend is presented as the reportable PND 90 amount to declare
- **AND** the net received amount is presented separately, labelled as net of withholding
- **AND** neither figure is labelled simply "income"

### Requirement: Withholding-tax credit is proportional to the fraction remitted

The system SHALL sort `record.remittances` deterministically by `(remitDate, id)` before applying cumulative WHT credit capping, compute WHT credit via `min(1, remittedUSD / netUSD) * whtAmountUSD * remitFxRate` capped cumulatively at `whtAmountUSD`, validate `whtAmountUSD` and `netAmountUSD` consistency within tolerance, and reject invalid inputs or mismatched `dividendId` values using structured error codes inside `@tax/domain`.

#### Scenario: Partial remittance takes a proportional slice

- **WHEN** a dividend has USD 1,000 gross, USD 150 withheld and USD 850 net
- **AND** USD 500 of the net amount is remitted at an exchange rate of 31 THB per USD
- **THEN** the withholding-tax credit for that remittance is 2,735.29 THB

#### Scenario: Final partial remittance completes the credit

- **WHEN** the remaining USD 350 of that same net amount is remitted at an exchange rate of 32 THB per USD
- **THEN** the withholding-tax credit for that remittance is 1,976.47 THB
- **AND** the two credits together equal 4,711.76 THB

#### Scenario: Cent-rounded remittance within tolerance never claims more than 100% WHT credit

- **WHEN** a dividend has USD 0.49 gross, USD 0.0735 withheld, and USD 0.4165 net (`SPGI`) and remittances total USD 0.42 (`$0.22 + $0.20`)
- **THEN** total claimed WHT USD does not exceed USD 0.0735 (`100%` of tax withheld) and `computeDividendSummary` caps `totalGrossUSD <= 0.49` and `totalWhtUSD <= 0.0735`

#### Scenario: Zero withholding yields zero credit

- **WHEN** a dividend carries no withholding tax because the source country does not levy it
- **THEN** every remittance of that dividend yields a credit of 0 THB

#### Scenario: Credit is zero before any remittance

- **WHEN** a dividend has been recorded but not yet remitted
- **THEN** its reportable income is 0 THB and its withholding-tax credit is 0 THB

#### Scenario: Mismatched dividendId is rejected on apply

- **WHEN** `applyDividendRemittance` is called with a remittance whose `dividendId` differs from `record.id`
- **THEN** it throws a validation error rather than mutating the dividend

#### Scenario: Out-of-order dividend remittances produce deterministic capped WHT credit

- **WHEN** a dividend has multiple remittances passed in reverse chronological order approaching the `whtAmountUSD` ceiling
- **THEN** `dividendEngine` sorts remittances by `(remitDate, id)` before applying cumulative WHT caps so client and GAS backend produce identical per-remittance credits

#### Scenario: Dividend arithmetic inconsistency returns structured error code

- **WHEN** a dividend record has `whtAmountUSD` or `netAmountUSD` inconsistent with `grossAmountUSD * whtRate / 100` / `grossAmountUSD - whtAmountUSD`, or fails cumulative remittance validation
- **THEN** `@tax/domain` rejects it with a structured error code (zero hardcoded Thai prose inside the pure engine)

### Requirement: A remittance may not exceed the unremitted balance

The system SHALL validate dividend remittances cumulatively against `netAmountUSD` (`totalRemittedUSD + amountUSD <= netAmountUSD + MONEY_TOLERANCE_USD + FLOAT_EPS`) rather than against a pre-clamped remaining field, and SHALL reject non-positive or non-finite (`NaN`/`Infinity`) amounts. A rejected remittance SHALL NOT alter the stored dividend. The rejection message SHALL quote the remaining balance rounded to whole cents, and an amount equal to that quoted figure SHALL be accepted once while preventing subsequent tolerance-sized remittances from stacking indefinitely. The recorded remaining balance SHALL never be negative on either add or delete.

#### Scenario: Amount above the remaining balance is rejected

- **WHEN** USD 850 net has USD 500 remitted and USD 350 remains
- **AND** a remittance of USD 500 is attempted
- **THEN** the system rejects it with a message naming the remaining balance

#### Scenario: Settled dividend rejects repeated tolerance remittances

- **WHEN** a USD 850 net dividend already has USD 850.00 (or SPGI `$0.4165` net already has `$0.42`) remitted and `remainingToRemitUSD` is `0`
- **AND** another remittance of `$0.005` is attempted
- **THEN** cumulative validation rejects it rather than letting `$0.005` stack repeatedly

#### Scenario: The balance the interface shows is accepted

- **WHEN** a remittance leaves USD 0.19649999999999998 unremitted, displayed as USD 0.20
- **AND** the user submits USD 0.20
- **THEN** the remittance is accepted and the recorded balance becomes USD 0

#### Scenario: The exact remainder is accepted

- **WHEN** that same dividend is submitted with USD 0.1965
- **THEN** the remittance is accepted
- **AND** the recorded balance is exactly USD 0, never a negative number

#### Scenario: Deleting a remittance clamps remaining balance at zero or above

- **WHEN** one remittance is deleted from a dividend whose remaining remittances sum above `netAmountUSD` within cent tolerance
- **THEN** `remainingToRemitUSD` is clamped to `Math.max(0, netAmountUSD - totalRemittedUSD)` and never stored as a negative number

#### Scenario: Zero or negative amount is rejected

- **WHEN** a remittance of `0`, a negative USD amount, or `NaN` is attempted
- **THEN** the system rejects it

#### Scenario: A successful remittance updates the balance

- **WHEN** a valid remittance of USD 350 is recorded against a dividend with USD 500 already remitted
- **THEN** total remitted becomes USD 850 and the unremitted balance becomes USD 0

### Requirement: Tax year is the year the money was remitted

The system SHALL attribute a dividend to the tax year containing its remittance date, not
the year of the dividend payment date. A dividend contributes to an annual summary only if
at least one remittance for it falls in that year.

#### Scenario: Remittance in a later year than the dividend

- **WHEN** a dividend paid in March 2026 is remitted in February 2027
- **THEN** it contributes to the 2027 summary and not to the 2026 summary

#### Scenario: Partial remittance split across two years

- **WHEN** a dividend is partly remitted in 2026 and the rest in 2027
- **THEN** each year's summary contains only the reportable income and credit of the
  remittances that occurred in that year
- **AND** the two years' amounts together account for the full remitted amount

#### Scenario: Dividend with no remittance in the selected year

- **WHEN** a selected tax year contains no remittance for a given dividend
- **THEN** that dividend is excluded from the summary totals for that year

### Requirement: Annual dividend totals report gross, withholding and remitted amounts consistently

For a selected tax year the system SHALL report the gross dividend income, the withheld tax,
and the net remitted amounts as the portions attributable to that year's remittances. Where
a dividend is remitted in part across several years, the gross and withheld amounts
attributed to a year SHALL be scaled by that year's fraction of the net amount.

#### Scenario: Attribution across a split remittance

- **WHEN** USD 500 of a USD 850 net dividend is remitted in 2026 and USD 350 in 2027
- **AND** the dividend was USD 1,000 gross with USD 150 withheld
- **THEN** the 2026 summary attributes 58.82% of the gross and withheld amounts
- **AND** the 2027 summary attributes the remaining 41.18%

### Requirement: Dividend calculation behaviour is covered by automated tests

The system SHALL have automated tests covering every exported dividend calculation function and every dividend state action, including non-tautological assertions verifying the remittance-date exchange rate rule, capped WHT credit under cent tolerance, cumulative over-remittance rejection at `remainingToRemitUSD === 0`, and `NaN`/mismatched-ID guards.

#### Scenario: A wrong exchange rate source fails the suite

- **WHEN** a remittance's `remitTHB`, `reportableIncomeTHB`, or `whtCreditTHB` computation is altered to use `dividendFxRate` instead of `remitFxRate`
- **THEN** at least one non-tautological automated test fails

#### Scenario: Every exported calculation is exercised

- **WHEN** the dividend test suite runs
- **THEN** each exported dividend calculation function has passing cases covering normal results, `remainingToRemitUSD === 0`, capped `<= 100%` WHT credit, and invalid-input guards

### Requirement: Dividend state transitions are covered by automated tests

The system SHALL have automated tests covering creation, update and deletion of dividend
records, recording and removing a remittance, year selection, bulk import, and clearing all
data, each asserting the resulting state and the persisted result.

#### Scenario: Removing a remittance restores the unremitted balance

- **WHEN** a remittance is removed from a dividend that still has another remittance
- **THEN** total remitted and the unremitted balance are recomputed from the remaining
  remittances only

#### Scenario: Deleting a dividend persists to storage

- **WHEN** a dividend record is deleted
- **THEN** the deletion is reflected in stored data as well as in state

#### Scenario: A dividend with a remittance cannot be silently overwritten

- **WHEN** an update would change the amounts of a dividend that already has a remittance
- **THEN** the resulting state remains internally consistent, with the unremitted balance
  still derivable from the net amount and the remittances recorded

### Requirement: The annual summary reports the gross equivalent of the remitted slice

For a selected tax year the system SHALL report the gross dividend income represented by that year's remittances (`totalGrossEquivalentTHB`, equal to `totalNetReceivedTHB + totalWhtCreditTHB`), and SHALL report net THB actually received (`totalRemitTHB`) separately without confusing the two bases.

#### Scenario: Gross equivalent includes the withheld credit

- **WHEN** a remittance reports 7.1566 THB net received and 1.2629 THB of WHT credit
- **THEN** the summary reports a gross equivalent of 8.4195 THB as reportable income and 7.1566 THB as net received

#### Scenario: A dividend without withholding has equal figures

- **WHEN** a remittance carries no withholding tax
- **THEN** its gross equivalent equals its net received amount

#### Scenario: Only the selected year's remittances count

- **WHEN** a dividend is partly remitted in 2026 and the rest in 2027
- **THEN** each year's summary reports the gross equivalent of its own remittances only
- **AND** the two years together do not exceed the full gross dividend

### Requirement: The interface shows both filing bases

The dividend tab, dividend rows/mobile cards, remittance history, and `DividendRemitForm` preview SHALL display the gross equivalent as "Reportable (THB)" / "รายได้ที่ต้องยื่น (THB)" matching KPI Card #1 and `FilingSummarySheet`, and SHALL display net THB received (`amountUSD * remitFxRate`) separately with a clear "Net Received (THB)" label so table rows and KPI cards never contradict each other.

#### Scenario: Both figures are visible for a year with remittances

- **WHEN** a dividend of USD 120 gross, USD 18 WHT, USD 102 net is remitted at 34.4 THB/USD
- **THEN** KPI Card #1, `FilingSummarySheet`, the dividend table row's `Reportable (THB)` column, mobile card, expanded remittance row, and `DividendRemitForm` preview all show `฿4,128.00` (Gross) while Net Received displays `฿3,508.80` separately

#### Scenario: The labels state which basis each figure is

- **WHEN** the two figures are rendered
- **THEN** each carries a label or tooltip naming its basis, and neither is labelled simply "income"
