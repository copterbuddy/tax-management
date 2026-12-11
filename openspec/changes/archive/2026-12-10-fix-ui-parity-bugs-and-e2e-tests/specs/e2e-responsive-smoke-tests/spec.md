# e2e-responsive-smoke-tests Specification

## Purpose

Verifies critical end-to-end user journeys and real CSS `@media` visibility in a real Chromium browser across both desktop (`1280x800`) and mobile (`390x844`) viewports against the built Vite web application (`vite preview`), catching responsive layout and interaction regressions that `jsdom` cannot detect.

## ADDED Requirements

### Requirement: Playwright executes smoke tests across desktop and mobile viewport projects

The repository SHALL configure Playwright (`playwright.config.ts`) with a `desktop` project (`1280x800`) and a `mobile` project (`390x844`) running against the local `vite preview` server (`npm run test:e2e`). Tests SHALL run deterministically in local-storage mode (where `AuthGate` bypasses GAS authentication) using seeded `localStorage` data without requiring live network or GAS services.

#### Scenario: Desktop and mobile projects enforce opposite responsive layouts

- **WHEN** the smoke suite opens the Dividends or Trades tab with seeded records
- **THEN** in the `desktop` project (`1280x800`), the desktop `.trade-table` is visible and `.trade-cards` is hidden
- **AND** in the `mobile` project (`390x844`), `.trade-cards` is visible and `.trade-table` is hidden

### Requirement: Smoke suite verifies dividend remittance history and single-confirm deletion on both viewports

The Playwright smoke suite SHALL verify that expanding a remitted dividend reveals visible remittance details and document-attachment controls on both desktop and mobile viewports, that unremitted dividend rows cannot be expanded, and that deleting an unremitted dividend prompts confirmation exactly once.

#### Scenario: Mobile user views dividend remittance history

- **WHEN** a test in the `mobile` project (`390x844`) clicks the remittance history button on a remitted dividend card
- **THEN** the remittance date, USD amount, reportable THB, WHT credit THB, document button, and delete button become visible inside the viewport

#### Scenario: Deleting an unremitted dividend shows a single confirmation dialog

- **WHEN** a test clicks delete on an unremitted dividend and confirms the dialog
- **THEN** the dividend is removed immediately without a second confirmation dialog appearing

### Requirement: Smoke suite verifies trade mobile details, remittance log, and mobile header menu

The Playwright smoke suite SHALL verify that mobile trade cards expand to show visible fee breakdown and notes, that the Remittance Log tab displays seeded capital-gain remittances, and that the mobile compact header opens `MobileHeaderSheet` on `390x844` while desktop header controls remain visible on `1280x800`.

#### Scenario: Mobile user expands trade card details and opens header sheet

- **WHEN** a test in the `mobile` project (`390x844`) expands a trade card with notes
- **THEN** the fee breakdown and notes text are visible inside the card
- **AND** clicking the mobile menu button opens the visible `MobileHeaderSheet` dialog
