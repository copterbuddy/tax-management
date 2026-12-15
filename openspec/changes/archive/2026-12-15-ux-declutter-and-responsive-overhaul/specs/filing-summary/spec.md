## MODIFIED Requirements

### Requirement: One action opens the year's filing summary

The dashboard header SHALL expose a single action, labelled with the selected global tax year, that opens `FilingSummarySheet` via `BaseDialog` naming that year. The header action SHALL surface a subtle status indicator when the selected year is locked, drifted (`changedFilingFields.length > 0`), or has unresolved filing issues. The sheet SHALL be dismissible via its header close button, `Escape`, or backdrop click without rendering a duplicate footer `Close` button, and SHALL NOT require navigation to another tab.

#### Scenario: The action names the year and surfaces readiness or lock status

- **WHEN** the selected global tax year is `2026` and the year has unresolved issues or lock drift
- **THEN** the header Filing Summary button names `2026` and displays its status indicator
- **AND** activating it opens `FilingSummarySheet` without a duplicate footer `Close` button

#### Scenario: The sheet closes without changing anything

- **WHEN** the user closes the sheet via `×`, `Escape`, or backdrop click
- **THEN** it disappears
- **AND** no trade, remittance, dividend, or summary figure changes

### Requirement: The summary reports the figures a return asks for

The sheet SHALL report, for the selected year: gross dividend income, capital-gain assessable income, and total assessable income (`dividendGrossTHB + capitalGainTHB`) grouped together in the Assessable Income section, and SHALL visually separate withholding tax credit (`dividendCreditTHB`) into a distinct Tax Credit subsection below `totalAssessableTHB` with a brief label clarifying that withholding credit is not summed into assessable income. Every figure SHALL be stated in THB, formatted with `.mono` tabular numerals, and equal the values the app already computes for that year.

#### Scenario: Figures separate assessable income from withholding tax credit

- **WHEN** the 2026 book reports `15.94 THB` of gross dividends, `2.39 THB` of withholding credit, and `10,958.25 THB` of capital-gain income
- **THEN** the Assessable Income section shows gross dividends (`15.94 THB`), capital-gain income (`10,958.25 THB`), and total assessable income (`10,974.19 THB`)
- **AND** withholding credit (`2.39 THB`) appears in a separate Tax Credit section below the total assessable income divider

#### Scenario: A year with no figures still opens

- **WHEN** the selected year has no remittances at all
- **THEN** the sheet opens with zero figures rather than failing
