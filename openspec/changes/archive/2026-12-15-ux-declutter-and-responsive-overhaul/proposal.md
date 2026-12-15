# Proposal

## Why

A full UX/UI, CSS, i18n, and responsive audit across desktop (`>= 1024px`), tablet (`640px–1023px`), and mobile (`<= 639px`) viewports uncovered accumulated visual clutter, redundant or low-value UI chrome, broken stylesheet behaviors, and responsive layout gaps across the application:

1. **Header bloat and tablet overflow (`640px–1180px`)**:
   - `.header-right` in `Dashboard.tsx` packs 8–9 inline controls (`SyncStatusBadge`, `Filing summary`, `header-account` with display name + Change Password + Sign Out, unlabeled `IconSliders` density toggle, Theme toggle, `TH | EN` language switcher, and `DeployBadge`) with `flex-shrink: 0` all the way down to `640px`, causing horizontal overflow and clipping across tablet and small-laptop widths.
   - `DeployBadge` (`PRD · dd/MM/yyyy HH:mm`), `Change password`, `Sign out`, and Density are low-frequency utilities occupying permanent top-level chrome, while `.header-subtitle` ("FIFO Capital Gains Calculator — Revenue Dept. Rules") is outdated now that Dividends and Remittances are first-class tabs.
   - `AuthScreen.tsx` exposes three top tabs (`Sign In | Sign Up | Reset Password`) even though `LoginForm` already links to reset password, repeats the active tab title as `<h2>`, shows `.auth-dev-notice` unconditionally in `PRD`, and places `DeployBadge` in `.auth-toolbar`.

2. **Above-the-fold stacking crisis & fragmented periods**:
   - Trades, Dividends, and Remittances each maintain independent `.year-filter` controls (`RemittanceLog` resets on tab switch via local state), while the header's `Filing summary {selectedTaxYear}` button silently tracks only `TradesTab`.
   - `TradesTab` stacks `.year-filter` (with a misleading green `.data-freshness` dot reading `max(trade.date)`), 4 KPI cards, an open-by-default `<details className="outstanding-proceeds" open>` list (~300px+), and a second `Provider` KPI card row (even for a single broker), pushing row 1 of `TradeTable` ~1,150–1,400px down on mobile and below the fold on 1280×800 laptops.
   - `DividendTab` renders 6 equal-weight KPI cards (`kpi-grid-3`) mixing USD and THB while placing the key Thai PND 90 figure (`Reportable Income`) in slot #4.

3. **Hidden CSS/UX bugs, dual modal systems & copy clutter**:
   - `.remit-preview-line .mono` is accidentally nested inside `.remit-preview-info` in `src/index.css`, disabling `JetBrains Mono` + `tabular-nums` across 31 `.mono` call sites.
   - `.trade-table-section` sets `overflow: hidden`, breaking `position: sticky; top: 0` on `.trade-table thead th`.
   - Missing CSS definitions for `.form-error-banner`, `.btn-sm`, `.btn-link`, `.trade-card-divider`, and `var(--color-text)`, plus duplicate dark-theme token blocks.
   - `DividendForm` and `DividendRemitForm` use a separate `.modal-overlay`/`.modal-content` shell without `<form>` (preventing Enter-to-submit), `react-hook-form` + `zodResolver`, mobile full-height sizing, or localized field-level errors (`DividendRemitForm` also defaults `remitDate` to `''`, silently disables Submit, lacks `max={today}`, and branches on Thai engine strings), while `ConfirmDialog` hardcodes inline `style={{ width: 400 }}`.
   - `TradeForm` (SELL mode) renders a redundant disabled `Provider` `<select>` beneath the symbol dropdown (which already names provider and available shares), defaults numeric fields to `0`, lacks `inputMode="decimal"`, duplicates net fees in two places, and wipes fields silently on BUY/SELL switch; `RemitForm` also defaults numbers to `0` and shows an oversized 5-paragraph preview.
   - `FilingSummarySheet` lists `Withholding credit` above `Total assessable income`, visually implying it is summed into `totalAssessableTHB` when it is a separate tax credit, and adds a redundant footer `Close` button.
   - `index.html` hardcodes `<html lang="en">` without syncing `th`, omits `viewport-fit=cover` (breaking `env(safe-area-inset-bottom)`), Thai `letter-spacing: 0.04em` distorts diacritics, `.kpi-value` uses `word-break: break-all`, and locale JSONs contain 25 decorative emojis, mixed Tinglish in `th/dividend.json`, and ~37 unused keys.

4. **Binary responsive gaps (`<= 639px` vs `>= 640px`)**:
   - No tablet layout tier (`640px–1023px`) exists; `DividendTab`'s 11 fixed-width columns total **1,115px** (`.col-optional` never hides), causing horizontal table scroll across tablet widths.
   - `RemittanceLog` keeps `.remit-log-table` as an 8-column horizontally scrolling HTML table on `<= 639px` mobile instead of paired mobile cards.
   - Mobile `.trade-card` sits inside bordered `.trade-table-section` and bordered `.mobile-trade-detail` (3 nested boxes), `.kpi-grid` collapses to 1 column at `<= 479px` making KPIs ~1.5 screens tall, interactive controls fall below 44px touch targets, `Tooltip` clips on viewport edges, and Playwright (`playwright.config.ts`) only tests `1280x800` and `390x844`.

## What Changes

Deliver all UX/UI, clutter reduction, form ergonomics, and responsive improvements in one OpenSpec change executed in **6 sequential phases**:

1. **Phase 1 — Foundation: CSS Bug Fixes, Design Tokens, Typography & i18n Copy Hygiene**:
   - Fix nested `.mono` rule, restore sticky `thead th` via `overflow: clip`, define missing CSS utility/error classes, deduplicate dark-theme CSS tokens, add semantic z-index/surface tokens, fix `.kpi-value` wrapping with `clamp()` and remove misleading `.kpi-card:hover` lift.
   - Sync `document.documentElement.lang` on i18n init/change, disable Thai letter-spacing distortion, add `viewport-fit=cover` to `index.html`, strip all 25 emojis from locale JSONs, fix Tinglish/untranslated Thai strings and outdated `"tax"` wording in `remittance.json`, tighten verbose KPI titles, and prune unused i18n keys.

2. **Phase 2 — Unified Responsive Header, Synchronized Global Tax Year, Filing Summary & AuthScreen Declutter**:
   - Evolve `MobileHeaderSheet` into a unified `HeaderMenu` (anchored popover on `>= 640px`, bottom sheet on `<= 639px`) triggered by `.header-menu-btn` across all viewports; move account maintenance (`Change password`, `Sign out`, display name), `Density`, `Theme`, `Language`, and `DeployBadge` inside it (showing a tiny non-PRD pill in the header only when `env !== 'PRD'`).
   - Replace `.header-subtitle` and emoji title prefix with a clean single-line header wordmark + SVG mark.
   - Hoist one synchronized Global Tax Year selector into `.dashboard-header` governing Trades, Dividends, Remittances, and `FilingSummarySheet`, eliminating the 3 per-tab `.year-filter` bars and the misleading `.data-freshness` indicator.
   - Stabilize `SyncStatusBadge` header space so transitions never shift header actions, and show an icon cue on mobile.
   - Group `FilingSummarySheet` figures into Assessable Income vs. Withholding Tax Credit, add status/lock/issue indicator on the header Filing button, and remove the redundant footer `Close` button.
   - Simplify `AuthScreen` to 2 mode tabs (`Sign In | Sign Up`), keep Forgot Password via inline link + Back link, remove duplicate `<h2>`, gate `.auth-dev-notice` by `env !== 'PRD'`, and move `DeployBadge` to the auth card footer.

3. **Phase 3 — Above-the-Fold Simplification & Tiered KPI Hierarchy**:
   - Collapse `Outstanding Proceeds` (`TradesTab`) by default (remove `open`, add chevron indicator, preserve count + USD badge in `<summary>`).
   - Hide the Provider KPI row when `<= 1` broker has remittances in the selected year, and wrap multi-broker breakdown (`> 1` broker) in a compact collapsible `<details>` block.
   - Consolidate `DividendTab` from 6 equal-weight KPI cards (`kpi-grid-3`) to 4 engine-backed KPI cards prioritizing THB filing figures (`Reportable Income`, `WHT Tax Credit`) ahead of USD figures (`Gross Dividends`, `Unremitted`), matching `TradesTab`'s 4-card rhythm.
   - Keep mobile KPI grids in a compact 2-column layout down to `360px` instead of stacking 1-column at `<= 479px`, and move `DividendTab`'s `.trade-cards` inside `.trade-table-section`.

4. **Phase 4 — Unified Accessible `BaseDialog` / Sheet Shell & Form Ergonomics**:
   - Introduce `src/components/BaseDialog.tsx` (`role="dialog" | "alertdialog"`, `aria-modal="true"`, focus trap + focus restoration, sticky header + sticky action footer, Escape + backdrop dismiss, responsive centered dialog on `>= 640px` and full-height `100dvh` / bottom sheet on `<= 639px`) and migrate all 10 dialogs/forms/sheets onto it.
   - Remove `ConfirmDialog` inline `width: 400` and unify `.modal-overlay`/`.modal-content` with `.trade-form-overlay`/`.trade-form-modal`.
   - Migrate `DividendForm` and `DividendRemitForm` to `react-hook-form` + `zodResolver` inside `<form>` supporting Enter-to-submit, localized field-level errors, reactive `i18n.language`, `remitDate` defaulted to today with `max={today}`, `inputMode="decimal"`, and structured validation codes without Thai string matching.
   - Remove redundant disabled SELL Provider `<select>` in `TradeForm` (display inline provider badge), replace literal `0` defaults with empty placeholders + `inputMode="decimal"` across `TradeForm` and `RemitForm`, lock `TradeTypeToggle` when editing, avoid duplicate net-fees display, and compact `RemitForm`'s preview bar.

5. **Phase 5 — Responsive Tables, `RemittanceLog` Mobile Cards, Unified Toolbars, Sorting & Discoverability**:
   - Implement paired `.trade-cards` mobile view + counted totals summary banner in `RemittanceLog` (`<= 639px`), respecting `pendingEntityKeys` and excluding `unapplied` rows from totals; retire `.remit-log-table` mobile horizontal-scroll exception.
   - Compress `DividendTab` desktop table from 11 fixed-width columns (1,115px) to 8 responsive stacked columns (`Date`, `Symbol + Country`, `Net / Gross USD`, `WHT USD + %`, `Remitted / Remaining USD`, `Reportable THB`, `WHT Credit THB` hidden at `640–899px`, `Actions`) and merge WHT% + USD in mobile cards.
   - Standardize table toolbars across all 3 tabs (full-width mobile search, compact `<select>` for multi-option Provider/Status filters, Clear Filters button, tab-accurate empty-filter copy), add keyboard-accessible leading expand buttons (`aria-expanded`) in `TradeTable` and `DividendTab`, enable column sorting (`.is-sorted` / `aria-sort`) across all 3 tables, and keep remitted dividend Edit/Delete buttons visible as disabled controls with explanatory tooltips.

6. **Phase 6 — 3-Tier Responsive Polish, Touch Ergonomics, Surface De-cluttering & 3-Viewport E2E**:
   - Standardize breakpoints into Mobile (`<= 639px`), Tablet (`640px–1023px`), and Desktop (`>= 1024px`).
   - Strip redundant outer `.trade-table-section` card borders/shadows around `.trade-cards` at `<= 639px`, enforce `>= 44px` interactive touch targets on mobile/coarse pointers, add viewport collision clamping to `Tooltip`, add pause-on-hover/focus to `Toast`, extend `[data-density="compact"]` to mobile cards/toolbars/forms, and ensure `TabNav` fits 360px cleanly.
   - Expand `playwright.config.ts` and `e2e/responsive-smoke.spec.ts` to cover `desktop` (`1280x800`), `tablet` (`768x1024`), and `mobile` (`390x844`), asserting zero horizontal overflow (`scrollWidth <= innerWidth`) across all tabs and viewports plus English/theme smoke coverage.

## Capabilities

### New Capabilities
*(None — all improvements evolve existing capabilities.)*

### Modified Capabilities
- `app-shell-preferences`: Sync `<html lang>` and disable Thai letter-spacing, add `viewport-fit=cover`, move `DeployBadge` out of header/auth toolbars into menu/card footers, and streamline `AuthScreen` to 2 primary tabs with environment-gated dev notices.
- `mobile-compact-header`: Unify desktop, tablet, and mobile header around a single non-wrapping bar and `HeaderMenu` (popover on `>= 640px`, bottom sheet on `<= 639px`), eliminating the `640px–1180px` overflow while keeping the mobile header non-sticky for GAS iframes.
- `dashboard-tab-layout`: Replace 3 disconnected per-tab year filters and `.data-freshness` with one synchronized Global Tax Year selector in the header, hide single-broker provider KPIs / collapse multi-broker breakdown, and align empty-state guidance with the global year + Clear Filters action.
- `visual-comfort`: Fix `.mono` and sticky table headers, remove emojis, unify all dialogs on `BaseDialog`, keep 2-column mobile KPI grids, flatten nested mobile card boxes, collapse Outstanding Proceeds by default, clamp `Tooltip`, expand compact density, and enforce `>= 44px` touch targets.
- `filing-summary`: Visually separate Withholding Tax Credit below Total Assessable Income, surface year lock/issue readiness on the header Filing Summary button, and remove the duplicate footer Close button.
- `dividend-tracker`: Consolidate Dividend KPIs from 6 to 4 cards (THB filing hero first), compress the 11-column table to 8 responsive stacked columns (`.trade-cards` inside `.trade-table-section`), migrate `DividendForm`/`DividendRemitForm` to RHF+Zod inside `<form>`, and expose disabled tooltips on locked remitted records.
- `remittance-log`: Filter by synchronized Global Tax Year, add column sorting, replace mobile horizontal table scrolling with paired mobile cards + totals banner, and streamline `RemitForm` ergonomics.
- `e2e-responsive-smoke-tests`: Add a `tablet` (`768x1024`) Playwright project, assert zero horizontal overflow across all 3 tabs and 3 viewports, and verify the unified header menu, Global Tax Year sync, `RemittanceLog` mobile cards, collapsed `Outstanding Proceeds`, and 4-card Dividend KPIs.

## Impact

- **Shell, Preferences & Auth**: `index.html`, `src/i18n/index.ts`, `src/i18n/locales/{th,en}/*.json`, `src/components/Dashboard.tsx`, `src/components/MobileHeaderSheet.tsx` (evolved to `HeaderMenu.tsx` or updated in place), `src/components/SyncStatusBadge.tsx`, `src/components/DeployBadge.tsx`, `src/components/TabNav.tsx`, `src/components/AuthScreen.tsx`, `src/components/FilingSummarySheet.tsx`
- **Workflows, Forms & Dialogs**: `src/components/BaseDialog.tsx` (new), `src/components/TradesTab.tsx`, `src/components/TradeTable.tsx`, `src/components/TradeForm.tsx`, `src/components/RemittanceLog.tsx`, `src/components/RemitForm.tsx`, `src/components/DividendTab.tsx`, `src/components/DividendForm.tsx`, `src/components/DividendRemitForm.tsx`, `src/components/MarkReinvestedDialog.tsx`, `src/components/DocRefDialog.tsx`, `src/components/ConfirmDialog.tsx`, `src/components/ChangePasswordDialog.tsx`, `src/components/SyncErrorDialog.tsx`, `src/components/Tooltip.tsx`, `src/components/Toast.tsx`, `src/components/Icons.tsx`, `src/validation/schemas.ts`, `src/index.css`, `src/App.css`
- **Tests & E2E**: `src/**/*.spec.ts(x)`, `src/i18n/i18n.spec.ts`, `playwright.config.ts`, `e2e/responsive-smoke.spec.ts`, `e2e/fixtures.ts`
- **Preserved Invariants**: GAS `HtmlService` iframe vertical scroll contract (`html`/`body`), non-sticky mobile header, pure `src/engine/` calculation functions, all Thai PND 90 FIFO / remittance-year / WHT credit / non-deductible loss rules, and `vite-plugin-singlefile` `npm run build:gas` bundle.
