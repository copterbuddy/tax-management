# Design

## Context

The application uses paired desktop (`table.trade-table`) and mobile (`div.trade-cards`) DOM trees controlled by CSS media queries (`src/index.css`), with custom SVG icons (`src/components/Icons.tsx`), `react-hook-form` + `zod`, Redux Toolkit slices (`tradeSlice`, `dividendSlice`, `filingSlice`, `authSlice`, `syncSlice`), and Thai/English `i18next` resources verified by `src/i18n/i18n.spec.ts`.

Three runtime invariants constrain all layout work:
1. **Google Apps Script `HtmlService` iframe scroll contract**: `html` keeps `height: 100%; overflow: hidden` and `body` serves as the scroll container (`height: 100%; overflow-y: auto; overflow-x: hidden; -webkit-overflow-scrolling: touch`). On mobile (`<= 639px`), `.dashboard-header` must remain in normal document flow (never `sticky` or `fixed`).
2. **Single-file bundle with zero UI/CSS dependencies**: `npm run build:gas` bundles everything into `gas-deploy/index.html` via `vite-plugin-singlefile`. Styling stays in plain CSS (`src/index.css`, `src/App.css`).
3. **Pure domain engines**: `src/engine/fifoEngine.ts`, `src/engine/dividendEngine.ts`, and `src/engine/filingSummary.ts` remain pure and unchanged in formula logic; components read engine outputs passed from `Dashboard.tsx` without inline arithmetic.

The repository already shipped `ux-v1` through `ux-v8`, `mobile-compact-header`, `fix-mobile-post-login-scroll`, and `fix-ui-parity-bugs-and-e2e-tests`, and has `optimistic-crud-sync` implemented in `openspec/changes/optimistic-crud-sync/`. Incremental feature additions left header crowding (`640px–1180px`), heavy above-the-fold stacking, inconsistent modal implementations, broken CSS selectors (`.mono`, sticky `thead th`), and missing tablet (`640–1023px`) and mobile `RemittanceLog` adaptations.

## Goals / Non-Goals

**Goals:**
- Deliver a clean, scannable, clutter-free UI across Mobile (`<= 639px`), Tablet (`640px–1023px`), and Desktop (`>= 1024px`) in 6 sequential, independently testable phases.
- Eliminate the `640px–1180px` header overflow and synchronize tax-year filtering across all three tabs and `FilingSummarySheet`.
- Reduce above-the-fold vertical bulk on Trades and Dividends tabs while preserving every domain figure and action.
- Standardize all 10 dialogs/sheets/forms onto one accessible `BaseDialog` primitive and consistent `react-hook-form` + `zod` ergonomics.
- Achieve true 3-tier responsive parity (`RemittanceLog` mobile cards, 8-column responsive `DividendTab` table, flat mobile card surfaces, `>= 44px` touch targets, viewport-clamped tooltips) guarded by 3-viewport Playwright E2E checks.

**Non-Goals:**
- Changing Thai PND 90 tax calculation rules, FIFO matching, or GAS Sheets API payloads.
- Adding a CSS framework (Tailwind, MUI, etc.) or external icon package.
- Converting paired CSS-toggled table/card DOMs to JS `useMediaQuery` conditional rendering (paired DOM + Playwright visibility tests prevent jsdom/SSR mismatch).
- Making the mobile header sticky inside the GAS iframe.

## Decisions

### Phase 1 — Foundation: CSS Bug Fixes, Design Tokens, Typography & i18n Copy Cleanup

1. **Fix broken CSS mechanics before layout changes**:
   - Un-nest `.mono` out of `.remit-preview-info` in `src/index.css` so all 31 `.mono` usages render in `JetBrains Mono` with `font-variant-numeric: tabular-nums`.
   - Replace `.trade-table-section { overflow: hidden }` with `overflow: clip` so `.trade-table thead th { position: sticky; top: 0 }` functions cleanly inside scrolling containers while keeping rounded corner clipping.
   - Replace `var(--color-text)` on `.sync-error-summary` with `var(--color-text-primary)`; define `.form-error-banner` (styled consistently with `.validation-error`), `.btn-sm`, `.btn-link`, `.empty-state-title`, `.empty-state-desc`, and `.remit-breakdown*` rules (or refactor JSX to shared classes), and remove dead `.col-provider` / `.col-price` / `.col-total-fees` rules.
   - Deduplicate dark-theme custom properties using a single selector/token pattern, tokenize `--z-sticky`, `--z-modal`, `--z-popover`, `--z-toast` (ensuring stacked `ConfirmDialog` sits above parent form modals and tooltips do not bleed over modals unexpectedly), and remove unused CSS custom properties (`--color-danger-border`, `--color-table-row-alt`, `--radius-none`, `--space-10`).
   - Replace `.kpi-value { word-break: break-all }` with `font-size: clamp(1.125rem, 2.4vw, 1.5rem); white-space: nowrap; overflow-wrap: normal;` and remove the misleading `.kpi-card:hover { transform: translateY(-2px); }` lift on non-interactive summary cards.
2. **Typography, Thai language sync & viewport safe-areas**:
   - Add `viewport-fit=cover` to `<meta name="viewport">` in `index.html` so `env(safe-area-inset-bottom)` activates on notched mobile devices.
   - Sync `document.documentElement.lang` on `i18next` initialization and every `changeLanguage` event (`src/i18n/index.ts`), and add `:lang(th)` CSS rules setting `letter-spacing: 0` on `.kpi-title` and `th` so Thai vowels and tone marks never clip or drift.
   - Fix `ThemeContext.tsx` `getInitialTheme()` so `prefers-color-scheme: light` is honored only if explicitly desired, or keep explicit default `'dark'` comment truthful and aligned with `app-shell-preferences` spec (`prefers-color-scheme: dark` -> `'dark'`, else default `'dark'` per existing spec scenario).
3. **i18n copy cleanup**:
   - Strip all 25 decorative emojis from `th/*.json` and `en/*.json`; rely on monochrome `Icons.tsx` SVGs for visual cues.
   - Translate leftover English terms inside `th/dividend.json` (`Symbol`, `Gross (USD)`, `Actual THB Received`, etc.) and remove the leaked Thai parenthetical in `en/remittance.json`.
   - Align `remittance.json` copy from `"Estimated tax"` / `"ภาษีโดยประมาณ"` to assessable income phrasing matching `common:kpiEstTax`.
   - Tighten verbose 35–38 char KPI titles in `en/common.json` (preserving required assessable-income and proceeds-outside-Thailand semantics from `dashboard-tab-layout`) and prune unused keys while keeping `src/i18n/i18n.spec.ts` green.

### Phase 2 — Unified Responsive Header, Global Tax Year, Filing Summary & AuthScreen Declutter

1. **Unified `HeaderMenu` across Desktop, Tablet, and Mobile**:
   - *Decision*: Evolve `MobileHeaderSheet.tsx` into a single `HeaderMenu` component triggered by `.header-menu-btn` on ALL viewports (`<= 639px`, `640px–1023px`, `>= 1024px`), removing `.header-secondary-controls` from the top bar.
   - On `>= 640px`, `HeaderMenu` renders as an anchored top-right popover panel under `.header-menu-btn` (showing user display name on the trigger or inside the menu); on `<= 639px`, it renders as the bottom sheet.
   - Inside `HeaderMenu`: Theme segmented toggle, Language (`TH`/`EN`) segmented toggle, Density (`Comfortable`/`Compact`) segmented toggle, Account actions (`Change Password`, `Sign Out` when signed in), and `DeployBadge` in the footer.
   - Remove `.header-subtitle` and emoji from `appTitle` on all viewports; optionally display a compact non-PRD env pill in `.header-left` only when `env !== 'PRD'`.
   - *Alternative considered*: Keeping Theme/Language inline on `>= 1024px` and collapsing only `640px–1023px`. Rejected because unified menu keeps the top bar identical across desktop/tablet, eliminates ~500px of permanent visual clutter, and prevents Thai/user-display-name length from ever overflowing `1024–1180px` viewports.
2. **Synchronized Global Tax Year selector**:
   - *Decision*: Lift tax-year selection into `.dashboard-header` (`#global-tax-year`, explicitly labeled `Tax Year` / `ปีภาษี`). Selecting a year updates `trade.selectedTaxYear`, `dividend.displayYear`, and `RemittanceLog`'s `selectedYear` prop simultaneously, and populates available years as the sorted union of years across trades, capital-gain remittances, dividends, and the current year.
   - Remove the 3 per-tab `.year-filter` strips (`TradesTab`, `DividendTab`, `RemittanceLog`) and remove `.data-freshness` from `TradesTab` (using `SyncStatusBadge` as the sole freshness source).
   - *Alternative considered*: Keeping independent tab years and linking only Filing Summary to Trades. Rejected because users expect a single tax-filing year context across tabs and header Filing Summary, and removing 3 bars reclaims ~56px above the fold on every tab.
3. **Stabilized `SyncStatusBadge`**:
   - Reserve a calm fixed-height / minimal-shift slot (or subtle idle cloud/check indicator on active sync history) and render a crisp compact icon+status cue on `<= 639px` instead of a bare 7px unlabeled dot.
4. **`FilingSummarySheet` clarity & header readiness indicator**:
   - Group `FilingSummarySheet` figures into two clearly separated `<dl>` / sections:
     - **Assessable Income (THB)**: Dividend income (gross) + Capital gain remitted -> divider -> **Total assessable income**.
     - **Tax Credit (THB)** (below total, visually distinct): **Withholding tax credit** (with a brief note that credit is declared separately on PND 90, not added to assessable income).
   - Show a compact status dot/badge on the header `Filing summary {year}` button when the selected year is locked, drifted (`changedFilingFields.length > 0`), or has unresolved filing issues.
   - Remove the redundant footer `Close` button (relying on header `×`, Escape, and backdrop click).
5. **`AuthScreen` cleanup**:
   - Reduce `.auth-mode-tabs` to 2 primary tabs (`Sign In | Sign Up`); keep `Forgot Password` reachable via the `Forgot password?` link on `LoginForm` and a `Back to sign in` link on `ForgotPasswordForm`.
   - Remove duplicate `<h2>` headings inside `LoginForm`/`SignupForm`/`ForgotPasswordForm` that repeat the tab label, gate `.auth-dev-notice` behind `getDeployInfo().env !== 'PRD'`, and move `DeployBadge` from `.auth-toolbar` to the bottom footer of `.auth-card`.

### Phase 3 — Above-the-Fold Simplification & Tiered KPI Hierarchy

1. **`TradesTab` decluttering**:
   - Remove `open` from `<details className="outstanding-proceeds">` so it starts collapsed by default, add `<IconChevronDown />` / rotation cue to `.outstanding-summary`, and retain the count + total USD badge so unresolved proceeds remain one click away without consuming 300px+ above the table.
   - Hide the Provider breakdown strip when `summary.providerBreakdown.length <= 1` (preventing duplication of primary KPIs #1–#2 for single-broker users). When `> 1` providers have remittances in the year, render the breakdown inside a compact collapsible `<details className="provider-breakdown">` (collapsed by default or compact horizontal list) rather than a full second KPI card row.
2. **`DividendTab` 4-card KPI consolidation**:
   - Consolidate the 6 `KpiCard`s (`kpi-grid-3`) into 4 `KpiCard`s using existing `DividendSummary` engine fields (zero component math), grouping Thai PND 90 filing figures first:
     1. **Reportable Income (THB)** — `summary.totalGrossEquivalentTHB` (`highlight` when `> 0`), `subValue`: Net received `฿{totalReportableIncomeTHB}`.
     2. **WHT Tax Credit (THB)** — `summary.totalWhtCreditTHB`, `subValue`: Total WHT `-$ {totalWhtUSD}`.
     3. **Gross Dividends (USD)** — `summary.totalGrossUSD`, `subValue`: Remitted `${totalRemittedUSD}` (`{remittedCount} remitted`).
     4. **Unremitted (USD)** — `summary.totalUnremittedUSD` (`warning` when `> 0`), `subValue`: `{recordCount}` records.
3. **Mobile KPI viewport budget (`<= 639px`) & DOM placement**:
   - Keep `.kpi-grid` as a **2-column** grid (`repeat(2, minmax(0, 1fr))`) on mobile down to `360px` with compact vertical padding and `clamp()` value sizing instead of stacking to `1fr` at `<= 479px` — cutting KPI height on phones in half.
   - Move `DividendTab`'s `.trade-cards` sibling inside `.trade-table-section` (matching `TradeTable`) so mobile views never leave an orphaned header-only card shell above the cards.

### Phase 4 — Unified Accessible `BaseDialog` / Sheet Shell & Form Ergonomics

1. **Unified `BaseDialog` component (`src/components/BaseDialog.tsx`)**:
   - Props: `open`, `onClose`, `title`, `subtitle?`, `role?: 'dialog' | 'alertdialog'`, `size?: 'sm' | 'md' | 'lg'`, `footer?`, `children`.
   - Behavior:
     - Focuses first focusable element (or dialog container) on open, traps `Tab` / `Shift+Tab` inside the modal, and restores focus to the trigger element on unmount/close.
     - Dismisses on `Escape` and backdrop overlay click (with `stopPropagation` inside dialog surface).
     - Sticky `.dialog-header` and sticky `.dialog-footer` inside a `max-height: 90dvh` (`>= 640px`) / `height: 100dvh` or bottom-sheet (`<= 639px`) container with safe-area bottom padding.
     - Removes `.modal-overlay`/`.modal-content` CSS split and `ConfirmDialog`'s hardcoded `style={{ width: 400 }}`.
   - Migrate `TradeForm`, `RemitForm`, `DividendForm`, `DividendRemitForm`, `MarkReinvestedDialog`, `DocRefDialog`, `ConfirmDialog`, `ChangePasswordDialog`, `SyncErrorDialog`, and `FilingSummarySheet` onto `BaseDialog`.
2. **`DividendForm` & `DividendRemitForm` RHF + Zod parity**:
   - Refactor both components to `react-hook-form` + `zodResolver` inside `<form>` (enabling Enter-to-submit and consistent field-level inline `.error-msg` validation, replacing manual `useState` error banners and hardcoded English strings).
   - Use `useTranslation().i18n.language` reactively instead of reading `document.documentElement.lang` / `localStorage`.
   - In `DividendRemitForm`, default `remitDate` to today (`YYYY-MM-DD`) and set `max={today}` (matching `RemitForm`), use `inputMode="decimal"`, preserve the `dividend-remit-submit-state` contract (Submit disabled when `amountUSD <= 0`, `remitFxRate <= 0`, or `!remitDate`), and replace Thai substring checks (`reason?.includes('เกิน')`) with structured validation/error codes on `validateRemittance` or schema checks.
3. **`TradeForm` & `RemitForm` ergonomics**:
   - In `TradeForm` SELL mode, remove the disabled `Provider` `<select>` and its auto-filled hint; display the selected symbol's `provider` as a clean inline read-only pill next to the symbol selector.
   - Replace literal `0` initial numeric values (`quantity`, `priceUSD`, `amountUSD`, `fxRateTHB`, `grossAmountUSD`, `whtRate` keeps country default) with empty string / `undefined` + helpful placeholders and `inputMode="decimal"`.
   - Lock `TradeTypeToggle` when `editingTrade` is present (changing an existing trade's BUY↔SELL type safely requires delete+recreate or dedicated conversion, preventing accidental wipes), and show net fees only once (inside the live summary bar or collapsible header when collapsed).
   - Standardize `RemitForm` preview block into a compact 3-column `.trade-live-summary` strip matching `TradeForm`, removing repetitive option-vs-box duplication.

### Phase 5 — Responsive Tables, `RemittanceLog` Mobile Cards, Toolbars, Sorting & Discoverability

1. **`RemittanceLog` paired mobile cards + totals banner**:
   - Remove the `.remit-log-table` exception in `src/index.css` so `.trade-table` hides at `<= 639px` across all 3 tabs consistently.
   - Render `.trade-cards` in `RemittanceLog` on `<= 639px` alongside a compact counted-totals summary bar (`Total USD`, `Total THB`, `Taxable THB`, excluding `unapplied: true` rows), with `unapplied` badge + reason, `notes`, doc-ref indicator/button, edit/delete actions, and `pendingEntityKeys` syncing guards.
2. **`DividendTab` responsive 8-column table & mobile card density**:
   - Remove the 11 inline `style={{ width: '...' }}` declarations totaling 1,115px.
   - Consolidate into 8 responsive columns using the `.cell-stack` pattern established in `TradeTable`:
     1. `Date`
     2. `Symbol + Country` (flag + country code stacked subtly beneath symbol)
     3. `Net / Gross (USD)` (stacked, Net primary + Gross muted)
     4. `WHT (USD + %)` (already stacked)
     5. `Remitted / Remaining (USD)` (stacked with status pill)
     6. `Reportable (THB)` (scoped to `selectedYear`)
     7. `WHT Credit (THB)` (`.col-tablet-hide` hidden at `640px–899px` tablet widths, still visible in expanded details & `>= 900px`)
     8. `Actions`
   - Combine `WHT%` and `WHT (USD)` into a single row on mobile dividend cards (matching desktop density) and remove the empty `.trade-card-divider` div.
3. **Toolbar standardization, sorting, keyboard expansion & action discoverability**:
   - Standardize `.trade-table-controls` across all 3 tabs: `flex: 1` search input (`width: 100%` on mobile), `<select className="filter-select">` for multi-option Provider (`TradeTable`, `RemittanceLog`) and Remittance Status (`DividendTab`) filters (replacing wrapping 4-pill groups while keeping `All | BUY | SELL` compact toggle or `<select>` cleanly), plus a `Clear filters` button inside filtered-empty states with tab-accurate empty-filter copy (replacing `trade:noMatchingTrades` misuse in `DividendTab` and `RemittanceLog`).
   - Replace desktop `<tr onClick>`-only row expansion in `TradeTable` and `DividendTab` with a keyboard-accessible leading `<button type="button" aria-expanded={...} aria-label={...}>` (keeping row click convenient without breaking interactive button focus).
   - Implement consistent column sorting with `.is-sorted` and `aria-sort` across `TradeTable` (Date, Symbol, Amount/Total, Gain), `DividendTab` (Date, Symbol, Gross/Net, Reportable THB), and `RemittanceLog` (Date, Symbol, Amount THB, Taxable THB), removing dead `'provider'` union drift.
   - Keep Edit and Delete action buttons visible (in `disabled` state with explanatory tooltip/title) on remitted dividends (`DividendTab`) rather than hiding them completely, matching `TradeTable`'s discoverability.

### Phase 6 — 3-Tier Responsive Polish, Touch Ergonomics, Surface De-cluttering & 3-Viewport E2E

1. **Standardized 3-tier breakpoints & mobile surface flattening**:
   - Cleanly organize `src/index.css` breakpoints into Mobile (`<= 639px`), Tablet (`640px–1023px`), and Desktop (`>= 1024px`).
   - At `<= 639px`, strip `.trade-table-section` outer border, box-shadow, and horizontal padding so `.trade-cards` sit directly on the page background (eliminating 3-level nested boxes).
   - Ensure `.tab-nav` tabs fit cleanly on `360px` phones (compact gap/font or icon+label stacking without horizontal clipping).
2. **Touch targets, Tooltip clamping, Toast & Density parity**:
   - Enforce `min-width: 44px; min-height: 44px` (or `::after` expanded hit target for compact visual badges like `.tooltip-trigger`) at `@media (max-width: 767px), (pointer: coarse)` for `.btn-icon`, `.btn-close`, `.toast-close`, `.tab-btn`, and `.header-menu-btn`.
   - Upgrade `Tooltip.tsx` to measure trigger bounding box and align `.tooltip-popover` dynamically (`left` / `center` / `right` or bottom-anchored full-width sheet on narrow viewports) so popovers never clip off-screen.
   - Upgrade `Toast.tsx` / `Dashboard.tsx` timer to pause auto-dismiss on mouse hover or focus-within.
   - Extend `[data-density="compact"]` tokens to `.trade-card`, `.trade-table-controls`, `.outstanding-proceeds`, `.provider-breakdown`, and `.dialog-body` / `.form-group`.
3. **3-Viewport Playwright E2E suite**:
   - Add `tablet` (`768x1024`) project to `playwright.config.ts` alongside `desktop` (`1280x800`) and `mobile` (`390x844`).
   - Update `e2e/responsive-smoke.spec.ts` selectors for `HeaderMenu`, Global Tax Year sync, collapsed `Outstanding Proceeds`, 4 Dividend KPIs, and `RemittanceLog` mobile cards vs. desktop/tablet table; add an automated zero-horizontal-overflow assertion (`document.documentElement.scrollWidth <= window.innerWidth` and `document.body.scrollWidth <= window.innerWidth`) across all 3 tabs and all 3 viewports, plus English locale and light/dark theme checks.

## Risks / Trade-offs

- **E2E & Jest selector churn**: Consolidating `.header-secondary-controls` into `HeaderMenu`, moving per-tab `.year-filter` into `.dashboard-header`, switching `RemittanceLog` to mobile cards, and replacing `.modal-overlay` with `BaseDialog` will break tests querying old classes/selectors.
  - *Mitigation*: Sequence tests phase-by-phase with strict TDD — update unit/integration tests alongside each phase and update `e2e/responsive-smoke.spec.ts` in Phase 6 against `npm run preview`.
- **GAS `HtmlService` iframe scroll regression**: Touching root layout or header/sheet CSS can accidentally break nested iframe scrolling on mobile Safari/Chrome.
  - *Mitigation*: Leave `html` / `body` / `#root` scroll rules untouched, keep mobile header non-sticky, and avoid `100vh` (prefer `100dvh`) inside overlays only.
- **`DividendRemitForm` submit-button contract**: Spec `dividend-remit-submit-state` strictly requires the submit button to carry `disabled` when `amountUSD <= 0`, `remitFxRate <= 0`, or `remitDate === ''`.
  - *Mitigation*: Compute `isSubmitDisabled` explicitly from RHF `watch()` / `isValid` and verify every scenario in `DividendRemitForm.spec.tsx`.
- **`i18n.spec.ts` key gate**: Stripping emojis, fixing Tinglish, or pruning unused keys across `th` and `en` bundles will fail CI if any reference drifts out of sync.
  - *Mitigation*: Run `src/i18n/i18n.spec.ts` after Phase 1 and at every phase boundary.
