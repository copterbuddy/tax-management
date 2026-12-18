# developer-onboarding-and-governance Delta

## MODIFIED Requirements

### Requirement: Repository provides complete Day-1 onboarding documentation and environment metadata

`.github/CODEOWNERS` SHALL assign explicit ownership entries per workspace package (`packages/domain/`, `packages/contracts/`, `apps/gas-backend/`) and per vertical web feature (`apps/web/src/features/{auth,trades,remittances,dividends,filing,sync}/`, `apps/web/src/shared/`, `apps/web/src/app/`), and `README.md` / `openspec/config.yaml` SHALL reference only the unified `apps/web/src/` layout (zero references to legacy `src/`).

#### Scenario: CODEOWNERS and docs reflect single-root Feature-Sliced ownership

- **WHEN** a Day-1 engineer reads `README.md`, `openspec/config.yaml`, and `.github/CODEOWNERS`
- **THEN** every documented web path points to `apps/web/src/` and `.github/CODEOWNERS` defines granular path rules for each package and vertical feature directory
