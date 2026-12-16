## ADDED Requirements

### Requirement: Real-browser E2E suite verifies tax calculations, form validation, persistence reload, and cross-view parity

The Playwright E2E suite SHALL execute cleanly against a compatible Chromium executable and verify end-to-end form entry, tax calculation parity across KPIs/tables/journeys/FilingSummary/CSV, page-reload persistence, and destructive guards in a real browser.

#### Scenario: US fractional dividend Remit All and 4-decimal FX succeed in real browser

- **WHEN** the user creates a US dividend with Gross `$10.15` (15% WHT, Net `$8.6275`), opens `DividendRemitForm`, clicks "Remit All", and enters `remitFxRate = 32.0355`
- **THEN** native HTML5 form validation allows submission cleanly, the remittance saves, and KPI Card #1, table `Reportable (THB)`, and `FilingSummarySheet` report matching Gross PND 90 THB

#### Scenario: Repeated partial reinvestment, docRef edit survival, and reload round-trip pass end-to-end

- **WHEN** a user logs BUY/SELL trades, creates a remittance with `docRef`, edits its FX, performs two sequential partial reinvestments, and reloads the page
- **THEN** `docRef` survives, the second reinvestment accumulates cleanly, `localStorage` rehydrates intact without wiping records, and cross-view tax figures remain equal

#### Scenario: Deleting matched BUY or remitted SELL trade is blocked in real browser

- **WHEN** the user attempts to delete a `BUY` trade required by a `SELL` or a `SELL` trade with recorded remittances
- **THEN** deletion is blocked with a visible toast and all records remain intact after reload
