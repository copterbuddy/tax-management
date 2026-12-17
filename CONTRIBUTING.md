# Contributing to `tax-management`

## Development Workflow

1. Use Node.js `22` (`nvm use`).
2. Install dependencies with `npm ci`.
3. Install git hooks (`npx lefthook install`) so formatting, linting, and commit message checks run automatically.
4. Follow **Test-Driven Development (TDD)**: write failing `*.spec.ts(x)` tests first, implement the minimal fix/feature, and refactor while keeping tests green.
5. Run `npm run verify` and `npm run test:e2e` before requesting review.

## Commit & Pull Request Conventions

- Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`, `ci:`).
- Target `dev` for feature/fix PRs; `main` is reserved for verified releases from `dev`.
- Keep PRs scoped to a single domain or task; tag the relevant squad owners from `.github/CODEOWNERS`.
- Never commit `.env*`, `.clasprc.json`, `.clasp.json`, or live Google Sheet/Script IDs.
