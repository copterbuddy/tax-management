# app-shell-preferences Specification

## Purpose

Defines application-level shell behavior: light/dark theme persistence with transition-flash prevention, Thai/English i18n initialization and switching, and render error boundary recovery (`src/context/ThemeContext.tsx`, `src/i18n/index.ts`, `src/components/ErrorBoundary.tsx`).

## Requirements

### Requirement: Theme preference switches between dark and light and persists

`ThemeProvider` SHALL initialize theme from `localStorage['tax_tracker_theme']` if `'light'` or `'dark'`, otherwise check `prefers-color-scheme: dark`, and otherwise default to `'dark'`. Applying a theme SHALL set `data-theme` on `<html>` while temporarily applying `.no-transitions` across two `requestAnimationFrame` ticks, and persist changes to `localStorage['tax_tracker_theme']`.

#### Scenario: First-time user with no stored theme defaults to dark

- **WHEN** `localStorage['tax_tracker_theme']` is absent
- **THEN** `ThemeProvider` sets `data-theme="dark"` on `<html>`

#### Scenario: Toggling theme persists the new selection

- **WHEN** the user clicks the theme toggle in the dashboard header
- **THEN** `data-theme` switches between `dark` and `light` and updates `localStorage['tax_tracker_theme']`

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

### Requirement: AppErrorBoundary catches render errors with a localized recovery screen

`AppErrorBoundary` SHALL wrap the application root outside `ThemeProvider` and Redux `Provider`, catching React render errors and rendering a localized fallback card displaying the error details and a reload/reset button.

#### Scenario: Render error displays fallback UI instead of blank screen

- **WHEN** a child component throws during React rendering
- **THEN** `AppErrorBoundary` renders the localized error card with a reset button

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

### Requirement: Dashboard header scrolls naturally on mobile viewports

On mobile viewports (`max-width: 639px`), `.dashboard-header` SHALL participate in normal document flow and SHALL NOT use `position: sticky` or `position: fixed`, ensuring that wrapped header controls and account actions never permanently occupy the upper viewport during vertical scrolling.

#### Scenario: Mobile dashboard header is not sticky

- **WHEN** the stylesheet rules in `src/App.css` and `src/index.css` are evaluated for viewports `<= 639px`
- **THEN** `.dashboard-header` does not apply `position: sticky` or `position: fixed`

### Requirement: Application shell provides an iframe-safe full-viewport vertical scroll container

To prevent vertical scroll freezes inside Google Apps Script `HtmlService` nested iframes on mobile browsers, `html` SHALL establish a `100%` viewport height boundary with `overflow: hidden` and `body` SHALL act as the full-width vertical scroll container (`height: 100%`, `overflow-y: auto`, `overflow-x: hidden`, `-webkit-overflow-scrolling: touch`, `overscroll-behavior-y: contain`). `#root` SHALL use `min-height: 100%` so content taller than the iframe scrolls smoothly within `body` while preserving centered desktop layout, full-viewport fixed modal overlays, horizontal `.table-wrapper` scrolling, and viewport-edge scrollbars.

#### Scenario: Root scroll container supports touch scrolling inside an iframe

- **WHEN** the base stylesheet `src/index.css` is loaded inside a height-constrained iframe (such as GAS `HtmlService`)
- **THEN** `html` has `height: 100%` and `overflow: hidden`
- **AND** `body` has `height: 100%`, `overflow-y: auto`, `-webkit-overflow-scrolling: touch`, and `overscroll-behavior-y: contain`
- **AND** `#root` uses `min-height: 100%` without constraining `body` width

### Requirement: Authentication transition dismisses active input focus and resets scroll position

When `AuthGate` transitions to `status === 'authenticated'` in the GAS runtime (such as immediately after login or signup), it SHALL blur the currently focused `HTMLElement` (if any) so mobile virtual keyboards dismiss cleanly, and SHALL reset vertical scroll position to the top (`0`) on `window`, `document.documentElement`, and `document.body`.

#### Scenario: Successful login blurs active input and resets scroll to top

- **WHEN** a user submits the login form in `AuthGate` while an input element holds focus and the viewport is scrolled down
- **THEN** upon transitioning to `'authenticated'`, `document.activeElement` is blurred
- **AND** vertical scroll offsets on `window`, `document.documentElement`, and `document.body` are reset to `0`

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
