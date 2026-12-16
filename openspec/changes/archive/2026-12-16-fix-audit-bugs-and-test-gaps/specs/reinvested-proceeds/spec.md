## MODIFIED Requirements

### Requirement: A realized gain records proceeds spent on another offshore purchase

Each realized gain SHALL be able to carry an optional USD amount describing how much of its own sale proceeds was spent on another offshore purchase rather than returned to Thailand, plus an optional free-text note. The reinvested amount is entered by the user, applies to one sell trade, and an absent or empty value SHALL read as zero. Clearing `reinvestedUSD` to `0` (`applyReinvestedAmount(gain, 0)`) SHALL always succeed even on an over-remitted gain, and clearing a gain note (`withNote(gain, '')`) SHALL delete the note across both local and `syncQueue` execution.

#### Scenario: Amount is recorded against a gain

- **WHEN** the user records a reinvested amount for a sell trade's realized gain
- **THEN** that gain carries the amount, and the amount survives adding, editing or deleting other trades and survives reloading the application

#### Scenario: Clearing reinvested amount and gain note succeeds on any gain

- **WHEN** `applyReinvestedAmount(gain, 0)` is called on a gain whose `totalRemittedUSD > sellRevenueUSD`, or `withNote(gain, '')` / `syncQueue` clears a gain note
- **THEN** `reinvestedUSD` resets to `undefined` without throwing and `note` is removed across both local and GAS state

#### Scenario: No amount is recorded

- **WHEN** a gain has no reinvested amount
- **THEN** the gain behaves exactly as it does when the amount is zero

#### Scenario: Amount cannot exceed what is still available

- **WHEN** the user records a reinvested amount larger than the gain's available balance
- **THEN** the amount is not recorded and a translated message states the largest amount that can be recorded

#### Scenario: Deleting the sale removes its recorded amount

- **WHEN** the sell trade behind a gain with a recorded amount is deleted
- **THEN** the recorded amount is deleted with that sale and no other gain is affected

### Requirement: A sale's available balance excludes remitted and reinvested proceeds

The available balance of a sale SHALL be its revenue minus the total already remitted minus the amount recorded as reinvested. During `recomputeGains` and GAS hydration, real applied remittances SHALL be replayed **before** applying stored `reinvestedUSD` so shrinking a sale never turns real bank remittances `unapplied: true`, and any `reinvestedUSD` exceeding post-remittance remaining proceeds SHALL be explicitly clamped/adjusted or surfaced rather than silently desynchronizing from GAS `sale_metadata`.

#### Scenario: Balance falls by the reinvested amount

- **WHEN** a gain with revenue R, remitted M and a recorded reinvested amount of X is inspected
- **THEN** its available balance is R − M − X, and that is the balance shown wherever the gain's remaining proceeds are displayed

#### Scenario: Shrinking a sale preserves applied remittances ahead of reinvestedUSD

- **WHEN** a `$999` sale has `$600` remitted and `$300` reinvested, and the sell trade is updated to `$700` revenue
- **THEN** recomputing replays the `$600` remittance first so it stays applied (`taxableGainTHB` remains accurate) rather than reserving `$300` reinvested first and zeroing the remittance

#### Scenario: Remitting reduces the balance

- **WHEN** a remittance is recorded against a gain that also has a reinvested amount
- **THEN** the available balance falls by the remitted amount and is never reduced twice for the same proceeds

### Requirement: The mark-reinvested dialog accepts any amount up to the balance it displays

`MarkReinvestedDialog` SHALL use `<form noValidate>` with `step="any"` on its USD input, SHALL validate the entered amount in whole cents against the displayed remaining balance it prefills, and SHALL add additional partial reinvestments onto existing `reinvestedUSD` (or expose total editing cleanly) so a second partial reinvestment never overwrites prior reinvested proceeds or traps funds in limbo.

#### Scenario: A balance carrying float noise still submits its prefilled amount

- **WHEN** the outstanding balance is `0.30000000000000004`, displayed and prefilled as `0.30`, and the user submits without editing
- **THEN** the amount is accepted and recorded cleanly

#### Scenario: Repeated partial reinvestments accumulate without overwriting prior reinvested proceeds

- **WHEN** a `$1,000` sale with `$0` remitted has `$400` marked reinvested (`$600` remaining) and the user opens `MarkReinvestedDialog` again and confirms `$600` (or `$300`)
- **THEN** the stored `reinvestedUSD` becomes `$1,000` (`$0` remaining, clearing the row) or `$700` (`$300` remaining), never overwriting `$400` down to `$600` or `$300`

#### Scenario: One cent above the displayed balance is refused

- **WHEN** the displayed balance is `0.30` and the user enters `0.31`
- **THEN** the form refuses to submit and the message names the balance as `0.30`

#### Scenario: A typed amount equal to the displayed balance is accepted

- **WHEN** the displayed balance is `146.43` and the user types `146.43`
- **THEN** the amount is accepted and recorded

#### Scenario: Refusal uses the amount the user can see

- **WHEN** any amount is refused
- **THEN** the message shows the displayed balance, never a longer unrounded figure

### Requirement: A refused reinvested record is reported to the user

When a reinvested amount cannot be recorded — in either local mode or GAS optimistic mode — the system SHALL validate the cap before sending remote writes, SHALL leave every stored and remote figure untouched, SHALL NOT wipe active `ledgerError` notices during unrelated GAS hydrations, and SHALL show a dismissible message on the Trades tab in the active language until dismissed or superseded by a valid reinvested save or trade import.

#### Scenario: A refused record changes nothing

- **WHEN** a submitted reinvested amount exceeds the sale's available balance at the moment it is applied (including via GAS `syncQueue`)
- **THEN** the sale's gain, its remaining balance, the outstanding list, every tax year summary, and GAS `sale_metadata` are unchanged

#### Scenario: The refusal is visible on the Trades tab

- **WHEN** a submitted amount is refused
- **THEN** a message appears on the Trades tab near the outstanding list, the dialog closes, and unrelated GAS sync completions do not clear the active `ledgerError`

#### Scenario: The user can dismiss the message

- **WHEN** the message is showing and the user dismisses it
- **THEN** the message disappears and no stored figure changes

#### Scenario: A later successful record clears the message

- **WHEN** the message is showing and a subsequent amount is recorded successfully
- **THEN** the message disappears without a separate dismissal

#### Scenario: A successful import clears a stale message

- **WHEN** the message is showing and the user imports a trade list that is applied
- **THEN** the message disappears without a separate dismissal and no stale text remains

#### Scenario: The message speaks the interface language

- **WHEN** the interface language is Thai
- **THEN** the message and its dismiss control appear in Thai, and in English when the language is English

#### Scenario: The message belongs to the Trades tab

- **WHEN** the message is showing and the user opens the Dividend or Remittances tab
- **THEN** no such message is rendered there

#### Scenario: The refusal is not a blocking alert

- **WHEN** a submitted amount is refused
- **THEN** the message is inline, with no blocking browser alert and no auto-dismissing notification

#### Scenario: A stale message does not survive a reload

- **WHEN** the app is reloaded after a refusal
- **THEN** no refusal message is shown until another refusal occurs
