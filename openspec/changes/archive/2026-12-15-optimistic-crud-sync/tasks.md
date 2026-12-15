# Tasks

## 1. Transport Failure Classification & Hydration Year Preservation

- [x] 1.1 Update `GasApiClient.call` in `src/services/apiClient.ts` so `withFailureHandler` and outer invocation `catch` attach `details: { transport: true }` to returned `ApiError`, and add unit tests in `src/services/apiClient.spec.ts` verifying server-JSON errors omit `transport: true` while RPC invocation failures include it
- [x] 1.2 Add optional `preserveYear?: boolean` flag to `hydrateTrades` (`src/store/tradeSlice.ts`) and `hydrateDividends` (`src/store/dividendSlice.ts`) so rollbacks and reconciliations keep active `selectedTaxYear` / `displayYear`, and verify with unit tests in `src/store/tradeSlice.spec.ts` and `src/store/dividendSlice.spec.ts`
- [x] 1.3 Wire `authSlice.ts` (`loadBootstrapAndHydrate`, `handleUnauthorized`, `logoutUser`) to seed initial confirmed snapshots on bootstrap, abort active sync queues on `UNAUTHORIZED` with unsaved count notice, and verify with `src/store/authSlice.spec.ts`

## 2. Core Optimistic Sync Engine & FIFO Queue

- [x] 2.1 Create `src/store/syncSlice.ts` and register it in `src/store/index.ts` holding `confirmedSnapshot`, ordered `queue`, `inFlightId`, `pendingEntityKeys`, `bulkBusy`, `savedBannerUntil`, and `errorQueue` (`SyncFailureNotice[]`), plus selectors for `pendingCount`, `pendingEntityKeys`, `syncPhase` (`idle | syncing | saved | error`), and `isRowPending(key)`
- [x] 2.2 Implement `src/store/syncQueue.ts` with pure `applyOpToSnapshot` and `selectiveReplay` helpers covering all 16 single-record CRUD actions (trade, remittance, docRef, reinvested, dividend, dividendRemit, yearLock), cascading dependency cancellation (parent->child remittances & invalid FIFO sells), `LOCK_TIMEOUT` 2x exponential backoff auto-retry, idempotent `CONFLICT`-on-retry confirmation, `bootstrap.loadAll()` reconciliation on transport failures, `drainSyncQueue`, and `runBulkSyncAction` (drain-then-blocking for `importTrades`, `clearAllTrades`, `importDividends`, `clearAllDividends`)
- [x] 2.3 Add `src/store/syncQueue.spec.ts` testing optimistic 0ms application, serialized FIFO order (`BUY -> SELL`, `SELL -> Remit`, `Dividend -> Remit`), duplicate `(kind, entityId)` suppression, `LOCK_TIMEOUT` auto-retry success and exhaustion, `CONFLICT`-on-retry confirmation, definite failure rollback (create/update/delete/lock) with selective replay + independent op preservation, transport failure reconciliation (present vs absent), bulk drain-then-blocking, `UNAUTHORIZED` abort, and non-GAS `localStorage` fallback

## 3. Form Double-Submit Guards & Stable Draft IDs

- [x] 3.1 Add synchronous `submittedRef = useRef(false)` guards and mount-time stable draft ID initialization (`useState(() => generateId())` / `useState(() => crypto.randomUUID())`) in `src/components/TradeForm.tsx`, `src/components/RemitForm.tsx`, `src/components/DividendForm.tsx`, and `src/components/DividendRemitForm.tsx`, returning synchronously when valid so modals close immediately; verify rapid double-clicks invoke `onSubmit`/`onSave`/`onRemit` once with consistent IDs in their respective `*.spec.tsx` files
- [x] 3.2 Add synchronous `submittedRef` guards in `src/components/MarkReinvestedDialog.tsx`, `src/components/DocRefDialog.tsx`, and `src/components/ConfirmDialog.tsx` so rapid clicks trigger the confirm callback at most once, and add unit tests covering double-click protection in `DocRefDialog.spec.tsx`, `MarkReinvestedDialog.spec.tsx`, and a new `ConfirmDialog.spec.tsx` (if absent)

## 4. Smooth UX/UI Components, i18n & Styling

- [x] 4.1 Add localized Thai and English strings across `src/i18n/locales/th/*.json` and `src/i18n/locales/en/*.json` for `SyncStatusBadge` (`กำลังซิงค์...`, `กำลังซิงค์ (N)...`, `บันทึกแล้ว`), per-row syncing indicator (`กำลังบันทึก`), `SyncErrorDialog` titles, rollback outcome messages (removed/restored/cascaded), Retry/Close buttons, and `UNAUTHORIZED` unsaved-count notice; verify TH/EN locale key parity via `npm test`
- [x] 4.2 Create `src/components/SyncStatusBadge.tsx` and matching fixed-height CSS in `src/index.css` (supporting smooth `syncing` -> calm green `saved` -> `idle` transitions, light/dark parity, and `@media (prefers-reduced-motion: reduce)`), verifying zero layout-shift height and state transitions in `src/components/SyncStatusBadge.spec.tsx`
- [x] 4.3 Create `src/components/SyncErrorDialog.tsx` (`role="alertdialog"`, `aria-modal="true"`, Escape & Close button, queue badge `1/N`, item summary, rollback result, cascaded list, `formatApiError` reason, and Retry button preserving original `entityId`) with matching modal styles in `src/index.css`, and verify queue progression and Retry/Dismiss behavior in `src/components/SyncErrorDialog.spec.tsx`
- [x] 4.4 Update `TradeTable.tsx`, `RemittanceLog.tsx`, `DividendTab.tsx`, `TradesTab.tsx`, and `FilingSummarySheet.tsx` (plus calm row highlight & badge CSS in `src/index.css`) to show a subtle `กำลังบันทึก` indicator on rows matching `pendingEntityKeys` and disable only those rows' edit/delete/remit/lock buttons while keeping other rows interactive, verifying scoped button disabling in `TradeTable.spec.tsx`, `RemittanceLog.spec.tsx`, `DividendTab.spec.tsx`, and `FilingSummarySheet.spec.tsx`

## 5. Dashboard Integration & Lifecycle Guards

- [x] 5.1 Update `src/components/Dashboard.tsx` to dispatch optimistic single-record sync operations with 0ms modal close and localized human-readable item labels across all 16 actions, wire `SyncStatusBadge` in the header and `SyncErrorDialog` globally, and pass `pendingEntityKeys` to child tabs/tables/sheets
- [x] 5.2 Add `beforeunload` warning when `pendingCount > 0 || bulkBusy` and update `handleSignOut` in `src/components/Dashboard.tsx` to drain pending sync items before dispatching `logoutUser()`, updating `src/components/Dashboard.spec.tsx` to verify 0ms modal close, rollback popup + Retry, scoped row lock, `beforeunload` registration, and drain-before-logout

## 6. End-to-End Integration Verification

- [x] 6.1 Run full test suite (`npm test`), linter (`npm run lint`), production web build (`npm run build`), and GAS bundle verification (`GAS_SHEET_ID=1jMMOBgnoPOLXYKTAay-Phnshp7l-y1u-SL1L3ig4RUw npm run build:gas`) and confirm zero errors across all checks

## Workflow follow-up

- Review proposal, specs, design, and task breakdown in `openspec/changes/optimistic-crud-sync/`.
- Run `openspec-apply-change` to implement Tasks 1.1–6.1 on branch `dev`.
- Run `openspec-archive-change` (sync then archive) after implementation and verification are complete.
