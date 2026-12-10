# Proposal

## Why

After logging in on mobile devices (inside the Google Apps Script `HtmlService` iframe), vertical scrolling fails or feels frozen:

1. **Oversized sticky mobile header**: `src/App.css` applies `position: sticky; top: 0; z-index: 100;` to `.dashboard-header` at `@media (max-width: 639px)`. Once authenticated, `.dashboard-header` includes the app title, subtitle, `SyncStatusBadge`, `Filing Summary` button, `.header-account` (display name, Change Password, Sign Out), density toggle, theme toggle, language switcher, and `DeployBadge` — wrapping into 4–5 rows (~250–350px). Combined with Google Apps Script's top warning banner, this permanently pins roughly half the mobile viewport and blocks comfortable vertical scrolling.
2. **GAS `HtmlService` nested iframe scroll freeze & post-login focus/viewport lock**: Google Apps Script renders the app inside nested iframes (`#sandboxFrame` → `#userHtmlFrame`). Relying on default document scrolling without a dedicated full-viewport scroll container (`html` locked to `100%` + `body` as the `overflow-y: auto` touch scroll container) frequently causes mobile Chrome and iOS Safari to freeze vertical scroll when content height grows dynamically after login. Additionally, transitioning from `AuthScreen` to `Dashboard` in `AuthGate` unmounts focused login inputs without blurring `document.activeElement` or resetting scroll offsets, leaving the mobile virtual keyboard / visual viewport in a stale state.

## What Changes

- **Remove sticky positioning from `.dashboard-header` on mobile** (`src/App.css`): Let `.dashboard-header` scroll naturally with page content on viewports `<= 639px` so the full screen height is available for dashboard content.
- **Establish an iframe-safe full-viewport vertical scroll container** (`src/index.css`): Configure `html` (`height: 100%; overflow: hidden;`) and `body` (`height: 100%; overflow-y: auto; overflow-x: hidden; -webkit-overflow-scrolling: touch; overscroll-behavior-y: contain; touch-action: pan-y;`) while keeping `#root` centered with `min-height: 100%` (instead of `100vh`) so vertical touch scrolling works reliably inside GAS `HtmlService` iframes without clipping or breaking desktop scrollbar placement, fixed modals, or sticky table headers.
- **Dismiss active focus and reset scroll position on authentication transition** (`src/components/AuthGate.tsx`): When auth status transitions to `'authenticated'` in GAS runtime, blur any focused `HTMLElement` (dismissing the mobile keyboard cleanly) and reset scroll offsets (`window.scrollTo`, `document.body.scrollTop`, `document.documentElement.scrollTop`) to `0` immediately and on the next animation frame.
- **Add automated regression tests**:
  - Verify `AuthGate` blurs the active element and resets scroll position when transitioning to `'authenticated'`.
  - Verify stylesheet rules in `src/App.css` and `src/index.css` do not reintroduce mobile sticky header or omit the iframe-safe scroll container properties.

## Capabilities

### New Capabilities

- None.

### Modified Capabilities

- `app-shell-preferences`: Add requirements for mobile-friendly non-sticky dashboard header, GAS iframe-safe vertical scrolling container, and post-login focus dismissal and scroll reset.

## Impact

- **Styles**: `src/App.css`, `src/index.css`
- **Components**: `src/components/AuthGate.tsx`
- **Tests**: `src/components/AuthGate.spec.tsx` (and a lightweight CSS regression test if appropriate)
- **Non-goals**: Redesigning the header navigation into a hamburger/drawer menu, modifying Google Apps Script's outer warning banner, or changing desktop layout/sticky table header behavior.
