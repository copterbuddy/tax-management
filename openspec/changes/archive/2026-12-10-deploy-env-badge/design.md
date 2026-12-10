# Design: Top-Right Environment & Deployed Timestamp Badge

## Decisions

### 1. Build-Time Injection (`vite.config.ts` & `.github/workflows/deploy-gas.yml`)
- In `vite.config.ts`, read `process.env.VITE_APP_ENV` (normalized to `'DEV' | 'PRD' | 'LOCAL'`, defaulting to `'LOCAL'`) and `process.env.VITE_DEPLOYED_AT` (defaulting to `new Date().toISOString()`), and inject them via Vite's `define` as `__APP_ENV__` and `__DEPLOYED_AT__`.
- Declare `declare const __APP_ENV__: string | undefined;` and `declare const __DEPLOYED_AT__: string | undefined;` in `src/env.d.ts` so `tsc -b` passes cleanly without affecting `tsconfig.app.json`.
- In `.github/workflows/deploy-gas.yml`:
  - Under `deploy-dev` `Build GAS bundle`: set `VITE_APP_ENV: DEV` and `VITE_DEPLOYED_AT: $(date -u +%Y-%m-%dT%H:%M:%SZ)`.
  - Under `deploy-prd` `Build GAS bundle`: set `VITE_APP_ENV: PRD` and `VITE_DEPLOYED_AT: $(date -u +%Y-%m-%dT%H:%M:%SZ)`.

### 2. Pure Formatter & Safe Runtime Fallback (`src/buildInfo.ts`)
- Guard `typeof __APP_ENV__ !== 'undefined'` and `typeof __DEPLOYED_AT__ !== 'undefined'` so Jest (`ts-jest`, which does not run Vite's `define`) safely evaluates to `LOCAL` and an optional timestamp fallback without throwing `ReferenceError`.
- Format timestamps via `Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date)` so output is strictly `dd/MM/yyyy HH:mm` (24-hour clock `00`–`23`, Gregorian calendar).

### 3. Compact Top-Right Badge (`src/components/DeployBadge.tsx`, `AuthScreen.tsx`, `Dashboard.tsx`, `src/index.css`)
- Presentational component `<DeployBadge env={...} deployedAt={...} />` (defaults to `getBuildInfo()` so tests can also pass explicit `env`/`deployedAt` props cleanly).
- Visual treatment:
  - `.deploy-badge`: compact pill (`font-family: var(--font-mono)`, `font-variant-numeric: tabular-nums`, `font-size: var(--text-xs)`), with small status dot.
  - `.deploy-badge-dev`: subtle amber warning tint (`--color-warning-bg`, `--color-warning`, `--color-warning-border`) so DEV is immediately unmistakable.
  - `.deploy-badge-prd`: calm neutral pill (`--color-surface`, `--color-text-secondary`, `--color-border`) so PRD stays clean and unobtrusive.
  - `.deploy-badge-local`: calm subtle primary/neutral pill.
- Place `<DeployBadge />` at the right end of `.auth-toolbar` in `AuthScreen.tsx` and `.header-right` in `Dashboard.tsx` (top-right on both screens).
