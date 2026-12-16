## MODIFIED Requirements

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

### Requirement: Dividend remittance consistency repair aligns reportable income with remitted THB

`dividendSlice` SHALL provide `repairRemittanceData` and invoke consistency repair automatically during initial dividend loading and GAS hydration so every stored dividend remittance has `remitTHB`, `reportableIncomeTHB`, and capped `whtCreditTHB` derived accurately from its parent dividend's net/WHT figures and `remitFxRate` (`amountUSD * remitFxRate`).

#### Scenario: Legacy dividend remittance with mismatched reportableIncomeTHB is repaired

- **WHEN** stored dividends are loaded with a remittance whose `remitTHB`, `reportableIncomeTHB`, or `whtCreditTHB` disagrees with `amountUSD`, `remitFxRate`, and the parent dividend's `whtAmountUSD / netAmountUSD`
- **THEN** loading repairs the figures automatically and persists repaired records to `localStorage` when running locally
