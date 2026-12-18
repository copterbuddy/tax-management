# Proposal: Unify Feature-Sliced Structure & Eliminate Dual-Root Bottlenecks

## Why

While the previous change (`enterprise-scale-architecture-and-standards`) established the 4-package workspace (`packages/domain`, `packages/contracts`, `apps/gas-backend`, `apps/web`), the codebase still operates in a transitional **dual-root** state:

1. **Dual web source roots (`src/` vs `apps/web/src/`)**: Root `src/` still holds 128 files (including 63 flat files in `src/components/`, `src/store/`, `src/services/`, `src/validation/`, and `src/i18n/`), while `apps/web/src/` holds 68 files. Because `apps/web/src/app` and `apps/web/src/features` still import from `../../src/`, `apps/web/tsconfig.json` has to `exclude` `src/app` and `src/features` from its own compilation unit.
2. **Incomplete vertical feature isolation**: Redux slices (`src/store/`), Zod schemas (`src/validation/schemas.ts`), domain forms/tables (`src/components/`), and feature styles (`apps/web/src/shared/styles/components.css`) live outside `apps/web/src/features/*`, meaning squads working on Trades, Dividends, Remittances, or Filing still collide on shared files.
3. **Central contract & router bottlenecks**: `packages/contracts/src/{actions,dto,validators}.ts` and `apps/gas-backend/src/router.ts` place all 27 endpoints in single monolithic files where every squad conflicts on every new RPC action.
4. **Flat `CODEOWNERS`**: `.github/CODEOWNERS` maps every path to a single handle instead of domain-scoped ownership per feature and package.

This change completes the structural migration—purely reorganizing folders, module boundaries, contracts/router composition, CSS Modules, and squad ownership—with **zero behavioral or tax-calculation changes**.

## What Changes

- **Eliminate dual-root `src/`**: Move `main.tsx`, `App.tsx`, `buildInfo.ts`, `constants.ts`, `context/`, `hooks/`, `services/`, `store/`, `validation/`, `utils/`, `i18n/`, and all 63 `components/` files into `apps/web/src/{app,shared,features/*}`, update `index.html` and Vite/Jest/TypeScript configs to point exclusively to `apps/web/src/`, and delete root `src/`.
- **Complete Vertical Feature Slices (`apps/web/src/features/*`)**: Co-locate each domain's UI components, Redux slice, Zod schemas, hooks, and tests inside its owning feature (`auth`, `trades`, `remittances`, `dividends`, `filing`, `sync`) exposing only a public `index.ts` barrel. Place truly cross-cutting UI primitives (`BaseDialog`, `ConfirmDialog`, `DataTable`, `KpiCard`, `Toast`, `Tooltip`, `ErrorBoundary`, `TabNav`, `DeployBadge`, `Icons`) and `apiClient`/`tokenStorage`/`ThemeContext` in `apps/web/src/shared/`.
- **Eliminate global `components.css` monolith**: Move feature-specific styles out of `apps/web/src/shared/styles/components.css` into co-located `*.module.css` files per component/feature, leaving only `@layer` order, tokens, base styles, and density rules in `shared/styles/`.
- **Split shared contracts & backend router by bounded context**: Split `packages/contracts/src/{actions,dto,validators}.ts` into domain modules (`common.ts`, `auth.ts`, `bootstrap.ts`, `trades.ts`, `remittances.ts`, `dividends.ts`, `filing.ts`) re-exported via `index.ts`, and compose `apps/gas-backend/src/router.ts` from domain route maps (`authRoutes`, `tradesRoutes`, `remittanceRoutes`, `dividendRoutes`, `filingRoutes`).
- **Tighten `apps/web/tsconfig.json`, `.dependency-cruiser.cjs`, and `.github/CODEOWNERS`**: Remove all `exclude` workarounds in `apps/web/tsconfig.json`, remove legacy `src/` exemptions in `.dependency-cruiser.cjs`, and structure `.github/CODEOWNERS` by vertical feature and package boundaries.

## Capabilities

### Modified Capabilities

- `workspace-package-boundaries`: Single `apps/web/src/` web root (root `src/` removed), clean `apps/web/tsconfig.json` without `exclude` workarounds, and strict `dependency-cruiser` rules without legacy exemptions.
- `engineering-standards`: Full vertical feature slices (`components`, `slice`, `schemas`, `styles`, `specs` co-located per feature), shared UI primitives in `shared/ui/`, and zero global `components.css` monolith.
- `shared-rpc-contracts`: Domain-modularized `packages/contracts/src/` files and domain-composed route tables in `apps/gas-backend/src/router.ts`.
- `developer-onboarding-and-governance`: Single-root documentation (`README.md`, `CONTRIBUTING.md`, `openspec/config.yaml`) and per-feature/per-package `.github/CODEOWNERS` structure.

## Impact

- **Removed**: Root `src/` directory (all files migrated to `apps/web/src/`).
- **Updated configs**: `index.html`, `vite.config.ts`, `tsconfig.app.json`, `tsconfig.test.json`, `apps/web/tsconfig.json`, `jest.config.ts`, `.dependency-cruiser.cjs`, `.oxlintrc.json`, `.github/CODEOWNERS`.
- **Refactored**: `packages/contracts/src/`, `apps/gas-backend/src/router.ts`, `apps/web/src/{app,shared,features/*}`.
- **Non-goals**: Zero changes to tax math, FIFO/dividend rules, API wire format, or UI features/copy.
