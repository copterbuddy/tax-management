# workspace-package-boundaries Specification

## Purpose

Defines the lean 4-package npm workspace architecture (`packages/domain`, `packages/contracts`, `apps/gas-backend`, `apps/web`), strict TypeScript project references, automated architecture boundary enforcement, and local GAS RPC development bridge so 100 engineers can work in isolated vertical layers without cross-runtime leakage.

## ADDED Requirements

### Requirement: Repository is organized as a lean 4-package npm workspace with strict TypeScript references

The repository SHALL use npm workspaces (`packages/domain`, `packages/contracts`, `apps/gas-backend`, `apps/web`) wired into root `tsconfig.json` project references with explicit `"strict": true` across every workspace plus `tsconfig.test.json` covering all specs, `e2e/`, and config `.ts` files, while continuing to bundle into GAS deploy artifacts without cross-root `../../` imports.

#### Scenario: Root TypeScript check validates all workspaces, tests, and config files

- **WHEN** an engineer or CI runs `npm run typecheck`
- **THEN** TypeScript checks `@tax/domain`, `@tax/contracts`, `apps/gas-backend`, `apps/web`, and `tsconfig.test.json` with strict settings and exits non-zero on any type error in production, test, or E2E files

#### Scenario: GAS bundle builds from workspace packages without cross-root relative imports

- **WHEN** `GAS_SHEET_ID=test-sheet npm run build:gas` executes
- **THEN** Vite bundles `apps/web` via `vite-plugin-singlefile` and `apps/gas-backend` via IIFE into gitignored `dist/gas/` containing `index.html`, `server.js` (exposing `doGet`, `api`, `setupSheets`), and `appsscript.json`

### Requirement: Automated dependency boundary rules enforce unidirectional architecture

The repository SHALL configure `dependency-cruiser` (`npm run check:arch`) to enforce unidirectional package dependencies (`apps/web -> @tax/contracts, @tax/domain`; `apps/gas-backend -> @tax/contracts, @tax/domain`; `@tax/contracts -> @tax/domain`; `@tax/domain -> zero internal dependencies`) and prevent cross-feature deep imports or layer violations inside `apps/web`.

#### Scenario: Forbidden cross-layer or cross-feature import fails architecture check

- **WHEN** a module in `packages/domain` imports `react`, `i18next`, or DOM/storage APIs, or an `apps/web/src/features/<A>` file deep-imports internal modules of `features/<B>`, or a presentational component imports `services/` or `localStorage` directly
- **THEN** `npm run check:arch` exits non-zero identifying the violating dependency edge

### Requirement: Local GAS RPC dev bridge enables interactive backend testing without clasp push

The workspace SHALL provide `npm run dev:gas-local`, running a dev-only Vite middleware (`apps/web/dev/gasLocalMiddleware.ts`) backed by `createApiRouter()` and `InMemorySheetStore` so engineers can execute real backend authentication, validation, FIFO guards, and error envelopes locally in the browser without pushing to Google Apps Script.

#### Scenario: Local developer runs end-to-end auth and ledger flows against the real router

- **WHEN** an engineer starts `npm run dev:gas-local` and submits `auth.signup`, `auth.login`, `trades.create`, and `bootstrap.loadAll`
- **THEN** the middleware routes requests through `createApiRouter()` and `InMemorySheetStore` and returns real backend `{ ok: true }` or `{ ok: false, error }` envelopes without calling `google.script.run`
