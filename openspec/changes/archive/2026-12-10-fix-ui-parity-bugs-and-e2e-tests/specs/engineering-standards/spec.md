## MODIFIED Requirements

### Requirement: User inputs and stored data use Zod schema validation and i18n copy

Forms for trade and capital-gain remittance entry SHALL validate inputs via `react-hook-form` + `zodResolver`, persisted domain arrays SHALL validate via Zod schemas in `src/validation/schemas.ts`, and every user-facing UI label SHALL resolve through `react-i18next` translation keys that exist in both Thai (`th`) and English (`en`) locale bundles without falling back to raw key names.

#### Scenario: Forms and persistence validate against Zod schemas

- **WHEN** a user submits `TradeForm` or `RemitForm`, or the store loads persisted arrays from `localStorage`
- **THEN** values are checked by Zod schemas before entering application state

#### Scenario: Every translation key referenced in source exists in both locales

- **WHEN** the i18n integrity test runs against `src/`
- **THEN** every `t('<namespace>:<key>')` reference resolves to a defined string in both `src/i18n/locales/th/<namespace>.json` and `src/i18n/locales/en/<namespace>.json`

### Requirement: Responsive tables pair desktop and mobile layouts cleanly

Tabular trade and dividend views SHALL adapt across desktop and mobile viewports using paired desktop table and mobile card markup controlled within responsive `@media` rules in `src/index.css`. Interactive features available on desktop rows—including expandable dividend remittance history and expandable trade fee breakdown and notes—SHALL have functional parity in the paired mobile card layout.

#### Scenario: Narrow viewports switch trade and dividend lists to card layout

- **WHEN** the viewport narrows below the mobile breakpoint (`max-width: 639px` / `767px`)
- **THEN** mobile card layouts are shown in place of desktop table columns

#### Scenario: Mobile trade cards expand to show fee breakdown and notes

- **WHEN** the user toggles the details control on a mobile trade card in `TradeTable`
- **THEN** the card displays the trade's gross amount, fee breakdown (commission, VAT, exchange fee, TAF fee, rebate, total fees), and notes if present

### Requirement: Automated Jest tests and lint checks gate changes

Every pure engine module, Redux slice, validation schema, and key UI component SHALL carry co-located `*.spec.ts` or `*.spec.tsx` Jest unit tests executed via `npm test`, dual-layout components SHALL test both desktop and mobile containers using scoped queries (`within`), code quality SHALL be checked via `npm run lint` (`oxlint`), and critical desktop and mobile user journeys SHALL be verified in a real browser via Playwright (`npm run test:e2e`) alongside Vite build/preview scripts.

#### Scenario: Unit tests and linter verify engine and UI behavior

- **WHEN** `npm test` and `npm run lint` run against the codebase
- **THEN** Jest executes all `*.spec.ts(x)` suites (including i18n key integrity and scoped desktop/mobile component parity tests) and `oxlint` checks source files without relying on backend services

#### Scenario: Real-browser smoke suite verifies desktop and mobile responsiveness

- **WHEN** `npm run test:e2e` runs against the built web app
- **THEN** Playwright verifies critical desktop (`1280x800`) and mobile (`390x844`) user journeys without relying on live GAS backend services
