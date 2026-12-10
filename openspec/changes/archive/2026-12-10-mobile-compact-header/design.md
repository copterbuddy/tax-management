# Design

## Context

`Dashboard` (`src/components/Dashboard.tsx`) renders `.dashboard-header` with `.header-left` (title + subtitle) and `.header-right` (sync status, filing summary, account name + change password + sign out, density toggle, theme toggle, language switcher, deploy badge). Below it sit `TabNav` and `main.dashboard-main`.

Key constraints from existing architecture and specs:
- The app runs inside Google Apps Script `HtmlService` nested iframes on mobile browsers where `body` is the vertical scroll container (`html { height: 100%; overflow: hidden }`, `body { height: 100%; overflow-y: auto }`). Therefore `.dashboard-header` must stay in normal document flow on mobile (`max-width: 639px`) — never `position: sticky` or `position: fixed`.
- `dashboard-tab-layout` requires `TabNav` to sit directly below the page header in document order, preceding all tab content.
- Existing CSS convention: mobile-only rules must live inside `@media (max-width: 639px)` so nothing leaks onto desktop (`>= 640px`).
- Existing tests in `Dashboard.spec.tsx` query `.dashboard-header .header-right .deploy-badge` and interact with desktop controls in jsdom without media-query evaluation.

## Goals / Non-Goals

**Goals:**
- Reduce mobile header vertical footprint from ~240–300px (3–5 wrapped rows) to a single ~52px row so `TabNav` and the first KPI cards appear above the fold on mobile.
- Keep high-frequency / urgent mobile items 1-tap accessible in the top bar: compact `SyncStatusBadge` (when active), compact Filing Summary button, and a Menu button.
- Provide a thumb-friendly, accessible bottom sheet (`MobileHeaderSheet`) for secondary preferences (Theme, Language, Density), account actions (Change Password, Sign Out), and `DeployBadge`.
- Preserve 100% of desktop (`>= 640px`) layout and existing Jest/jsdom test compatibility without duplicate mounted controls in the closed state.

**Non-Goals:**
- Moving `TabNav` to a fixed bottom tab bar (avoids GAS `HtmlService` iframe fixed-bottom/keyboard quirks and keeps `dashboard-tab-layout` intact).
- Adding a sticky/fixed mobile header or scroll-hide animation.
- Changing `AuthScreen` toolbar layout or any Redux/engine logic.

## Decisions

### 1. Single-DOM primary controls + CSS-collapsed secondary group + lazily mounted Bottom Sheet

Wrap secondary controls (`.header-account`, density toggle, theme toggle, language switcher, `DeployBadge`) inside a `.header-secondary-controls` container inside `.header-right`:
- **Desktop (`>= 640px`)**: `.header-secondary-controls` uses `display: inline-flex; align-items: center; gap: var(--space-2);` and `.header-menu-btn` uses `display: none;`. Visual layout is identical to current desktop.
- **Mobile (`<= 639px`)**: `.header-secondary-controls` uses `display: none;`, `.header-subtitle` uses `display: none;`, `.header-menu-btn` uses `display: inline-flex;`, and `.dashboard-header` switches from `flex-direction: column` to `flex-direction: row; align-items: center; justify-content: space-between; gap: var(--space-2);`.
- **When `.header-menu-btn` is clicked**: `Dashboard` toggles `showMobileMenu` state and mounts `<MobileHeaderSheet />` only while open.

*Rationale*: Reusing `SyncStatusBadge` and the Filing Summary button avoids duplicate interactive elements in the DOM, and mounting `MobileHeaderSheet` only when open guarantees zero duplicate buttons/badges during default render (preserving clean accessibility trees and all existing `Dashboard.spec.tsx` queries).

*Alternative considered*: Using `window.matchMedia` JS hook to conditionally render mobile vs. desktop headers. Rejected because CSS media queries avoid resize/hydration flicker, keep jsdom tests deterministic, and match the repo's existing table/mobile-card CSS pattern.

### 2. Filing Summary stays 1-tap accessible on mobile with compact responsive label

Keep the Filing Summary button in `.header-right` on both desktop and mobile, rendering `IconReceipt` alongside a responsive label:
- Desktop (`>= 640px`): full label (`สรุปเพื่อยื่น 2026` / `Filing summary 2026`) — unchanged.
- Mobile (`<= 639px`): compact label (`สรุป 2026` / `Filing 2026`) via CSS-toggled `.filing-label-full` / `.filing-label-short` spans inside the same button, with `white-space: nowrap` and `min-height: 40px`.

*Rationale*: Filing Summary is a core client deliverable (PND 90 figures). Keeping it 1-tap visible with a short label avoids hiding a primary feature behind a menu while fitting comfortably alongside the title and menu icon on a 360px screen.

### 3. Compact `SyncStatusBadge` on mobile (`<= 639px`)

`SyncStatusBadge` already returns `null` when idle. While active (syncing or 2s saved confirmation) on mobile (`<= 639px`), hide `.sync-status-text` visually (keeping it accessible via `sr-only` / `aria-live="polite"`) or tighten padding so only the animated status dot pill appears (`28px` wide) without pushing the title or buttons off-screen.

### 4. Bottom Sheet presentation for `MobileHeaderSheet`

Render `MobileHeaderSheet` as a bottom-anchored dialog inside `.modal-overlay.mobile-sheet-overlay` (`align-items: flex-end; padding: 0;`) with rounded top corners (`border-radius: var(--radius-xl) var(--radius-xl) 0 0`), subtle top drag-indicator pill, `max-height: 85vh; overflow-y: auto;`, and `padding-bottom: max(var(--space-5), env(safe-area-inset-bottom))`.

Layout inside the sheet:
```text
+---------------------------------------+
|                -----                  |  <- decorative handle
|  Account Name / Menu             [X]  |  <- header + .btn-close
+---------------------------------------+
|  PREFERENCES                          |
|  Theme              [Light] [Dark]    |  <- 44px segmented toggle
|  Language           [TH]    [EN]      |  <- 44px segmented toggle
|  Density            [Comf]  [Comp]    |  <- 44px segmented toggle
+---------------------------------------+
|  ACCOUNT (if signed in)               |
|  [ Change Password                  ] |  <- full-width 44px row
|  [ Sign Out                         ] |  <- full-width 44px row
+---------------------------------------+
|  * PRD . 10/12/2026 12:35             |  <- DeployBadge footer
+---------------------------------------+
```

*Rationale*: Bottom sheets place all controls in the mobile thumb zone, reuse the existing modal overlay/backdrop/Escape dismissal conventions from `visual-comfort`, and give clear text labels to icon-only desktop toggles (Theme, Density) that are otherwise cryptic on mobile.

### 5. Clean modal handoff & viewport resize hygiene

- Clicking **Change Password** or **Sign Out** inside `MobileHeaderSheet` closes the sheet first (`setShowMobileMenu(false)`) before opening `ChangePasswordDialog` or invoking `handleSignOut`, preventing stacked modal overlays.
- `MobileHeaderSheet` listens for `Escape` to close and closes on backdrop click (matching `FilingSummarySheet`, `DocRefDialog`, etc.).
- Theme, Language, and Density toggles inside the sheet apply immediately without closing the sheet so users can adjust multiple preferences in one visit.

## Risks / Trade-offs

- **Very narrow screens (320px–360px)**: A long Thai title (`📊 ติดตามภาษีการลงทุน`) + Filing button + Menu button could feel tight.
  - *Mitigation*: Set `.header-left { min-width: 0; flex: 1; }` and `.header-left h1 { font-size: var(--text-base); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: 0; }` inside `@media (max-width: 639px)` so the title truncates gracefully while the right-side controls keep `flex-shrink: 0`.
- **GAS `HtmlService` iframe modal overlay**: Existing modals (`TradeForm`, `FilingSummarySheet`, `ChangePasswordDialog`) already use `.modal-overlay` (`position: fixed; inset: 0;`) successfully inside GAS iframes. `MobileHeaderSheet` reuses the exact same overlay pattern rather than introducing a new scrolling mechanism.
- **Responsive breakpoint alignment**: Keep the breakpoint strictly at `max-width: 639px` / `min-width: 640px` to match every other mobile rule in `src/index.css` and `src/App.css`.
