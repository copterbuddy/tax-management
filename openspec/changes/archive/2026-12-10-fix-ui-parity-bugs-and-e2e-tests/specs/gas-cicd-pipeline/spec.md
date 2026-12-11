## MODIFIED Requirements

### Requirement: Quality gates run before any GAS deployment

Every push to `dev` or `main` SHALL execute `npm ci`, `npm test`, `npm run lint`, `npm run build`, and `npm run test:e2e` (Playwright desktop and mobile smoke tests against the built web app) in a verification job, and deployment jobs SHALL NOT start unless all verification checks pass.

#### Scenario: Failing test blocks deployment

- **WHEN** a commit is pushed to `dev` or `main` and `npm test` or `npm run lint` exits non-zero
- **THEN** the verification job fails and neither `deploy-dev` nor `deploy-prd` runs

#### Scenario: Failing E2E smoke check blocks deployment

- **WHEN** a commit is pushed to `dev` or `main` and `npm run build` or `npm run test:e2e` exits non-zero
- **THEN** the verification job fails and neither `deploy-dev` nor `deploy-prd` runs
