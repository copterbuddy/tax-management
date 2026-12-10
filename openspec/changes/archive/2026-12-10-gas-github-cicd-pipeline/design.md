# Design

## Context

See `proposal.md` for motivation and `specs/` for requirements.

The user operates a single Google Apps Script project (`1_rJ8NQ...`) serving both `/dev` (HEAD) and `/exec` (deployed production version), backed by two separate spreadsheets (`tax-management-dev` and `tax-management-prd`). Because `PropertiesService.getScriptProperties()` is shared across `/dev` and `/exec` inside one GAS project, reading `SHEET_ID` from Script Properties cannot isolate `dev` test data from `prd` data.

## Goals / Non-Goals

**Goals:**
- Automate test, lint, build, and branch-targeted GAS deployment via GitHub Actions (`.github/workflows/deploy-gas.yml`) without requiring a Dockerfile.
- Inject `GAS_SHEET_ID` at bundle time (`DEV_SHEET_ID` for `dev`, `PRD_SHEET_ID` for `main`) with **zero fallback** to `ScriptProperties`.
- Fail fast in both GitHub Actions preflight checks and CI Vite builds if any required Sheet ID or clasp credential is missing.

**Non-Goals:**
- Managing two separate GAS projects (user explicitly chose one shared GAS project).
- Creating a Dockerfile or custom container runner (`ubuntu-latest` + `actions/setup-node` + `@google/clasp` is sufficient and faster).

## Decisions

### D1. Build-Time `GAS_SHEET_ID` Injection via Vite `define` (Zero Fallback)
- **Choice:** In `vite.gas.config.ts`, inject `__GAS_SHEET_ID__` via `define: { __GAS_SHEET_ID__: JSON.stringify(sheetId) }` from `process.env.GAS_SHEET_ID`. If `process.env.CI === 'true'` and `GAS_SHEET_ID` is empty, throw an error immediately inside `vite.gas.config.ts`.
- **Backend behavior:** `GasSheetStore.getSpreadsheet()` resolves the ID strictly from `this.explicitSpreadsheetId ?? (typeof __GAS_SHEET_ID__ !== 'undefined' ? __GAS_SHEET_ID__ : '')`. It **never** reads `ScriptProperties.getProperty('SHEET_ID')`.
- **Why this works on a single GAS project:** Pushing `dev` updates HEAD (`/dev`) with `DEV_SHEET_ID` embedded in `server.js`. Deploying `main` creates a frozen numbered GAS version (`/exec`) with `PRD_SHEET_ID` embedded. Even if `dev` is pushed afterward, `/exec` continues executing the frozen `main` version pointing to `PRD_SHEET_ID`.

### D2. GitHub Actions Workflow Structure (`.github/workflows/deploy-gas.yml`)
- **Triggers:** `push` on `branches: [dev, main]`.
- **Jobs:**
  1. `verify`: `npm ci` -> `npm test` -> `npm run lint` -> `npm run build`.
  2. `deploy-dev` (`needs: verify`, `if: github.ref == 'refs/heads/dev'`):
     - Reads `DEV_SHEET_ID` and `GAS_SCRIPT_ID` from GitHub Repository Variables (`vars.DEV_SHEET_ID`, `vars.GAS_SCRIPT_ID`), and `CLASPRC_JSON` from GitHub Repository Secrets (`secrets.CLASPRC_JSON`).
     - Preflight check fails immediately if any is empty.
     - Runs `npm run build:gas` with `GAS_SHEET_ID`, writes `~/.clasprc.json` and `gas-deploy/.clasp.json`, and runs `npx @google/clasp push --force`.
  3. `deploy-prd` (`needs: verify`, `if: github.ref == 'refs/heads/main'`):
     - Reads `PRD_SHEET_ID`, `GAS_SCRIPT_ID`, and `GAS_DEPLOYMENT_ID` from GitHub Repository Variables (`vars.*`), and `CLASPRC_JSON` from GitHub Repository Secrets (`secrets.CLASPRC_JSON`).
     - Same preflight check before running build or clasp.
     - Runs `npm run build:gas` with `GAS_SHEET_ID`, writes `~/.clasprc.json` and `gas-deploy/.clasp.json`, runs `npx @google/clasp push --force`, and runs `npx @google/clasp deploy -i "$GAS_DEPLOYMENT_ID" -d "PRD deploy ($GITHUB_SHA)"`.

### D3. No Dockerfile Needed
- **Choice:** Standard `ubuntu-latest` GitHub-hosted runner with `actions/setup-node@v4` (Node 22 + npm cache).
- **Rationale:** GAS only accepts static `index.html`, `server.js`, and `appsscript.json` uploaded via `clasp`; a Dockerfile adds build latency and maintenance with zero runtime benefit.

## Risks / Trade-offs

- **[Risk] OAuth refresh token in `CLASPRC_JSON` expires after 7 days if GCP OAuth consent is in "Testing" mode** → Document in `gas-deploy/README.md` how to refresh (`clasp login` and update `CLASPRC_JSON`) or publish the OAuth app.
- **[Risk] Concurrent pushes to `dev` or `main` racing on `clasp push`** → Add `concurrency: { group: gas-deploy-${{ github.ref }}, cancel-in-progress: false }` so deployments serialize per branch.
