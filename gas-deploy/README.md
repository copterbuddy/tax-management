# Google Apps Script Deployment Guide (`tax-management`)

This directory contains the deployable Google Apps Script (GAS) bundle:

- `index.html` — Single-file React frontend built from `src/` via `vite-plugin-singlefile` (`dist/index.html` copied automatically by `npm run build:gas`)
- `server.js` — GAS backend compiled from `gas-backend/src/index.ts` exposing top-level `doGet()`, `api(req)`, and `setupSheets()`
- `appsscript.json` — GAS V8 manifest (`Asia/Bangkok`, `USER_DEPLOYING`, `ANYONE_ANONYMOUS`)
- `.clasp.json` — `clasp` project link

## Environments & Central Spreadsheets

The backend uses one private Google Spreadsheet owned by the script deployer (**never share the Sheet with end users**). Row-level authorization isolates each signed-up user via `user_id`.

| Environment | Spreadsheet ID (`SHEET_ID`) |
| --- | --- |
| **Dev (`tax-management-dev`)** | `1jMMOBgnoPOLXYKTAay-Phnshp7l-y1u-SL1L3ig4RUw` |
| **Production (`tax-management-prd`)** | `12C3xA897SyapFoMVfnqT4nQi90WYBdz0Q9c7PUvtTgQ` |

## 1. Configure Script Properties

In the Apps Script Editor, go to **Project Settings → Script Properties** and add:

| Property | Value | Notes |
| --- | --- | --- |
| `SHEET_ID` | `<Spreadsheet ID from table above>` | Required. Private central Google Sheet ID. |
| `PASSWORD_RESET_MODE` | `DIRECT` | Dev phase default. Switch to `EMAIL_OTP` before production launch with real users. |

## 2. Build Frontend & Backend Bundles

From the repository root, run:

```bash
npm run build:gas
```

This command:
1. Builds `dist/index.html` with `vite-plugin-singlefile` and copies it to `gas-deploy/index.html`.
2. Compiles `gas-backend/src/index.ts` to `gas-deploy/server.js` and verifies top-level `doGet()`, `api(req)`, and `setupSheets()` declarations.

## 3. Push to Google Apps Script (`clasp`)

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
