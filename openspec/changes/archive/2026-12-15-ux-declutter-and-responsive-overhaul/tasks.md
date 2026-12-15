# Tasks

## 1. Phase 1 — Foundation: CSS Bugs, Design Tokens, Typography & i18n Copy Cleanup (TDD)

- [x] 1.1 Write failing tests (run `npm test` to confirm failure):
  - `src/i18n/i18n.spec.ts`: assert zero decorative emojis (`📊`, `➕`, `✏️`, `💰`, `🏦`, `💡`, `💾`, `🧾`, `👁️`, `⚠️`, `✅`, `▶`, `▼`) across `src/i18n/locales/{th,en}/*.json`, assert `th/dividend.json` has no untranslated English labels (`Symbol`, `Actual THB Received`, `Gross (USD)`, `Net (USD)`), assert `en/remittance.json` contains no Thai text, and assert `document.documentElement.lang` synchronizes on init and `i18next.changeLanguage(...)`.
  - `src/components/KpiCard.spec.tsx` / stylesheet sanity check: assert `src/index.css` defines top-level `.mono` (outside `.remit-preview-info`), `.trade-table-section` uses `overflow: clip` instead of `overflow: hidden`, `.sync-error-summary` does not reference missing `var(--color-text)`, `.kpi-card:hover` does not apply `translateY`, `.kpi-value` avoids `word-break: break-all`, and `index.html` includes `viewport-fit=cover`.
- [x] 1.2 Fix CSS bugs and design system tokens in `src/index.css` and `index.html`:
  - Un-nest `.mono` to top-level utility with `JetBrains Mono` and `font-variant-numeric: tabular-nums`.
  - Change `.trade-table-section` `overflow: hidden` to `overflow: clip` so sticky `thead th` works properly.
  - Fix `var(--color-text)` -> `var(--color-text-primary)`; define `.form-error-banner`, `.btn-sm`, `.btn-link`, `.empty-state-title`, `.empty-state-desc`, and `.remit-breakdown*`; remove dead `.col-provider` / `.col-price` / `.col-total-fees` rules and unused CSS tokens.
  - Deduplicate dark-theme token definitions and introduce `--z-sticky`, `--z-modal`, `--z-popover`, `--z-toast` and surface tokens.
  - Replace `.kpi-value` `word-break: break-all` with `clamp()` + `white-space: nowrap`, remove `.kpi-card:hover` vertical lift, and add `:lang(th)` `letter-spacing: 0` rule.
  - Add `viewport-fit=cover` to `index.html`.
- [x] 1.3 Clean up i18n language sync and copy across `src/i18n/index.ts` and `src/i18n/locales/{th,en}/*.json`:
  - Sync `document.documentElement.lang` on i18n init and language change.
  - Strip all 25 decorative emojis, translate mixed English strings in `th/dividend.json`, clean Thai parenthetical out of `en/remittance.json`, align `remittance.json` wording with assessable income (not estimated tax), shorten verbose KPI labels while preserving PND 90 domain meaning, and prune unused legacy keys.
  - Run `npm test` and `npm run lint` to verify Phase 1 passes cleanly.

## 2. Phase 2 — Unified Responsive Header, Global Tax Year, Filing Summary & AuthScreen Declutter (TDD)

- [x] 2.1 Write failing tests (run `npm test` to confirm failure):
  - `src/components/MobileHeaderSheet.spec.tsx` (or `HeaderMenu.spec.tsx`): verify unified `HeaderMenu` renders Theme, Language (`TH`/`EN`), Density, Account actions (`Change Password`, `Sign Out`), and `DeployBadge` footer; traps focus and restores focus to `.header-menu-btn` on close; dismisses on `Escape`, close button, and backdrop click; respects `prefers-reduced-motion`.
  - `src/components/Dashboard.spec.tsx`: verify `.header-secondary-controls` and `.header-subtitle` are absent from the top bar; verify `.header-menu-btn`, `.deploy-badge` absence in `.header-right`, and a single labeled Global Tax Year selector (`#global-tax-year`) synchronized across `TradesTab`, `DividendTab`, `RemittanceLog`, and `FilingSummarySheet`; verify header Filing Summary button reflects lock/drift/issue status; verify `.data-freshness` and per-tab `.year-filter` bars are gone.
  - `src/components/SyncStatusBadge.spec.tsx`: verify stable idle/syncing/saved slot without shifting adjacent header layout and icon cue support on narrow screens.
  - `src/components/FilingSummarySheet.spec.tsx`: verify `Withholding credit` renders in a separate Tax Credit subsection below `totalAssessableTHB` (never visually grouped as summed into total), verify Copy/Export/Lock behavior remains accurate, and verify the redundant footer `Close` button is removed.
  - `src/components/AuthScreen.spec.tsx`: verify 2 primary tabs (`Sign In | Sign Up`), Forgot Password navigation via link + back link, no duplicate form `<h2>`, `DeployBadge` in card footer instead of `.auth-toolbar`, and `.auth-dev-notice` hidden when `env === 'PRD'`.
- [x] 2.2 Implement Phase 2 components and styling:
  - Evolve `MobileHeaderSheet.tsx` into unified `HeaderMenu` (anchored popover on `>= 640px`, bottom sheet on `<= 639px`, non-sticky mobile header preserved in normal document flow) and update `Dashboard.tsx`.
  - Hoist Global Tax Year selector into `.dashboard-header` computing union of years across trades, capital-gain remittances, dividends, and current year; pass `selectedYear` into `TradesTab`, `DividendTab`, and `RemittanceLog` (removing local `remitYear` state and `.data-freshness`).
  - Stabilize `SyncStatusBadge.tsx`, refine `FilingSummarySheet.tsx` grouping and header readiness badge, and streamline `AuthScreen.tsx`.
  - Run `npm test` and `npm run lint` to verify Phase 2 passes and refactor cleanly.

## 3. Phase 3 — Above-the-Fold Simplification & Tiered KPI Hierarchy (TDD)

- [x] 3.1 Write failing tests (run `npm test` to confirm failure):
  - `src/components/TradesTab.spec.tsx`: verify `<details className="outstanding-proceeds">` starts collapsed (no `open` attribute), displays chevron + count + USD total in `<summary>`, and expands on click to reveal `Remit` and `Mark reinvested` actions; verify provider breakdown is omitted when `<= 1` broker has remittances in the selected year and renders inside collapsible `<details className="provider-breakdown">` when `> 1` brokers have remittances.
  - `src/components/DividendTab.spec.tsx`: verify `DividendTab` renders 4 engine-backed KPI cards (`Reportable Income THB`, `WHT Tax Credit THB`, `Gross Dividends USD`, `Unremitted USD`) using `DividendSummary` fields directly with no component arithmetic, verify `Unremitted` applies `warning` variant when `> 0`, and verify `.trade-cards` sits inside `.trade-table-section`.
- [x] 3.2 Implement Phase 3 layout and CSS changes:
  - Update `src/components/TradesTab.tsx` (collapse `outstanding-proceeds` by default with `<IconChevronDown />`, hide single-broker provider breakdown, wrap multi-broker breakdown in `<details className="provider-breakdown">`).
  - Update `src/components/DividendTab.tsx` (consolidate 6 KPI cards -> 4 cards in `.kpi-grid`, move `.trade-cards` inside `.trade-table-section`).
  - Update `src/index.css` so `.kpi-grid` stays 2-column down to `360px` on mobile instead of stacking 1-column at `<= 479px`, and style `.provider-breakdown` and chevron rotation cleanly.
  - Run `npm test` and `npm run lint` to verify Phase 3 passes and refactor cleanly.

## 4. Phase 4 — Unified Accessible BaseDialog Shell & Form Ergonomics (TDD)

- [x] 4.1 Write failing tests (run `npm test` to confirm failure):
  - `src/components/BaseDialog.spec.tsx`: verify `role="dialog"` / `"alertdialog"`, `aria-modal="true"`, `aria-labelledby`, focus trap (`Tab` / `Shift+Tab`), focus restoration on close, `Escape` and backdrop dismiss, sticky header/footer classes, and absence of inline fixed widths.
  - `src/components/DividendForm.spec.tsx`: verify `<form>` Enter-to-submit, localized field-level inline errors via `react-hook-form` + `zodResolver`, reactive `i18n.language` country notes, `BUY` symbol selection + country default WHT override, empty numeric placeholders (no literal `0` defaults), `inputMode="decimal"`, and immutable THB snapshot calculation.
  - `src/components/DividendRemitForm.spec.tsx`: verify `<form>` Enter-to-submit, `remitDate` defaulted to today with `max={today}`, `inputMode="decimal"`, localized validation/rejection handling (exceeds remaining balance, `<= 0`, rejection on `onRemit() === false`) without Thai substring matching, and strict compliance with disabled submit states (`amountUSD <= 0`, `remitFxRate <= 0`, `!remitDate`).
  - `src/components/TradeForm.spec.tsx` & `src/components/RemitForm.spec.tsx` & `src/components/ConfirmDialog.spec.tsx`: verify SELL mode omits disabled `Provider` `<select>` and shows inline provider badge, `TradeTypeToggle` locks during edit mode, empty numeric placeholders + `inputMode="decimal"`, single `Net fees` display, compact 3-column `RemitForm` live summary strip, and `ConfirmDialog` uses `BaseDialog` with `role="alertdialog"` and no inline `width: 400`.
- [x] 4.2 Implement `BaseDialog` and migrate all dialogs and forms:
  - Create `src/components/BaseDialog.tsx` and unified `.dialog-*` CSS rules (centered on `>= 640px`, `100dvh` / bottom-sheet on `<= 639px` with safe-area padding; remove divergent `.modal-overlay` / `.modal-content` rules).
  - Migrate `TradeForm`, `RemitForm`, `DividendForm`, `DividendRemitForm`, `MarkReinvestedDialog`, `DocRefDialog`, `ConfirmDialog`, `ChangePasswordDialog`, `SyncErrorDialog`, and `FilingSummarySheet` onto `BaseDialog`.
  - Migrate `DividendForm.tsx` and `DividendRemitForm.tsx` to `react-hook-form` + `zodResolver` (with structured error keys on `src/engine/dividendEngine.ts` / schemas if needed without altering calculation formulas).
  - Refine `TradeForm.tsx` and `RemitForm.tsx` field ergonomics, placeholders, SELL inline provider badge, and `TradeTypeToggle` edit lock.
  - Run `npm test` and `npm run lint` to verify Phase 4 passes and refactor cleanly.

## 5. Phase 5 — Responsive Tables, RemittanceLog Mobile Cards, Toolbars, Sorting & Discoverability (TDD)

- [x] 5.1 Write failing tests (run `npm test` to confirm failure):
  - `src/components/RemittanceLog.spec.tsx`: verify filtering by synchronized `selectedYear` prop, sorting columns (Date, Symbol, Amount THB, Taxable THB) with `.is-sorted` and `aria-sort`, paired `.trade-cards` rendering with counted totals summary banner (excluding `unapplied: true`), `pendingEntityKeys` guard parity on mobile cards, and Clear Filters recovery in empty-filter state.
  - `src/components/DividendTab.spec.tsx`: verify 8-column desktop table structure (`Symbol + Country` stacked, `Net / Gross USD`, `WHT USD + %`, `Remitted / Remaining USD`, `Reportable THB`, `.col-tablet-hide` `WHT Credit THB`, `Actions`), combined WHT% + USD in mobile cards, keyboard-accessible leading expand button (`aria-expanded`), column sorting, `<select>` status filter + Clear Filters with dividend-specific empty copy, and visible disabled Edit/Delete buttons with explanatory tooltip on remitted dividends.
  - `src/components/TradeTable.spec.tsx`: verify keyboard-accessible expand button (`aria-expanded`), removal of duplicate mobile `Total Fees` and buys/sells subtitle, `<select>` provider filter + Clear Filters button, and sorting by Date, Symbol, Amount, and Gain (`aria-sort` + `.is-sorted`).
- [x] 5.2 Implement Phase 5 table, card, toolbar, and discoverability upgrades:
  - Add paired `.trade-cards` mobile view + counted totals banner and sorting to `src/components/RemittanceLog.tsx`, and remove the `.remit-log-table` mobile override in `src/index.css`.
  - Compress `src/components/DividendTab.tsx` table to 8 responsive columns (removing hardcoded `th` pixel widths, adding `.col-tablet-hide` for `640–899px`), combine WHT% + USD in mobile cards, remove empty `.trade-card-divider`, show disabled+tooltip Edit/Delete buttons on remitted rows/cards, and add sorting + `<select>` status filter.
  - Update `src/components/TradeTable.tsx` with `<button aria-expanded>` expand control, Gain/Amount sorting, `<select>` provider filter, Clear Filters action, and deduplicated mobile card fields.
  - Run `npm test` and `npm run lint` to verify Phase 5 passes and refactor cleanly.

## 6. Phase 6 — 3-Tier Responsive Polish, Touch Ergonomics, Surface De-cluttering & 3-Viewport E2E (TDD)

- [x] 6.1 Write failing unit & E2E tests (run `npm test` to confirm unit tests fail before implementation):
  - `src/components/Tooltip.spec.tsx` (new) & `src/components/Toast.spec.tsx` (new) / `Dashboard.spec.tsx`: verify `Tooltip` clamps popover alignment near viewport edges and respects Escape/outside-click, verify `Toast` pauses auto-dismiss on mouse hover / focus, and verify `TabNav` + `useDensity` compact density rules.
  - `playwright.config.ts` & `e2e/responsive-smoke.spec.ts`: add `tablet` project (`768x1024`), update selectors for `HeaderMenu`, Global Tax Year sync, collapsed `Outstanding Proceeds`, 4 Dividend KPI cards, and `RemittanceLog` mobile cards vs. desktop/tablet table, and add zero-horizontal-overflow assertions (`scrollWidth <= innerWidth`) across Trades, Dividends, and Remittances in `desktop`, `tablet`, and `mobile`, plus English locale & theme smoke verification.
- [x] 6.2 Implement Phase 6 responsive polish and E2E suite:
  - Organize `src/index.css` cleanly into Mobile (`<= 639px`), Tablet (`640px–1023px`), and Desktop (`>= 1024px`) sections; remove outer `.trade-table-section` border/shadow/padding around `.trade-cards` on `<= 639px`; enforce `>= 44px` interactive touch targets (`@media (max-width: 767px), (pointer: coarse)`); refine `TabNav` for `360px` phones; extend `[data-density="compact"]` across cards, toolbars, collapsible sections, and forms.
  - Upgrade `src/components/Tooltip.tsx` with viewport edge clamping and `src/components/Toast.tsx` / `src/components/Dashboard.tsx` with pause-on-hover/focus timer.
  - Update `playwright.config.ts`, `e2e/fixtures.ts`, and `e2e/responsive-smoke.spec.ts`.
- [x] 6.3 Run all final verification gates:
  - `npm test` (all Jest unit/integration specs + `i18n.spec.ts` green)
  - `npm run lint` (zero `oxlint` warnings/errors)
  - `npm run build` and `npm run build:gas` (clean TypeScript + single-file GAS bundle build)
  - `npm run test:e2e` (all Playwright journeys and zero-overflow checks pass across `desktop` `1280x800`, `tablet` `768x1024`, and `mobile` `390x844`)
