## MODIFIED Requirements

### Requirement: TradeForm shows conditional TAF fee and rejects rebate above total fees

`TradeForm` SHALL show `commissionUSD`, `vatUSD`, `exchangeFeeUSD`, and `commissionRebateUSD` inputs for both BUY and SELL, and SHALL show the `tafFeeUSD` input only when `SELL` is selected (enforcing `tafFeeUSD === 0` on `BUY`). Submitting or importing/persisting a trade whose `commissionRebateUSD` exceeds `commissionUSD + exchangeFeeUSD + tafFeeUSD + vatUSD` SHALL be rejected across `TradeForm`, Zod schemas (`src/validation/schemas.ts`), and the GAS backend (`gas-backend/src/ledgerService.ts`) so negative net buy costs (`buyCost < 0`) and `gainPercent > 1` cannot arise.

#### Scenario: TAF fee input toggles with trade type

- **WHEN** the user switches `TradeForm` from `BUY` to `SELL`
- **THEN** the `tafFeeUSD` input becomes visible
- **AND** switching back to `BUY` hides the `tafFeeUSD` input and clears/zeros `tafFeeUSD`

#### Scenario: Rebate exceeding total fees is rejected

- **WHEN** total fees (`commissionUSD + exchangeFeeUSD + tafFeeUSD + vatUSD`) equal `2.00` and `commissionRebateUSD` is `3.00` (or `BUY` carries `tafFeeUSD > 0`)
- **THEN** `TradeForm`, `tradeTransactionSchema`, and GAS `validateTradePayload` all reject the trade
