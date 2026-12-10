# Proposal: Top-Right Environment & Deployed Timestamp Badge

## Why

With automated deployments to both GAS `/dev` (from `dev` branch) and GAS `/exec` production (from `main` branch), users and maintainers opening the web app cannot tell at a glance which environment (`DEV`, `PRD`, or `LOCAL`) they are looking at or when that bundle was deployed.

## What Changes

1. **Build-time metadata injection (`vite.config.ts`, `.github/workflows/deploy-gas.yml`)**:
   - Inject `__APP_ENV__` (`DEV`, `PRD`, or `LOCAL` when omitted) and `__DEPLOYED_AT__` (ISO-8601 build timestamp) at build time into the single-file React bundle.
   - Update `.github/workflows/deploy-gas.yml` so `deploy-dev` sets `VITE_APP_ENV: DEV` and `deploy-prd` sets `VITE_APP_ENV: PRD` alongside `VITE_DEPLOYED_AT` when running `npm run build:gas`.
2. **24-hour `dd/MM/yyyy` formatting & `DeployBadge` component (`src/buildInfo.ts`, `src/components/DeployBadge.tsx`)**:
   - Format the deployment timestamp in `Asia/Bangkok` (UTC+7) using 24-hour time and `dd/MM/yyyy` date order (`dd/MM/yyyy HH:mm`).
   - Render a calm, compact pill badge in the top-right corner of both `AuthScreen` (`.auth-toolbar`) and `Dashboard` (`.header-right`), styling `DEV` with a clear amber/warning accent and `PRD` / `LOCAL` with neutral surface styling.
3. **i18n & Tests**:
   - Add Thai and English accessibility/tooltip copy in `common.json` and unit tests covering formatting, environment variants, and presence on both `AuthScreen` and `Dashboard`.

## Non-Goals

- No new GitHub Secrets or Repository Variables required (`deploy-dev` and `deploy-prd` already distinguish environments by branch).
- No changes to GAS backend (`gas-backend/`), tax calculations, or Google Sheet schema.
