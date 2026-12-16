## MODIFIED Requirements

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
