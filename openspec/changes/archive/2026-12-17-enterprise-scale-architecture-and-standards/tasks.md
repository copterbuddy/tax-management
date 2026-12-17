# Tasks

<!-- Ordered strictly by Test-Driven Development (Red -> Green -> Refactor) across 3 Waves (15 task groups). -->

## 1. Wave 1 — Repo Root Governance, Package Hygiene, Formatter & Pre-commit Hooks

- [x] 1.1 [Red] Add failing repository-hygiene verification tests in `scripts/__tests__/repoHygiene.spec.ts` (runnable via `npm test`) asserting: `package.json` `name` is `"tax-management"` with `engines.node` (`>=22 <23`), `packageManager`, and scripts (`verify`, `typecheck`, `format`, `format:check`, `lint`, `lint:fix`, `check:arch`, `pretest:e2e`, `dev:gas-local`), zero `jest-fetch-mock` dependency, and Jest scripts without `--experimental-vm-modules` or hardcoded `node_modules/jest/bin/jest.js`; `.gitignore` keeps `package-lock.json` tracked and ignores `dist/gas/` and `gas-deploy/server.js` (not tracked in git); root docs/governance files exist (`README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `.env.example`, `.editorconfig`, `.nvmrc`, `.vscode/extensions.json`, `.github/CODEOWNERS`, `.github/PULL_REQUEST_TEMPLATE.md`, `.github/ISSUE_TEMPLATE/`, `.github/dependabot.yml`); unreferenced `data_test/`, unused `src/assets/{hero.png,vite.svg,react.svg}`, and duplicate `.hermes/skills/` are absent; and deployment docs contain zero hardcoded live Script/Spreadsheet IDs; run `npm test -- repoHygiene.spec.ts` and confirm failures
- [x] 1.2 [Green/Refactor] Create root onboarding & governance files (`README.md` with 5-min quickstart/architecture/local-vs-GAS modes/env vars, `CONTRIBUTING.md`, `SECURITY.md`, `.env.example`, `.editorconfig`, `.nvmrc`, `.vscode/extensions.json`, `.github/CODEOWNERS`, `.github/PULL_REQUEST_TEMPLATE.md`, `.github/ISSUE_TEMPLATE/`, `.github/dependabot.yml`); update `package.json` and `package-lock.json` (`"tax-management"`), update `.gitignore`, untrack `gas-deploy/server.js` (`git rm --cached`), migrate any reusable sample payloads into anonymized typed fixtures and remove `data_test/`, delete unused `src/assets/*` and duplicate `.hermes/skills/`, strip live IDs from `gas-deploy/README.md`, add `oxfmt` (or Prettier) + expanded `.oxlintrc.json` (`import`, `jsx-a11y`, `jest`, `ignorePatterns`, `--deny-warnings`) + `lefthook` (`lint-staged` + `commitlint`), and verify `npm test -- repoHygiene.spec.ts && npm run format:check && npm run lint` pass

## 2. Wave 1 — CI/CD PR Gate & Production Security Preflight

- [x] 2.1 [Red] Add failing CI workflow tests in `scripts/__tests__/ciWorkflows.spec.ts` parsing `.github/workflows/pr-verify.yml` and `.github/workflows/deploy-gas.yml` and asserting: `pr-verify.yml` triggers on `pull_request` and `push` to `dev`/`main` and executes `npm ci`, `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run check:arch`, `npm run test:coverage`, `npm run build`, and `npm run test:e2e` (uploading Playwright reports/traces on failure); `deploy-gas.yml` declares minimal explicit `permissions:`, uses GitHub `environment: dev` and `environment: production`, runs pinned `clasp` from `devDependencies` (zero unpinned `npx @google/clasp`), deduplicates deploy steps, builds into gitignored `dist/gas/`, and explicitly passes `PASSWORD_RESET_MODE` into `deploy-prd` preflight so `PASSWORD_RESET_MODE=DIRECT` fails non-zero; run `npm test -- ciWorkflows.spec.ts` and confirm failures
- [x] 2.2 [Green/Refactor] Add `.github/workflows/pr-verify.yml`, refactor `.github/workflows/deploy-gas.yml` (shared deploy job/action, `permissions:`, `environment:`, pinned `@google/clasp` in `devDependencies`, wired `PASSWORD_RESET_MODE` PRD guard), and verify `npm test -- ciWorkflows.spec.ts` passes

## 3. Wave 1 — GAS Backend Critical Data-Integrity & Security Fixes

- [x] 3.1 [Red] Add failing backend tests across `gas-backend/src/{sheetRepo,schema,ledgerService.trades,ledgerService.dividends,authService,crypto,router}.spec.ts` covering:
  - Interior blank rows in a sheet tab followed by `updateRowAt` and `deleteRowNumbers` targeting exact physical `rowNumber` without shifting onto adjacent records (with blank-row injection support in `InMemorySheetStore`)
  - `dividends.importBulk` failing cumulative balance or duplicate `remit.id` validation after merge leaves `dividends` and `dividend_remits` tabs completely unchanged (atomic pre-validation, zero torn writes)
  - `trades.update` shrinking a `BUY` below downstream `SELL` demand or shrinking a `SELL` below recorded remittances + `reinvestedUSD` rejects with `VALIDATION_ERROR`, while accepting cent-boundary operations within `+ FLOAT_EPS` matching client math
  - `deserializeUserRow` maps unexpected/empty status strings to `'DISABLED'` (fail-closed)
  - `authService` removes dead write-only `cache.put()` calls, executes constant-time dummy PBKDF2 on unknown login emails, stores/verifies versioned `v1:<iterations>:<salt>:<hash>` PBKDF2 metadata, and rejects unconfigured `EMAIL_OTP` cleanly while `gas-deploy/README.md` documents `'DISABLED'` default
  - `router.ts` calls `console.error` with redacted payloads/tokens when an unexpected error is thrown while returning sanitized `INTERNAL_ERROR`
  - Run `npm test -- gas-backend/` and confirm failures
- [x] 3.2 [Green/Refactor] Implement physical `rowNumber` tracking in `gas-backend/src/sheetRepo.ts`, atomic pre-validation & `trades.update` FIFO/proceeds guards + `+ FLOAT_EPS` parity in `gas-backend/src/ledgerService.ts`, fail-closed `deserializeUserRow` in `gas-backend/src/schema.ts`, dummy PBKDF2 + versioned hash metadata + dead cache removal in `gas-backend/src/{authService,crypto}.ts`, redacted error logging in `gas-backend/src/router.ts`, and `'DISABLED'` reset docs update; verify `npm test -- gas-backend/ && npm run lint && npx tsc --noEmit -p gas-backend/tsconfig.json` pass

## 4. Wave 1 — Domain Determinism, UI Bugs & Dead `*Async` Thunk Removal

- [x] 4.1 [Red] Add failing tests in `src/engine/fifoEngine.spec.ts`, `src/engine/dividendEngine.spec.ts`, `src/validation/schemas.spec.ts`, `src/components/TradesTab.spec.tsx`, `src/components/TradeTable.spec.tsx`, and `src/store/*.spec.ts` covering:
  - Same-day same-type `BUY` trades with different costs passed in reversed array orders consume deterministically by `(date, type, id)`
  - Reverse-ordered `record.remittances` produce deterministic capped WHT credit ordered by `(remitDate, id)` matching backend `schema.ts`
  - Client schemas and backend agree on `year >= VALIDATION.EARLIEST_YEAR` (`2000`) and `whtAmountUSD ≈ gross * whtRate / 100` / `netAmountUSD ≈ gross - wht` within tolerance (with edge cases: `1999-12-31` rejected, exact rounded WHT accepted, `$1` mismatched WHT rejected)
  - `TradesTab` renders formatted USD values in provider breakdown (never literal `{formatUsd(...)}`)
  - `TradeTable` never invokes `computeAllRealizedGains` during render (spy verifies 0 render-time engine calls across multi-row BUY/SELL tables)
  - Store suites no longer depend on the 20 unused `*Async` thunks, dead `saving`/`displayTaxYear` selectors, or misleading `dividendSlice.ts` comments while `runBulkSyncAction` remains fully tested and passing
  - Run `npm test` and confirm failures
- [x] 4.2 [Green/Refactor] Implement `(date, type, id)` tie-breaking in `src/engine/fifoEngine.ts`, `(remitDate, id)` sorting in `src/engine/dividendEngine.ts`, year/WHT parity in `src/validation/schemas.ts` + `gas-backend/src/ledgerService.ts`, missing `$` fix in `src/components/TradesTab.tsx:195`, memoized realized-gain consumption in `src/components/TradeTable.tsx` / `Dashboard.tsx`, and remove the 20 dead `*Async` thunks + dead `saving`/`displayTaxYear` plumbing while keeping `runBulkSyncAction`; verify `npm test && npm run lint && npm run build` pass

## 5. Wave 2 — npm Workspaces, TypeScript 6.0 Project References & `dependency-cruiser`

- [x] 5.1 [Red] Add failing architecture boundary config (`.dependency-cruiser.cjs`) and `tsconfig.test.json` verification checks asserting: unidirectional workspace dependencies (`apps/web -> @tax/contracts, @tax/domain`; `apps/gas-backend -> @tax/contracts, @tax/domain`; `@tax/contracts -> @tax/domain`; `@tax/domain -> zero deps`), explicit `"strict": true` in every `tsconfig`, zero `../../src/` imports from backend, and strict typecheck coverage across all `*.spec.ts(x)`, `e2e/*.ts`, and root config `.ts` files; run `npm run check:arch` and `npm run typecheck` and confirm failures on pre-workspace layout
- [x] 5.2 [Green/Refactor] Configure root `package.json#workspaces` (`packages/*`, `apps/*`), scaffold `packages/domain`, `packages/contracts`, `apps/gas-backend`, and `apps/web` with `package.json` and composite `tsconfig.json` files (all with explicit `"strict": true`), wire root `tsconfig.json` references + `tsconfig.test.json`, and verify `npm run typecheck` compiles cleanly

## 6. Wave 2 — Extract Pure `@tax/domain` Package (`packages/domain`)

- [x] 6.1 [Red] Migrate and expand unit tests under `packages/domain/src/**/*.spec.ts` verifying: zero React/Redux/DOM/`i18next`/Zod/CSV imports, domain validation functions returning structured error codes (replacing hardcoded Thai strings in `dividendEngine.ts` and English prose in `fifoEngine.ts`), bounded-context type modules (`types/{trade,dividend,filing,taxJourney}.ts`), separated `DividendInput` vs `DividendView` types, and presentation/CSV/dropdown helpers (`formatGainIndicator`, `buildFilingCsv`, `showMonthlyChart`, `getAvailableSymbols`) moved out to web; run `npm test -- packages/domain` and `npm run check:arch` and confirm failures before extraction
- [x] 6.2 [Green/Refactor] Populate `packages/domain/src/{fifo,dividends,tax-journey,filing,types,constants}/` with clean `index.ts` exports, update `apps/web` and `apps/gas-backend` to import `@tax/domain`, relocate presentation/CSV/dropdown helpers to `apps/web`, and verify `npm test && npm run typecheck && npm run check:arch` pass

## 7. Wave 2 — Extract `@tax/contracts` Single Source of Truth (`packages/contracts`)

- [x] 7.1 [Red] Add failing contract tests in `packages/contracts/src/**/*.spec.ts` and `gasContract.spec.ts` covering:
  - Single canonical `ActionMap` registering all 27 RPC actions with request DTOs, typed response DTOs, and zero-dependency wire validators (`packages/contracts/package.json` asserts zero `dependencies`)
  - Compile-time exhaustiveness test verifying `apps/gas-backend` `router.ts` covers every key of `ActionMap`
  - Compile-time type tests verifying all 20 `ApiClient` mutation methods return typed `ApiResponse<T>` payloads (never `ApiResponse<unknown>`)
  - Wire validator parity edge cases (`year < 2000` rejected, `fx <= 0` rejected, `whtRate >= 100` rejected, `whtAmountUSD`/`netAmountUSD` mismatch rejected, invalid non-http(s) URL rejected, `+ FLOAT_EPS` boundary accepted)
  - Run `npm test -- packages/contracts gasContract.spec.ts` and confirm failures
- [x] 7.2 [Green/Refactor] Implement `packages/contracts/src/{actions,dto,validators,index}.ts`, rewire `apps/web` `ApiClient` and `apps/gas-backend` `router.ts` + services to consume `@tax/contracts`, delete duplicated action lists/DTOs/validators from `apiTypes.ts`, `gas-backend/src/types.ts`, and `ledgerService.ts`, and verify `npm test && npm run typecheck && npm run check:arch && GAS_SHEET_ID=test-sheet npm run build:gas` pass (confirming compact `dist/gas/server.js` bundle)

## 8. Wave 2 — Bounded-Context `apps/gas-backend` & Gitignored `dist/gas/` Build

- [x] 8.1 [Red] Migrate and split backend unit tests under `apps/gas-backend/src/` covering modular services (`tradesService`, `remittanceService`, `dividendService`, `filingLockService`, `bootstrapService`, `authService`), per-entity sheet mappers (`sheets/{users,sessions,trades,remittances,saleMeta,dividends,dividendRemits,yearLocks}Mapper.ts`), `test-helpers/` (`InMemorySheetStore`, `NodeCryptoProvider`) excluded from production bundle, and GAS bundle verification test checking `dist/gas/{server.js,index.html,appsscript.json}` exports top-level `doGet`, `api`, `setupSheets` with zero `InMemorySheetStore` code leaked; run `npm test -- apps/gas-backend` and confirm failures before refactor
- [x] 8.2 [Green/Refactor] Split `ledgerService.ts` (1,465 LOC) and `schema.ts` (737 LOC) into domain-scoped services and sheet mappers in `apps/gas-backend/src/`, move `appsscript.json` into `apps/gas-backend/gas/appsscript.json`, add `scripts/init-clasp.mjs`, remove obsolete root `gas-deploy/`, update `vite.gas.config.ts` to emit into gitignored `dist/gas/`, and verify `npm test && npm run typecheck && npm run check:arch && GAS_SHEET_ID=test-sheet npm run build:gas` pass with clean `git status`

## 9. Wave 2 — Local GAS RPC Dev Bridge (`npm run dev:gas-local`)

- [x] 9.1 [Red] Add failing integration test in `apps/web/dev/gasLocalMiddleware.spec.ts` exercising the Vite dev middleware backed by `createApiRouter()` + `InMemorySheetStore` across happy path (`auth.signup` -> `auth.login` -> `trades.create` -> `bootstrap.loadAll`), validation failure (`VALIDATION_ERROR`), unauthorized token (`UNAUTHORIZED`), and multi-user isolation without `clasp push`; run `npm test -- gasLocalMiddleware.spec.ts` and confirm failure
- [x] 9.2 [Green/Refactor] Implement `apps/web/dev/gasLocalMiddleware.ts`, wire `npm run dev:gas-local` in root/`apps/web` `package.json`, document local GAS testing workflow in `README.md`, and verify `npm test -- gasLocalMiddleware.spec.ts && npm run lint && npm run typecheck` pass

## 10. Wave 3 — Shared Web Core, Listener Persistence & Shared Events (`apps/web/src/shared` + `app`)

- [ ] 10.1 [Red] Add failing unit tests in `apps/web/src/shared/**/*.spec.ts(x)` and `features/remittances/` covering:
  - Unified `shared/lib/storage.ts` handling all domain & preference keys (including `tax_tracker_density` and `tax_tracker_theme`) with quota/corrupt-storage safety
  - Unified `shared/lib/format.ts` (`formatUsd`, `formatThb`, `formatFxRate`, `formatPriceUsd`) and `shared/lib/date.ts` (`getLocalTodayIsoDate`, `isValidCalendarDate`)
  - `shared/store/events.ts` (`authUnauthorized`, `appReset`) replacing duplicated `createAction('auth/unauthorized')` strings and direct `authSlice` -> domain-slice imports
  - Redux `createListenerMiddleware` persisting local-mode writes while slice reducers spy-assert zero `localStorage.setItem` calls inside reducers
  - `shared/i18n/` `CustomTypeOptions` typing, added `filing` & `sync` namespaces, 100% `en`/`th` key-set equality, and Thai-character leak scanning across ALL `en/*.json` files
  - `DocRefDialog` migrated to `react-hook-form` + `zodResolver` (rejecting non-http(s)/whitespace URLs with localized validation messages)
  - Run `npm test -- apps/web/src/shared` and confirm failures
- [ ] 10.2 [Green/Refactor] Implement `apps/web/src/shared/{lib,store,i18n,styles,ui}` + `apps/web/src/app/store.ts`, configure `@/*` path alias in `tsconfig`, `vite.config.ts`, and Jest, migrate `DocRefDialog` to RHF + `zodResolver`, remove `localStorage` calls from all reducers and duplicated `createAction('auth/unauthorized')`, and verify `npm test && npm run check:arch && npm run typecheck` pass

## 11. Wave 3 — Registry-Based `syncEngine` & Slice-Scoped Re-Hydration

- [x] 11.1 [Red] Add failing tests in `apps/web/src/features/sync/syncEngine.spec.ts` covering: plugin `SyncOpHandler` registration per feature (`applyToSnapshot`, `executeRpc`, `verifyInBootstrap`, `dependsOn`, `rollbackKind`), verifying that confirming a `dividend` or `docRef` mutation re-hydrates ONLY the owning slice(s) (spying that `trade` FIFO recomputation is NOT triggered), preserving `runBulkSyncAction` drain-then-blocking execution, and retaining full retry/rollback/reconciliation/`CONFLICT` behavior; run `npm test -- syncEngine.spec.ts` and confirm failures
- [x] 11.2 [Green/Refactor] Refactor monolithic `syncQueue.ts` (1,231 LOC) into `features/sync/syncEngine.ts` + feature-owned `syncHandlers.ts` (`trades`, `dividends`, `remittances`, `filing`) with zero central `switch (op.kind)` tables or raw action strings; verify `npm test && npm run lint && npm run check:arch` pass

## 12. Wave 3 — Decompose `Dashboard.tsx` into `AppShell` + Feature-Sliced Vertical Modules

- [x] 12.1 [Red] Decompose monolithic `Dashboard.spec.tsx` (1,285 LOC) into isolated feature integration specs (`AppShell.spec.tsx`, `features/trades/TradesPage.spec.tsx`, `features/dividends/DividendsPage.spec.tsx`, `features/remittances/RemittancesPage.spec.tsx`, `features/filing/FilingTrigger.spec.tsx`) using fresh `configureStore` instances per test (zero singleton store leakage), merge `gainNotes.spec.ts` & `repairRemittanceData.spec.ts` into owning feature specs, and add unit specs for all previously untested modules (`ErrorBoundary`, `TabNav`, `App`, `useDensity`, `ThemeContext`, `tokenStorage`, `syncSlice`); run `npm test` and confirm failures before migration
- [x] 12.2 [Green/Refactor] Migrate UI/store/schema/locale files into `apps/web/src/features/{auth,sync,trades,dividends,remittances,filing}/` with public `index.ts` barrels, replace `Dashboard.tsx` (895 LOC) with thin `AppShell` (~120 LOC) + self-contained feature pages, unify formatting helpers across all 8 components using `shared/lib/format.ts`, and verify `npm test && npm run lint && npm run typecheck && npm run check:arch` pass

## 13. Wave 3 — Break Up `src/index.css` Monolith & Extract Shared Responsive `DataTable` Kit

- [x] 13.1 [Red] Add component unit tests and Playwright computed-style/layout assertions covering: `@layer` token cascade (`tokens.css`, `base.css`, `density.css`, `--chart-*` light/dark tokens, `prefers-reduced-motion`), `BaseDialog` rendering cleanly with zero `.trade-*` classes, shared `shared/ui/DataTable` rendering desktop table (`>= 640px`) and paired expandable mobile cards (`<= 639px`) across `Trades`, `Dividends`, and `Remittances` with search/filter/sort/empty-state parity, and absence of `App.css` and dead CSS selectors (`.year-filter`, `.density-toggle`, `.header-account`); run tests and confirm failures
- [x] 13.2 [Green/Refactor] Break up `src/index.css` (4,276 LOC) into `shared/styles/` + colocated `*.module.css`, delete `App.css` and dead selectors, extract shared `shared/ui/DataTable/` eliminating ~1,964 LOC of duplicated table/card scaffolding, strip `.trade-*` classes from `BaseDialog` and all non-Trade components, retire brittle raw CSS regex assertions in `styles.spec.ts`, and verify `npm test && npm run build && npm run test:e2e` pass across all 3 viewports

## 14. Wave 3 — Jest `projects`, Strict Test Typechecking, Coverage Thresholds & Mocked-GAS E2E Suite

- [x] 14.1 [Red] Configure Jest `projects` (`web` in `jsdom`; `domain`, `contracts`, `gas-backend` in `node`), remove `strict: false` and `noImplicitAny: false` from `ts-jest`, expand `collectCoverageFrom` to all production source files and enforce `coverageThreshold` (`>= 95%` `@tax/domain` & `apps/gas-backend`, `>= 80%` global), create centralized `apps/web/src/test-utils/` (deterministic counter-ID builders replacing 15+ duplicated `makeTrade`/`makeDividend` factories & `Math.random()` IDs), replace raw CSS `.locator()` E2E selectors with `data-testid` and accessible ARIA roles, and add mocked-GAS Playwright E2E specs (`e2e/gas-auth-sync.spec.ts`) covering Auth login/signup/session-expiry, Optimistic Sync rollback (`SyncErrorDialog` + Retry), Filing Year Lock + drift detection, and Bulk Import; run `npm run typecheck && npm run test:coverage && npm run test:e2e` and confirm failures
- [x] 14.2 [Green/Refactor] Resolve any strict test type errors surfaced by `tsconfig.test.json`, replace remaining duplicated test factories and `data_test/` imports with `test-utils/`, close any coverage shortfalls, wire `data-testid` attributes in UI components, make all desktop/tablet/mobile and mocked-GAS E2E specs pass, and verify `npm run typecheck && npm run test:coverage && npm run test:e2e` pass cleanly

## 15. Wave 3 — OpenSpec Governance Sync & Full End-to-End Verification Gate

- [x] 15.1 [Red] Add OpenSpec governance check in `scripts/__tests__/openspecGovernance.spec.ts` verifying: `openspec/config.yaml` documents the real 4-package workspace + GAS architecture and `verify` gates (zero references to `graphify-out/`, `CLAUDE.md`, `docs/`, "no backend", or stale red-build caveats); `openspec/README.md` indexes every capability in `openspec/specs/` mapped to owning squads matching `.github/CODEOWNERS`; and `openspec/specs/sell-symbol-dropdown/spec.md` & `openspec/specs/engineering-standards/spec.md` contain zero broken `README.md`/`docs/`/`.specify/` references; run `npm test -- openspecGovernance.spec.ts` and confirm failures
- [x] 15.2 [Green] Update `openspec/config.yaml`, author `openspec/README.md`, fix stale purpose reference in `openspec/specs/sell-symbol-dropdown/spec.md`, and verify `npm test -- openspecGovernance.spec.ts` passes
- [x] 15.3 [Verify] Run the complete quality gate suite (`npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run check:arch`, `npm run test:coverage`, `npm run build`, `GAS_SHEET_ID=test-sheet npm run build:gas`, and `npm run test:e2e`) and confirm zero errors, zero `act`/i18n warnings, enforced coverage thresholds met, and clean `git status`

## Workflow follow-up

- Review `proposal.md`, the 13 capability specs under `specs/`, `design.md`, and `tasks.md` in `openspec/changes/enterprise-scale-architecture-and-standards/`.
- Run `openspec-apply-change` to execute Tasks 1.1–15.3 sequentially across Wave 1 -> Wave 2 -> Wave 3 using strict Red -> Green -> Refactor TDD.
- During archive/sync (`openspec-archive-change`), update legacy path/selector prose in `openspec/specs/visual-comfort/spec.md` (`src/index.css`, `.trade-cards` on non-Trade tabs) if needed so archived main specs remain 100% consistent.
- Run `openspec-archive-change` once all tasks and quality gates pass.
