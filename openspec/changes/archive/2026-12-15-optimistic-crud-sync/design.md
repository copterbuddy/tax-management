# Design

## Context

See `proposal.md` for motivation. Under the current GAS integration, every CRUD handler in `src/components/Dashboard.tsx` awaits `dispatch(...Async).unwrap()` before closing the open form or confirmation dialog. Because `google.script.run` round-trips take 1–3 seconds and forms lack synchronous double-submit locks while generating fresh record IDs inside submit handlers (`TradeForm`, `RemitForm`, `DividendForm`, `DividendRemitForm`), users clicking Submit repeatedly send distinct IDs that bypass backend `CONFLICT` guards and write duplicate rows into Google Sheets.

Two project constraints shape the architecture:
1. `openspec/specs/local-storage-persistence/spec.md` prohibits persisting domain tax ledger data in browser `localStorage` when running inside GAS (to avoid cross-account data leaks on shared devices), so optimistic state and pending queue state under GAS must live in Redux memory rather than `localStorage`.
2. Capital gains FIFO lots (`src/engine/fifoEngine.ts`) and parent-child remittances (`SELL -> Remittance`, `Dividend -> DividendRemit`) are order-sensitive: mutations must reach the backend in submission order, and failures must recompute FIFO and dividend totals cleanly without leaving orphaned state.

## Goals / Non-Goals

**Goals:**
- Prevent duplicate submissions across all 16 single-record CRUD mutations and 4 bulk/clear actions via 3 independent layers (synchronous ref guard + mount-time draft IDs + queue/backend idempotency).
- Achieve 0ms perceived submit latency with smooth modal closure, zero-layout-shift header sync feedback (`SyncStatusBadge`), scoped per-row locking while syncing, and accessible blocking recovery popups (`SyncErrorDialog` with Retry).
- Preserve exact parent-child and FIFO ordering via a serialized 1-at-a-time FIFO queue, selective replay rollback on definite failures, and `bootstrap.loadAll()` reconciliation on uncertain transport failures.

**Non-Goals:**
- Storing unconfirmed GAS mutations in `localStorage` across browser reloads/restarts (handled instead via `beforeunload` warnings and Sign Out queue draining).
- Modifying Google Apps Script backend sheets schema or RPC request/response signatures (`gas-backend/src/ledgerService.ts` already enforces `CONFLICT` on duplicate create IDs).
- Making authentication mutations (`signup`, `login`, `changePassword`, `resetPassword`) optimistic.

## Decisions

### D1 — Confirmed Snapshot + Serialized FIFO Queue (`syncSlice` / `syncQueue`) over Parallel Thunks or `useEffect` + `localStorage`

```
+-----------------------------------------------------------------------------+
|                OPTIMISTIC UI + CONFIRMED SNAPSHOT ARCHITECTURE              |
+-----------------------------------------------------------------------------+

  Form / Dialog Submit
    |-- 1. Sync useRef lock (`submittedRef`) + stable mount-time entityId
    |-- 2. Immediate modal close (0ms) + dispatch enqueueSyncOp(op)
    v
  Optimistic Store Update (in-memory Redux)
    |-- applyOpToSnapshot(optimisticSnapshot, op) -> hydrate domain slices
    |-- pendingEntityKeys marks ONLY affected row(s) as syncing
    v
  Serialized FIFO Worker (1 RPC in-flight at a time)
    |
    +-- OK --------------------> Advance confirmedSnapshot, pop op, clear row lock
    |                            Header badge: "กำลังซิงค์..." -> "บันทึกแล้ว" (2s)
    |
    +-- LOCK_TIMEOUT ----------> Auto-retry up to 2x (800ms, 1600ms, same ID)
    |                              +-- still fails -> Definite Failure path
    |
    +-- Definite Failure ------> Pop failed op + selective replay remaining queue
    |   (VALIDATION/FORBIDDEN/   over confirmedSnapshot -> cancel invalid children
    |    NOT_FOUND/INTERNAL)     Re-hydrate slices (`preserveYear: true`)
    |                            Append entry to SyncErrorDialog queue
    |
    +-- Uncertain Transport ---> Reconcile via `bootstrap.loadAll()`
        (details.transport=true)   +-- Present on server -> treat as confirmed
                                   +-- Absent on server  -> Rollback + Error Dialog
```

- **Alternatives considered**:
  1. *Dispatching optimistic updates + `useEffect` watching `localStorage`*: Rejected because GAS runtime intentionally excludes ledger data from `localStorage`, and `useEffect` diffing struggles to preserve causal order (`BUY -> SELL -> Remit`) or roll back selective dependent operations cleanly.
  2. *Allowing concurrent background thunks*: Rejected because out-of-order arrival causes `NOT_FOUND` on child remittances and triggers `LOCK_TIMEOUT` contention in `LockService.getScriptLock()`.

### D2 — Three-Layer Duplicate Prevention

1. **Synchronous UI lock**: Add `submittedRef = useRef(false)` in `TradeForm`, `RemitForm`, `DividendForm`, `DividendRemitForm`, `MarkReinvestedDialog`, `DocRefDialog`, and `ConfirmDialog` (resetting only when reopened or parent `value`/`id` changes, and closing modal immediately on valid single-record submission).
2. **Mount-time stable draft IDs**: Initialize new IDs once with `useState(() => generateId())` / `useState(() => crypto.randomUUID())` when creating records so automatic retries or user-clicked Retry in `SyncErrorDialog` reuse the exact same `id`.
3. **Queue deduplication & create idempotency**: `syncSlice` ignores duplicate `(kind, entityId)` entries while pending/active, and `syncQueue` treats `CONFLICT` on a retried `*.create` RPC (`attempts > 1` or manual retry) as an already-persisted success (triggering snapshot reconciliation if needed).

### D3 — Failure Classification, Selective Replay, and Active Year Preservation

- **Transport tagging in `GasApiClient`**: Update `GasApiClient.call` (`src/services/apiClient.ts`) so `withFailureHandler` and outer invocation `catch` attach `details: { transport: true }`, distinguishing unknown transport outcomes from server-returned JSON errors (`{ ok: false, error }`).
- **Selective Replay (`src/store/syncQueue.ts`)**: Maintain `confirmedSnapshot` (updated on `bootstrapLoadAll` and each confirmed op). On a definite failure of `failedOp`, remove `failedOp` and replay each remaining queued op onto a working copy of `confirmedSnapshot`:
  - Any op targeting the failed entity ID or referencing a failed `sellTradeId`/`dividendId` is cascade-cancelled.
  - Any queued `SELL` trade that now fails `computeAllRealizedGains`, or queued remittance exceeding remaining balance/gain validation, is also cascade-cancelled.
  - Unrelated valid ops (e.g., an independent Dividend entry) remain queued and continue syncing cleanly.
- **Preserving UI context (`preserveYear?: boolean`)**: Extend `hydrateTrades` and `hydrateDividends` with `preserveYear?: boolean` so rollbacks and `bootstrap.loadAll()` reconciliations keep the user's `selectedTaxYear` / `displayYear` intact instead of snapping back to the latest year.

### D4 — Scoped Row-Level Locking & Smooth UX/UI Craft

- **Row-level scoping instead of global freeze**: `syncSlice` derives `pendingEntityKeys` (e.g. `trade:<id>`, `remit:<id>`, `dividend:<id>`, `dividendRemit:<id>`, `yearLock:<year>`). Only matching rows display a soft tinted surface + pulsing/static syncing dot (`กำลังบันทึก`) and disable their Edit/Delete/Remit buttons until confirmed (`title` explains why); all other rows and `+ Add` actions stay responsive.
- **Zero-CLS Header `SyncStatusBadge`**: Fixed-height pill (`min-height: 28px`) in `Dashboard` header transitioning smoothly through `syncing` (`กำลังซิงค์...` / `กำลังซิงค์ (N)...`) → `saved` (calm green `บันทึกแล้ว` for 2000ms) → hidden/idle without shifting header buttons or `DeployBadge`. Respects `@media (prefers-reduced-motion: reduce)` and both light/dark themes.
- **Blocking `SyncErrorDialog` queue**: Uses accessible `role="alertdialog"` modal matching existing visual tokens, holding a FIFO list of unresolved failure notices (so concurrent/sequential failures never overwrite each other). Each card shows:
  1. Human-readable subject (e.g., `"ซื้อ AAPL · 10 หุ้น (10/12/2026)"`),
  2. Exact rollback outcome (`นำรายการออกจากหน้าจอแล้ว`, `คืนค่าเดิมกลับมาแล้ว`, `คืนรายการที่ลบกลับมาแล้ว`, plus cascaded items if any),
  3. Translated error reason via `formatApiError`,
  4. **Retry** (`ลองบันทึกอีกครั้ง`, only shown for retryable failures — re-enqueues the exact `PendingSyncOp` with original `entityId`) and **Close** (`ปิด`).

### D5 — Bulk/Clear Actions & Session/Tab Lifecycle Guards

- **Bulk (`importTrades`, `clearAllTrades`, `importDividends`, `clearAllDividends`)**: `runBulkSyncAction` waits for active single-record queue items to drain (`drainQueue`), runs the bulk RPC blocking with loading status, and on success resets `confirmedSnapshot` to the new authoritative state.
- **`UNAUTHORIZED` handling**: When a queued RPC returns `UNAUTHORIZED`, abort remaining queued operations, pass the aborted count so `AuthScreen` shows an informative notice (`"เซสชันหมดอายุ มี N รายการที่ยังไม่ได้บันทึก กรุณาเข้าสู่ระบบใหม่"`), and reset slices cleanly.
- **Unload & Sign Out safety**: `Dashboard` registers a `beforeunload` handler whenever `pendingCount > 0 || bulkBusy`, and `handleSignOut` awaits `drainSyncQueue()` before dispatching `logoutUser()`.
- **Non-GAS runtime (`!isGasRuntime() && !hasCustomApiClient()`)**: Mutations apply immediately and write to `localStorage` synchronously via existing slice helpers without queueing remote RPCs, while still keeping `submittedRef` and mount-time draft IDs.

## Risks / Trade-offs

- **[Risk] Rolling back the only trade of a newly created tax year removes that year from `taxSummaries` while `preserveYear` stays on it** → Mitigation: Dashboard already builds `allYears` including `selectedTaxYear` (`Dashboard.tsx`), showing a valid empty state without crashing, and users can switch years freely.
- **[Risk] If the user hard-kills the browser tab ignoring `beforeunload`, queued-but-unsent memory items are lost** → Mitigation: Accepted deliberately over caching sensitive ledger records in `localStorage` under GAS; mitigated visually by `SyncStatusBadge` settling to `บันทึกแล้ว` within ~1–2s and explicit Sign Out waiting for queue drain.
- **[Risk] Existing unit tests dispatch legacy `addTradeAsync` / `addDividendAsync` / `lockYearAsync` thunks directly** → Mitigation: Keep existing slice async thunks exporting compatible signatures (or delegating cleanly in tests) alongside the new optimistic `syncQueue` actions so existing slice tests remain green until migrated/expanded.

## Migration Plan

1. Add `details.transport` tagging in `GasApiClient`, add `preserveYear` hydration option to `tradeSlice` / `dividendSlice`, and expose snapshot/abort hooks in `authSlice`.
2. Build pure optimistic snapshot/replay engine (`syncSlice.ts` + `syncQueue.ts`) and verify all 18 scenarios with unit tests in `syncQueue.spec.ts`.
3. Add synchronous ref guards + mount-time draft IDs across all CRUD forms and dialogs with component tests.
4. Add bilingual TH/EN i18n keys, `SyncStatusBadge`, `SyncErrorDialog`, CSS transitions (respecting reduced-motion & light/dark themes), and per-row pending indicators in `TradeTable`, `RemittanceLog`, `DividendTab`, and `FilingSummarySheet`.
5. Wire `Dashboard.tsx` CRUD handlers, lifecycle guards (`beforeunload` + Sign Out drain), and component tests; run full Jest suite (`npm test`), `npm run lint`, `npm run build`, and `npm run build:gas`.
6. No Google Sheet schema or GAS backend deployment migration is required (`gas-backend/` remains compatible out of the box).
