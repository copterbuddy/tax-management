# mobile-compact-header Specification

## Purpose

Defines the responsive single-row mobile dashboard header (`<= 639px`) and on-demand bottom sheet menu (`MobileHeaderSheet`) for preferences, account actions, and build metadata.

## Requirements

### Requirement: Mobile dashboard header renders as a single compact horizontal row

Across Mobile (`<= 639px`), Tablet (`640px–1023px`), and Desktop (`>= 1024px`), `.dashboard-header` SHALL render cleanly without horizontal overflow and omit the outdated `.header-subtitle`. On mobile viewports (`<= 639px`), `.dashboard-header` SHALL remain in normal document flow (neither `position: sticky` nor `position: fixed`), render as a single non-wrapping horizontal row, and truncate `.header-left h1` cleanly with `text-overflow: ellipsis`.

#### Scenario: Mobile viewport collapses header to a single row without subtitle

- **WHEN** the dashboard renders at viewport width `<= 639px`
- **THEN** `.dashboard-header` uses `flex-direction: row` and `flex-wrap: nowrap`
- **AND** `.header-subtitle` is not rendered on any viewport
- **AND** `.dashboard-header` remains in normal document flow without `position: sticky` or `position: fixed`

#### Scenario: Tablet viewport renders header without horizontal overflow

- **WHEN** the dashboard renders at viewport widths between `640px` and `1023px`
- **THEN** `.dashboard-header` fits within the viewport width without overflowing or clipping controls

### Requirement: Mobile top bar retains only primary status, filing action, and menu trigger

Across ALL viewports (`<= 639px`, `640px–1023px`, and `>= 1024px`), `.header-right` SHALL retain only the synchronized Global Tax Year selector, the Filing Summary button (`min-height: 40px` desktop, `>= 44px` on touch/mobile), `SyncStatusBadge` (stable layout footprint with a compact icon cue on mobile), and `.header-menu-btn` (`aria-haspopup="dialog"`, `aria-expanded`). Secondary controls (Account actions, Theme, Language, Density, and `DeployBadge`) SHALL NOT render inline in `.header-right` on any viewport.

#### Scenario: Desktop, tablet, and mobile headers consolidate secondary controls behind the menu trigger

- **WHEN** the dashboard renders at `1280x800`, `768x1024`, or `390x844`
- **THEN** `.header-secondary-controls` is absent from the top bar
- **AND** `.header-right` displays the Global Tax Year selector, Filing Summary button, `SyncStatusBadge` slot, and `.header-menu-btn`

### Requirement: Mobile menu opens as an accessible bottom sheet for preferences, account, and metadata

Clicking `.header-menu-btn` SHALL open `HeaderMenu` (`role="dialog"`, `aria-modal="true"`, `aria-labelledby`) containing touch-friendly controls for Theme, Language (`TH`/`EN`), Density (`Comfortable`/`Compact`), Account actions (`Change Password`, `Sign Out` when signed in), and the `DeployBadge` footer. It SHALL present as an anchored popover panel on `>= 640px` and a bottom-anchored sheet on `<= 639px`, trap keyboard focus while open, restore focus to `.header-menu-btn` on close, dismiss on close button, backdrop click, or `Escape`, and respect `prefers-reduced-motion`.

#### Scenario: Opening header menu reveals preferences, account actions, and deploy badge on any viewport

- **WHEN** the user clicks `.header-menu-btn` on desktop, tablet, or mobile
- **THEN** `HeaderMenu` renders with `role="dialog"` and `aria-modal="true"`
- **AND** displays Theme, Language (`TH`/`EN`), and Density controls, Change Password and Sign Out buttons (when signed in), and `DeployBadge`

#### Scenario: Triggering Change Password from header menu closes the menu and opens the password dialog

- **WHEN** `HeaderMenu` is open and the user clicks Change Password
- **THEN** `HeaderMenu` closes
- **AND** `ChangePasswordDialog` opens

#### Scenario: Header menu dismisses on Escape and backdrop click and restores focus

- **WHEN** `HeaderMenu` is open and the user presses `Escape` or clicks the backdrop overlay
- **THEN** `HeaderMenu` closes, `.header-menu-btn` updates `aria-expanded="false"`, and focus returns to `.header-menu-btn`
