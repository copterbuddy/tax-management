# shared-rpc-contracts Specification

## Purpose

Establishes `@tax/contracts` (`packages/contracts`) as the single source of truth for all 27 RPC actions, request/response DTOs, typed `ApiClient` mutation signatures, compile-time backend router exhaustiveness, and zero-dependency cross-layer validation parity between web and Google Apps Script V8.

## Requirements

### Requirement: Single RPC ActionMap governs all 27 backend actions and typed client responses

`@tax/contracts` SHALL organize `ActionMap`, DTOs, and runtime validators into domain-scoped modules (`common.ts`, `auth.ts`, `bootstrap.ts`, `trades.ts`, `remittances.ts`, `dividends.ts`, `filing.ts`) re-exported through `packages/contracts/src/index.ts`. `apps/gas-backend/src/router.ts` SHALL compose domain-scoped route handler tables (`authRoutes`, `tradesRoutes`, `remittanceRoutes`, `dividendRoutes`, `filingRoutes`) while preserving compile-time exhaustiveness over `ActionMap`.

#### Scenario: Adding an RPC action touches only the owning domain contract and backend route module

- **WHEN** a squad inspects `packages/contracts/src/` and `apps/gas-backend/src/`
- **THEN** actions, DTOs, validators, and backend route handlers are partitioned by domain (`auth`, `trades`, `remittances`, `dividends`, `filing`) and `router.ts` still enforces compile-time exhaustiveness over all 27 `ActionMap` keys

### Requirement: Cross-layer validation rules maintain exact mathematical and date parity

`@tax/contracts` and `@tax/domain` SHALL provide shared zero-dependency validation predicates consumed by both `apps/web` and `apps/gas-backend`, enforcing identical `MONEY_TOLERANCE_USD + FLOAT_EPS` bounds, `year >= VALIDATION.EARLIEST_YEAR` (`2000`), `isHttpOrHttpsUrl`, WHT/net arithmetic consistency, and separation between raw persistence DTOs (`DividendInput`) and computed view models (`DividendView`).

#### Scenario: Frontend schemas and GAS backend agree on year bounds, WHT arithmetic, and float tolerance

- **WHEN** a payload with date `1999-12-31`, mismatched `whtAmountUSD` (`gross * whtRate / 100`) or `netAmountUSD` (`gross - wht`), or a boundary remittance within `MONEY_TOLERANCE_USD + FLOAT_EPS` is validated on client and server
- **THEN** both layers produce identical accept/reject decisions with zero cent-boundary or date-range drift
