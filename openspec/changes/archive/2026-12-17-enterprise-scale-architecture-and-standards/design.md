# Design

## Context

See [proposal.md](./proposal.md) for the full problem statement, capability scope, and Wave 1–3 roadmap.

The repository currently bundles a React 19.2 + Redux Toolkit 2.12 + TypeScript 6.0 web app (built into a single HTML file via `vite-plugin-singlefile`) alongside a Google Apps Script (GAS) backend (`gas-backend/src/`) compiled into an IIFE (`server.js`) that persists across 8 tabs in Google Sheets. Every squad currently collides on monolithic files (`Dashboard.tsx`, `src/index.css`, `syncQueue.ts`, `src/types/trade.ts`, `ledgerService.ts`, `schema.ts`), lacks pre-merge CI and formatting guardrails, and suffers from cross-layer contract duplication (`src/` vs `gas-backend/src/`), stale docs (`openspec/config.yaml`), and tracked compiled artifacts (`gas-deploy/server.js`).

## Goals / Non-Goals

**Goals:**

- Preserve Google Apps Script deployment constraints (`vite-plugin-singlefile` single-file `index.html` + zero-external-dep IIFE `server.js` + 8-tab Google Sheets) while unlocking clean 10-squad (~100-engineer) parallel ownership.
- Establish strict unidirectional package and feature boundaries enforced automatically at build, lint, typecheck, architecture-check, and CI time.
- Eliminate contract/validation duplication between browser and GAS without adding cold-start overhead to GAS V8.
- Fix verified sheet-indexing, atomicity, auth timing/fail-safety, domain-determinism, and UI render/template defects before scaling.
- Organize automated tests (Jest `projects`, strict `tsconfig.test.json`, coverage thresholds, Playwright computed-style & mocked-GAS E2E) and OpenSpec documentation so Day-1 engineers ramp up safely.

**Non-Goals:**

- Migrating away from Google Apps Script / Google Sheets to a separate cloud database or REST server (reserved as a clean future extension enabled by `@tax/contracts`).
- Changing `filing-year-lock` semantics from advisory drift snapshots to blocking edits (`filing-year-lock` requires post-lock remittance edits to remain allowed and detectable).
- Implementing `MailApp` `EMAIL_OTP` email delivery (kept fail-closed behind `'DISABLED'` until a dedicated mail-delivery change).
- Changing documented Thai Revenue Department tax boundaries (pre-2024 dividend exemption, foreign tax credit statutory cap, PIT progressive brackets, PND 90 PDF generation, non-USD currencies, or automated FX APIs).

## Decisions

### 1. Lean 4-Package Workspace (`npm workspaces`) + GAS Singlefile/IIFE Compatibility

Reorganize the repository into four npm workspace packages rather than a single flat `src/` tree or 10+ micro-packages:

```text
+-------------------------------------------------------------------+
|                   4-PACKAGE DEPENDENCY GRAPH                      |
+-------------------------------------------------------------------+
|                                                                   |
|   +------------------+           +-------------------------+      |
|   |    apps/web      |           |    apps/gas-backend     |      |
|   | (@tax/web, React |           | (@tax/gas-backend, V8   |      |
|   |  + Vite SPA)     |           |  Sheets + Auth + RPC)   |      |
|   +--------+---------+           +------------+------------+      |
|            |                                  |                   |
|            +----------------+-----------------+                   |
|                             |                                     |
|                             v                                     |
|                +-------------------------+                        |
|                |   packages/contracts    |                        |
|                | (@tax/contracts: 27     |                        |
|                |  ActionMap, DTOs, zero- |                        |
|                |  dep wire validators)   |                        |
|                +------------+------------+                        |
|                             |                                     |
|                             v                                     |
|                +-------------------------+                        |
|                |    packages/domain      |                        |
|                | (@tax/domain: pure TS   |                        |
|                |  FIFO, dividends, tax   |                        |
|                |  math, types, constants)|                        |
|                +-------------------------+                        |
|                                                                   |
+-------------------------------------------------------------------+
```

- **Why 4 packages over single-package `src/`**: Under TypeScript 6.0 project references (`composite` / `rootDir` defaulting to package root), `gas-backend/src/` importing `../../src/constants` and `../../src/engine/*` cannot be added cleanly to root `tsconfig.json#references`. Splitting `@tax/domain` and `@tax/contracts` gives clean project references, hard `package.json` dependency fences between browser and GAS V8 runtimes, and zero cross-root `../../` imports.
- **Why 4 packages over 10+ micro-packages**: Both GAS outputs (`dist/gas/index.html` and `dist/gas/server.js`) still compile into two monolithic runtime bundles via Vite. Four workspace packages give crisp runtime separation without workspace orchestration bloat, while vertical squad ownership lives inside `apps/web/src/features/*` and `apps/gas-backend/src/`.
- **Build output**: Delete root `gas-deploy/` as a tracked build directory; keep only `apps/gas-backend/gas/appsscript.json` (plus template/docs with zero live Sheet/Script IDs and `scripts/init-clasp.mjs`). `vite.gas.config.ts` compiles `apps/web` (`vite-plugin-singlefile`) and `apps/gas-backend` (IIFE) into gitignored `dist/gas/{index.html,server.js,appsscript.json}` while asserting top-level `doGet`, `api`, and `setupSheets`.

### 2. Zero-Dep Wire Validators in `@tax/contracts` vs. Form Zod Schemas in `apps/web`

- **Decision**: `@tax/contracts` defines the single canonical `ActionMap` for all 27 RPC actions (request DTO, typed response DTO, and pure TypeScript runtime wire validators with **zero external npm dependencies**). Form-level Zod schemas for `react-hook-form` + `zodResolver` (including `DocRefDialog`) remain in `apps/web/src/features/*` and call shared rule helpers from `@tax/contracts` and `@tax/domain`.
- **Rationale & alternative considered**: `apps/gas-backend` currently ships with 0 runtime npm dependencies (`server.js` ~81 KB unminified). Pulling Zod v4 directly into `@tax/contracts` would bundle Zod into `dist/gas/server.js`, increasing GAS V8 cold-start parse cost on every `google.script.run` invocation and requiring `jitless` GAS V8 verification. Pure zero-dep validators in `@tax/contracts` eliminate the triple duplication across `apiTypes.ts`, `gas-backend/src/types.ts`, and `ledgerService.ts` while keeping `server.js` lean and giving `ApiClient` typed `ApiResponse<T>` returns across all 20 mutations plus compile-time exhaustiveness in `router.ts`.
- **Domain boundary cleanup (`packages/domain`)**: Split `src/types/trade.ts` by bounded context (`types/{trade,dividend,filing,taxJourney}.ts`), split `DividendInput` vs `DividendView`, replace hardcoded Thai/English strings in `dividendEngine.ts` / `fifoEngine.ts` with structured error codes, move presentation/export/dropdown helpers (`formatGainIndicator`, `buildFilingCsv`, `showMonthlyChart`, `getAvailableSymbols`) out to `apps/web`, enforce deterministic `(date, type, id)` FIFO tie-breaking, sort `record.remittances` by `(remitDate, id)` before cumulative WHT capping, and align `year >= VALIDATION.EARLIEST_YEAR` (`2000`), `whtAmountUSD`/`netAmountUSD` consistency, and `+ FLOAT_EPS` across client and server.

### 3. Physical Sheet Row Numbers, Atomic Bulk Pre-Validation & Local GAS Dev Bridge

- **Physical `rowNumber` tracking (`sheetRepo.ts`)**: `SheetStore.readAllRows()` returns `Array<{ rowNumber: number; values: unknown[] }>` capturing the exact 1-based sheet row index before filtering out blank rows. `updateRowAt(tab, rowNumber, row)` and `deleteRowNumbers(tab, rowNumbers)` operate on physical row numbers directly instead of `filteredIndex + 2`, preventing interior blank rows from shifting mutations onto adjacent users' rows. `InMemorySheetStore` adds blank-row simulation helpers so unit tests verify interior blank rows directly.
- **Atomic bulk pre-validation (`importBulkDividends`)**: Build and validate all merged `dividends` rows and `dividend_remits` rows in memory (balance caps, unique `remit.id`, `whtAmountUSD`/`netAmountUSD` parity, `+ FLOAT_EPS`) **before** calling `replaceAllRows` on either tab, eliminating torn partial writes on validation errors.
- **Update guards & advisory locks**: `trades.update` runs full-set FIFO coverage and remaining-proceeds/reinvestment checks when quantities or prices shrink. `yearLocks` explicitly stay advisory drift snapshots per `filing-year-lock` (never blocking post-lock remittance edits).
- **Local GAS RPC dev bridge (`npm run dev:gas-local`)**: Add `apps/web/dev/gasLocalMiddleware.ts` running `createApiRouter()` backed by `InMemorySheetStore` (optional JSON snapshot persistence) inside Vite dev mode so engineers can exercise real auth, validation, FIFO guards, and error envelopes locally without `clasp push`.

### 4. Auth Hardening Without Stale Cache Bypass

- Remove the dead write-only `cache.put()` call and misleading `CacheService` comment in `authService.ts`, keeping lock-safe authoritative `sessions` + `users` verification under `ScriptLock` so `DISABLED` accounts revoke instantaneously without cache-race bypasses.
- Make `deserializeUserRow` fail closed (`statusRaw === 'ACTIVE' ? 'ACTIVE' : 'DISABLED'`).
- Execute a constant-time dummy PBKDF2 computation on unknown emails during `auth.login` to neutralize timing-based account enumeration.
- Store PBKDF2 algorithm/iteration metadata (`v1:10000:<salt>:<hash>`) so future iteration upgrades stay backward-compatible.
- Log unexpected exceptions caught in `router.ts` via `console.error` (with tokens/passwords/payload secrets redacted) while returning sanitized `INTERNAL_ERROR`.
- Align deployment docs with `PASSWORD_RESET_MODE='DISABLED'` default and wire `PASSWORD_RESET_MODE` cleanly into `.github/workflows/deploy-gas.yml` PRD preflight checks.

### 5. Feature-Sliced Web Architecture (`apps/web/src/`) & Registry Sync

Reorganize `apps/web/src/` into strict vertical feature modules with one `@/*` path alias (plus `@tax/*` workspace imports):

```text
apps/web/src/
+-- app/                  # AppShell (~120 LOC), providers, store.ts, persistence listener
+-- shared/
|   +-- ui/               # BaseDialog (no trade-* classes), ConfirmDialog, DataTable, KpiCard, Toast, Tooltip, icons
|   +-- styles/           # layers.css, tokens.css, base.css, density.css
|   +-- store/            # hooks.ts, events.ts (authUnauthorized, appReset)
|   +-- lib/              # format.ts, date.ts, storage.ts, id.ts, apiErrors.ts
|   +-- i18n/             # i18next setup, CustomTypeOptions, registerNamespace()
+-- features/             # 1 folder = 1 squad (public index.ts barrel only)
|   +-- auth/             # AuthGate, AuthScreen, ChangePasswordDialog, authSlice, locales/
|   +-- sync/             # SyncStatusBadge, SyncErrorDialog, syncSlice, syncEngine (registry), locales/
|   +-- trades/           # TradesPage, TradeTable, TradeForm, TradeTypeToggle, MarkReinvestedDialog, tradeSlice, syncHandlers, locales/
|   +-- dividends/        # DividendsPage, DividendTable, DividendForm, DividendRemitForm, dividendSlice, syncHandlers, locales/
|   +-- remittances/      # RemittancesPage, RemitForm, RemitTracePane, MonthlyRemittanceChart, ProceedsJourneyCard, TaxSplitBar, syncHandlers, locales/
|   +-- filing/           # FilingTrigger, FilingSummarySheet, filingSlice, syncHandlers, locales/
+-- test-utils/           # renderWithStore (fresh configureStore), deterministic entity builders, anonymized fixtures
```

- **Decompose `Dashboard.tsx` (895 LOC)**: Move feature modals, confirmation dialogs, and Redux selectors into `TradesPage`, `DividendsPage`, `RemittancesPage`, and `FilingTrigger`, leaving `AppShell` (~120 LOC) to compose header, `TabNav`, active page `<main>`, `SyncErrorDialog`, and `Toast`.
- **Plugin `SyncOpHandler` Registry & slice-scoped re-hydration**: Replace the 5 monolithic `switch (op.kind)` tables in `syncQueue.ts` (1,231 LOC) with a feature-registered `SyncOpHandler` interface (`applyToSnapshot`, `executeRpc`, `verifyInBootstrap`, `dependsOn`, `rollbackKind`). Only re-hydrate the domain slice(s) affected by a confirmed operation instead of unconditionally re-running all 3 slices on every `docRef` or single-domain write. Keep `runBulkSyncAction` for drain-then-blocking bulk sync per `optimistic-crud-sync`, delete all 20 unused `*Async` thunks + dead `saving`/error state + stale `displayTaxYear`, and share `authUnauthorized` / `appReset` via `shared/store/events.ts` (eliminating 5x duplicated `createAction('auth/unauthorized')` and `authSlice` importing all 4 domain slices).
- **Pure reducers + `createListenerMiddleware`**: Remove `localStorage.setItem` from all slice reducers and move local persistence into Redux `createListenerMiddleware` calling `shared/lib/storage.ts` (covering domain keys plus `tax_tracker_theme`, `tax_tracker_density`, `lang`).
- **Colocated typed i18n & form consistency**: Add `filing` and `sync` i18n namespaces, enable `i18next` `CustomTypeOptions` TS validation, extend `i18n.spec.ts` to assert full `en`/`th` key-set equality and scan all `en/*.json` namespaces for Thai leaks, unify currency/FX formatting in `shared/lib/format.ts` (removing 8 component-local formatters and fixing `TradesTab.tsx:195`), eliminate unmemoized `computeAllRealizedGains` calls in `TradeTable.tsx`, and migrate `DocRefDialog` to `react-hook-form` + `zodResolver`.

### 6. CSS Architecture (`@layer` + CSS Modules) & Shared Responsive `DataTable`

- Split `src/index.css` (4,276 LOC) into `shared/styles/{layers,tokens,base,density}.css` (retaining light/dark `--chart-*` tokens and `@media (prefers-reduced-motion: reduce)`) and colocated `*.module.css` per UI primitive and feature component.
- Strip `.trade-*` CSS classes from `BaseDialog` and all non-Trade components; delete `src/App.css`, dead selectors (`.year-filter`, `.density-toggle`, `.header-account`), and unused `src/assets/*`.
- Extract a shared responsive `DataTable` kit (`shared/ui/DataTable`) providing paired desktop table + mobile card rendering, search/filter/sort bars, and expandable detail rows across `Trades`, `Dividends`, and `Remittances` (eliminating ~1,964 LOC of duplicated scaffolding).
- Replace fragile raw CSS-file regex assertions (`src/styles.spec.ts` and inline CSS regexes in `Dashboard.spec.tsx` / `AuthGate.spec.tsx`) with Playwright computed-style and layout checks using semantic `data-testid` and accessible ARIA locators. Visual behaviors specified in `openspec/specs/visual-comfort/spec.md` remain intact; legacy file/class prose in `visual-comfort` (`src/index.css`, `.trade-cards` on non-Trade tabs) is superseded by `engineering-standards` and `e2e-responsive-smoke-tests` and can be aligned cleanly during archive/sync.

### 7. TypeScript 6.0, Jest Projects, Coverage & Automated Guardrails

- **TypeScript clarity + strict test checking**: Note that TypeScript 6.0.2 already defaults `strict: true`; add explicit `"strict": true` across all workspace tsconfigs for clarity and add `tsconfig.test.json` covering all `*.spec.ts(x)`, `e2e/*.ts`, and root config `.ts` files so `npm run typecheck` checks tests strictly (removing `strict: false, noImplicitAny: false` from `jest.config.ts`).
- **Jest `projects` & deterministic isolation**: Split `jest.config.ts` into `web` (`jsdom`) and `node` (`packages/domain`, `packages/contracts`, `apps/gas-backend`), remove unused `jest-fetch-mock` and `--experimental-vm-modules` / hardcoded `node_modules/jest/bin/jest.js`, enforce `coverageThreshold` (`>= 95%` `@tax/domain` & `apps/gas-backend`, `>= 80%` global), decompose `Dashboard.spec.tsx` (1,285 LOC) into isolated per-feature specs using fresh `configureStore` instances, merge `gainNotes.spec.ts` / `repairRemittanceData.spec.ts` into feature specs, add unit specs for all untested modules (`date.ts`, `format.ts`, `tokenStorage.ts`, `syncSlice.ts`, `useDensity.ts`, `ThemeContext.tsx`, `ErrorBoundary.tsx`, `TabNav.tsx`, `App.tsx`), and add mocked-GAS Playwright E2E journeys.
- **Automated team guardrails & CI**: Add `oxfmt` (or Prettier) + `.editorconfig`, expand `.oxlintrc.json` with `--deny-warnings` and `ignorePatterns`, configure `lefthook` (`lint-staged` + `commitlint`), configure `.dependency-cruiser.cjs` (`npm run check:arch`), split `.github/workflows/pr-verify.yml` (`pull_request` + `push`) and `.github/workflows/deploy-gas.yml`, pin `@google/clasp` in `devDependencies`, and add `.github/{CODEOWNERS,PULL_REQUEST_TEMPLATE.md,ISSUE_TEMPLATE/*,dependabot.yml}`.

### 8. OpenSpec & Onboarding Governance

- Create root `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `.env.example`, `.nvmrc`, and `.vscode/extensions.json`.
- Remove personal `data_test/` dumps and duplicate `.hermes/skills/` (keeping `.agents/skills/` canonical).
- Rewrite `openspec/config.yaml` to match the 4-package + GAS architecture and `verify` gates, create `openspec/README.md` mapping existing specs to owning squads aligned with `.github/CODEOWNERS`, fix broken `docs/` references in `sell-symbol-dropdown/spec.md`, and deduplicate `dividend-form-modal-display/spec.md`.

## Risks / Trade-offs

- **Large structural refactor across active work** -> Mitigated by strict sequential Wave 1 -> Wave 2 -> Wave 3 ordering, executing every group via TDD (`[Red]` -> `[Green]` -> `[Refactor]`) and running full verification gates after each group so `dev` stays deployable throughout.
- **CSS Modules migration breaking E2E/visual selectors** -> Mitigated by adding semantic `data-testid` attributes and ARIA roles alongside `*.module.css` migration and running multi-viewport Playwright layout + computed-style assertions across `1280x800`, `768x1024`, and `390x844`.
- **GAS V8 single-file / IIFE bundle regressions** -> Mitigated by keeping zero runtime npm dependencies in `@tax/contracts` and `apps/gas-backend`, verifying `dist/gas/` entrypoints (`doGet`, `api`, `setupSheets`) on every `build:gas`, and testing the real router end-to-end in Jest and via `npm run dev:gas-local`.
- **Coverage thresholds or strict test typing surfacing pre-existing test debt** -> Mitigated by removing `strict: false` and enforcing thresholds in Wave 3 Group 14 after decomposing `Dashboard.spec.tsx` and filling missing unit specs.

## Migration Plan

1. **Wave 1 (Safety Net, Hygiene & Critical Fixes — Groups 1–4)**: Add root docs/governance, formatter, strict lint, pre-commit hooks, PR CI workflow, and stop tracking `gas-deploy/server.js`; fix `sheetRepo.ts` physical row indexing, `importBulkDividends` atomic pre-validation, `trades.update` guards, auth timing/fail-safety/logging, domain determinism, `TradesTab`/`TradeTable` bugs, and dead `*Async` thunks.
2. **Wave 2 (Workspace & Contract Architecture — Groups 5–9)**: Establish 4-package npm workspaces, TS project references, and `dependency-cruiser`; extract `@tax/domain` and `@tax/contracts`; modularize `apps/gas-backend` and `dist/gas/` output; add `npm run dev:gas-local`.
3. **Wave 3 (Feature-Sliced Web, Testing & OpenSpec Sync — Groups 10–15)**: Extract `apps/web/src/shared` + `app` + listener persistence, convert `syncQueue.ts` to registry `syncEngine`, decompose `Dashboard.tsx` into vertical `features/*`, split `index.css` into `@layer` + CSS Modules + `DataTable`, upgrade Jest `projects` + `coverageThreshold` + mocked-GAS E2E, and sync `openspec/config.yaml` + `openspec/README.md` before final verification and `openspec-archive-change`.
4. **Rollback**: Each Wave and task group keeps all tests, types, lint, and `build:gas` green; individual groups can be reverted cleanly via git commit boundaries without partial-migration breakage.
