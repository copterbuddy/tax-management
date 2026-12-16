# reinvested-proceeds Specification

## Purpose

Lets a realized gain record the part of its proceeds that was spent on another offshore purchase before
any money returned to Thailand, so those proceeds stop being reported as unreturned cash while remaining
fully accounted for in the tax record.

## Requirements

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

### Requirement: A remittance above the available balance is refused

A remittance against a gain SHALL be refused when its amount exceeds the gain's available balance by more
than the application's shared money tolerance, and the refusal SHALL leave the stored tax figures
unchanged.

#### Scenario: Remittance equal to the balance is accepted

- **WHEN** the user records a remittance equal to the gain's available balance
- **THEN** the remittance is stored and the balance becomes zero

#### Scenario: Remittance of proceeds already recorded as reinvested is refused

- **WHEN** the user tries to remit an amount that is only available as reinvested proceeds
- **THEN** the remittance is refused and the refusal reports the available balance

### Requirement: Outstanding proceeds are summed from per-gain clamped amounts

The outstanding-proceeds figure for a tax year SHALL be the sum, over the realized gains whose sell date
falls in that year, of the larger of zero and revenue minus remitted minus reinvested. Each gain SHALL be
clamped on its own, so one gain cannot reduce another gain's outstanding balance. The tax year's total
reinvested amount SHALL be reported alongside it.

#### Scenario: Reinvested proceeds are not outstanding

- **WHEN** a gain's revenue is fully covered by remittances and recorded reinvested proceeds
- **THEN** that gain contributes nothing to the outstanding figure

#### Scenario: A sale with no remittances is outstanding

- **WHEN** a sale in the tax year has no remittances at all
- **THEN** its whole available balance contributes to the outstanding figure

#### Scenario: A sale remitted in a later year is settled

- **WHEN** a sale in the tax year was fully remitted in the following year
- **THEN** its balance for the sell year is zero and it contributes nothing to that year's outstanding figure

#### Scenario: Other figures keep the remittance-year basis

- **WHEN** the outstanding figure is reported alongside the year's remitted total and estimated tax
- **THEN** those two figures count every remittance dated in that tax year, including one whose sale happened in
  an earlier year, and exclude a remittance dated in another year

#### Scenario: Partly returned proceeds stay outstanding

- **WHEN** a gain's revenue is partly remitted and partly recorded as reinvested, leaving a remainder
- **THEN** only the remainder contributes to the outstanding figure

#### Scenario: One over-recorded gain cannot mask another

- **WHEN** one gain records more remitted and reinvested proceeds than its revenue while another gain in the same
  year has an unremitted remainder
- **THEN** the over-recorded gain contributes zero and the other gain's remainder is still reported

### Requirement: The Trades tab lists gains that still have an outstanding balance

The Trades tab SHALL list every realized gain whose sell date falls in the selected tax year and whose
available balance is greater than zero, showing enough of each gain to recognise it and offering the two
actions that resolve it. A sale with no remittances SHALL be listed.

#### Scenario: A gain with a balance is listed

- **WHEN** a gain in the selected tax year has an available balance greater than zero
- **THEN** it appears in the outstanding list with its identifying details and its outstanding amount

#### Scenario: A fully reinvested sale is reachable

- **WHEN** a sale in the tax year has no remittances and all of its proceeds recorded as reinvested
- **THEN** it is listed until its full balance is covered, so the amount can be corrected or part-remitted later

#### Scenario: A resolved gain is not listed

- **WHEN** a gain's available balance is zero or less
- **THEN** it does not appear in the outstanding list

#### Scenario: The list follows the tax year

- **WHEN** the user selects a different tax year
- **THEN** the outstanding list shows only the gains of that year

### Requirement: The outstanding view covers the sales of one year only

The outstanding figure and the outstanding list SHALL be a current-balance view of the gains sold in the
selected tax year. A gain from an earlier year that still has a balance SHALL NOT appear in a later year's
figure or list, and no copy SHALL claim the figure is the complete outstanding total across all years.

#### Scenario: An earlier year's outstanding sale is absent from a later year

- **WHEN** a sale dated 2025 still has an unremitted balance and the user selects 2026
- **THEN** the 2026 outstanding figure and list do not contain it

#### Scenario: The sale's own year still shows it

- **WHEN** the user selects 2025
- **THEN** that sale appears in the 2025 outstanding list with its current balance, whatever has been remitted
  since

#### Scenario: The list names the sell year it covers

- **WHEN** the outstanding list renders for a tax year
- **THEN** its heading states the year whose sales it covers

#### Scenario: Copy does not claim a cross-year total

- **WHEN** the outstanding figure's title, subtitle and tooltip are inspected in either language
- **THEN** none of them claims to total all outstanding proceeds across every year

### Requirement: Each outstanding gain offers remit and mark-reinvested actions

Every row of the outstanding list SHALL offer a remit action that opens the existing remittance form with
that gain already selected, and a mark-reinvested action that opens a dialog prefilled with the gain's full
outstanding balance and editable down. The dialog SHALL NOT accept an amount above the outstanding balance.

#### Scenario: Remit action preselects the gain

- **WHEN** the user chooses the remit action on an outstanding row
- **THEN** the remittance form opens with that sell trade already selected

#### Scenario: Mark-reinvested dialog is prefilled

- **WHEN** the user chooses the mark-reinvested action on a row with outstanding balance B
- **THEN** the dialog opens with the amount field set to B and accepts a smaller positive amount

#### Scenario: Reducing the amount leaves a remainder

- **WHEN** the user records a reinvested amount smaller than the outstanding balance
- **THEN** the remainder stays in the outstanding list and can be remitted later

#### Scenario: Full amount clears the row

- **WHEN** the user records a reinvested amount equal to the outstanding balance
- **THEN** the row leaves the outstanding list and the outstanding figure on the card falls by that amount

### Requirement: Recording reinvested proceeds changes no tax figure

Recording a reinvested amount SHALL NOT alter the taxable gain of any year, the gain proportion of a sale,
the FIFO matching of lots, or any exchange-rate handling. Only gains remitted to Thailand remain taxable.

#### Scenario: Taxable gain is unchanged

- **WHEN** a reinvested amount is recorded against a gain that already has remittances
- **THEN** the year's taxable gain in THB is exactly what it was before the amount was recorded

#### Scenario: Reinvested proceeds are not taxable income

- **WHEN** a gain is fully recorded as reinvested and has no remittances in the year
- **THEN** it adds nothing to the year's taxable gain

#### Scenario: The tax basis stays the remittance year

- **WHEN** a remittance is dated in the tax year
- **THEN** it still counts toward that year's remitted total and estimated tax even if its sale happened in an
  earlier year

### Requirement: Records without a reinvested amount behave exactly as before

The reinvested amount SHALL be an optional part of a stored gain. Loading data that predates it SHALL
succeed unchanged, with no migration, no backfill and no change to how existing records are stored or
interpreted.

#### Scenario: Existing stored data loads unchanged

- **WHEN** the application loads gains stored before this capability existed
- **THEN** they load without error and each is treated as having a reinvested amount of zero

#### Scenario: Storage location is unchanged

- **WHEN** gains are saved after a reinvested amount is recorded
- **THEN** they are saved where they were saved before, with the amount added to each gain record

#### Scenario: Previously valid remittances stay valid

- **WHEN** a stored remittance was accepted before this capability existed
- **THEN** it is still accepted and still counted after it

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
