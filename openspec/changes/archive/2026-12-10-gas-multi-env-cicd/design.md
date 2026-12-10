# Design

## Context

See `proposal.md` for motivation. Under the previous single-project setup, `.github/workflows/deploy-gas.yml` pointed both `deploy-dev` and `deploy-prd` at one Apps Script project (`GAS_SCRIPT_ID`). Because Google Apps Script requires uploading updated source to `@HEAD` (`clasp push --force`) before creating a versioned Web App release (`clasp deploy -i`), every `main` deployment overwrote `@HEAD` (`/dev`) with the `PRD` bundle (`VITE_APP_ENV: PRD` and `PRD_SHEET_ID`). Additionally, detecting `/dev` vs `/exec` dynamically at runtime via `ScriptApp.getService().getUrl()` is unreliable under GAS V8 during asynchronous `google.script.run` RPC callbacks, and sharing one Apps Script project causes DEV and PRD to share `ScriptProperties`, `CacheService`, `LockService`, and execution quotas.

## Goals / Non-Goals

**Goals:**
- Complete Apps Script project isolation between DEV (`tax-management-dev`) and PRD (`tax-management-prd`): separate `Script ID`, `Deployment ID`, `Spreadsheet ID`, `ScriptProperties`, `CacheService`, and `LockService`.
- Stable `/exec` Web App endpoints on both DEV (`DEV_DEPLOYMENT_ID`) and PRD (`PRD_DEPLOYMENT_ID`), updated automatically by branch pushes (`dev` and `main`).
- Fail-fast CI preflight checks validating branch-specific variables (`DEV_SHEET_ID`/`DEV_SCRIPT_ID`/`DEV_DEPLOYMENT_ID` and `PRD_SHEET_ID`/`PRD_SCRIPT_ID`/`PRD_DEPLOYMENT_ID`) and `CLASPRC_JSON`.
- Symmetric, unambiguous GitHub Repository Variable naming with legacy `GAS_SCRIPT_ID` and `GAS_DEPLOYMENT_ID` removed after rollout.

**Non-Goals:**
- Migrating variables into GitHub Environments approval gates or adding `workflow_dispatch` / UAT / staging environments.
- Refactoring `deploy-dev` and `deploy-prd` into a reusable workflow (`workflow_call`) or composite action.
- Changing Vite build-time injection (`__GAS_SHEET_ID__` in `vite.gas.config.ts` or `__APP_ENV__` / `__DEPLOYED_AT__` in `vite.config.ts`).
- Automating Google OAuth consent prompts during initial GAS project setup.

## Decisions

- **D1 — Separate Apps Script projects per environment (`DEV_SCRIPT_ID` vs `PRD_SCRIPT_ID`)**:
  - **Choice**: Provision two distinct standalone GAS projects under the same Google account (`tax-management-dev` = `1_rJ8NQFrGDWuqGfWYegD1rzZlod0J-HwRUgKfsAuT0gcw8FxEpg8bVNu`, `tax-management-prd` = `1EWggjN1WGr6s0JEeelG8HDNFnFub62HM4lbOsMa9oY2qxGyx_Uq8JE4N`) and configure `.clasp.json` dynamically per job via `GAS_SCRIPT_ID`.
  - **Alternatives considered**:
    1. *Runtime URL detection via `ScriptApp.getService().getUrl()` + HMAC token*: Rejected due to known GAS V8 URL resolution inconsistencies in `google.script.run` callbacks and shared runtime state (`ScriptProperties`, `CacheService`, `LockService`).
    2. *Post-deploy restoration of `@HEAD` in `deploy-prd`*: Rejected because it leaves a deployment race window where `/dev` temporarily serves `PRD_SHEET_ID` and mixes DEV/PRD versions in a single project.

- **D2 — Publish `/exec` on both DEV and PRD**:
  - **Choice**: Update both `deploy-dev` and `deploy-prd` to run `npx @google/clasp push --force` followed by `npx @google/clasp deploy -i "$GAS_DEPLOYMENT_ID" -d "<ENV> deploy ($GITHUB_SHA)"` (`DEV_DEPLOYMENT_ID` = `AKfycbyF_T4ex-nnvSnvB6vVilY1WtB7sSSVqV-SIsjbqvG5KVws_4Vx-U9jV6zSr-bbbh9C`, `PRD_DEPLOYMENT_ID` = `AKfycbzZBFteGJn_0qkIvzurHtPNqnecd2XAwqkHooTS-N5RHVx5KoNge1SyAaNFYGxFie-6Jw`).
  - **Rationale**: Ensures DEV testing exercises the exact versioned `/exec` execution model used in PRD rather than relying solely on editor-restricted `/dev` HEAD URLs.

- **D3 — Symmetric Repository Variables and safe cleanup**:
  - **Choice**: Name variables strictly with `DEV_*` and `PRD_*` prefixes (`DEV_SHEET_ID`, `DEV_SCRIPT_ID`, `DEV_DEPLOYMENT_ID`, `PRD_SHEET_ID`, `PRD_SCRIPT_ID`, `PRD_DEPLOYMENT_ID`) and keep `GAS_SCRIPT_ID`/`GAS_DEPLOYMENT_ID` only until both `dev` and `main` CI runs succeed, then delete them.
  - **Rationale**: Eliminates ambiguity about which environment `GAS_SCRIPT_ID` or `GAS_DEPLOYMENT_ID` targets and avoids breaking in-flight runs during cutover.

## Risks / Trade-offs

- **[Risk] New GAS project lacks OAuth authorization on `SpreadsheetApp.openById`** → Mitigation: Run `setupSheets()` manually once in the `tax-management-prd` Apps Script Editor right after the first CI push to grant Spreadsheet access (`PRD_SHEET_ID` = `12C3xA897SyapFoMVfnqT4nQi90WYBdz0Q9c7PUvtTgQ`). Documented in `gas-deploy/README.md`.
- **[Risk] `CLASPRC_JSON` OAuth refresh token expiry (7 days in GCP Testing mode)** → Mitigation: Shared Google account holds edit ownership of both `tax-management-dev` and `tax-management-prd`; refreshing `CLASPRC_JSON` once via `clasp login` updates credentials for both pipelines.
- **[Trade-off] Duplicated job steps between `deploy-dev` and `deploy-prd` in `.github/workflows/deploy-gas.yml`** → Accepted intentionally to keep the workflow self-contained and easy to audit without adding extra workflow files; can be extracted into a reusable job later if a third environment (e.g., UAT) is added.

## Migration Plan

1. Create `tax-management-prd` GAS project (`1EWggjN1WGr6s0JEeelG8HDNFnFub62HM4lbOsMa9oY2qxGyx_Uq8JE4N`) and create an initial Web App deployment (`AKfycbzZBFteGJn_0qkIvzurHtPNqnecd2XAwqkHooTS-N5RHVx5KoNge1SyAaNFYGxFie-6Jw`) configured with `Execute as: Me` and `Who has access: Anyone`.
2. Add `DEV_SCRIPT_ID`, `DEV_DEPLOYMENT_ID`, `PRD_SCRIPT_ID`, and `PRD_DEPLOYMENT_ID` in GitHub Repository Variables while keeping legacy variables temporarily.
3. Update `.github/workflows/deploy-gas.yml`, `gas-deploy/README.md`, and `openspec/specs/gas-cicd-pipeline/spec.md` on `dev`, commit, push `dev`, and confirm `deploy-dev` succeeds (CI run `48504339690`, `@9`).
4. Fast-forward merge `dev` into `main`, push `main`, and confirm `deploy-prd` succeeds (CI run `48504546717`, `@2`).
5. Delete legacy GitHub Repository Variables `GAS_SCRIPT_ID` and `GAS_DEPLOYMENT_ID`.
6. Execute `setupSheets()` once manually inside the `tax-management-prd` Apps Script Editor to authorize access to `PRD_SHEET_ID` and optionally set `PASSWORD_RESET_MODE` in Script Properties.
7. Rollback: Edit the active Web App deployment in either GAS project via **Deploy → Manage deployments** to pin it back to the previous working version number.
