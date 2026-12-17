# remittance-evidence Specification

## Purpose

The pointer from a recorded remittance to the document that proves it: what can be attached, how it survives storage, how the interface exposes it, and what it refuses.

## Requirements

### Requirement: A remittance can carry an optional document link

A capital-gain remittance and a dividend remittance SHALL each accept an optional document link identifying the supporting document (bank slip, broker confirmation, withholding certificate). The field SHALL be optional; a remittance without it SHALL be valid, whitespace-only strings SHALL normalize to absent (`undefined`) rather than persisting invalid blank links, `DocRefDialog` SHALL share the exact same `http`/`https` URL validation as `documentLinkSchema`, and non-web links SHALL be refused.

#### Scenario: A remittance without a link is valid

- **WHEN** a remittance is recorded without a document link
- **THEN** it is accepted and stored
- **AND** no validation error mentions a document

#### Scenario: An http link is stored

- **WHEN** a remittance is saved with `https://example.com/slip.pdf`
- **THEN** the stored remittance reports that link

#### Scenario: A non-web link is refused

- **WHEN** a link such as `javascript:alert(1)`, `"   "`, or `"https://example:badport/a"` is submitted in `DocRefDialog` or store actions
- **THEN** `DocRefDialog` rejects invalid URLs consistently with `documentLinkSchema`, whitespace-only values clear to `undefined`, and stored arrays never fail reload validation

### Requirement: The link survives storage, recompute and import

The document link SHALL be retained when records are loaded, re-saved, edited via `RemitForm`, recomputed from trades, updated in GAS Sheets, or imported. It SHALL NOT be dropped when editing another field of a remittance or importing dividends without links over stored records, and it SHALL move with its remittance when the remittance does.

#### Scenario: The link is intact after a reload

- **WHEN** a stored remittance carrying a link is loaded and saved again
- **THEN** the link is unchanged

#### Scenario: Editing remittance amount, date, FX, or notes preserves its document link

- **WHEN** a remittance carrying `docRef: "https://example.com/slip.pdf"` is edited in `RemitForm` (in either local mode or GAS mode) without modifying the document link
- **THEN** the saved local record and Google Sheets row both preserve `docRef` intact

#### Scenario: The link survives a recompute

- **WHEN** an unrelated trade is edited and gains are recomputed
- **THEN** every remittance keeps its link

#### Scenario: The link survives a dividend import

- **WHEN** a dividends file containing matching remittance IDs without `docRef` is imported over stored records that carry `docRef`
- **THEN** the stored `docRef` links remain present in both local Redux/`localStorage` and GAS `dividend_remits`

### Requirement: The row exposes the document

Each remittance row SHALL present one control that states whether a document is attached: activating it SHALL open the document in a new tab when one is attached, and SHALL offer to attach, change or remove one otherwise.

#### Scenario: An attached document opens

- **WHEN** the user activates the control on a remittance that has a link
- **THEN** the document opens in a new tab

#### Scenario: An empty row offers the dialog

- **WHEN** the user activates the control on a remittance without a link
- **THEN** a dialog opens where a link can be entered
- **AND** saving it marks the row as having a document

#### Scenario: A document can be removed

- **WHEN** the user removes the link from a remittance that has one
- **THEN** the remittance is stored without the field
- **AND** the row stops showing a document as attached
