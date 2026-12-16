## MODIFIED Requirements

### Requirement: The sheet reports whether the year moved since filing

While a year is locked, the sheet SHALL show when it was locked and SHALL list every figure that differs from the snapshot by more than a cent (treating any non-finite or `NaN` value as a detected mismatch rather than silently passing). Persisted year-lock maps SHALL be validated via Zod on load, falling back safely without crashing if corrupted. When every figure matches, the sheet SHALL state that the year still matches what was filed.

#### Scenario: A changed figure is named

- **WHEN** the locked snapshot holds 10,958.25 of capital-gain income and the current figure is 11,000.00
- **THEN** the sheet reports that the capital-gain figure changed

#### Scenario: Non-finite snapshot or current values trigger drift warning

- **WHEN** a locked snapshot field or current figure is `NaN` or non-finite
- **THEN** `changedFilingFields` reports that field as changed instead of returning `false`

#### Scenario: Corrupted year-lock storage falls back safely

- **WHEN** `localStorage` contains `"null"` or malformed data under `tax_tracker_year_locks`
- **THEN** loading year locks validates through Zod and returns `{}` rather than throwing in `Dashboard`

#### Scenario: An unchanged year says it matches

- **WHEN** every current figure equals the snapshot
- **THEN** the sheet states that the year still matches what was filed
