# e2e-responsive-smoke-tests Specification

## Purpose

Verifies critical end-to-end user journeys and real CSS `@media` visibility in a real Chromium browser across both desktop (`1280x800`) and mobile (`390x844`) viewports against the built Vite web application (`vite preview`), catching responsive layout and interaction regressions that `jsdom` cannot detect.

## Requirements

### Requirement: Playwright executes smoke tests across desktop and mobile viewport projects

`playwright.config.ts` SHALL enforce a `pretest:e2e` build guard and run `desktop` (`1280x800`), `tablet` (`768x1024`), and `mobile` (`390x844`, `hasTouch: true`) Chromium projects against `vite preview` using semantic `data-testid` and accessible ARIA locators, computed-style assertions (superseding raw CSS regex checks), paired table/card visibility, and zero horizontal overflow across all tabs.

#### Scenario: Desktop, tablet, and mobile projects enforce paired layouts and zero horizontal overflow

- **WHEN** the smoke suite opens Trades, Dividends, and Remittance Log tabs with seeded records across `desktop`, `tablet`, and `mobile`
- **THEN** desktop (`1280x800`) and tablet (`768x1024`) show desktop tables (hiding mobile cards) and mobile (`390x844`) shows paired mobile cards (hiding desktop tables) selected via semantic `data-testid`/role locators
- **AND** computed styles satisfy theme, compact density, reduced-motion, and touch-target invariants with `document.documentElement.scrollWidth <= window.innerWidth` on every tab

### Requirement: Smoke suite verifies dividend remittance history and single-confirm deletion on both viewports

The Playwright smoke suite SHALL verify that expanding a remitted dividend reveals visible remittance details and document-attachment controls on both desktop and mobile viewports, that unremitted dividend rows cannot be expanded, and that deleting an unremitted dividend prompts confirmation exactly once.

#### Scenario: Mobile user views dividend remittance history

- **WHEN** a test in the `mobile` project (`390x844`) clicks the remittance history button on a remitted dividend card
- **THEN** the remittance date, USD amount, reportable THB, WHT credit THB, document button, and delete button become visible inside the viewport

#### Scenario: Deleting an unremitted dividend shows a single confirmation dialog

- **WHEN** a test clicks delete on an unremitted dividend and confirms the dialog
- **THEN** the dividend is removed immediately without a second confirmation dialog appearing

### Requirement: Smoke suite verifies trade mobile details, remittance log, and mobile header menu

The Playwright smoke suite SHALL verify that keyboard/click row expansion reveals itemized fee breakdown and notes on desktop/tablet and mobile, that `Outstanding Proceeds` starts collapsed and expands on click, that `DividendTab` renders 4 KPI cards, that `RemittanceLog` renders mobile cards + counted totals on `390x844` and desktop/tablet table on `768x1024`/`1280x800`, that changing the header Global Tax Year synchronizes Trades, Dividends, and Remittances, and that `.header-menu-btn` opens `HeaderMenu` across all three viewports without `.header-secondary-controls` cluttering the header bar.

#### Scenario: Unified header menu, global tax year, and responsive tabs pass end-to-end

- **WHEN** the smoke suite runs across `desktop`, `tablet`, and `mobile`
- **THEN** clicking `.header-menu-btn` opens `HeaderMenu` with Theme, Language, and Density controls
- **AND** changing the Global Tax Year updates Trades, Dividends, and Remittances
- **AND** `Outstanding Proceeds` begins collapsed and expands when toggled
- **AND** `RemittanceLog` displays mobile cards and counted totals on `390x844` and `.trade-table` on `768x1024` and `1280x800`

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

### Requirement: Mocked-GAS E2E journeys verify Auth, optimistic sync rollback, filing year lock, and bulk import

The Playwright E2E suite SHALL include mocked-GAS/local-bridge browser journeys verifying `AuthGate`/`AuthScreen` login and session expiration handling, optimistic CRUD rollback recovery (`SyncErrorDialog` + Retry), Filing Year Lock snapshot creation and drift indicator behavior, and bulk import/clear flows end-to-end.

#### Scenario: Session expiry and optimistic sync rollback surface recovery UI in real browser

- **WHEN** a mocked GAS session receives `UNAUTHORIZED` or a queued mutation returns a definitive `VALIDATION_ERROR` in Chromium
- **THEN** `SyncErrorDialog` displays localized failure/rollback details with working Retry/Close controls or returns the user cleanly to `AuthScreen` with unsaved state feedback

#### Scenario: Filing Year Lock and bulk import journeys pass end-to-end

- **WHEN** a user locks a tax year, modifies a remittance to trigger drift detection, and imports bulk trades/dividends
- **THEN** `FilingSummarySheet` reports changed fields accurately and bulk import updates persisted ledger views cleanly
