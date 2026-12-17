# gas-cicd-pipeline Specification

## Purpose

Defines automated GitHub Actions verification and branch-aware Google Apps Script deployment to separate DEV (`dev` branch → `DEV_SCRIPT_ID` `/dev` and `/exec`) and PRD (`main` branch → `PRD_SCRIPT_ID` `/exec`) projects with fail-fast environment validation.

## Requirements

### Requirement: Quality gates run before any GAS deployment

`.github/workflows/pr-verify.yml` (triggered on `pull_request` + `push` to `dev`/`main`) SHALL execute `npm ci`, `format:check`, `lint` (`--deny-warnings`), `typecheck`, `check:arch`, `test:coverage`, `build`, and `test:e2e` (uploading Playwright failure artifacts). `.github/workflows/deploy-gas.yml` SHALL require verification, declare minimal `permissions:` and `environment: dev`/`production`, use pinned `@google/clasp`, and wire `PASSWORD_RESET_MODE` into `deploy-prd` preflight.

#### Scenario: Failing test blocks deployment

- **WHEN** a pull request or push to `dev` or `main` fails `format:check`, `lint`, `typecheck`, `check:arch`, or `test:coverage`
- **THEN** `pr-verify.yml` fails before merge and neither `deploy-dev` nor `deploy-prd` runs

#### Scenario: Failing E2E smoke check blocks deployment

- **WHEN** `npm run build` or `npm run test:e2e` exits non-zero, or `deploy-prd` receives wired `PASSWORD_RESET_MODE=DIRECT`
- **THEN** the pipeline fails before building or updating the PRD deployment

### Requirement: Missing required GitHub configuration fails the pipeline before build or push

Before building the GAS bundle or invoking `clasp`, the pipeline SHALL verify that secret `CLASPRC_JSON` and the branch's target repository variables (`DEV_SHEET_ID`, `DEV_SCRIPT_ID`, `DEV_DEPLOYMENT_ID` on `dev`, and `PRD_SHEET_ID`, `PRD_SCRIPT_ID`, `PRD_DEPLOYMENT_ID` on `main`) are non-empty. In CI builds, the GAS bundler SHALL also fail if `GAS_SHEET_ID` is empty.

#### Scenario: Missing DEV variables fails dev deployment before clasp push

- **WHEN** a push to `dev` runs and any of `DEV_SHEET_ID`, `DEV_SCRIPT_ID`, or `DEV_DEPLOYMENT_ID` is unset or empty in GitHub Repository Variables
- **THEN** the `deploy-dev` job exits non-zero during preflight validation and never executes `clasp push`

#### Scenario: Missing PRD variables fails production deployment

- **WHEN** a push to `main` runs and any of `PRD_SHEET_ID`, `PRD_SCRIPT_ID`, or `PRD_DEPLOYMENT_ID` is unset or empty in GitHub Repository Variables
- **THEN** the `deploy-prd` job exits non-zero during preflight validation and never updates the `/exec` deployment

### Requirement: Push to dev deploys a new GAS DEV version with DEV_SHEET_ID

When `dev` passes verification and preflight validation, the pipeline SHALL build the GAS bundle with `GAS_SHEET_ID` set to `DEV_SHEET_ID` and `VITE_APP_ENV` set to `DEV` into gitignored `dist/gas/` (no tracked compiled `server.js`), run pinned `clasp push --force` against `DEV_SCRIPT_ID`, and run `clasp deploy -i <DEV_DEPLOYMENT_ID>` to update the DEV `/exec` Web App deployment without storing live IDs in markdown docs.

#### Scenario: Push to dev updates DEV HEAD and DEV /exec

- **WHEN** a valid commit is pushed to `dev` with `DEV_SHEET_ID`, `DEV_SCRIPT_ID`, `DEV_DEPLOYMENT_ID`, and `CLASPRC_JSON` configured
- **THEN** `dist/gas/server.js` embeds `DEV_SHEET_ID`, pinned `clasp push --force` uploads `dist/gas/` to `DEV_SCRIPT_ID`, and `clasp deploy -i <DEV_DEPLOYMENT_ID>` updates DEV `/exec` while git stays clean of build outputs

### Requirement: Push to main deploys a new GAS production version with PRD_SHEET_ID

When `main` passes verification and preflight validation, the pipeline SHALL require `environment: production` protections, build the GAS bundle with `GAS_SHEET_ID` set to `PRD_SHEET_ID` and `VITE_APP_ENV` set to `PRD` into gitignored `dist/gas/`, run pinned `clasp push --force` against `PRD_SCRIPT_ID`, and run `clasp deploy -i <PRD_DEPLOYMENT_ID>` to publish the new version to PRD `/exec` without exposing live IDs in markdown docs.

#### Scenario: Push to main updates and deploys PRD version

- **WHEN** a valid commit is pushed to `main` with `PRD_SHEET_ID`, `PRD_SCRIPT_ID`, `PRD_DEPLOYMENT_ID`, and `CLASPRC_JSON` configured
- **THEN** `dist/gas/server.js` embeds `PRD_SHEET_ID`, pinned `clasp push --force` uploads `dist/gas/` to `PRD_SCRIPT_ID`, and `clasp deploy -i <PRD_DEPLOYMENT_ID>` updates PRD `/exec`
