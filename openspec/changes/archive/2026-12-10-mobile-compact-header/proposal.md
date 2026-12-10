# Proposal

## Why

On mobile viewports (`<= 639px`), the dashboard header currently stacks into 3–5 wrapped rows (~240–300px tall) because it displays the app title, subtitle, sync status badge, filing summary button, account name, change password button, sign out button, display density toggle, theme toggle, language switcher, and deploy badge all at once. This consumes nearly half the mobile viewport before users can see the tab bar or KPI cards, creating visual clutter and extra scrolling on every visit.

Because the application runs inside Google Apps Script `HtmlService` nested iframes on mobile browsers, the header must remain in normal document flow (non-sticky, non-fixed). The best UX solution is to collapse the mobile header into a single compact row (~52px) showing only high-frequency essentials and move secondary preferences, account controls, and environment metadata into an on-demand bottom sheet menu.

## What Changes

- **Compact single-row mobile top bar (`<= 639px`)**: Keep `.dashboard-header` as a single horizontal row in normal document flow (`flex-direction: row`, `align-items: center`, `flex-wrap: nowrap`). Hide `.header-subtitle` on mobile and truncate the title cleanly if narrow.
- **High-priority mobile actions remain 1-tap accessible**: Keep `SyncStatusBadge` (in compact form when active) and the Filing Summary button (compact mobile label/icon) directly in the top bar alongside a single Menu trigger button (`40px–44px` touch target).
- **Mobile Menu Bottom Sheet (`MobileHeaderSheet`)**: Add a thumb-friendly bottom sheet dialog opened by the mobile Menu trigger button, grouping:
  - Account identity (`authUser.displayName` when signed in)
  - Preferences: Theme (Dark/Light), Language (`TH`/`EN`), Display Density (Comfortable/Compact) with clear labels and generous touch targets
  - Account actions: Change Password and Sign Out (each closes the sheet before executing)
  - Environment metadata footer: `DeployBadge`
  - Accessible dismissal via close button, backdrop click, and `Escape` key
- **Desktop (`>= 640px`) preserved**: All desktop header controls remain directly visible in `.header-right` with no layout regression.
- **Localized copy**: Add Thai and English i18n keys in `common` namespace for the mobile menu button, sheet title, preference labels, and compact filing action label.

## Capabilities

### New Capabilities

- `mobile-compact-header`: Defines the responsive single-row mobile dashboard header (`<= 639px`) and on-demand mobile bottom sheet menu for preferences, account actions, and build metadata.

### Modified Capabilities

- `app-shell-preferences`: Update the deploy badge and mobile header behavior requirements so that on mobile viewports (`<= 639px`), secondary toolbar controls (including `.deploy-badge`) are collapsed out of the top bar into the mobile menu sheet while remaining visible in `.header-right` on desktop (`>= 640px`).

## Impact

- **UI components**: `src/components/Dashboard.tsx`, new `src/components/MobileHeaderSheet.tsx`, `src/components/Icons.tsx` (add `IconMenu` and `IconFileText` / reuse `IconReceipt`), `src/components/SyncStatusBadge.tsx` (compact mobile styling via CSS).
- **Stylesheets**: `src/index.css` and `src/App.css` (responsive rules inside `@media (max-width: 639px)` and bottom sheet styles with `prefers-reduced-motion` support).
- **i18n**: `src/i18n/locales/th/common.json` and `src/i18n/locales/en/common.json`.
- **Tests**: `src/components/Dashboard.spec.tsx` (new tests for mobile menu sheet open/close, preference/account actions inside sheet, Escape/backdrop dismissal, and preserved non-sticky mobile header rule).
- **No backend, Redux state, calculation engine, or data model changes.**
