# app-shell-preferences Delta Specification

## MODIFIED Requirements

### Requirement: Application supports Thai and English i18n with persistent selection

`i18next` SHALL initialize with `'th'` as the fallback language across the five namespaces (`common`, `trade`, `remittance`, `dividend`, `auth`), read initial language from `localStorage['lang']` (`'th'` or `'en'`), configure `returnNull: false`, and persist language switches made from the header or auth screen switcher via `persistLanguage`.

#### Scenario: Switching language updates UI copy and persists to localStorage

- **WHEN** the user clicks `EN` in the dashboard header or on the authentication screen
- **THEN** `i18next` switches to `'en'`, updates copy across all five namespaces including `auth`, and stores `'en'` in `localStorage['lang']`
