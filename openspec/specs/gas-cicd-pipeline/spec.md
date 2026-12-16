# gas-cicd-pipeline Specification

## Purpose

Defines automated GitHub Actions verification and branch-aware Google Apps Script deployment to separate DEV (`dev` branch → `DEV_SCRIPT_ID` `/dev` and `/exec`) and PRD (`main` branch → `PRD_SCRIPT_ID` `/exec`) projects with fail-fast environment validation.

## Requirements

### Requirement: Quality gates run before any GAS deployment

Every push to `dev` or `main` SHALL execute `npm ci`, `npm test`, `npm run lint`, TypeScript typechecking for both frontend and `gas-backend/` (`tsc --noEmit -p gas-backend/tsconfig.json`), `npm run build`, and `npm run test:e2e` (Playwright desktop, tablet, and mobile tests against the built web app) in a verification job, and deployment jobs SHALL NOT start unless all verification checks pass. Production (`main`) deployments SHALL also fail preflight if `PASSWORD_RESET_MODE` is configured to `DIRECT`.

#### Scenario: Failing test blocks deployment

- **WHEN** a commit is pushed to `dev` or `main` and `npm test`, `npm run lint`, or `tsc --noEmit -p gas-backend/tsconfig.json` exits non-zero
- **THEN** the verification job fails and neither `deploy-dev` nor `deploy-prd` runs

#### Scenario: Failing E2E smoke check blocks deployment

- **WHEN** `npm run build` or `npm run test:e2e` exits non-zero, or `deploy-prd` detects `PASSWORD_RESET_MODE=DIRECT`
- **THEN** the pipeline fails before pushing or updating the PRD deployment

### Requirement: Missing required GitHub configuration fails the pipeline before build or push

Before building the GAS bundle or invoking `clasp`, the pipeline SHALL verify that secret `CLASPRC_JSON` and the branch's target repository variables (`DEV_SHEET_ID`, `DEV_SCRIPT_ID`, `DEV_DEPLOYMENT_ID` on `dev`, and `PRD_SHEET_ID`, `PRD_SCRIPT_ID`, `PRD_DEPLOYMENT_ID` on `main`) are non-empty. In CI builds, the GAS bundler SHALL also fail if `GAS_SHEET_ID` is empty.

#### Scenario: Missing DEV variables fails dev deployment before clasp push

- **WHEN** a push to `dev` runs and any of `DEV_SHEET_ID`, `DEV_SCRIPT_ID`, or `DEV_DEPLOYMENT_ID` is unset or empty in GitHub Repository Variables
- **THEN** the `deploy-dev` job exits non-zero during preflight validation and never executes `clasp push`

#### Scenario: Missing PRD variables fails production deployment

- **WHEN** a push to `main` runs and any of `PRD_SHEET_ID`, `PRD_SCRIPT_ID`, or `PRD_DEPLOYMENT_ID` is unset or empty in GitHub Repository Variables
- **THEN** the `deploy-prd` job exits non-zero during preflight validation and never updates the `/exec` deployment

### Requirement: Push to dev deploys a new GAS DEV version with DEV_SHEET_ID

When `dev` passes verification and preflight validation, the pipeline SHALL build the GAS bundle with `GAS_SHEET_ID` set to `DEV_SHEET_ID` and `VITE_APP_ENV` set to `DEV`, run `clasp push --force` against `DEV_SCRIPT_ID`, and run `clasp deploy -i <DEV_DEPLOYMENT_ID>` to update the DEV `/exec` Web App deployment without affecting the PRD Apps Script project.

#### Scenario: Push to dev updates DEV HEAD and DEV /exec

- **WHEN** a valid commit is pushed to `dev` with `DEV_SHEET_ID`, `DEV_SCRIPT_ID`, `DEV_DEPLOYMENT_ID`, and `CLASPRC_JSON` configured
- **THEN** `gas-deploy/server.js` embeds `DEV_SHEET_ID`, `clasp push --force` uploads the bundle to `DEV_SCRIPT_ID`, and `clasp deploy -i <DEV_DEPLOYMENT_ID>` updates DEV `/exec` to the newly created version

### Requirement: Push to main deploys a new GAS production version with PRD_SHEET_ID

When `main` passes verification and preflight validation, the pipeline SHALL build the GAS bundle with `GAS_SHEET_ID` set to `PRD_SHEET_ID` and `VITE_APP_ENV` set to `PRD`, run `clasp push --force` against `PRD_SCRIPT_ID`, and run `clasp deploy -i <PRD_DEPLOYMENT_ID>` to publish the new version to PRD `/exec` without affecting the DEV Apps Script project.

#### Scenario: Push to main updates and deploys PRD version

- **WHEN** a valid commit is pushed to `main` with `PRD_SHEET_ID`, `PRD_SCRIPT_ID`, `PRD_DEPLOYMENT_ID`, and `CLASPRC_JSON` configured
- **THEN** `gas-deploy/server.js` embeds `PRD_SHEET_ID`, `clasp push --force` uploads the bundle to `PRD_SCRIPT_ID`, and `clasp deploy -i <PRD_DEPLOYMENT_ID>` updates PRD `/exec` to the newly created version
