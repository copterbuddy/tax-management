# Tasks

## 1. Mobile Header & Iframe Scroll Container Styles

- [x] 1.1 Update `src/App.css` to remove `position: sticky`, `top: 0`, `z-index: 100`, and `background: var(--color-bg)` from `.dashboard-header` inside `@media (max-width: 639px)` so the header scrolls naturally with page content on mobile.
- [x] 1.2 Update `src/index.css` to configure `html` (`height: 100%; overflow: hidden;`), `body` (`height: 100%; overflow-y: auto; overflow-x: hidden; -webkit-overflow-scrolling: touch; overscroll-behavior-y: contain;`), and `#root` (`min-height: 100%`) for reliable touch scrolling inside Google Apps Script `HtmlService` iframes without breaking horizontal `.table-wrapper` scrolling or desktop scrollbar placement.

## 2. Post-Login Focus Cleanup & Scroll Reset

- [x] 2.1 Update `src/components/AuthGate.tsx` so that when `gasEnv && status === 'authenticated'`, it blurs any focused `HTMLElement` (`document.activeElement`) and resets vertical scroll position (`document.body.scrollTop`, `document.documentElement.scrollTop`, and `window.scrollTo(0, 0)`) immediately and on the next `requestAnimationFrame` (with proper cleanup).

## 3. Automated Tests & Verification

- [x] 3.1 Add unit tests in `src/components/AuthGate.spec.tsx` verifying that transitioning from login to authenticated blurs the focused input element and resets scroll offsets to `0`.
- [x] 3.2 Add stylesheet regression tests (in `src/components/AuthGate.spec.tsx` or a dedicated shell layout spec) verifying `src/App.css` does not make `.dashboard-header` sticky/fixed on mobile and `src/index.css` defines the iframe-safe `html`/`body` scroll container rules.
- [x] 3.3 Run `npm test` and `npm run lint` and confirm all suites pass with zero errors.
