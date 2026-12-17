# fifo-capital-gains Delta

## MODIFIED Requirements

### Requirement: FIFO lots are isolated by symbol and provider in chronological order

`computeAllRealizedGains` SHALL sort trades deterministically by `(date, type === 'BUY' ? -1 : 1, id)`, maintain separate FIFO queues keyed by trimmed uppercase `symbol|provider`, derive provider breakdowns from `PROVIDER_OPTIONS`, and apply `QTY_EPSILON` to avoid float dust. UI views (`TradeTable` and `TradesTab`) SHALL read memoized realized gains without render-time recalculation and render formatted USD currency cleanly.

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

#### Scenario: Same-day BUY trades consume in deterministic id order regardless of array order

- **WHEN** two `BUY` trades on the same date for the same `symbol|provider` have different costs and are passed in reversed input array orders before a partial `SELL`
- **THEN** `computeAllRealizedGains` produces identical `buyCostBasisUSD` and `gainUSD` ordered deterministically by `(date, type, id)`

#### Scenario: TradeTable reads memoized gains and TradesTab renders formatted provider USD totals

- **WHEN** `TradesTab` and `TradeTable` render multiple BUY/SELL rows and provider breakdowns
- **THEN** `TradeTable` does not invoke `computeAllRealizedGains` during render and `TradesTab` renders formatted USD values without literal `{formatUsd(...)}` text
