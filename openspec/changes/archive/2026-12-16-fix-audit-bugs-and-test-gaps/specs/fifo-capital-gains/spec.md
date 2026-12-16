## MODIFIED Requirements

### Requirement: Trade inputs enforce field and date bounds

`TradeForm` and trade schemas SHALL uppercase and trim `symbol` (1–10 non-whitespace characters), require positive finite `quantity` up to `1,000,000`, require `priceUSD` between `0.0001` and `1,000,000`, validate strict calendar dates (`YYYY-MM-DD` representing a real calendar date), and restrict trade dates from 5 years prior (`DATE_LIMITS.MAX_PAST_YEARS`) up to local-timezone today (`YYYY-MM-DD`, expanding the minimum bound when editing an older existing trade so its stored date remains valid). `TradeForm` SHALL clear stale symbol-specific quantity validation errors when switching the selected `SELL` symbol. All form validation messages SHALL be localized via translation keys.

#### Scenario: Symbol is normalized to uppercase on submit

- **WHEN** the user submits a trade with symbol `" aapl "`
- **THEN** the stored trade carries `symbol: "AAPL"`
- **AND** whitespace-only symbols such as `"   "` are rejected

#### Scenario: Editing an existing trade older than 5 years keeps its date valid

- **WHEN** a stored trade dated more than 5 years ago is opened in `TradeForm`
- **THEN** the date input minimum bound extends back to that trade's date so editing does not fail date constraints

#### Scenario: Invalid calendar dates and UTC morning date drift are rejected

- **WHEN** a trade payload specifies `"2026-02-31"` or `"2026-13-01"`
- **THEN** schema validation rejects the invalid calendar date
- **AND** during 00:00–06:59 ICT (UTC+7), `TradeForm` defaults and allows the user's local calendar date rather than rejecting today based on UTC

#### Scenario: Switching SELL symbol clears stale quantity error

- **WHEN** a `SELL` quantity exceeding `AAPL` holdings sets a quantity validation error and the user switches the symbol dropdown to `MSFT` which holds sufficient shares
- **THEN** the stale `quantity` field error is cleared and submission is no longer stuck disabled

### Requirement: FIFO lots are isolated by symbol and provider in chronological order

`computeAllRealizedGains` SHALL sort trades chronologically by `date` (lexicographic `YYYY-MM-DD` comparison) with a deterministic `BUY`-before-`SELL` tie-breaker on identical dates, maintain separate FIFO queues keyed by trimmed uppercase `symbol|provider`, and derive provider breakdowns from `PROVIDER_OPTIONS`. A `SELL` trade SHALL consume lots only from the matching `symbol|provider` queue, never across providers, SHALL compute unit buy cost as `calculateBuyCostUSD(buy) / buy.quantity`, and SHALL apply a shared fractional-share epsilon (`QTY_EPSILON`) so IEEE 754 representation drift neither leaves phantom dust lots nor fails exact fractional sells.

#### Scenario: Same symbol at different providers uses separate lot queues

- **WHEN** 10 shares of `AAPL` are bought via `Dime` at `$100` and 10 shares of `AAPL` are bought via `Liberator` at `$120`, followed by a `SELL` of 5 shares via `Liberator`
- **THEN** the sale matches against the `Liberator` lot at `$120` cost basis and leaves the `Dime` lot untouched

#### Scenario: Partial lot consumption updates remaining quantity

- **WHEN** 10 shares are bought at `$100.10` unit cost, 5 more at `$120.20`, and 12 shares are sold
- **THEN** FIFO consumes all 10 shares from the first lot and 2 shares from the second lot (`buyCostBasisUSD = 1241.40`), leaving 3 shares in `remainingLots`

#### Scenario: Same-day BUY and SELL orders match regardless of input array order

- **WHEN** `[SELL 10 AAPL @ 2026-03-10, BUY 10 AAPL @ 2026-03-10]` are passed in reverse order
- **THEN** `BUY` precedes `SELL` on `2026-03-10` and `computeAllRealizedGains` matches the sale cleanly without throwing insufficient-lot errors

#### Scenario: Fractional-share floating-point sequences match cleanly without zombie dust

- **WHEN** trades are `BUY 0.3, SELL 0.1, SELL 0.2`, or `BUY 0.7, BUY 0.1, SELL 0.8`, or `BUY 0.1, BUY 0.1, BUY 0.6, SELL 0.8`, or `BUY 0.1, BUY 0.2, SELL 0.3`
- **THEN** `validateSellLots` and `computeAllRealizedGains` agree, all sells succeed without `Insufficient lots`, and zero dust lots remain in `remainingLots`

### Requirement: Selling more shares than available in the provider queue is rejected

`validateSellLots` and `processSellTrade` SHALL reject a `SELL` when `quantity` is non-finite/`<= 0` or when available remaining lots for `symbol|provider` fall below `sell.quantity - QTY_EPSILON`. `TradeForm` and `Dashboard` pre-flight validation SHALL use the same `QTY_EPSILON`, display clean formatted available quantities without raw IEEE 754 noise, exclude the trade being edited (`excludeTradeId`) when checking available lots, and verify the full candidate trade set still resolves all subsequent `SELL` trades via `computeAllRealizedGains`.

#### Scenario: Selling without sufficient lots is blocked

- **WHEN** a `SELL` requests 10 shares of `AAPL` via `Dime` while only 4 shares remain in `AAPL|Dime`
- **THEN** `validateSellLots` reports invalid with the available and requested quantities
- **AND** `processSellTrade` throws an insufficient-lots error if invoked directly

#### Scenario: Editing a BUY trade that breaks a later SELL is blocked

- **WHEN** the user attempts to reduce a `BUY` quantity below what a subsequent `SELL` requires
- **THEN** full-set FIFO pre-flight catches the conflict and blocks the update

#### Scenario: Non-finite SELL quantity is rejected

- **WHEN** `processSellTrade` or `validateSellLots` receives `quantity: NaN`
- **THEN** validation fails and `processSellTrade` throws rather than silently producing a gain without matching lots

## ADDED Requirements

### Requirement: Trades cannot be deleted when deletion breaks FIFO lots or orphans recorded remittances

The system SHALL block deleting a `BUY` trade when removing it causes any `SELL` trade to fail FIFO lot coverage, and SHALL block deleting a `SELL` trade that has one or more recorded remittances across UI, Redux store, sync queue, and GAS backend.

#### Scenario: Deleting a matched BUY trade is blocked without corrupting storage

- **WHEN** a user attempts to delete a `BUY` trade whose shares were consumed by an existing `SELL` trade
- **THEN** the UI displays a localized error toast, `localStorage` and Redux remain intact, and the GAS backend rejects the delete if invoked directly

#### Scenario: Deleting a SELL trade with recorded remittances is blocked

- **WHEN** a user attempts to delete a `SELL` trade that has one or more recorded remittances
- **THEN** the UI blocks deletion and informs the user to delete its remittances first
- **AND** the GAS backend also enforces or guards against leaving broken FIFO coverage or unvalidated orphans

### Requirement: Capital-gain remittance math guards float boundaries, non-finite inputs, and dust consistency

`fifoEngine` SHALL guard `validateRemittance` against 1-ULP IEEE 754 overshoots and `NaN`/non-finite inputs, clamp `remainingProceedsUSD` at `>= 0`, align `computeGainSummary` `unremittedUSD` with `> MONEY_TOLERANCE_USD` rows, add float tolerance to `notionalMismatchUSD`, and remove unused broken `computeTaxableGainsTHB`.

#### Scenario: Exact cent-rounded available amount passes 1-ULP float boundary

- **WHEN** `sellRevenueUSD` is `16.805` and `totalRemittedUSD` is `5.6` (`Available: $11.21`) and the user submits `11.21`
- **THEN** `validateRemittance` accepts `11.21` instead of rejecting due to `5.6 + 11.21` float overshoot
- **AND** `remainingProceedsUSD` clamps to `0` rather than `-0.005`

#### Scenario: Non-finite remittance amount is rejected

- **WHEN** `validateRemittance` receives `amountUSD: NaN` or `Infinity`
- **THEN** it returns `{ valid: false }` without mutating any gain totals

#### Scenario: Sub-tolerance dust balances do not leak into unremittedUSD without rows

- **WHEN** realized gains have remaining balances `<= MONEY_TOLERANCE_USD` (`0.005`)
- **THEN** `computeGainSummary` excludes them consistently from both `rows` and `unremittedUSD`

#### Scenario: Exact boundary notional difference does not falsely warn

- **WHEN** `quantity * priceUSD` differs from `grossAmountUSD` by exact `0.06` (`100.06 - 10 * 10`)
- **THEN** `notionalMismatchUSD` does not report a spurious mismatch due to IEEE 754 representation noise
