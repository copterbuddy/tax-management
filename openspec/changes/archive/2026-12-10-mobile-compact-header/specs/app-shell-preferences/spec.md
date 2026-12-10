# app-shell-preferences Delta Specification

## MODIFIED Requirements

### Requirement: Top-right shell displays environment and deployment timestamp badge

The application shell SHALL display a compact badge showing the active build environment (`DEV`, `PRD`, or `LOCAL`) and the formatted deployment timestamp in `Asia/Bangkok` (UTC+7) using `dd/MM/yyyy` and 24-hour `HH:mm` format. On `Dashboard`, `.deploy-badge` SHALL render inside `.header-right` (visible on desktop `>= 640px`, collapsed out of the mobile top bar at `<= 639px`) and inside `MobileHeaderSheet` when the mobile menu is open.

#### Scenario: Build metadata is injected during Vite build and CI deployment

- **WHEN** the frontend is built via `vite build` with `VITE_APP_ENV=DEV` (or `PRD`) and `VITE_DEPLOYED_AT`
- **THEN** the bundle embeds `__APP_ENV__` and `__DEPLOYED_AT__`
- **AND** when `VITE_APP_ENV` is unset (local dev/test), the environment defaults to `LOCAL`

#### Scenario: Timestamp renders in Asia/Bangkok 24h dd/MM/yyyy format

- **WHEN** `formatBangkokDateTime24h('2026-12-10T05:35:00.000Z')` is called
- **THEN** it returns `'10/12/2026 12:35'`

#### Scenario: Badge renders in both AuthScreen and Dashboard top-right toolbars

- **WHEN** `AuthScreen` or `Dashboard` renders
- **THEN** `.deploy-badge` is present inside `.auth-toolbar` on `AuthScreen` and inside `.header-right` on `Dashboard`
- **AND** `DEV` carries `.deploy-badge-dev` while `PRD` carries `.deploy-badge-prd`

#### Scenario: Badge is accessible in the mobile menu sheet footer

- **WHEN** `MobileHeaderSheet` is opened from the `Dashboard` mobile menu trigger
- **THEN** `.deploy-badge` renders in the sheet footer with the active environment and deployment timestamp
