# developer-onboarding-and-governance Specification

## Purpose

Defines Day-1 developer onboarding documentation, consistent formatting/linting/pre-commit hooks, multi-squad ownership (`CODEOWNERS`), and clean repository/OpenSpec hygiene required for ~100 engineers to collaborate safely at scale.

## Requirements

### Requirement: Repository provides complete Day-1 onboarding documentation and environment metadata

`.github/CODEOWNERS` SHALL assign explicit ownership entries per workspace package (`packages/domain/`, `packages/contracts/`, `apps/gas-backend/`) and per vertical web feature (`apps/web/src/features/{auth,trades,remittances,dividends,filing,sync}/`, `apps/web/src/shared/`, `apps/web/src/app/`), and `README.md` / `openspec/config.yaml` SHALL reference only the unified `apps/web/src/` layout (zero references to legacy `src/`).

#### Scenario: CODEOWNERS and docs reflect single-root Feature-Sliced ownership

- **WHEN** a Day-1 engineer reads `README.md`, `openspec/config.yaml`, and `.github/CODEOWNERS`
- **THEN** every documented web path points to `apps/web/src/` and `.github/CODEOWNERS` defines granular path rules for each package and vertical feature directory

### Requirement: Formatting, strict linting, and pre-commit hooks run automatically for every contributor

The repository SHALL enforce automated code formatting (`oxfmt` or Prettier via `npm run format:check`), expanded `.oxlintrc.json` rules (`import`, `jsx-a11y`, `jest`, `ignorePatterns`) executed with `--deny-warnings`, and git hooks via `lefthook` (`lint-staged` + `commitlint`) so formatting and lint violations are caught locally before CI.

#### Scenario: Unformatted code or lint warning fails verification locally and in CI

- **WHEN** code contains unformatted whitespace, an `oxlint` warning, or violates hook checks
- **THEN** `npm run format:check` or `npm run lint` exits non-zero (preventing warnings from accumulating silently across 100 engineers)

### Requirement: Repository root, gitignore, and OpenSpec metadata stay free of stale artifacts and contradictions

The repository SHALL keep `package-lock.json` tracked, stop tracking compiled GAS bundles, remove unreferenced `data_test/` dumps, unused `src/assets/*`, and duplicate `.hermes/skills/`, rewrite `openspec/config.yaml` to match the real 4-package + GAS architecture, fix broken `docs/` references, and maintain `openspec/README.md` indexing capabilities by owning squad matching `.github/CODEOWNERS`.

#### Scenario: Repository root and OpenSpec docs contain zero contradictory or dead references

- **WHEN** an engineer inspects `openspec/config.yaml`, `openspec/README.md`, `sell-symbol-dropdown/spec.md`, `.gitignore`, and the repo root
- **THEN** every documented file path, script, backend architecture description (`graphify-out/`, `CLAUDE.md`, `docs/`, and "no backend" removed), and capability owner matches actual repository state with zero committed `gas-deploy/server.js` or personal `data_test/` dumps
