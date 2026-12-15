# Tasks

## 1. Write Failing Tests (TDD Red)

- [x] 1.1 Update `src/components/TradeTable.spec.tsx` by replacing the `.remit-progress-wrap` test (lines 143-179) with tests covering:
  - Desktop table renders exactly 8 column headers (`Date`, `Symbol`, `Type`, `Qty`, `Total (USD)`, `Gain (USD)`, `Assessable (THB)`, `Actions`) with no `Remitted` header and no `.remit-progress-wrap`, `.remit-progress`, or `.remit-bar` on profitable `SELL` (with `totalRemittedUSD > 0`), loss `SELL`, and `BUY` rows, while `Assessable (THB)` still displays accurately.
  - Expanding a row renders `.trade-detail-row td` with `colSpan="8"`.
  - Mobile `.trade-card` for a `SELL` row renders `Gain (USD)` and `Assessable (THB)` without `.remit-progress` or a `Remitted` label.
- [x] 1.2 Add a stylesheet hygiene test in `src/styles.spec.ts` verifying `.remit-progress-wrap`, `.remit-progress`, `.remit-bar`, `.remit-text`, `.col-optional`, and `.col-remitted` are absent from `src/index.css`, while `.col-tablet-hide` remains defined.
- [x] 1.3 Run `npm test` and confirm the new and updated assertions fail before editing production code.

## 2. Remove Remitted Column, Progress Bar, Styles, and Unused i18n Keys (TDD Green)

- [x] 2.1 Update `src/components/TradeTable.tsx`: remove the `Remitted` `<th>` (line 300) and `<td>` containing `.remit-progress-wrap` (lines 379-388), update `.trade-detail-row` `<td colSpan={9}>` (line 129) to `<td colSpan={8}>`, and remove the mobile card `remittedLabel` / `.remit-progress` row (lines 487-495).
- [x] 2.2 Clean up `src/index.css`: remove `.col-optional` (line 1176), the `@media (max-width: 767px) { .col-remitted { display: none; } }` rule (lines 1178-1180), and the `Remittance Progress Bar` block (lines 1297-1334: `.remit-progress-wrap`, `.remit-progress`, `.remit-bar`, `.remit-text`), keeping `.col-tablet-hide` (lines 1182-1184) intact for `DividendTab`.
- [x] 2.3 Remove unused `colRemitted` (line 16) and `remittedLabel` (line 47) keys from `src/i18n/locales/th/trade.json` and `src/i18n/locales/en/trade.json`, leaving `src/i18n/locales/{th,en}/dividend.json` unchanged.

## 3. Verify and Finalize

- [x] 3.1 Run `npm test` — confirm all Jest suites (`TradeTable.spec.tsx`, `TradesTab.spec.tsx`, `styles.spec.ts`, `i18n.spec.ts`, etc.) pass.
- [x] 3.2 Run `npm run lint` — confirm zero `oxlint` warnings or errors.
- [x] 3.3 Run `npm run build` and `npm run build:gas` — confirm clean TypeScript compilation, Vite build, and single-file GAS bundle build.
- [x] 3.4 Run `npm run test:e2e` — confirm `desktop` (`1280x800`), `tablet` (`768x1024`), and `mobile` (`390x844`) Playwright smoke suites pass with zero horizontal overflow.
