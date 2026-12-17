# dividend-tax-calculation Delta

## MODIFIED Requirements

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
