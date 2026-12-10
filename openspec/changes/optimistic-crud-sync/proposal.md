# Proposal

## Why

CRUD submissions currently block modal dialogs until the Google Apps Script RPC completes (1–3 seconds), omit synchronous submit button locks, and generate fresh record IDs on every click — causing repeated clicks to write duplicate rows into Google Sheets while degrading responsiveness. Moving single-record CRUD operations to Optimistic UI backed by a serialized background sync queue eliminates double-saves, keeps interactions instant, and safely rolls back or reconciles failures.

## What Changes

- **3-layer duplicate submission prevention**:
  - Add synchronous `useRef` submit guards and immediate modal close (`0ms`) across CRUD forms and confirmation/doc-ref dialogs.
  - Generate stable draft record IDs once on form mount (rather than on submit) in `TradeForm`, `RemitForm`, `DividendForm`, and `DividendRemitForm`.
  - Deduplicate in-flight `(kind, entityId)` operations in the sync queue and treat backend `CONFLICT` responses on retried `*.create` operations as idempotent confirmation.
- **Optimistic UI & serialized FIFO background sync queue across all 16 single-record CRUD mutations**:
  - Maintain a server-confirmed snapshot alongside a FIFO background queue (`src/store/syncSlice.ts`, `src/store/syncQueue.ts`) so Redux state and FIFO/dividend summaries update immediately without storing domain tax data in `localStorage` under GAS runtime.
  - Execute GAS writes strictly one at a time in submission order, automatically retrying `LOCK_TIMEOUT` up to 2 times with exponential backoff.
  - On definite server failures, roll back the failed operation cleanly (including cascading-cancelled dependent operations while preserving independent queued operations) via selective replay on the confirmed snapshot, preserving active tax years.
  - On uncertain transport failures (`details: { transport: true }` from `GasApiClient`), reconcile against Google Sheets via `bootstrap.loadAll()` before rolling back or surfacing an error.
  - Keep bulk/destructive operations (`importTrades`, `clearAllTrades`, `importDividends`, `clearAllDividends`) drain-then-blocking with loading feedback.
- **Smooth UX/UI feedback, lifecycle protection, and recovery**:
  - Add zero-layout-shift header `SyncStatusBadge` (`กำลังซิงค์...` → calm green `บันทึกแล้ว` → idle), subtle per-row pending indicators that lock only that row's edit/delete/remit controls while syncing, and `prefers-reduced-motion` support.
  - Add a global accessible `SyncErrorDialog` popup queue displaying item label, rollback outcome, translated reason, optional Retry button (reusing the same `entityId`), and Close button, localized in Thai and English.
  - Guard session expiration (`UNAUTHORIZED` queue abort + unsaved count notice), tab unload (`beforeunload`), and Sign Out (wait for pending sync queue to drain before token revocation).

## Capabilities

### New Capabilities

- `optimistic-crud-sync`: Optimistic UI CRUD state, serialized FIFO background sync queue, 3-layer duplicate prevention, cascading rollback and uncertain-write reconciliation, per-row sync indicators, header status badge, and blocking error recovery modal.

### Modified Capabilities

- `local-storage-persistence`: Replace wait-for-server GAS writes with optimistic in-memory Redux updates backed by a serialized background sync queue and confirmed-state rollback, while continuing to exclude domain ledger data from `localStorage` in GAS runtime.

## Impact

- **API & Types**: `src/services/apiTypes.ts`, `src/services/apiClient.ts`, `src/services/apiClient.spec.ts`.
- **Store & Sync Engine**: `src/store/index.ts`, `src/store/syncSlice.ts` (new), `src/store/syncQueue.ts` (new), `src/store/syncQueue.spec.ts` (new), `src/store/tradeSlice.ts`, `src/store/dividendSlice.ts`, `src/store/filingSlice.ts`, `src/store/authSlice.ts`, and slice specs.
- **UI & Forms**: `src/components/Dashboard.tsx`, `src/components/SyncStatusBadge.tsx` (new), `src/components/SyncErrorDialog.tsx` (new), `src/components/TradeForm.tsx`, `src/components/RemitForm.tsx`, `src/components/DividendForm.tsx`, `src/components/DividendRemitForm.tsx`, `src/components/MarkReinvestedDialog.tsx`, `src/components/DocRefDialog.tsx`, `src/components/ConfirmDialog.tsx`, `src/components/TradesTab.tsx`, `src/components/TradeTable.tsx`, `src/components/RemittanceLog.tsx`, `src/components/DividendTab.tsx`, `src/components/FilingSummarySheet.tsx`, plus component tests.
- **Styling & i18n**: `src/index.css`, `src/i18n/locales/th/*.json`, `src/i18n/locales/en/*.json`.
