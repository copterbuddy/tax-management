# shared-rpc-contracts Delta

## MODIFIED Requirements

### Requirement: Single RPC ActionMap governs all 27 backend actions and typed client responses

`@tax/contracts` SHALL organize `ActionMap`, DTOs, and runtime validators into domain-scoped modules (`common.ts`, `auth.ts`, `bootstrap.ts`, `trades.ts`, `remittances.ts`, `dividends.ts`, `filing.ts`) re-exported through `packages/contracts/src/index.ts`. `apps/gas-backend/src/router.ts` SHALL compose domain-scoped route handler tables (`authRoutes`, `tradesRoutes`, `remittanceRoutes`, `dividendRoutes`, `filingRoutes`) while preserving compile-time exhaustiveness over `ActionMap`.

#### Scenario: Adding an RPC action touches only the owning domain contract and backend route module

- **WHEN** a squad inspects `packages/contracts/src/` and `apps/gas-backend/src/`
- **THEN** actions, DTOs, validators, and backend route handlers are partitioned by domain (`auth`, `trades`, `remittances`, `dividends`, `filing`) and `router.ts` still enforces compile-time exhaustiveness over all 27 `ActionMap` keys
