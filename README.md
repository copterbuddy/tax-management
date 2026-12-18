# Tax Management (`tax-management`)

Thai personal tax tracker for foreign stock trading (FIFO capital gains) and dividends with Google Apps Script + Google Sheets persistence.

## Architecture Overview

- **Packages (`packages/domain`, `packages/contracts`)**: Pure tax/FIFO/dividend domain engine and zero-dependency RPC contracts + validators shared by frontend and backend.
- **Frontend (`apps/web/src/`)**: React 19 + TypeScript 6 + Redux Toolkit + `react-hook-form` + Zod + `i18next` (EN/TH) organized as Feature-Sliced modules (`app/`, `shared/`, `features/*`), bundled into a single HTML file (`vite-plugin-singlefile`) for Google Apps Script `HtmlService`.
- **GAS Backend (`apps/gas-backend/`)**: TypeScript backend compiled via `vite.gas.config.ts` into gitignored `dist/gas/server.js` persisting user-scoped data across 8 Google Sheet tabs (`users`, `sessions`, `trades`, `remittances`, `sale_metadata`, `dividends`, `dividend_remits`, `year_locks`).
- **E2E (`e2e/`)**: Playwright multi-viewport tests (`desktop`, `tablet`, `mobile`).

## 5-Minute Quickstart

### Prerequisites

- **Node.js `22.x`** (see `.nvmrc`; `nvm use`)
- **npm `12+`**

### Setup

```bash
cp .env.example .env.local
npm ci
```

### Local Development

- **Client-only (`localStorage`) mode**:
  ```bash
  npm run dev
  ```
- **Local GAS RPC bridge mode** (runs real backend router against `InMemorySheetStore` locally):
  ```bash
  npm run dev:gas-local
  ```

### Verification Gates

Run the full local quality gate before opening a PR:

```bash
npm run verify
```

Individual commands:

- `npm run format:check` — Prettier formatting check (`npm run format` to fix)
- `npm run lint` — `oxlint --deny-warnings` (`npm run lint:fix` to auto-fix)
- `npm run typecheck` — strict TypeScript checks across app, node configs, backend, and tests
- `npm run check:arch` — architecture dependency boundary checks
- `npm test` — Jest unit & integration test suite (`npm run test:coverage` for coverage)
- `npm run build` — production Vite build
- `npm run test:e2e` — Playwright E2E suite (runs `pretest:e2e` build guard automatically)

### Google Apps Script Build

```bash
GAS_SHEET_ID=<your-spreadsheet-id> npm run build:gas
```

## Contributing & Security

- See [CONTRIBUTING.md](./CONTRIBUTING.md) for branching, TDD, and PR guidelines.
- See [SECURITY.md](./SECURITY.md) for vulnerability reporting and credential hygiene.
