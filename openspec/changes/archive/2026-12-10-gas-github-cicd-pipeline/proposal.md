# Proposal

## Why

Deploying the GAS bundle currently requires manual local commands (`npm run build:gas`, `clasp push`, `clasp deploy`), and `GasSheetStore` reads a single shared `SHEET_ID` from Apps Script `ScriptProperties` — which cannot isolate dev (`/dev`) and production (`/exec`) spreadsheets when both branches deploy to the same Google Apps Script project. Automating verification and branch-aware deployment in GitHub Actions with strict build-time `SHEET_ID` injection guarantees every push is tested, linted, and bound to the right spreadsheet with zero fallback.

## What Changes

- Add `.github/workflows/deploy-gas.yml` to run quality gates (`npm ci`, `npm test`, `npm run lint`, `npm run build`) on pushes to `dev` and `main`, then:
  - On `dev`: inject `DEV_SHEET_ID`, run `npm run build:gas`, and run `clasp push --force` to update the GAS `/dev` HEAD endpoint.
  - On `main`: inject `PRD_SHEET_ID`, run `npm run build:gas`, run `clasp push --force`, and run `clasp deploy -i <GAS_DEPLOYMENT_ID>` to publish a new version to the GAS `/exec` production endpoint.
- Enforce fail-fast validation in both the GitHub workflow and `vite.gas.config.ts`: if `GAS_SHEET_ID` (from `DEV_SHEET_ID` or `PRD_SHEET_ID`), `CLASPRC_JSON`, `GAS_SCRIPT_ID`, or `GAS_DEPLOYMENT_ID` (for `main`) is missing or empty, the pipeline fails immediately before pushing anything to GAS.
- Update `vite.gas.config.ts` to inject `process.env.GAS_SHEET_ID` via Vite `define` (`__GAS_SHEET_ID__`), and update `GasSheetStore` in `gas-backend/src/sheetRepo.ts` to use the build-time injected `__GAS_SHEET_ID__` (or `explicitSpreadsheetId` in unit tests) with **no fallback** to `ScriptProperties`.
- Update `gas-deploy/README.md` with GitHub Secrets/Variables setup instructions, and ensure the `dev` branch exists in Git.

## Capabilities

### New Capabilities

- `gas-cicd-pipeline`: Automated GitHub Actions CI/CD workflow for branch-based GAS deployment (`dev` -> `clasp push` to `/dev`; `main` -> `clasp push` + `clasp deploy` to `/exec`) with fail-fast environment/secret validation and quality-gate enforcement.

### Modified Capabilities

- `gas-sheets-ledger-api`: Change spreadsheet ID resolution from `ScriptProperties.getProperty('SHEET_ID')` to build-time injected `GAS_SHEET_ID` with no fallback to Script Properties.

## Impact

- **CI/CD**: New `.github/workflows/deploy-gas.yml`.
- **Build & Backend**: `vite.gas.config.ts`, `gas-backend/src/gasGlobals.d.ts`, `gas-backend/src/sheetRepo.ts`, `gas-backend/src/sheetRepo.spec.ts`.
- **Docs & Git**: `gas-deploy/README.md`, and creating/pushing the `dev` branch from `main` if not already present.
