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

`apps/web/src/` SHALL organize all web code into `app/`, `shared/`, and self-contained vertical feature slices `features/{auth,sync,trades,dividends,remittances,filing}/`. Each feature slice SHALL co-locate its own UI components, Redux slice, Zod schemas, hooks, styles, and unit/integration specs, exposing only a public `index.ts` barrel. Cross-cutting UI primitives (`BaseDialog`, `ConfirmDialog`, `DataTable`, `KpiCard`, `Toast`, `Tooltip`, `ErrorBoundary`, `TabNav`, `DeployBadge`, `Icons`) and infrastructure (`apiClient`, `tokenStorage`, `persistenceMiddleware`, `events`) SHALL live in `apps/web/src/shared/`.

#### Scenario: Squad modifies a vertical feature without touching shared or sibling feature files

- **WHEN** an engineer updates a form, table, Zod schema, Redux reducer, or test in `apps/web/src/features/dividends/`
- **THEN** all owning components, slice logic, validation schemas, styles, and specs reside inside `apps/web/src/features/dividends/` without editing root `src/` or sibling feature internals

### Requirement: User inputs and stored data use Zod schema validation and i18n copy

All user-input forms (including `DocRefDialog`) SHALL validate via `react-hook-form` + `zodResolver` aligned with `@tax/contracts`/`@tax/domain`, persisted arrays SHALL validate via per-record Zod schemas, and user-facing copy SHALL resolve through typed `react-i18next` (`CustomTypeOptions`) feature-colocated locale bundles with equal `en`/`th` key sets and zero Thai leaks in `en/*.json`.

#### Scenario: Forms and persistence validate against Zod schemas

- **WHEN** a user submits `TradeForm`, `RemitForm`, `DividendForm`, `DividendRemitForm`, `MarkReinvestedDialog`, `DocRefDialog`, or auth forms, or the store loads persisted arrays from `localStorage`
- **THEN** values are validated through `react-hook-form` + `zodResolver` (or per-record Zod load parsers) before entering application state

#### Scenario: Every translation key referenced in source exists in both locales

- **WHEN** the i18n integrity test runs against `apps/web/src/`
- **THEN** every `t('<namespace>:<key>')` reference resolves to a defined string across `common`, `trade`, `dividend`, `remittance`, `auth`, `filing`, and `sync`, `en` and `th` key sets match 100%, and zero Thai characters appear in any `en/*.json` namespace

### Requirement: Responsive tables pair desktop and mobile layouts cleanly

`apps/web/src/shared/styles/` SHALL contain only `@layer` order, design tokens (`tokens.css`), base reset (`base.css`), and density rules (`density.css`), while component and feature styles live in co-located feature/component stylesheets without a global `components.css` monolith.

#### Scenario: Feature and UI primitive styles are scoped via co-located stylesheets

- **WHEN** `apps/web/src/shared/styles/` is inspected
- **THEN** no monolithic `components.css` file exists, and feature/component styles are scoped in co-located stylesheets preserving desktop table and mobile card responsive parity

### Requirement: Automated Jest tests and lint checks gate changes

Jest SHALL split into `projects` (`web` jsdom; `domain`/`contracts`/`gas-backend` node) with `tsconfig.test.json` strictly checking all specs and `e2e/` (removing `strict: false`, `noImplicitAny: false`, unused `jest-fetch-mock`, and `--experimental-vm-modules`), enforced `coverageThreshold` (`>= 95%` domain/backend, `>= 80%` global), deterministic `test-utils/` builders, isolated store tests, `format:check`, `oxlint --deny-warnings`, `check:arch`, and Playwright E2E.

#### Scenario: Unit tests and linter verify engine and UI behavior

- **WHEN** `npm run verify` runs (`format:check`, `lint`, `typecheck`, `check:arch`, `test:coverage`, `build`)
- **THEN** coverage meets `coverageThreshold` across all packages and apps, `ts-jest` and `tsconfig.test.json` run strict typechecking on all specs, Frontend-to-GAS contract tests and `GasSheetStore` tests pass, and `oxlint --deny-warnings` passes cleanly

#### Scenario: Real-browser smoke suite verifies desktop and mobile responsiveness

- **WHEN** `npm run test:e2e` runs against the built web app
- **THEN** Playwright verifies computed styles, responsive layout smoke checks (`1280x800`, `768x1024`, `390x844`), calculation/form/reload/delete-guard journeys, and mocked-GAS auth/sync/year-lock/import journeys
