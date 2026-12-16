# engineering-standards Specification

## Purpose

Captures the implemented architectural boundaries, component and state conventions, responsive UI rules, and verification gates established for the project (`README.md`, `.specify/memory/constitution.md`, `package.json`).

## Requirements

### Requirement: Calculation engines remain pure and framework-agnostic

Modules under `src/engine/` (`fifoEngine.ts`, `dividendEngine.ts`, `filingSummary.ts`) SHALL contain pure functions with no imports from React, Redux, or browser DOM/storage APIs, so every assessable-income and filing-summary calculation can be unit-tested in isolation.

#### Scenario: Engine modules import only domain types, constants, and sibling engines

- **WHEN** imports of modules under `src/engine/` are inspected
- **THEN** none import `react`, `react-redux`, `@reduxjs/toolkit`, or access `localStorage` or `window`

### Requirement: Redux state and localStorage I/O stay separated from presentational components

Shared domain state SHALL reside in Redux Toolkit slices under `src/store/`, with `Dashboard.tsx` acting as the container connecting Redux state and dispatchers to presentational components that accept data and callbacks via props. Reading and writing `localStorage` for domain records SHALL occur in store slices rather than inside presentational form or table components.

#### Scenario: Child tab and table components receive state via props

- **WHEN** `TradesTab`, `DividendTab`, `RemittanceLog`, `TradeTable`, or `FilingSummarySheet` renders
- **THEN** it consumes domain data and action callbacks passed from `Dashboard.tsx`

### Requirement: User inputs and stored data use Zod schema validation and i18n copy

Forms for trade and capital-gain remittance entry SHALL validate inputs via `react-hook-form` + `zodResolver`, persisted domain arrays SHALL validate via Zod schemas in `src/validation/schemas.ts`, and every user-facing UI label SHALL resolve through `react-i18next` translation keys that exist in both Thai (`th`) and English (`en`) locale bundles without falling back to raw key names.

#### Scenario: Forms and persistence validate against Zod schemas

- **WHEN** a user submits `TradeForm` or `RemitForm`, or the store loads persisted arrays from `localStorage`
- **THEN** values are checked by Zod schemas before entering application state

#### Scenario: Every translation key referenced in source exists in both locales

- **WHEN** the i18n integrity test runs against `src/`
- **THEN** every `t('<namespace>:<key>')` reference resolves to a defined string in both `src/i18n/locales/th/<namespace>.json` and `src/i18n/locales/en/<namespace>.json`

### Requirement: Responsive tables pair desktop and mobile layouts cleanly

Tabular trade and dividend views SHALL adapt across desktop and mobile viewports using paired desktop table and mobile card markup controlled within responsive `@media` rules in `src/index.css`. Interactive features available on desktop rows—including expandable dividend remittance history and expandable trade fee breakdown and notes—SHALL have functional parity in the paired mobile card layout.

#### Scenario: Narrow viewports switch trade and dividend lists to card layout

- **WHEN** the viewport narrows below the mobile breakpoint (`max-width: 639px` / `767px`)
- **THEN** mobile card layouts are shown in place of desktop table columns

#### Scenario: Mobile trade cards expand to show fee breakdown and notes

- **WHEN** the user toggles the details control on a mobile trade card in `TradeTable`
- **THEN** the card displays the trade's gross amount, fee breakdown (commission, VAT, exchange fee, TAF fee, rebate, total fees), and notes if present

### Requirement: Automated Jest tests and lint checks gate changes

Every pure engine module, Redux slice, validation schema, GAS backend module (including `GasSheetStore` and all protected routes), and key UI component SHALL carry co-located `*.spec.ts` or `*.spec.tsx` Jest unit tests executed via `npm test`, with `jest.config.ts` `collectCoverageFrom` covering `src/engine/`, `src/store/`, `src/validation/`, `src/components/`, and `gas-backend/src/`. Automated tests SHALL include Frontend-to-GAS contract integration tests wiring `GasApiClient` to `createApiRouter`, real store load/migration tests (not synthetic mock-variable copies), non-tautological calculation assertions, consistent `data_test/` fixtures, localized validation strings with zero hardcoded English form errors, dual-layout desktop/mobile parity tests, `npm run lint` (`oxlint`), TypeScript checking across all `tsconfig` targets, and real-browser Playwright checks (`npm run test:e2e`).

#### Scenario: Unit tests and linter verify engine and UI behavior

- **WHEN** `npm test`, `npm run test:coverage`, and `npm run lint` run against the codebase
- **THEN** coverage tracks `src/components/` and `gas-backend/src/` alongside engines/stores/schemas, Frontend-to-GAS contract tests pass against `createApiRouter`, `GasSheetStore` tests verify Sheets coercion/locking/row-deletion contracts, and `oxlint` passes cleanly

#### Scenario: Real-browser smoke suite verifies desktop and mobile responsiveness

- **WHEN** `npm run test:e2e` runs against the built web app
- **THEN** Playwright verifies both responsive layout smoke checks (`1280x800`, `768x1024`, `390x844`) and end-to-end calculation, form, reload-persistence, and delete-guard journeys without relying on live GAS backend services
