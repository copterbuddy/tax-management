## MODIFIED Requirements

### Requirement: One shared rule set decides acceptance for both the form and storage

The decision to accept a remittance SHALL be produced by a single shared rule set used across UI forms (`RemitForm`, `DividendRemitForm`), Zod schemas (`src/validation/schemas.ts`), Redux stores, `syncQueue`, and GAS backend (`gas-backend/src/ledgerService.ts`) so no layer can disagree, drop data on reload, or roll back unexpectedly. The money tolerance and float epsilon SHALL be defined in one place and applied identically by every check. Both forms and storage SHALL accept any finite positive FX rate (`fx > 0`), while the forms SHALL display a non-blocking soft warning whenever FX lies outside `20–50` THB/USD. `RemitForm` in edit mode SHALL lock `#remit-trade` to the remittance's original sell trade, exclude `unapplied: true` amounts from prior applied totals, include the remittance's own applied amount in `effectiveRemaining` and Quick-fill, and all remittance validation copy SHALL be localized.

#### Scenario: Form and storage agree on rejection

- **WHEN** a remittance fails the shared rule set in the form (non-positive, non-finite, over-balance, or `remitDate < parentDate`)
- **THEN** Redux, `syncQueue`, and the GAS backend reject the same remittance for the same reason

#### Scenario: Out-of-band positive FX rate warns softly and survives reload and GAS sync

- **WHEN** a user submits a capital-gain or dividend remittance with FX rate `52.50` (`> 0`, outside `20–50`)
- **THEN** the form displays a non-blocking warning while permitting submission, and the stored record survives reload in `localStorage` and saves cleanly on GAS without rollback

#### Scenario: RemitForm edit mode locks sale selector, fixes Quick-fill, and handles unapplied remittances

- **WHEN** `RemitForm` edits an existing `$300` applied remittance on a `$500` sale (or edits an `unapplied: true` remittance)
- **THEN** `#remit-trade` is disabled/locked so cross-sale reassignment cannot bypass limits or cause local-vs-GAS divergence, Quick-fill and Remaining reflect the editable ceiling (`$500` for the applied example), and an `unapplied` edit never subtracts its own amount from `totalRemittedUSD`

#### Scenario: Amount within tolerance of the remaining proceeds is accepted

- **WHEN** the entered amount differs from the computed remaining proceeds by less than the shared money tolerance (including 1-ULP IEEE 754 boundaries)
- **THEN** both the form and the storage path accept it and the remittance is stored

#### Scenario: Amount beyond tolerance is rejected by both

- **WHEN** the entered amount exceeds the computed remaining proceeds by more than the shared money tolerance
- **THEN** both the form and the storage path reject it
