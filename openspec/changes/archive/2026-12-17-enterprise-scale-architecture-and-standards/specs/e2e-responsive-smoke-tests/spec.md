# e2e-responsive-smoke-tests Delta

## MODIFIED Requirements

### Requirement: Playwright executes smoke tests across desktop and mobile viewport projects

`playwright.config.ts` SHALL enforce a `pretest:e2e` build guard and run `desktop` (`1280x800`), `tablet` (`768x1024`), and `mobile` (`390x844`, `hasTouch: true`) Chromium projects against `vite preview` using semantic `data-testid` and accessible ARIA locators, computed-style assertions (superseding raw CSS regex checks), paired table/card visibility, and zero horizontal overflow across all tabs.

#### Scenario: Desktop, tablet, and mobile projects enforce paired layouts and zero horizontal overflow

- **WHEN** the smoke suite opens Trades, Dividends, and Remittance Log tabs with seeded records across `desktop`, `tablet`, and `mobile`
- **THEN** desktop (`1280x800`) and tablet (`768x1024`) show desktop tables (hiding mobile cards) and mobile (`390x844`) shows paired mobile cards (hiding desktop tables) selected via semantic `data-testid`/role locators
- **AND** computed styles satisfy theme, compact density, reduced-motion, and touch-target invariants with `document.documentElement.scrollWidth <= window.innerWidth` on every tab

## ADDED Requirements

### Requirement: Mocked-GAS E2E journeys verify Auth, optimistic sync rollback, filing year lock, and bulk import

The Playwright E2E suite SHALL include mocked-GAS/local-bridge browser journeys verifying `AuthGate`/`AuthScreen` login and session expiration handling, optimistic CRUD rollback recovery (`SyncErrorDialog` + Retry), Filing Year Lock snapshot creation and drift indicator behavior, and bulk import/clear flows end-to-end.

#### Scenario: Session expiry and optimistic sync rollback surface recovery UI in real browser

- **WHEN** a mocked GAS session receives `UNAUTHORIZED` or a queued mutation returns a definitive `VALIDATION_ERROR` in Chromium
- **THEN** `SyncErrorDialog` displays localized failure/rollback details with working Retry/Close controls or returns the user cleanly to `AuthScreen` with unsaved state feedback

#### Scenario: Filing Year Lock and bulk import journeys pass end-to-end

- **WHEN** a user locks a tax year, modifies a remittance to trigger drift detection, and imports bulk trades/dividends
- **THEN** `FilingSummarySheet` reports changed fields accurately and bulk import updates persisted ledger views cleanly
