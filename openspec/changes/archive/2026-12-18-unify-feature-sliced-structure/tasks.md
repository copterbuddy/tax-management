# Tasks: Unify Feature-Sliced Structure & Eliminate Dual-Root Bottlenecks

## 1. Domain-Split `@tax/contracts` & Modular `apps/gas-backend` Router

- [x] 1.1 [Red] Update `packages/contracts/src/contracts.spec.ts` and `scripts/__tests__/archBoundaries.spec.ts` to assert that `packages/contracts/src/` exports domain modules (`common`, `auth`, `bootstrap`, `trades`, `remittances`, `dividends`, `filing`) composed into `ActionMap`, and `apps/gas-backend/src/routes/` exports domain route tables composed into `router.ts` with compile-time exhaustiveness; run `npm test` and confirm failures
- [x] 1.2 [Green/Refactor] Split `packages/contracts/src/{actions,dto,validators}.ts` into domain modules re-exported from `index.ts`, split `apps/gas-backend/src/router.ts` into `apps/gas-backend/src/routes/{authRoutes,tradesRoutes,remittanceRoutes,dividendRoutes,filingRoutes}.ts`, and verify `npm run typecheck && npm test` pass cleanly

## 2. Migrate Cross-Cutting Infrastructure into `apps/web/src/shared/`

- [x] 2.1 [Red] Add structural assertions in `scripts/__tests__/archBoundaries.spec.ts` checking that `apps/web/src/shared/{api,config,context,hooks,lib,ui}/` host `apiClient`, `apiTypes`, `tokenStorage`, `constants`, `ThemeContext`, `useActiveTab`, `useDensity`, `useTheme`, `filingCsv`, `symbols`, and shared UI primitives (`BaseDialog`, `ConfirmDialog`, `KpiCard`, `Toast`, `Tooltip`, `ErrorBoundary`, `TabNav`, `DeployBadge`, `Icons`) without depending on `features/` or `app/`; run `npm test -- archBoundaries.spec.ts` and confirm failures
- [x] 2.2 [Green/Refactor] Move `src/{services,context,hooks,utils,constants.ts,i18n/index.ts}` and shared UI components (+ their `*.spec.ts(x)`) into `apps/web/src/shared/`, update imports to `@/shared/*`, and verify `npm run check:arch && npm run typecheck && npm test` pass

## 3. Complete Vertical Feature Slices (`auth`, `filing`, `dividends`, `remittances`, `trades`, `sync`)

- [x] 3.1 [Red] Update `scripts/__tests__/archBoundaries.spec.ts` to require every feature slice under `apps/web/src/features/{auth,filing,dividends,remittances,trades,sync}/` to co-locate its owning components, Redux slice, Zod schemas, and specs behind a public `index.ts` barrel with zero cross-feature deep imports; run `npm test -- archBoundaries.spec.ts` and confirm failures
- [x] 3.2 [Green/Refactor] Migrate feature components, slices (`authSlice`, `filingSlice`, `dividendSlice`, `tradeSlice`, `syncSlice`), domain Zod schemas (split from `src/validation/schemas.ts`), and co-located `*.spec.ts(x)` into `apps/web/src/features/{auth,filing,dividends,remittances,trades,sync}/`, expose public `index.ts` barrels, and verify `npm run check:arch && npm run typecheck && npm test` pass

## 4. Extract Global `components.css` into Co-located CSS Modules

- [x] 4.1 [Red] Update `apps/web/src/shared/styles/stylesCascade.spec.ts` to assert that `apps/web/src/shared/styles/components.css` no longer exists and `apps/web/src/shared/styles/index.css` imports only `tokens.css`, `base.css`, and `density.css` while component/feature styles live in co-located `*.module.css`; run `npm test -- stylesCascade.spec.ts` and confirm failures
- [x] 4.2 [Green/Refactor] Move selectors from `apps/web/src/shared/styles/components.css` into co-located `*.module.css` files in `shared/ui/` and `features/*`, delete `components.css`, and verify `npm test -- stylesCascade.spec.ts && npm run build && npm run test:e2e` pass across desktop, tablet, and mobile

## 5. Remove Root `src/` Dual-Root & Clean Up Tooling Configs

- [x] 5.1 [Red] Update `scripts/__tests__/repoHygiene.spec.ts` and `scripts/__tests__/archBoundaries.spec.ts` to assert: root `src/` does not exist, `index.html` points to `/apps/web/src/main.tsx`, `apps/web/tsconfig.json` has zero `src/app` or `src/features` exclusions, and `@/*` in `tsconfig.*`, `vite.config.ts`, and `jest.config.ts` resolves solely to `apps/web/src/*`; run `npm test -- repoHygiene.spec.ts archBoundaries.spec.ts` and confirm failures
- [x] 5.2 [Green/Refactor] Move `src/{main.tsx,App.tsx,App.spec.tsx,buildInfo.ts,buildInfo.spec.ts}` into `apps/web/src/app/`, update `index.html`, `vite.config.ts`, `tsconfig.app.json`, `tsconfig.test.json`, `apps/web/tsconfig.json`, `jest.config.ts`, `.dependency-cruiser.cjs`, and `.oxlintrc.json`, delete root `src/`, and verify `npm run typecheck && npm run check:arch && npm test` pass

## 6. Governance Sync (`CODEOWNERS`, Docs) & Full Verification Gate

- [x] 6.1 [Red] Update `scripts/__tests__/openspecGovernance.spec.ts` to assert `.github/CODEOWNERS` defines granular path ownership for each workspace package and each `apps/web/src/features/*` slice, and `README.md` / `openspec/config.yaml` contain zero references to legacy root `src/`; run `npm test -- openspecGovernance.spec.ts` and confirm failures
- [x] 6.2 [Green/Refactor] Update `.github/CODEOWNERS`, `README.md`, `CONTRIBUTING.md`, and `openspec/config.yaml` to reflect the unified single-root Feature-Sliced structure and squad-level ownership, and verify `npm test -- openspecGovernance.spec.ts` passes
- [x] 6.3 [Verify] Run the complete quality gate suite (`npm run format:check && npm run lint && npm run typecheck && npm run check:arch && npm run test:coverage && npm run build && GAS_SHEET_ID=test-sheet npm run build:gas && npm run test:e2e`) and confirm zero errors and clean `git status`
