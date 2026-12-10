# Tasks: Top-Right Environment & Deployed Timestamp Badge

- [x] 1. Add build-time global declarations (`src/buildInfo.ts`) and update `vite.config.ts` to define `__APP_ENV__` and `__DEPLOYED_AT__`.
- [x] 2. Update `.github/workflows/deploy-gas.yml` to pass `VITE_APP_ENV` (`DEV` / `PRD`) and `VITE_DEPLOYED_AT` in `deploy-dev` and `deploy-prd`.
- [x] 3. Create `src/buildInfo.ts` (with `normalizeBuildEnv`, `formatBangkokDateTime24h`, and `getBuildInfo`) and `src/buildInfo.spec.ts`.
- [x] 4. Add `deployBadgeTitle` / `deployBadgeNoTime` i18n keys to `en/common.json` and `th/common.json`, create `src/components/DeployBadge.tsx`, and add `.deploy-badge*` styles in `src/index.css`.
- [x] 5. Render `<DeployBadge />` in the top-right toolbar of `Dashboard.tsx` (`.header-right`) and `AuthScreen.tsx` (`.auth-toolbar`), and add tests in `Dashboard.spec.tsx`, `AuthScreen.spec.tsx`, and `DeployBadge.spec.tsx`.
- [x] 6. Run `npm test`, `npm run lint`, `npm run build`, and `GAS_SHEET_ID=test-id npm run build:gas` to verify everything passes.
