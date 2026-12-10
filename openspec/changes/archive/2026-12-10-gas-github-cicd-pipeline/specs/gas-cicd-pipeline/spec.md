# gas-cicd-pipeline Specification

## Purpose

Defines automated GitHub Actions verification and branch-aware Google Apps Script deployment for `dev` (`/dev` HEAD) and `main` (`/exec` production) with fail-fast environment validation.

## ADDED Requirements

### Requirement: Quality gates run before any GAS deployment

Every push to `dev` or `main` SHALL execute `npm ci`, `npm test`, `npm run lint`, and `npm run build` in a verification job, and deployment jobs SHALL NOT start unless all verification checks pass.

#### Scenario: Failing test blocks deployment

- **WHEN** a commit is pushed to `dev` or `main` and `npm test` or `npm run lint` exits non-zero
- **THEN** the verification job fails and neither `deploy-dev` nor `deploy-prd` runs

### Requirement: Missing required GitHub configuration fails the pipeline before build or push

Before building the GAS bundle or invoking `clasp`, the pipeline SHALL verify that secret `CLASPRC_JSON` and repository variables `GAS_SCRIPT_ID` and the branch's target Sheet ID (`DEV_SHEET_ID` on `dev`, `PRD_SHEET_ID` on `main`), plus `GAS_DEPLOYMENT_ID` on `main`, are non-empty. In CI builds, the GAS bundler SHALL also fail if `GAS_SHEET_ID` is empty.

#### Scenario: Missing DEV_SHEET_ID fails dev deployment before clasp push

- **WHEN** a push to `dev` runs and `DEV_SHEET_ID` is unset or empty in GitHub Repository Variables
- **THEN** the `deploy-dev` job exits non-zero during preflight validation and never executes `clasp push`

#### Scenario: Missing PRD_SHEET_ID or GAS_DEPLOYMENT_ID fails production deployment

- **WHEN** a push to `main` runs and `PRD_SHEET_ID` or `GAS_DEPLOYMENT_ID` is unset or empty
- **THEN** the `deploy-prd` job exits non-zero during preflight validation and never updates the `/exec` deployment

### Requirement: Push to dev updates GAS HEAD with DEV_SHEET_ID

When `dev` passes verification and preflight validation, the pipeline SHALL build the GAS bundle with `GAS_SHEET_ID` set to `DEV_SHEET_ID` and run `clasp push --force` without updating the `/exec` Web App deployment.

#### Scenario: Push to dev updates HEAD only

- **WHEN** a valid commit is pushed to `dev` with `DEV_SHEET_ID`, `GAS_SCRIPT_ID`, and `CLASPRC_JSON` configured
- **THEN** `gas-deploy/server.js` embeds `DEV_SHEET_ID` and `clasp push --force` updates the GAS `/dev` HEAD without running `clasp deploy`

### Requirement: Push to main deploys a new GAS production version with PRD_SHEET_ID

When `main` passes verification and preflight validation, the pipeline SHALL build the GAS bundle with `GAS_SHEET_ID` set to `PRD_SHEET_ID`, run `clasp push --force`, and run `clasp deploy -i <GAS_DEPLOYMENT_ID>` to publish the new version to `/exec`.

#### Scenario: Push to main updates and deploys PRD version

- **WHEN** a valid commit is pushed to `main` with `PRD_SHEET_ID`, `GAS_SCRIPT_ID`, `GAS_DEPLOYMENT_ID`, and `CLASPRC_JSON` configured
- **THEN** `gas-deploy/server.js` embeds `PRD_SHEET_ID`, `clasp push --force` uploads the bundle, and `clasp deploy -i <GAS_DEPLOYMENT_ID>` updates `/exec` to the newly created version
