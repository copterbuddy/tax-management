# mobile-compact-header Specification

## Purpose

Defines the responsive single-row mobile dashboard header (`<= 639px`) and on-demand bottom sheet menu (`MobileHeaderSheet`) for preferences, account actions, and build metadata.

## Requirements

### Requirement: Mobile dashboard header renders as a single compact horizontal row

On mobile viewports (`max-width: 639px`), `.dashboard-header` SHALL render as a single non-wrapping horizontal row in normal document flow (neither `position: sticky` nor `position: fixed`). `.header-subtitle` SHALL be hidden and `.header-left h1` SHALL truncate cleanly with `text-overflow: ellipsis` so the header stays compact above `TabNav`.

#### Scenario: Mobile viewport collapses header to a single row without subtitle

- **WHEN** the dashboard renders at viewport width `<= 639px`
- **THEN** `.dashboard-header` uses `flex-direction: row` and `flex-wrap: nowrap`
- **AND** `.header-subtitle` is hidden via `@media (max-width: 639px)`
- **AND** `.dashboard-header` remains in normal document flow without `position: sticky` or `position: fixed`

### Requirement: Mobile top bar retains only primary status, filing action, and menu trigger

On mobile viewports (`max-width: 639px`), `.header-right` SHALL show only `SyncStatusBadge` (compact when active), the Filing Summary button (icon + short label, `min-height: 40px`), and `.header-menu-btn` (`IconMenu`, `>= 40px` touch target, `aria-haspopup="dialog"`, `aria-expanded`). Secondary controls SHALL be hidden on mobile and remain directly visible in `.header-right` on desktop (`>= 640px`).

#### Scenario: Desktop header keeps all controls visible and hides mobile menu trigger

- **WHEN** the dashboard renders at viewport width `>= 640px`
- **THEN** `.header-secondary-controls` displays account, density, theme, language, and deploy badge directly in `.header-right`
- **AND** `.header-menu-btn` is hidden

#### Scenario: Mobile header hides secondary controls and shows menu trigger

- **WHEN** the dashboard renders at viewport width `<= 639px`
- **THEN** `.header-secondary-controls` is hidden
- **AND** `.header-menu-btn` and the compact Filing Summary button remain visible on the single top row

### Requirement: Mobile menu opens as an accessible bottom sheet for preferences, account, and metadata

Clicking `.header-menu-btn` SHALL mount `MobileHeaderSheet` as a bottom-anchored dialog (`role="dialog"`, `aria-modal="true"`, `aria-labelledby`) with touch-friendly (`>= 44px`) rows for Theme, Language (`TH`/`EN`), Density, Account actions (Change Password, Sign Out when signed in), and a `DeployBadge` footer. It SHALL dismiss on close button, backdrop click, or `Escape`, and respect `prefers-reduced-motion`.

#### Scenario: Opening mobile menu reveals preferences, account actions, and deploy badge

- **WHEN** the user clicks `.header-menu-btn`
- **THEN** `MobileHeaderSheet` renders with `role="dialog"` and `aria-modal="true"`
- **AND** displays Theme, Language (`TH`/`EN`), and Density controls, Change Password and Sign Out buttons (when signed in), and `DeployBadge`

#### Scenario: Triggering Change Password from mobile menu closes the sheet and opens the password dialog

- **WHEN** `MobileHeaderSheet` is open and the user clicks Change Password
- **THEN** `MobileHeaderSheet` closes
- **AND** `ChangePasswordDialog` opens

#### Scenario: Mobile menu dismisses on Escape and backdrop click

- **WHEN** `MobileHeaderSheet` is open and the user presses `Escape` or clicks the backdrop overlay
- **THEN** `MobileHeaderSheet` closes and `.header-menu-btn` updates `aria-expanded="false"`
