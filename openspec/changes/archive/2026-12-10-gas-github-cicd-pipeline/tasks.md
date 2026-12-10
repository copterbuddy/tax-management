# Tasks

## 1. Build-Time `GAS_SHEET_ID` Injection (No Fallback)

- [x] 1.1 Update `vite.gas.config.ts` to read `process.env.GAS_SHEET_ID`, fail fast when `process.env.CI === 'true'` and `GAS_SHEET_ID` is empty, and inject `__GAS_SHEET_ID__` via Vite `define`, verifying `GAS_SHEET_ID=test-id npm run build:gas` embeds `"test-id"` into `gas-deploy/server.js` and `CI=true npm run build:gas` (without `GAS_SHEET_ID`) exits non-zero
- [x] 1.2 Declare `__GAS_SHEET_ID__` in `gas-backend/src/gasGlobals.d.ts` and update `GasSheetStore` in `gas-backend/src/sheetRepo.ts` to read the Spreadsheet ID strictly from `explicitSpreadsheetId ?? __GAS_SHEET_ID__` with no fallback to `ScriptProperties`, updating `gas-backend/src/sheetRepo.spec.ts` to verify that missing `__GAS_SHEET_ID__` throws `ApiError('INTERNAL_ERROR')` even when `SHEET_ID` is present in `ConfigProvider`

## 2. GitHub Actions CI/CD Workflow

- [x] 2.1 Create `.github/workflows/deploy-gas.yml` with `verify` (`npm ci`, `npm test`, `npm run lint`, `npm run build`), `deploy-dev` (`dev` branch -> preflight check for `DEV_SHEET_ID`, `GAS_SCRIPT_ID`, `CLASPRC_JSON` -> `npm run build:gas` -> `clasp push --force`), and `deploy-prd` (`main` branch -> preflight check for `PRD_SHEET_ID`, `GAS_SCRIPT_ID`, `GAS_DEPLOYMENT_ID`, `CLASPRC_JSON` -> `npm run build:gas` -> `clasp push --force` -> `clasp deploy -i "$GAS_DEPLOYMENT_ID"`), and verify YAML syntax and branch/env conditions

## 3. Documentation, Branch Setup & Verification

- [x] 3.1 Update `gas-deploy/README.md` with GitHub Actions setup instructions separating Repository Secrets (`CLASPRC_JSON`) and Repository Variables (`DEV_SHEET_ID`, `PRD_SHEET_ID`, `GAS_SCRIPT_ID`, `GAS_DEPLOYMENT_ID`) and remove the obsolete `ScriptProperties.SHEET_ID` step
- [x] 3.2 Run `npm test`, `npm run lint`, `npm run build`, and `GAS_SHEET_ID=1jMMOBgnoPOLXYKTAay-Phnshp7l-y1u-SL1L3ig4RUw npm run build:gas` to verify all tests, types, and bundles pass cleanly

## Workflow follow-up

- Create/push the `dev` branch from `main` once ready so pushes to `dev` trigger `deploy-dev`.
- Run `openspec-apply-change` when ready to implement these tasks.
