# developer-onboarding-and-governance Specification

## Purpose

Defines Day-1 developer onboarding documentation, consistent formatting/linting/pre-commit hooks, multi-squad ownership (`CODEOWNERS`), and clean repository/OpenSpec hygiene required for ~100 engineers to collaborate safely at scale.

## ADDED Requirements

### Requirement: Repository provides complete Day-1 onboarding documentation and environment metadata

The repository root SHALL provide canonical onboarding documentation, environment/editor configuration, `CODEOWNERS`, PR/issue templates, and Dependabot configuration, and root `package.json` SHALL declare `"name": "tax-management"`, `engines`, `packageManager`, and standardized `verify` / `typecheck` / `format` / `lint` / `check:arch` / `pretest:e2e` / `dev:gas-local` scripts.

#### Scenario: New engineer clones repository and verifies toolchain from documented commands

- **WHEN** a Day-1 developer opens root `README.md` (supported by `CONTRIBUTING.md`, `SECURITY.md`, `.env.example`, `.editorconfig`, `.nvmrc`, `.vscode/extensions.json`, `.github/CODEOWNERS`, PR/issue templates, and `.github/dependabot.yml`), matches Node `22`, runs `npm ci`, and runs `npm run verify`
- **THEN** formatting, linting, strict typechecking, architecture boundaries, unit/integration tests, and production build all execute via documented standard scripts without hidden prerequisites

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
