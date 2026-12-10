# Tasks

## 1. Icons & Localization

- [x] 1.1 Add `IconMenu` monochrome SVG icon (`aria-hidden="true"`) to `src/components/Icons.tsx` matching existing icon conventions.
- [x] 1.2 Add Thai and English i18n keys in `src/i18n/locales/th/common.json` and `src/i18n/locales/en/common.json` for:
  - Mobile menu trigger & sheet header (`openMenu`, `mobileMenuTitle`, `preferencesSection`, `accountSection`, `themeLabel`, `densityLabel`, `densityComfortable`, `densityCompact`)
  - Compact mobile filing button label (`filingSummaryShort`, e.g., `สรุป {{year}}` / `Filing {{year}}`)

## 2. Mobile Bottom Sheet Component

- [x] 2.1 Create `src/components/MobileHeaderSheet.tsx` as a pure presentational modal dialog (`role="dialog"`, `aria-modal="true"`, `aria-labelledby`) that renders:
  - Drag-indicator pill, sheet header with `authUser.displayName` (or `common:mobileMenuTitle`), and `.btn-close` button
  - Preferences section with Theme (Light / Dark), Language (`TH` / `EN`), and Density (Comfortable / Compact) controls wired via props
  - Account section (when `authUser` is present) with Change Password and Sign Out buttons (respecting `authLoading` disabled state)
  - Footer displaying `<DeployBadge />`
- [x] 2.2 Implement Escape key dismissal and backdrop click dismissal in `MobileHeaderSheet` matching existing modal patterns (`FilingSummarySheet`, `DocRefDialog`).

## 3. Dashboard Header Integration

- [x] 3.1 Update `src/components/Dashboard.tsx` to manage `showMobileMenu` state and wrap secondary header controls (`.header-account`, density toggle, theme toggle, language switcher, `<DeployBadge />`) inside `.header-secondary-controls` within `.header-right`.
- [x] 3.2 Add `IconReceipt` and responsive full/short label spans (`.filing-label-full`, `.filing-label-short`) to the Filing Summary button, and add the `.header-menu-btn` trigger button (`aria-label`, `aria-haspopup="dialog"`, `aria-expanded={showMobileMenu}`) inside `.header-right`.
- [x] 3.3 Render `<MobileHeaderSheet />` conditionally only when `showMobileMenu` is true, closing the sheet before triggering Change Password or Sign Out.

## 4. Responsive Styles & Bottom Sheet CSS

- [x] 4.1 Update `src/index.css` (and `src/App.css` if needed) so that:
  - On desktop (`>= 640px`), `.header-secondary-controls` displays inline-flex and `.header-menu-btn` / `.filing-label-short` are hidden.
  - Inside `@media (max-width: 639px)`, `.dashboard-header` renders as a single non-wrapping horizontal row (`flex-direction: row`, `align-items: center`, `justify-content: space-between`, `flex-wrap: nowrap`) in normal document flow (never `position: sticky` or `position: fixed`), hides `.header-subtitle`, `.header-secondary-controls`, and `.filing-label-full`, shows `.header-menu-btn` and `.filing-label-short`, truncates `.header-left h1` cleanly, and styles `.sync-status-badge` compactly.
- [x] 4.2 Add `.mobile-sheet-overlay` and `.mobile-header-sheet` styles in `src/index.css` with bottom-anchored layout, rounded top corners, touch-friendly `>= 44px` control rows, safe-area bottom padding, and `prefers-reduced-motion: reduce` support.

## 5. Verification & Tests

- [x] 5.1 Add unit tests in `src/components/Dashboard.spec.tsx` covering:
  - Opening `MobileHeaderSheet` via `.header-menu-btn` displays Theme, Language, Density, Account actions, and `DeployBadge`
  - Triggering Theme, Language, Density, Change Password (closes sheet + opens dialog), and Sign Out from `MobileHeaderSheet`
  - Dismissing `MobileHeaderSheet` via close button, backdrop click, and `Escape` key
  - Preserving non-sticky/non-fixed mobile `.dashboard-header` CSS rule and single-row mobile header rule
- [x] 5.2 Run `npm test` and `npm run lint` and verify all suites and lint checks pass cleanly.
