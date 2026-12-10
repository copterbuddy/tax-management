# Proposal

## Why

When `dev` and `main` deployed to a single shared Google Apps Script project (`GAS_SCRIPT_ID`), `deploy-prd` had to run `clasp push --force` before creating a versioned deployment for `/exec`, overwriting `@HEAD` (`/dev`) with the `PRD` build (`VITE_APP_ENV: PRD` and `PRD_SHEET_ID`). Isolating `dev` and `main` into two dedicated Apps Script projects (`tax-management-dev` and `tax-management-prd`), each with its own Script ID, Spreadsheet ID, and `/exec` Web App deployment ID, prevents cross-environment overwrites, isolates GAS runtime state (`ScriptProperties`, `CacheService`, `LockService`), and formalizes the multi-environment CI/CD design applied in commit `9d05183`.

## What Changes

- **BREAKING**: Split single-project GitHub Repository Variables (`GAS_SCRIPT_ID`, `GAS_DEPLOYMENT_ID`) into explicit per-environment variables (`DEV_SCRIPT_ID`, `DEV_DEPLOYMENT_ID`, `PRD_SCRIPT_ID`, `PRD_DEPLOYMENT_ID`), paired with `DEV_SHEET_ID`, `PRD_SHEET_ID`, and shared secret `CLASPRC_JSON`.
- Update `.github/workflows/deploy-gas.yml` so:
  - `deploy-dev` (`refs/heads/dev`) validates `DEV_SHEET_ID`, `DEV_SCRIPT_ID`, `DEV_DEPLOYMENT_ID`, and `CLASPRC_JSON`, builds with `VITE_APP_ENV: DEV` and `DEV_SHEET_ID`, runs `clasp push --force` against `DEV_SCRIPT_ID`, and runs `clasp deploy -i "$GAS_DEPLOYMENT_ID" -d "DEV deploy ($GITHUB_SHA)"` to update DEV `/exec`.
  - `deploy-prd` (`refs/heads/main`) validates `PRD_SHEET_ID`, `PRD_SCRIPT_ID`, `PRD_DEPLOYMENT_ID`, and `CLASPRC_JSON`, builds with `VITE_APP_ENV: PRD` and `PRD_SHEET_ID`, runs `clasp push --force` against `PRD_SCRIPT_ID`, and runs `clasp deploy -i "$GAS_DEPLOYMENT_ID" -d "PRD deploy ($GITHUB_SHA)"` to update PRD `/exec`.
- Update `gas-deploy/README.md` with the two-project (`tax-management-dev` and `tax-management-prd`) architecture, GitHub variable matrix, and one-time `setupSheets()` OAuth authorization requirement for newly created Apps Script projects.
- Remove legacy single-project GitHub Repository Variables (`GAS_SCRIPT_ID`, `GAS_DEPLOYMENT_ID`) once both environments verify green.

## Capabilities

### New Capabilities

_(none)_

### Modified Capabilities

- `gas-cicd-pipeline`: Require separate DEV (`tax-management-dev`) and PRD (`tax-management-prd`) Apps Script projects, fail-fast preflight checks on per-environment `*_SHEET_ID`, `*_SCRIPT_ID`, and `*_DEPLOYMENT_ID` variables, and `/exec` deployment updates on both `dev` and `main`.

## Impact

- **CI/CD**: `.github/workflows/deploy-gas.yml` and GitHub Repository Variables (`DEV_SHEET_ID`, `DEV_SCRIPT_ID`, `DEV_DEPLOYMENT_ID`, `PRD_SHEET_ID`, `PRD_SCRIPT_ID`, `PRD_DEPLOYMENT_ID`; removal of legacy `GAS_SCRIPT_ID`, `GAS_DEPLOYMENT_ID`).
- **Docs & Specs**: `gas-deploy/README.md`, `openspec/specs/gas-cicd-pipeline/spec.md`.
- **GAS Operations**: One-time manual `setupSheets()` execution in `tax-management-prd` Apps Script Editor to authorize OAuth access to `PRD_SHEET_ID` (and optional `PASSWORD_RESET_MODE` Script Property).
