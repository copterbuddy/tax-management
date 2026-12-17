# filing-summary Specification

## Purpose

The year-end view a filer opens before filling a return: the figures to copy, whether the year is ready, and a file to hand to an accountant.

## Requirements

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

The sheet and `buildFilingFigures` SHALL verify matching `taxYear` inputs and report, for the selected year: gross dividend income, capital-gain assessable income, total assessable income (`dividendGrossTHB + capitalGainTHB`), and total remitted USD (`remittedUSD = gainSummary.totalRemittedUSD + dividendSummary.totalRemittedUSD`), grouping assessable items together and visually separating withholding tax credit (`dividendCreditTHB`) into a distinct Tax Credit subsection below `totalAssessableTHB` with a brief label clarifying that withholding credit is not summed into assessable income. Every THB figure SHALL be formatted with `.mono` tabular numerals and equal the values the app already computes for that year.

#### Scenario: Figures separate assessable income from withholding tax credit

- **WHEN** the 2026 book reports `15.94 THB` of gross dividends (from `$0.42` remitted dividends), `2.39 THB` of withholding credit, and `10,958.25 THB` of capital-gain income (from `$1,000` remitted proceeds)
- **THEN** the Assessable Income section shows gross dividends (`15.94 THB`), capital-gain income (`10,958.25 THB`), and total assessable income (`10,974.19 THB`), while `buildFilingFigures.remittedUSD` includes both capital-gain and dividend remitted USD (`1,000.42`)
- **AND** withholding credit (`2.39 THB`) appears in a separate Tax Credit section below the total assessable income divider

#### Scenario: A year with no figures still opens

- **WHEN** the selected year has no remittances at all
- **THEN** the sheet opens with zero figures rather than failing

### Requirement: The sheet states whether the year is ready to file

The sheet and `findFilingIssues` SHALL inspect both capital-gain remittances and dividend remittances for the selected year, listing what blocks filing in the active language: that neither capital-gain nor dividend remittances exist for the year (`noData`), and how many capital-gain remittances are flagged unresolved. When at least one capital-gain or dividend remittance exists and none are unresolved, the sheet SHALL say the year is ready instead of reporting `noData` or an empty list.

#### Scenario: A year without remittances is reported

- **WHEN** the selected year has zero capital-gain remittances and zero dividend remittances
- **THEN** the sheet reports that there is nothing remitted for that year

#### Scenario: A dividend-only year is reported ready without noData warning

- **WHEN** the selected year has `฿200,000` in remitted dividend income and zero capital-gain remittances
- **THEN** `findFilingIssues` returns no `noData` warning, the dashboard header indicator does not warn amber, and the sheet states that the year is ready to file

#### Scenario: Unresolved remittances are counted

- **WHEN** two of the year's remittances are flagged unresolved
- **THEN** the sheet reports that two remittances need attention

#### Scenario: A clean year says it is ready

- **WHEN** the year has remittances and none are flagged
- **THEN** the sheet states that the year is ready to file
- **AND** it does not render an empty issue list

### Requirement: The figures export to a spreadsheet file

The sheet SHALL offer one export action that produces a CSV containing the year, each figure, and its label, ordering assessable components and `total` before the separated `dividendCredit` row below `total` and reconciling cent-rounded exported totals so rounded component rows add up to the exported total row. The file SHALL begin with a UTF-8 byte-order mark so spreadsheet software reads Thai labels correctly, and SHALL contain one row per figure with the label and the amount in separate columns.

#### Scenario: Export contains every figure once

- **WHEN** the user exports a 2026 summary with `dividendGrossTHB = 15.934`, `capitalGainTHB = 10958.254`, `dividendCreditTHB = 2.39`
- **THEN** the CSV rows place `dividendGross`, `capitalGain`, and `total` above a separated `dividendCredit` row, and the exported total equals the sum of the exported two-decimal component lines (`15.93 + 10958.25 = 10974.18` or consistently rounded components)
- **AND** each figure appears exactly once

#### Scenario: Thai labels survive a spreadsheet import

- **WHEN** the exported file is opened in a spreadsheet application
- **THEN** the Thai labels are readable and not mojibake
