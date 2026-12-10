# Tasks

## 1. GitHub Repository Variables & GAS Projects

- [x] 1.1 Verify `tax-management-dev` (`1_rJ8NQFrGDWuqGfWYegD1rzZlod0J-HwRUgKfsAuT0gcw8FxEpg8bVNu`) and `tax-management-prd` (`1EWggjN1WGr6s0JEeelG8HDNFnFub62HM4lbOsMa9oY2qxGyx_Uq8JE4N`) Apps Script projects exist with initial Web App `/exec` deployments (`DEV_DEPLOYMENT_ID` and `PRD_DEPLOYMENT_ID`)
- [x] 1.2 Run `gh variable list` and `gh secret list` to confirm only `CLASPRC_JSON` (Secret) and the 6 scoped Repository Variables (`DEV_SHEET_ID`, `DEV_SCRIPT_ID`, `DEV_DEPLOYMENT_ID`, `PRD_SHEET_ID`, `PRD_SCRIPT_ID`, `PRD_DEPLOYMENT_ID`) are configured, with legacy `GAS_SCRIPT_ID` and `GAS_DEPLOYMENT_ID` removed

## 2. GitHub Actions Multi-Env Workflow

- [x] 2.1 Verify `.github/workflows/deploy-gas.yml` `deploy-dev` job checks `DEV_SHEET_ID`, `DEV_SCRIPT_ID`, `DEV_DEPLOYMENT_ID`, and `CLASPRC_JSON` in preflight validation, sets `VITE_APP_ENV: DEV`, runs `npm run build:gas`, and executes both `clasp push --force` and `clasp deploy -i "$GAS_DEPLOYMENT_ID" -d "DEV deploy ($GITHUB_SHA)"`
- [x] 2.2 Verify `.github/workflows/deploy-gas.yml` `deploy-prd` job checks `PRD_SHEET_ID`, `PRD_SCRIPT_ID`, `PRD_DEPLOYMENT_ID`, and `CLASPRC_JSON` in preflight validation, sets `VITE_APP_ENV: PRD`, runs `npm run build:gas`, and executes both `clasp push --force` and `clasp deploy -i "$GAS_DEPLOYMENT_ID" -d "PRD deploy ($GITHUB_SHA)"`

## 3. Documentation & OpenSpec Housekeeping

- [x] 3.1 Verify `gas-deploy/README.md` matches the two-project (`tax-management-dev` / `tax-management-prd`) setup, the 6 Repository Variables + `CLASPRC_JSON` table, and one-time `setupSheets()` OAuth setup steps
- [x] 3.2 Verify `openspec/specs/gas-cicd-pipeline/spec.md` reflects every requirement and scenario in `openspec/changes/gas-multi-env-cicd/specs/gas-cicd-pipeline/spec.md` (already aligned in commit `9d05183` and confirmed via `openspec validate --strict`)
- [x] 3.3 Check stale unarchived `openspec/changes/gas-github-cicd-pipeline/` leftover (whose delta was already archived under `openspec/changes/archive/2026-12-10-gas-github-cicd-pipeline/`) and remove it cleanly during apply/cleanup if redundant

## 4. End-to-End Verification

- [x] 4.1 Verify `.github/workflows/deploy-gas.yml` parses cleanly via `js-yaml` (`node -e "require('js-yaml').load(...)"`) and pass `npm test`, `npm run lint`, and `npm run build` with zero errors
- [x] 4.2 Inspect GitHub Actions run logs (`gh run view 48504339690 --log` for `dev` `@9` and `gh run view 48504546717 --log` for `main` `@2`, or latest commit runs) to confirm both `DEV` and `PRD` `/exec` deployments succeeded against their isolated `Sheet ID`, `Script ID`, and `Deployment ID`
- [x] 4.3 Confirm one-time manual `setupSheets()` execution has been authorized in `tax-management-prd` Editor (`1EWggjN1WGr6s0JEeelG8HDNFnFub62HM4lbOsMa9oY2qxGyx_Uq8JE4N`) so PRD `/exec` can access `PRD_SHEET_ID` (`12C3xA897SyapFoMVfnqT4nQi90WYBdz0Q9c7PUvtTgQ`) without permission errors

## Workflow follow-up

- Review generated artifacts in `openspec/changes/gas-multi-env-cicd/` and run `openspec-apply-change` to execute verification checks and tick off tasks.
- Archive `gas-multi-env-cicd` with `openspec-archive-change` once verification is confirmed.
