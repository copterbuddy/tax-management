# Google Apps Script Deployment Guide (`tax-management`)

This directory contains the deployable Google Apps Script (GAS) bundle:

- `index.html` — Single-file React frontend built from `src/` via `vite-plugin-singlefile` (`dist/index.html` copied automatically by `npm run build:gas`)
- `server.js` — GAS backend compiled from `gas-backend/src/index.ts` exposing top-level `doGet()`, `api(req)`, and `setupSheets()`
- `appsscript.json` — GAS V8 manifest (`Asia/Bangkok`, `USER_DEPLOYING`, `ANYONE_ANONYMOUS`)
- `.clasp.json` — `clasp` project link

## Environments & Central Spreadsheets

The backend uses one private Google Spreadsheet per environment owned by the script deployer (**never share the Sheet with end users**). Row-level authorization isolates each signed-up user via `user_id`.

| Environment                                             | Branch | Apps Script Project (`Script ID`)           | Spreadsheet ID (`GAS_SHEET_ID`)            |
| ------------------------------------------------------- | ------ | ------------------------------------------- | ------------------------------------------ |
| **Dev (`tax-management-dev`)** (`/dev` + `/exec`)       | `dev`  | Set via `DEV_SCRIPT_ID` in GitHub Variables | Set via `DEV_SHEET_ID` in GitHub Variables |
| **Production (`tax-management-prd`)** (`/exec` Web App) | `main` | Set via `PRD_SCRIPT_ID` in GitHub Variables | Set via `PRD_SHEET_ID` in GitHub Variables |

> **Note:** `GAS_SHEET_ID` is injected at build time into the compiled GAS `server.js` via `vite.gas.config.ts` (with no fallback to `ScriptProperties`), and DEV and PRD deploy to separate Apps Script projects (`DEV_SCRIPT_ID` vs `PRD_SCRIPT_ID`) so pushing or deploying one environment never overwrites the other.

## 1. Automated Deployment (GitHub Actions CI/CD)

Pushes to `dev` and `main` trigger [`.github/workflows/deploy-gas.yml`](../.github/workflows/deploy-gas.yml):

1. **`verify` job**: Runs `npm ci`, `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run check:arch`, `npm run test:coverage`, `npm run build`, and `npm run test:e2e`.
2. **`deploy-dev` job** (`dev` branch): Injects `DEV_SHEET_ID` and `VITE_APP_ENV=DEV`, builds the GAS bundle, pushes to `DEV_SCRIPT_ID` (`clasp push --force`), and runs `clasp deploy -i "$DEV_DEPLOYMENT_ID"` to publish the DEV `/exec` Web App.
3. **`deploy-prd` job** (`main` branch): Injects `PRD_SHEET_ID` and `VITE_APP_ENV=PRD`, builds the GAS bundle, pushes to `PRD_SCRIPT_ID` (`clasp push --force`), and runs `clasp deploy -i "$PRD_DEPLOYMENT_ID"` to publish a new Production version to `/exec`.

### Required GitHub Secrets & Variables

Configure these in **GitHub Repository → Settings → Secrets and variables → Actions**:

| Name                | Type                    | Description                                                             |
| ------------------- | ----------------------- | ----------------------------------------------------------------------- |
| `CLASPRC_JSON`      | **Repository Secret**   | Full contents of `~/.clasprc.json` from a local `clasp login` session.  |
| `DEV_SHEET_ID`      | **Repository Variable** | Google Spreadsheet ID for `tax-management-dev`.                         |
| `DEV_SCRIPT_ID`     | **Repository Variable** | Apps Script project ID for `tax-management-dev`.                        |
| `DEV_DEPLOYMENT_ID` | **Repository Variable** | Web App deployment ID for `tax-management-dev` (`-i` target on `dev`).  |
| `PRD_SHEET_ID`      | **Repository Variable** | Google Spreadsheet ID for `tax-management-prd`.                         |
| `PRD_SCRIPT_ID`     | **Repository Variable** | Apps Script project ID for `tax-management-prd`.                        |
| `PRD_DEPLOYMENT_ID` | **Repository Variable** | Web App deployment ID for `tax-management-prd` (`-i` target on `main`). |

### Refreshing `CLASPRC_JSON`

If your GCP OAuth consent screen is in **Testing** mode, the refresh token in `~/.clasprc.json` expires every **7 days** (or you can publish the OAuth app in Google Cloud Console to avoid weekly expiry). To refresh `CLASPRC_JSON`:

```bash
npx clasp login
cat ~/.clasprc.json
```

Copy the updated JSON output into the `CLASPRC_JSON` GitHub Actions secret.

## 2. Configure Script Properties

In the Apps Script Editor, go to **Project Settings → Script Properties** and configure:

| Property              | Value      | Notes                                                                                                            |
| --------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------- |
| `PASSWORD_RESET_MODE` | `DISABLED` | Fail-closed production default. Only set `DIRECT` temporarily in isolated non-production environments if needed. |

## 3. Manual Build & Push (Local)

From the repository root, pass `GAS_SHEET_ID` explicitly when building locally:

```bash
GAS_SHEET_ID=<Spreadsheet ID from table above> npm run build:gas
```

This command:

1. Builds `dist/index.html` with `vite-plugin-singlefile` and copies it to `gas-deploy/index.html`.
2. Compiles `gas-backend/src/index.ts` to `gas-deploy/server.js` (embedding `GAS_SHEET_ID`) and verifies top-level `doGet()`, `api(req)`, and `setupSheets()` declarations.

Then push from `gas-deploy/`:

```bash
cd gas-deploy
clasp push
```

## 4. Initialize the 8-Tab Spreadsheet Schema (One-Time / Idempotent)

1. Open the Apps Script Editor (`clasp open`).
2. Select `setupSheets` from the function toolbar and click **Run**.
3. Grant Spreadsheet access to your owner account when prompted.

`setupSheets()` idempotently creates any missing tabs among the 8 required tabs without overwriting existing data, freezes row 1, and formats date (`YYYY-MM-DD`) and ID columns as Plain Text (`@`):

- `users`
- `sessions`
- `trades`
- `remittances`
- `sale_metadata`
- `dividends`
- `dividend_remits`
- `year_locks`

## 5. Deploy as Shared Web App

Configure the Web App deployment (**Deploy → Manage deployments → Edit**, or via CLI):

- **Execute as:** `Me` (`USER_DEPLOYING`)
- **Who has access:** `Anyone` (`ANYONE_ANONYMOUS`)

To update an existing deployment in place without changing the Web App URL:

```bash
cd gas-deploy
clasp deploy -i <DEPLOYMENT_ID> -d "GAS Sheets backend + auth"
```

## Rollback

If a deployment issue occurs, open **Deploy → Manage deployments** in the Apps Script Editor, edit the active deployment, and point it back to the previous working version.
