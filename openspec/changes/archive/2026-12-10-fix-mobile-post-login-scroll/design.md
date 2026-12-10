# Design

## Context

The Tax Management frontend is built as a single-file React + Vite bundle (`vite-plugin-singlefile`) and served inside Google Apps Script's `HtmlService` (`gas-backend/src/index.ts`), which embeds the app inside nested iframes (`#sandboxFrame` → `#userHtmlFrame`).

Currently:
- `src/App.css` pins `.dashboard-header` with `position: sticky; top: 0; z-index: 100;` at `@media (max-width: 639px)`. After login, `.dashboard-header` displays 9+ interactive controls (including `.header-account`, `SyncStatusBadge`, `DeployBadge`, `Filing Summary`, density/theme/language toggles), wrapping to ~250–350px tall on mobile screens and leaving minimal scrollable viewport below Google's own GAS warning banner.
- `src/index.css` sets `min-height: 100vh` on `body` and `#root` without defining an explicit `100%` iframe-bounded scroll container. On mobile Chrome and iOS Safari, nested GAS iframes frequently lock vertical scroll when the document height grows dynamically after login.
- `src/components/AuthGate.tsx` swaps `<AuthScreen />` for `<Dashboard />` as soon as `status === 'authenticated'` without blurring focused form inputs or resetting scroll offsets, which can leave mobile visual viewports / scroll containers stuck after virtual keyboard dismissal.

## Goals / Non-Goals

**Goals:**
- Ensure vertical touch scrolling works smoothly and reliably on mobile (iOS Safari and Android Chrome) after logging in, both standalone and inside GAS `HtmlService` iframes.
- Free the mobile viewport by removing `position: sticky` from `.dashboard-header`.
- Cleanly dismiss mobile keyboard focus and reset scroll position on auth transition.
- Keep desktop layout, viewport-edge scrollbar, `position: fixed` modals, and sticky table headers intact.

**Non-Goals:**
- Rebuilding `.dashboard-header` into a collapsible hamburger menu or bottom tab bar.
- Altering Google Apps Script's outer warning banner or `doGet()` viewport meta tag (`width=device-width, initial-scale=1` is already set).
- Modifying any Redux ledger logic, tax engine calculations, or backend endpoints.

## Decisions

### 1. Remove mobile sticky header in `src/App.css`
- **Decision**: Remove `position: sticky; top: 0; z-index: 100; background: var(--color-bg);` from `.dashboard-header` inside `@media (max-width: 639px)` in `src/App.css`, retaining only spacing adjustments (`padding: var(--space-3) 0;`).
- **Rationale**: A multi-row header (~300px) should never be sticky on a 667–844px tall mobile screen. Letting it scroll away naturally gives users the full viewport for KPI cards and trade cards without adding new UI complexity.

### 2. Put the iframe-safe scroll container on `body` (not `#root`)
- **Decision**: In `src/index.css`:
  ```css
  html {
    height: 100%;
    overflow: hidden;
  }

  body {
    background: var(--color-bg);
    height: 100%;
    overflow-y: auto;
    overflow-x: hidden;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior-y: contain;
    touch-action: pan-y;
    transition: background-color var(--duration-normal) var(--ease-out),
                color var(--duration-normal) var(--ease-out);
  }

  #root {
    width: 100%;
    max-width: var(--container-max);
    margin: 0 auto;
    padding: var(--space-4);
    min-height: 100%;
    display: flex;
    flex-direction: column;
  }
  ```
- **Why `body` instead of `#root`**: `#root` has `max-width: 1280px; margin: 0 auto;`. Making `#root` the scroll container would place the vertical scrollbar inside the 1280px centered box on wide desktop screens and ignore scroll gestures in the outer margins. Making `body` the scroll container keeps the scrollbar at the full viewport edge on desktop while giving GAS `#userHtmlFrame` an explicit, touch-enabled internal scroll container on mobile.
- **Why `min-height: 100%` instead of `min-height: 100vh`**: Inside mobile browsers and GAS iframes, `100vh` can exceed the actual iframe height when browser toolbars or Google's warning banner are visible, causing unnecessary overflow or clipping. `100%` tracks the exact iframe height.
- **Modal & table compatibility**:
  - `.trade-form-overlay` and `.modal-overlay` use `position: fixed; inset: 0;`, which remains viewport-relative and unaffected by `body` scroll.
  - `.trade-table thead th` uses `position: sticky; top: 0;`, which sticks cleanly relative to `body` (its scrolling ancestor).
  - `.table-wrapper` retains `overflow-x: auto;` for horizontal table scrolling on narrow viewports (note: `touch-action: pan-y` on `body` does not block horizontal scrolling inside `.table-wrapper` if `.table-wrapper` keeps default `touch-action: auto` / `pan-x pan-y`). To be completely safe for horizontal table swiping on mobile, we will avoid restricting `touch-action` on `body` to `pan-y` only, or explicitly set `touch-action: pan-x pan-y` on `.table-wrapper` — even better, omit `touch-action: pan-y` on `body` since `overflow-x: hidden; overflow-y: auto;` already constrains horizontal pan on `body` while allowing `.table-wrapper` horizontal pan naturally.

### 3. Blur active input and reset scroll in `AuthGate` on auth transition
- **Decision**: In `src/components/AuthGate.tsx`, add a `useEffect` that detects when `gasEnv && status === 'authenticated'`:
  1. If `document.activeElement instanceof HTMLElement`, call `document.activeElement.blur()`.
  2. Define a helper `resetScroll()` that resets `document.body.scrollTop = 0`, `document.documentElement.scrollTop = 0`, and calls `window.scrollTo?.(0, 0)` (guarded for jsdom environments where `scrollTo` may be unimplemented).
  3. Call `resetScroll()` immediately and once more inside `requestAnimationFrame(resetScroll)` (canceling the frame on cleanup) so the scroll reset also runs after the browser finishes reflowing `Dashboard` and dismissing the virtual keyboard.

## Risks / Trade-offs

- **Risk**: `window.scrollTo` in Jest/jsdom logs "Not implemented: window.scrollTo" if called unguarded or without a mock.
  - **Mitigation**: Wrap `window.scrollTo` in a `try { window.scrollTo(0, 0); } catch {}` or check `typeof window.scrollTo === 'function'`, and test with a spied/mocked `window.scrollTo` in `AuthGate.spec.tsx`.
- **Risk**: `overscroll-behavior-y: contain` disables browser pull-to-refresh inside the GAS iframe.
  - **Mitigation**: Acceptable trade-off — inside a GAS iframe, pull-to-refresh reloads the entire GAS session wrapper and is usually unintended when scrolling back to the top of a long ledger.

## Testing Strategy

1. **Unit / component tests (`src/components/AuthGate.spec.tsx`)**:
   - Test that transitioning from `unauthenticated` (`AuthScreen`) to `authenticated` (`Dashboard`) calls `.blur()` on the focused input element and resets scroll offsets (`document.body.scrollTop`, `document.documentElement.scrollTop`, `window.scrollTo`).
2. **Stylesheet regression test**:
   - Verify `src/App.css` does not apply `position: sticky` or `position: fixed` to `.dashboard-header` on mobile.
   - Verify `src/index.css` defines the iframe-safe scroll container rules on `html` and `body`.
3. **Quality gates**:
   - Run `npm test` (Jest) and `npm run lint` (oxlint) to confirm zero regressions.
