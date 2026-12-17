# shared-rpc-contracts Specification

## Purpose

Establishes `@tax/contracts` (`packages/contracts`) as the single source of truth for all 27 RPC actions, request/response DTOs, typed `ApiClient` mutation signatures, compile-time backend router exhaustiveness, and zero-dependency cross-layer validation parity between web and Google Apps Script V8.

## ADDED Requirements

### Requirement: Single RPC ActionMap governs all 27 backend actions and typed client responses

`@tax/contracts` SHALL export one canonical `ActionMap` for all 27 RPC actions with request/response DTOs and zero-dependency runtime validators. `apps/gas-backend` `router.ts` SHALL enforce compile-time exhaustiveness over `ActionMap`, `apps/web` `ApiClient` SHALL return typed `ApiResponse<T>` for all 20 mutations (never `unknown`), and `packages/contracts` SHALL declare zero external runtime npm dependencies.

#### Scenario: Missing backend handler fails compile-time exhaustiveness check

- **WHEN** a new action key is added to `ActionMap` in `@tax/contracts` without a matching route handler in `apps/gas-backend` `router.ts`
- **THEN** TypeScript fails compilation on the exhaustive router mapping

#### Scenario: Client mutation callers receive typed response payloads

- **WHEN** web code calls any of the 20 `ApiClient` mutation methods (such as `tradesImportBulk`, `tradesDelete`, or `yearLocksLock`)
- **THEN** the TypeScript return type resolves to the exact typed response payload from `@tax/contracts` rather than `unknown`

### Requirement: Cross-layer validation rules maintain exact mathematical and date parity

`@tax/contracts` and `@tax/domain` SHALL provide shared zero-dependency validation predicates consumed by both `apps/web` and `apps/gas-backend`, enforcing identical `MONEY_TOLERANCE_USD + FLOAT_EPS` bounds, `year >= VALIDATION.EARLIEST_YEAR` (`2000`), `isHttpOrHttpsUrl`, WHT/net arithmetic consistency, and separation between raw persistence DTOs (`DividendInput`) and computed view models (`DividendView`).

#### Scenario: Frontend schemas and GAS backend agree on year bounds, WHT arithmetic, and float tolerance

- **WHEN** a payload with date `1999-12-31`, mismatched `whtAmountUSD` (`gross * whtRate / 100`) or `netAmountUSD` (`gross - wht`), or a boundary remittance within `MONEY_TOLERANCE_USD + FLOAT_EPS` is validated on client and server
- **THEN** both layers produce identical accept/reject decisions with zero cent-boundary or date-range drift
