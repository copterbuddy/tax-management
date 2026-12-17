# local-storage-persistence Specification

## Purpose

Defines client-side `localStorage` persistence, Zod schema fallback recovery on corrupted storage, legacy trade data migrations on load, and dividend remittance consistency repair (`src/store/tradeSlice.ts`, `src/store/dividendSlice.ts`, `src/store/filingSlice.ts`, `src/validation/schemas.ts`).

## Requirements

### Requirement: Domain data is persisted in localStorage under dedicated keys

Outside GAS, domain state SHALL persist under `tax_tracker_trades`, `tax_tracker_gains`, `tax_tracker_dividends`, and `tax_tracker_year_locks` via Redux `createListenerMiddleware` backed by `shared/lib/storage.ts` (never inside pure slice reducers). Inside GAS, single-record mutations sync sequentially via the queue while bulk actions stay drain-then-blocking, keeping only UI preferences (`tax_tracker_theme`, `tax_tracker_density`, `lang`) in `localStorage`.

#### Scenario: Trade and dividend writes update localStorage immediately

- **WHEN** running outside Google Apps Script and a trade, remittance, dividend, or year lock is added, updated, or deleted
- **THEN** the pure slice reducer updates Redux state without direct `localStorage.setItem` I/O, and the persistence listener middleware writes the updated array or lock map via `shared/lib/storage.ts`

#### Scenario: Domain writes persist to GAS backend with wait-for-server confirmation in GAS runtime

- **WHEN** running inside Google Apps Script and an authenticated user submits a bulk import or clear-all ledger mutation
- **THEN** the client drains pending sync operations, dispatches the GAS RPC action, shows a busy state until `{ ok: true }`, and updates Redux state without storing domain ledger records in `localStorage`

#### Scenario: Failed GAS write preserves previous Redux state and notifies user

- **WHEN** running inside Google Apps Script and a blocking bulk import or clear-all mutation returns `{ ok: false }` (such as `LOCK_TIMEOUT` or `VALIDATION_ERROR`)
- **THEN** the previous confirmed Redux ledger state remains intact and an error notice is displayed so the user can retry

#### Scenario: Single-record GAS writes apply optimistically and sync sequentially

- **WHEN** running inside Google Apps Script and an authenticated user submits a single-record trade, remittance, dividend, or year lock mutation
- **THEN** the modal closes immediately, Redux state and recomputed FIFO/dividend totals update optimistically without storing domain records in `localStorage`, and a serialized FIFO background queue persists the change to the GAS backend

#### Scenario: Failed single-record GAS write rolls back optimistic state and notifies user via error dialog

- **WHEN** running inside Google Apps Script and a queued single-record mutation fails definitively (or fails `bootstrap.loadAll` reconciliation after a transport failure)
- **THEN** Redux state rolls back to the confirmed snapshot replayed without the failed operation (and invalidated dependents), preserves active tax years, and displays a blocking error recovery dialog with retry and close actions

#### Scenario: Slice reducers remain pure while listener middleware persists local mutations

- **WHEN** slice reducers are invoked directly in unit tests or outside GAS
- **THEN** reducers perform zero `localStorage.setItem` side effects and preference keys (`tax_tracker_theme`, `tax_tracker_density`, `lang`) also route through `shared/lib/storage.ts`

### Requirement: Invalid or corrupted localStorage payloads fall back safely without throwing

Reading trades, gains, dividends, or year locks from `localStorage` SHALL parse JSON inside `try/catch` and validate each entry individually via Zod (`tradeTransactionSchema`, `realizedGainSchema`, `dividendRecordSchema`, and a year-lock map schema) so a single malformed record logs a warning and is skipped/repaired instead of wiping the entire stored array to `[]`. Mutating actions in `tradeSlice` SHALL compute and validate FIFO **before** writing `localStorage`, initial store creation (`buildInitialState`) SHALL catch initialization errors safely, local bulk imports SHALL deduplicate by record ID, and persisted capital-gain remittances SHALL enforce finite positive `fxRateTHB > 0` matching form validation.

#### Scenario: Corrupted JSON in localStorage does not crash app initialization

- **WHEN** `localStorage` contains malformed JSON or an array with one corrupted item alongside valid records
- **THEN** malformed JSON falls back to `[]` (or `{}` for locks) without throwing, and valid items in partially corrupted arrays survive without being wiped

#### Scenario: Failed FIFO mutation never leaves poisoned localStorage

- **WHEN** a trade mutation (such as deleting a matched `BUY` or editing quantities) throws a FIFO error
- **THEN** `localStorage['tax_tracker_trades']` is NOT written before `recomputeGains` succeeds, and subsequent reloads boot cleanly

#### Scenario: Local trade and dividend imports deduplicate duplicate IDs

- **WHEN** an imported file contains duplicate trade IDs or duplicate dividend IDs
- **THEN** only one normalized record per ID enters Redux and `localStorage`, preventing doubled remittances

### Requirement: Legacy trades are migrated and crypto trades are filtered on load

When loading trades from `localStorage` or hydrating GAS trades, `tradeSlice` SHALL execute `filterCrypto` **before** `migrateTrade`, and `migrateTrade` **before** Zod schema validation: dropping legacy trades where `assetType === 'CRYPTO'` while `assetType` is still present, defaulting missing `provider` to `'Dime'`, removing deprecated `assetType` and `fxRateTHB` fields, and defaulting undefined `exchangeFeeUSD`, `tafFeeUSD`, `commissionRebateUSD`, and `vatUSD` to `0`.

#### Scenario: Legacy trade without provider or new fee fields is upgraded

- **WHEN** `loadTrades()` reads stored trades containing a valid trade plus a legacy trade lacking `provider`, `exchangeFeeUSD`, `tafFeeUSD`, `commissionRebateUSD`, and `vatUSD` and carrying legacy `fxRateTHB`
- **THEN** `migrateTrade` runs before schema validation so both trades load cleanly with `provider: 'Dime'`, missing fees defaulted to `0`, and `fxRateTHB` stripped

#### Scenario: Legacy CRYPTO trade is excluded on load

- **WHEN** stored trades (or GAS hydrated trades) contain an entry with `assetType: 'CRYPTO'` alongside stock trades
- **THEN** `filterCrypto` runs before `migrateTrade` and Zod stripping, dropping the `'CRYPTO'` entry and keeping only the stock trades

### Requirement: Trade summaries are recomputed from trades and gains on every mutation

`tradeSlice` SHALL never rely on stale cached summaries: on initial load and on every trade/remittance/reinvested mutation, it SHALL recompute `gains`, `remainingLots`, and `taxSummaries` directly via `fifoEngine` while preserving user-recorded remittances, reinvested amounts, and gain notes for matching sales.

#### Scenario: Recomputing after trade edit preserves sale metadata

- **WHEN** a trade is added or updated
- **THEN** `taxSummaries` and `remainingLots` are recomputed across all available years

### Requirement: Dividend remittance consistency repair aligns reportable income with remitted THB

`dividendSlice` SHALL provide `repairRemittanceData` and invoke consistency repair automatically during initial dividend loading and GAS hydration so every stored dividend remittance has `remitTHB`, `reportableIncomeTHB`, and capped `whtCreditTHB` derived accurately from its parent dividend's net/WHT figures and `remitFxRate` (`amountUSD * remitFxRate`).

#### Scenario: Legacy dividend remittance with mismatched reportableIncomeTHB is repaired

- **WHEN** stored dividends are loaded with a remittance whose `remitTHB`, `reportableIncomeTHB`, or `whtCreditTHB` disagrees with `amountUSD`, `remitFxRate`, and the parent dividend's `whtAmountUSD / netAmountUSD`
- **THEN** loading repairs the figures automatically and persists repaired records to `localStorage` when running locally
