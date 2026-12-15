## MODIFIED Requirements

### Requirement: RemittanceLog displays all capital-gain remittances filtered by remittance year

`RemittanceLog` SHALL flatten remittances across all `RealizedGainResult` entries, filter them by the synchronized header Global Tax Year prop (instead of local resetting year state), sort newest-first by `remitDate` by default while supporting user-selectable column sorting (`.is-sorted` / `aria-sort`), display date, symbol, provider, USD amount, live-computed THB amount (`amountUSD * fxRateTHB`), FX rate, gain percentage, live-computed taxable THB (`amountUSD * gainPercent * fxRateTHB`), notes, document attachment action, and edit/delete actions, and render a paired desktop table (`>= 640px`) and mobile `.trade-cards` view + counted totals summary bar (`<= 639px`) with full `pendingEntityKeys` guard parity.

#### Scenario: Remittances follow synchronized global tax year and render mobile cards below 640px

- **WHEN** the global tax year is `2026` and `RemittanceLog` renders on mobile (`390x844`)
- **THEN** only `2026` remittances appear, sorted newest-first by default
- **AND** `.trade-cards` and the counted totals summary bar are visible while `.trade-table` is hidden

### Requirement: RemitForm previews THB impact and supports full-remaining shortcut

`RemitForm` SHALL render inside `BaseDialog`, list sales with positive `remainingProceedsUSD` (plus the target sale when editing an existing remittance), use empty placeholders with `inputMode="decimal"` rather than literal `0` defaults, offer a shortcut button to fill `remainingProceedsUSD`, and display a compact 3-column live summary strip showing remitted USD, gain/cost split, and taxable THB whenever positive USD amount and FX rate are entered.

#### Scenario: RemitForm displays compact 3-column live preview and decimal inputs

- **WHEN** `RemitForm` opens and the user enters a positive USD amount and FX rate
- **THEN** numeric inputs accept typing without deleting a leading `0` and use `inputMode="decimal"`
- **AND** the compact 3-column summary bar displays remitted USD, gain/cost split, and taxable THB
