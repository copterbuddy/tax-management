# dividend-import-safety Specification

## Purpose

What replacing the dividend list may do to the remittance history stored inside each dividend record, so an import can never silently erase money the user already recorded as returned to Thailand.

## Requirements

### Requirement: Importing a dividend list preserves remittances of records that still exist

Replacing or updating dividend records SHALL keep every remittance already stored against a record the imported list still contains, adding any remittance the imported record carries and keeping any it omits while preserving existing `docRef` links when the incoming copy lacks one. Merged remittances SHALL have their `remitTHB`, `reportableIncomeTHB`, and capped `whtCreditTHB` recomputed from the updated parent dividend's `grossAmountUSD`, `whtAmountUSD`, and `netAmountUSD`, SHALL enforce cumulative balance validation (`<= netAmountUSD + MONEY_TOLERANCE_USD`) and unique `remit.id` values, and SHALL merge incoming remittances consistently across both local reducers and `syncQueue` bulk dividend imports.

#### Scenario: A file without remittances keeps the stored ones

- **WHEN** a stored dividend has one remittance and the imported record with the same id carries none
- **THEN** the record still has that remittance afterwards, with its amount, date and FX rate unchanged
- **AND** its total remitted and unremitted balance are unchanged

#### Scenario: Updating dividend WHT or gross on import recomputes WHT credit of retained remittances

- **WHEN** stored dividend `div_1` (`gross $1,000, wht 15%, net $850`) has remittance `rem_1` (`$500 @ 31`, `whtCreditTHB = 2,735.29`) and an import updates `div_1` to `wht 30% ($300), net $700` with `remittances: []`
- **THEN** `rem_1` is retained with recomputed `whtCreditTHB = (500 / 700) * 300 * 31 = 6,642.86` rather than keeping stale `2,735.29`

#### Scenario: A file with a new remittance adds it

- **WHEN** an imported record carries a valid new remittance the stored record does not have
- **THEN** both remittances are present afterwards in both local persistence and `syncQueue` bulk dividend import
- **AND** cumulative remittances exceeding `netAmountUSD + MONEY_TOLERANCE_USD` or duplicating `remit.id` across dividends are rejected rather than over-claiming WHT credit

#### Scenario: A shared remittance is not duplicated

- **WHEN** the imported record carries a remittance with the same id as a stored one
- **THEN** exactly one copy remains using the imported fields, and if the imported remittance omits `docRef`, any existing `docRef` on the stored remittance is preserved

### Requirement: Records absent from the import are dropped

A dividend record that is not present in the imported list SHALL be removed together with its remittances.

#### Scenario: A vanished dividend takes its history with it

- **WHEN** the imported list no longer contains a dividend that had a remittance
- **THEN** no record for that dividend remains
- **AND** no other record's remittances change

### Requirement: An identical import changes nothing

Importing the list that is already loaded SHALL leave every record, remittance, and annual summary figure identical.

#### Scenario: Re-importing the loaded list is a no-op

- **WHEN** the current dividend list is imported unchanged
- **THEN** every record keeps its remittances
- **AND** each year's summary is unchanged, figure for figure
