## MODIFIED Requirements

### Requirement: Playwright executes smoke tests across desktop and mobile viewport projects

The repository SHALL configure Playwright (`playwright.config.ts`) with three Chromium viewport projects: `desktop` (`1280x800`), `tablet` (`768x1024`), and `mobile` (`390x844`, `hasTouch: true`) running against `vite preview` (`npm run test:e2e`). All three projects SHALL verify zero horizontal page overflow (`document.documentElement.scrollWidth <= window.innerWidth`) across Trades, Dividends, and Remittance Log tabs, with desktop and tablet showing `.trade-table` (hiding `.trade-cards`) and mobile showing `.trade-cards` (hiding `.trade-table`) across all three tabs including `RemittanceLog`.

#### Scenario: Desktop, tablet, and mobile projects enforce paired layouts and zero horizontal overflow

- **WHEN** the smoke suite opens Trades, Dividends, and Remittance Log tabs with seeded records
- **THEN** in `desktop` (`1280x800`) and `tablet` (`768x1024`), `.trade-table` is visible and `.trade-cards` is hidden across all three tabs
- **AND** in `mobile` (`390x844`), `.trade-cards` is visible and `.trade-table` is hidden across all three tabs
- **AND** `document.documentElement.scrollWidth <= window.innerWidth` holds on every tab and viewport

### Requirement: Smoke suite verifies trade mobile details, remittance log, and mobile header menu

The Playwright smoke suite SHALL verify that keyboard/click row expansion reveals itemized fee breakdown and notes on desktop/tablet and mobile, that `Outstanding Proceeds` starts collapsed and expands on click, that `DividendTab` renders 4 KPI cards, that `RemittanceLog` renders mobile cards + counted totals on `390x844` and desktop/tablet table on `768x1024`/`1280x800`, that changing the header Global Tax Year synchronizes Trades, Dividends, and Remittances, and that `.header-menu-btn` opens `HeaderMenu` across all three viewports without `.header-secondary-controls` cluttering the header bar.

#### Scenario: Unified header menu, global tax year, and responsive tabs pass end-to-end

- **WHEN** the smoke suite runs across `desktop`, `tablet`, and `mobile`
- **THEN** clicking `.header-menu-btn` opens `HeaderMenu` with Theme, Language, and Density controls
- **AND** changing the Global Tax Year updates Trades, Dividends, and Remittances
- **AND** `Outstanding Proceeds` begins collapsed and expands when toggled
- **AND** `RemittanceLog` displays mobile cards and counted totals on `390x844` and `.trade-table` on `768x1024` and `1280x800`
