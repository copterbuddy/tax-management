## MODIFIED Requirements

### Requirement: Automated Jest tests and lint checks gate changes

Every pure engine module, Redux slice, validation schema, GAS backend module (including `GasSheetStore` and all protected routes), and key UI component SHALL carry co-located `*.spec.ts` or `*.spec.tsx` Jest unit tests executed via `npm test`, with `jest.config.ts` `collectCoverageFrom` covering `src/engine/`, `src/store/`, `src/validation/`, `src/components/`, and `gas-backend/src/`. Automated tests SHALL include Frontend-to-GAS contract integration tests wiring `GasApiClient` to `createApiRouter`, real store load/migration tests (not synthetic mock-variable copies), non-tautological calculation assertions, consistent `data_test/` fixtures, localized validation strings with zero hardcoded English form errors, dual-layout desktop/mobile parity tests, `npm run lint` (`oxlint`), TypeScript checking across all `tsconfig` targets, and real-browser Playwright checks (`npm run test:e2e`).

#### Scenario: Unit tests and linter verify engine and UI behavior

- **WHEN** `npm test`, `npm run test:coverage`, and `npm run lint` run against the codebase
- **THEN** coverage tracks `src/components/` and `gas-backend/src/` alongside engines/stores/schemas, Frontend-to-GAS contract tests pass against `createApiRouter`, `GasSheetStore` tests verify Sheets coercion/locking/row-deletion contracts, and `oxlint` passes cleanly

#### Scenario: Real-browser smoke suite verifies desktop and mobile responsiveness

- **WHEN** `npm run test:e2e` runs against the built web app
- **THEN** Playwright verifies both responsive layout smoke checks (`1280x800`, `768x1024`, `390x844`) and end-to-end calculation, form, reload-persistence, and delete-guard journeys without relying on live GAS backend services
