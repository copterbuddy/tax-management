# app-shell-preferences Delta Specification

## ADDED Requirements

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
