## MODIFIED Requirements

### Requirement: Application supports Thai and English i18n with persistent selection

`i18next` SHALL initialize with `'th'` as the fallback language across the five namespaces (`common`, `trade`, `remittance`, `dividend`, `auth`), read initial language from `localStorage['lang']` (`'th'` or `'en'`), configure `returnNull: false`, synchronize `document.documentElement.lang` to the active language on initialization and whenever language changes, disable `letter-spacing` distortions under `:lang(th)`, keep Thai and English locale copy free of untranslated mixed-language phrases and decorative emojis, and persist language switches made from the header menu or auth screen switcher via `persistLanguage`.

#### Scenario: Switching language updates UI copy, document lang, and persists to localStorage

- **WHEN** the user selects `EN` or `TH` in the unified header menu or on the authentication screen
- **THEN** `i18next` switches to that language and updates copy across all five namespaces including `auth`
- **AND** `document.documentElement.lang` updates to match the active language
- **AND** the choice is stored in `localStorage['lang']`

#### Scenario: Thai typography avoids letter-spacing distortion

- **WHEN** `document.documentElement.lang` is `'th'`
- **THEN** `.kpi-title` and `.trade-table th` render with `letter-spacing: 0`

### Requirement: Top-right shell displays environment and deployment timestamp badge

The application shell SHALL display a compact badge showing the active build environment (`DEV`, `PRD`, or `LOCAL`) and the formatted deployment timestamp in `Asia/Bangkok` (UTC+7) using `dd/MM/yyyy` and 24-hour `HH:mm` format inside the unified `HeaderMenu` footer on `Dashboard` and inside the `.auth-card` footer on `AuthScreen`. In production (`PRD`), `.deploy-badge` SHALL NOT occupy the main top header bar or `.auth-toolbar`. When `env !== 'PRD'`, a compact non-production environment pill MAY appear beside the brand title.

#### Scenario: Build metadata is injected during Vite build and CI deployment

- **WHEN** the frontend is built via `vite build` with `VITE_APP_ENV=DEV` (or `PRD`) and `VITE_DEPLOYED_AT`
- **THEN** the bundle embeds `__APP_ENV__` and `__DEPLOYED_AT__`
- **AND** when `VITE_APP_ENV` is unset (local dev/test), the environment defaults to `LOCAL`

#### Scenario: Timestamp renders in Asia/Bangkok 24h dd/MM/yyyy format

- **WHEN** `formatBangkokDateTime24h('2026-12-10T05:35:00.000Z')` is called
- **THEN** it returns `'10/12/2026 12:35'`

#### Scenario: Badge renders inside HeaderMenu footer and AuthScreen card footer instead of main top-right chrome

- **WHEN** `Dashboard` renders in `PRD`
- **THEN** `.deploy-badge` is absent from `.header-right` and renders inside the `HeaderMenu` footer when the menu is opened
- **AND** on `AuthScreen`, `.deploy-badge` renders in the auth card footer rather than `.auth-toolbar`

## ADDED Requirements

### Requirement: HTML viewport enables safe-area insets for notched mobile devices

`index.html` SHALL declare `viewport-fit=cover` in its `<meta name="viewport">` tag so CSS `env(safe-area-inset-bottom)` padding takes effect on notched mobile browsers.

#### Scenario: Viewport meta enables viewport-fit=cover

- **WHEN** `index.html` is inspected
- **THEN** the `<meta name="viewport">` content attribute includes `viewport-fit=cover`

### Requirement: AuthScreen uses two primary tabs and gates developer reset notices by environment

`AuthScreen` SHALL present two primary mode tabs (`Sign In` and `Sign Up`), reach password reset via the `Forgot password?` link (with a back-to-sign-in link on `ForgotPasswordForm`), omit redundant form `<h2>` titles that repeat the active tab name, and render `.auth-dev-notice` only when the build environment is not `PRD`.

#### Scenario: AuthScreen displays two mode tabs and omits redundant form heading

- **WHEN** `AuthScreen` renders
- **THEN** `.auth-mode-tabs` contains two tabs (`Sign In` and `Sign Up`)
- **AND** clicking `Forgot password?` opens `ForgotPasswordForm` with a back-to-login control
- **AND** `LoginForm` and `SignupForm` do not repeat the active tab label in a separate `<h2>`

#### Scenario: Production build hides auth dev notice

- **WHEN** `AuthScreen` renders in `ForgotPasswordForm` with `env === 'PRD'`
- **THEN** `.auth-dev-notice` is not rendered
