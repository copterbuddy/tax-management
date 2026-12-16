## MODIFIED Requirements

### Requirement: Quality gates run before any GAS deployment

Every push to `dev` or `main` SHALL execute `npm ci`, `npm test`, `npm run lint`, TypeScript typechecking for both frontend and `gas-backend/` (`tsc --noEmit -p gas-backend/tsconfig.json`), `npm run build`, and `npm run test:e2e` (Playwright desktop, tablet, and mobile tests against the built web app) in a verification job, and deployment jobs SHALL NOT start unless all verification checks pass. Production (`main`) deployments SHALL also fail preflight if `PASSWORD_RESET_MODE` is configured to `DIRECT`.

#### Scenario: Failing test blocks deployment

- **WHEN** a commit is pushed to `dev` or `main` and `npm test`, `npm run lint`, or `tsc --noEmit -p gas-backend/tsconfig.json` exits non-zero
- **THEN** the verification job fails and neither `deploy-dev` nor `deploy-prd` runs

#### Scenario: Failing E2E smoke check blocks deployment

- **WHEN** `npm run build` or `npm run test:e2e` exits non-zero, or `deploy-prd` detects `PASSWORD_RESET_MODE=DIRECT`
- **THEN** the pipeline fails before pushing or updating the PRD deployment
