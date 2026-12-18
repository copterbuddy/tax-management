# Design: Unify Feature-Sliced Structure & Eliminate Dual-Root Bottlenecks

## Context

`tax-management` currently has a dual-root layout (`src/` with 128 files + `apps/web/src/` with 68 files), where `apps/web/tsconfig.json` excludes `src/app` and `src/features` because they reach back into root `src/`. Additionally, `packages/contracts/src/` and `apps/gas-backend/src/router.ts` concentrate all 27 RPC endpoints into single files, and `apps/web/src/shared/styles/components.css` holds shared feature styles.

This design completes the structural consolidation so every squad owns an isolated vertical slice, with zero behavioral changes.

## Target Directory Architecture

```text
packages/
  domain/src/                  # Pure tax/FIFO/dividend/filing engines & domain types (unchanged)
  contracts/src/
    common.ts                  # Error codes, envelopes, shared primitive validators
    auth.ts                    # Auth action keys, DTOs, validators
    bootstrap.ts               # bootstrap.loadAll contract
    trades.ts                  # Trades + saleMeta contracts & validators
    remittances.ts             # Capital-gain remittance contracts & validators
    dividends.ts               # Dividend + dividendRemits contracts & validators
    filing.ts                  # YearLock contracts & validators
    index.ts                   # Composes canonical ActionMap & re-exports all domain contracts

apps/
  gas-backend/src/
    routes/
      authRoutes.ts
      tradesRoutes.ts
      remittanceRoutes.ts
      dividendRoutes.ts
      filingRoutes.ts
    services/                  # Domain services (unchanged)
    mappers/                   # Sheet mappers (unchanged)
    router.ts                  # Composes domain route maps + exhaustive ActionMap check

  web/src/
    app/                       # main.tsx, App.tsx, AppShell.tsx, store.ts, buildInfo.ts
    shared/
      api/                     # apiClient.ts, apiTypes.ts, tokenStorage.ts
      config/                  # constants.ts
      context/                 # ThemeContext.tsx, themeContextObject.ts
      hooks/                   # useActiveTab.ts, useDensity.ts, useTheme.ts
      i18n/                    # index.ts, i18next.d.ts, locales/{en,th}/*
      lib/                     # date.ts, format.ts, storage.ts, symbols.ts, filingCsv.ts
      store/                   # hooks.ts, events.ts, persistenceMiddleware.ts, syncTypes.ts, syncRuntime.ts
      styles/                  # index.css, tokens.css, base.css, density.css (no components.css monolith)
      ui/                      # BaseDialog, ConfirmDialog, DataTable, KpiCard, Toast, Tooltip, ErrorBoundary, TabNav, DeployBadge, Icons (+ *.module.css)
    features/
      auth/                    # AuthGate, AuthScreen, ChangePasswordDialog, authSlice, authSchemas, *.module.css, index.ts
      sync/                    # syncEngine, syncSlice, SyncErrorDialog, SyncStatusBadge, MobileHeaderSheet?, *.module.css, index.ts
      trades/                  # TradesPage, TradesTab, TradeForm, TradeTable, TradeTypeToggle, tradeSlice, tradeSchemas, syncHandlers, *.module.css, index.ts
      remittances/             # RemittancesPage, RemitForm, RemittanceLog, ProceedsJourneyCard, MonthlyRemittanceChart, TaxSplitBar, RemitTracePane, MarkReinvestedDialog, DocRefDialog, remittanceSchemas, syncHandlers, *.module.css, index.ts
      dividends/               # DividendsPage, DividendTab, DividendForm, DividendRemitForm, dividendSlice, dividendSchemas, syncHandlers, *.module.css, index.ts
      filing/                  # FilingTrigger, FilingSummarySheet, filingSlice, syncHandlers, *.module.css, index.ts
    test-utils/                # Deterministic factories & isolated store helpers
```

## Key Design Decisions

1. **Single Web Root (`apps/web/src/`)**:
   - Update `index.html` script entry to `/apps/web/src/main.tsx`.
   - Point `@/*` alias in `vite.config.ts`, `tsconfig.app.json`, `tsconfig.test.json`, `apps/web/tsconfig.json`, and `jest.config.ts` solely to `apps/web/src/*`.
   - Remove `exclude` workarounds (`src/app`, `src/features`, `src/shared/store/syncTypes.ts`, `src/shared/store/syncRuntime.ts`) from `apps/web/tsconfig.json`.
   - Delete root `src/` once all files and specs are migrated.

2. **Incremental Slice-by-Slice Migration**:
   - Move `shared/` infrastructure (`api`, `hooks`, `context`, `ui`, `i18n`, `lib`) first so all features can import from `@/shared/*`.
   - Move each vertical feature (`auth`, `filing`, `dividends`, `remittances`, `trades`, `sync`) one at a time with its slice, schemas, components, CSS Module, and specs, running `npm test` after each move.
   - Move `app/` (`main.tsx`, `App.tsx`, `buildInfo.ts`) last and delete root `src/`.

3. **CSS Module Extraction**:
   - Split selectors in `apps/web/src/shared/styles/components.css` into co-located `*.module.css` files alongside each `shared/ui/` primitive and `features/*` component, keeping `data-testid` / ARIA attributes for E2E and unit tests so responsive parity is preserved.
   - Keep `apps/web/src/shared/styles/{index,tokens,base,density}.css` as the only global stylesheets.

4. **Domain-Split Contracts & Modular Backend Router**:
   - Split `packages/contracts/src/{actions,dto,validators}.ts` into domain modules (`common.ts`, `auth.ts`, `bootstrap.ts`, `trades.ts`, `remittances.ts`, `dividends.ts`, `filing.ts`) and compose `ActionMap` in `packages/contracts/src/index.ts`.
   - Split `apps/gas-backend/src/router.ts` handlers into `apps/gas-backend/src/routes/{auth,trades,remittance,dividend,filing}Routes.ts` and compose them in `router.ts` with a compile-time `satisfies Record<ActionName, ...>` exhaustiveness check.

5. **Strict Architecture & Ownership Enforcement**:
   - Remove legacy `src/` allowances from `.dependency-cruiser.cjs`, `jest.config.ts`, `.oxlintrc.json`, and `scripts/__tests__/archBoundaries.spec.ts`.
   - Update `.github/CODEOWNERS` with explicit ownership entries per package (`packages/domain/`, `packages/contracts/`, `apps/gas-backend/`) and per web feature (`apps/web/src/features/*`, `apps/web/src/shared/`, `apps/web/src/app/`).

## Risks & Mitigations

- **Broken relative imports during mass file moves**: Mitigate by migrating bottom-up (`contracts/routes` → `shared/` → `features/*` → `app/`), using `@/*` path aliases, and running `npm run typecheck && npm test` after every group.
- **CSS specificity or Playwright E2E selector regressions when splitting `components.css`**: Mitigate by preserving `data-testid` / ARIA selectors and running `npm run test:e2e` across desktop, tablet, and mobile after CSS Module extraction.
- **GAS build regressions**: Mitigate by running `GAS_SHEET_ID=test-sheet npm run build:gas` and verifying `dist/gas/index.html` and `dist/gas/server.js` build cleanly from `/apps/web/src/main.tsx`.
