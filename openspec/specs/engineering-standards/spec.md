# engineering-standards Specification

## Purpose

Captures the implemented architectural boundaries, component and state conventions, responsive UI rules, and verification gates established for the project (`package.json`, `.dependency-cruiser.cjs`, `openspec/config.yaml`).

## Requirements

### Requirement: Calculation engines remain pure and framework-agnostic

Modules under `packages/domain` (`@tax/domain`) SHALL contain pure calculation functions with zero imports from React, Redux, `i18next`, Zod, CSV serializers, or browser DOM/storage/GAS APIs, enforced by `dependency-cruiser`. Domain validators SHALL return structured error codes rather than hardcoded Thai or English prose, and presentation/CSV/dropdown helpers SHALL reside outside `@tax/domain`.

#### Scenario: Engine modules import only domain types, constants, and sibling engines

- **WHEN** imports inside `packages/domain` are inspected via `npm run check:arch`
- **THEN** none import `react`, `react-redux`, `@reduxjs/toolkit`, `i18next`, `zod`, or access `localStorage` or `window`, validators emit structured error codes, and `formatGainIndicator`/`buildFilingCsv`/`showMonthlyChart`/`getAvailableSymbols` live in the web layer

### Requirement: Redux state and localStorage I/O stay separated from presentational components

`apps/web/src/` SHALL follow Feature-Sliced Architecture (`app/`, `shared/`, `features/*`) using `@/*` aliases and public feature barrels. Thin `AppShell` and self-contained feature pages (`TradesPage`, `DividendsPage`, `RemittancesPage`, `FilingTrigger`) SHALL connect Redux state without a monolithic `Dashboard.tsx`, while `localStorage` I/O executes in Redux `createListenerMiddleware` via `shared/lib/storage.ts`.

#### Scenario: Child tab and table components receive state via props

- **WHEN** `TradeTable`, `DividendTab`, `RemittanceLog`, or `FilingSummarySheet` renders inside its owning feature page (`TradesPage`, `DividendsPage`, `RemittancesPage`, `FilingTrigger`)
- **THEN** it consumes domain data and action callbacks passed from its owning feature page container without a shared `Dashboard.tsx` God Container

#### Scenario: Feature pages stay isolated and pure slice reducers perform zero storage I/O

- **WHEN** a squad modifies `features/dividends` or dispatches a local-mode slice reducer
- **THEN** `localStorage` writes occur exclusively in persistence listener middleware, `shared/ui/` and `shared/lib/format.ts` host shared primitives/formatters, and `npm run check:arch` confirms zero cross-feature deep imports or `components -> services` leakage

### Requirement: User inputs and stored data use Zod schema validation and i18n copy

All user-input forms (including `DocRefDialog`) SHALL validate via `react-hook-form` + `zodResolver` aligned with `@tax/contracts`/`@tax/domain`, persisted arrays SHALL validate via per-record Zod schemas, and user-facing copy SHALL resolve through typed `react-i18next` (`CustomTypeOptions`) feature-colocated locale bundles with equal `en`/`th` key sets and zero Thai leaks in `en/*.json`.

#### Scenario: Forms and persistence validate against Zod schemas

- **WHEN** a user submits `TradeForm`, `RemitForm`, `DividendForm`, `DividendRemitForm`, `MarkReinvestedDialog`, `DocRefDialog`, or auth forms, or the store loads persisted arrays from `localStorage`
- **THEN** values are validated through `react-hook-form` + `zodResolver` (or per-record Zod load parsers) before entering application state

#### Scenario: Every translation key referenced in source exists in both locales

- **WHEN** the i18n integrity test runs against `apps/web/src/`
- **THEN** every `t('<namespace>:<key>')` reference resolves to a defined string across `common`, `trade`, `dividend`, `remittance`, `auth`, `filing`, and `sync`, `en` and `th` key sets match 100%, and zero Thai characters appear in any `en/*.json` namespace

### Requirement: Responsive tables pair desktop and mobile layouts cleanly

`apps/web/src/shared/styles/` SHALL define CSS `@layer` order, tokens, base styles, and compact density rules while primitives and features use colocated `*.module.css` without `src/index.css`/`App.css` monoliths or `.trade-*` coupling in `BaseDialog`/non-Trade tabs. Tabular views SHALL share a responsive `DataTable` kit with desktop/mobile functional parity, verified via Playwright computed-style assertions.

#### Scenario: Narrow viewports switch trade and dividend lists to card layout

- **WHEN** the viewport narrows below the mobile breakpoint (`max-width: 639px` / `767px`)
- **THEN** mobile card layouts from the shared `DataTable` kit render cleanly in place of desktop table columns with zero `.trade-*` class dependency on `BaseDialog` or non-Trade features

#### Scenario: Mobile trade cards expand to show fee breakdown and notes

- **WHEN** the user toggles the details control on a mobile trade card in `TradeTable`
- **THEN** the card displays the trade's gross amount, fee breakdown (commission, VAT, exchange fee, TAF fee, rebate, total fees), and notes if present

### Requirement: Automated Jest tests and lint checks gate changes

Jest SHALL split into `projects` (`web` jsdom; `domain`/`contracts`/`gas-backend` node) with `tsconfig.test.json` strictly checking all specs and `e2e/` (removing `strict: false`, `noImplicitAny: false`, unused `jest-fetch-mock`, and `--experimental-vm-modules`), enforced `coverageThreshold` (`>= 95%` domain/backend, `>= 80%` global), deterministic `test-utils/` builders, isolated store tests, `format:check`, `oxlint --deny-warnings`, `check:arch`, and Playwright E2E.

#### Scenario: Unit tests and linter verify engine and UI behavior

- **WHEN** `npm run verify` runs (`format:check`, `lint`, `typecheck`, `check:arch`, `test:coverage`, `build`)
- **THEN** coverage meets `coverageThreshold` across all packages and apps, `ts-jest` and `tsconfig.test.json` run strict typechecking on all specs, Frontend-to-GAS contract tests and `GasSheetStore` tests pass, and `oxlint --deny-warnings` passes cleanly

#### Scenario: Real-browser smoke suite verifies desktop and mobile responsiveness

- **WHEN** `npm run test:e2e` runs against the built web app
- **THEN** Playwright verifies computed styles, responsive layout smoke checks (`1280x800`, `768x1024`, `390x844`), calculation/form/reload/delete-guard journeys, and mocked-GAS auth/sync/year-lock/import journeys
