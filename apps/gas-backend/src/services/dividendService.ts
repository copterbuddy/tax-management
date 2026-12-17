import {
  FLOAT_EPS,
  MONEY_TOLERANCE_USD,
  type DividendRecord,
  type DividendRemittance,
} from '@tax/domain';
import {
  asObject,
  requireNonEmptyString,
  validateDividendDto as validateDividendSourcePayload,
  validateDividendRemitDto as validateDividendRemitPayload,
  validateDocRefDto as validateDocRef,
} from '@tax/contracts';
import {
  SHEET_NAMES,
  hydrateDividendRecord,
  hydrateDividendRemittance,
  serializeDividendRemitRow,
  serializeDividendRow,
  type StoredDividendRemitSource,
  type StoredDividendSource,
} from '../schema';
import {
  ApiError,
  type AuthContext,
  type ClearAllResponse,
  type DeleteResponse,
  type DividendImportBulkResponse,
} from '../types';
import { LedgerContext } from './ledgerContext';

export class DividendService extends LedgerContext {
  createDividend(ctx: AuthContext, payload: unknown): DividendRecord {
    const { dividend, remittances } = validateDividendSourcePayload(payload);

    return this.lock.withLock(() => {
      const existing = this.readAllDividends();
      if (existing.some((r) => r.userId === ctx.userId && r.dividend.id === dividend.id)) {
        throw new ApiError('CONFLICT', `Dividend "${dividend.id}" already exists`);
      }

      if (remittances.length > 0) {
        const existingRemits = this.readAllDividendRemits();
        const existingIds = new Set(
          existingRemits.filter((r) => r.userId === ctx.userId).map((r) => r.remit.id),
        );
        for (const r of remittances) {
          if (existingIds.has(r.id)) {
            throw new ApiError('CONFLICT', `Dividend remittance "${r.id}" already exists`);
          }
        }
      }

      const now = this.nowIso();
      this.store.appendRows(SHEET_NAMES.DIVIDENDS, [
        serializeDividendRow(ctx.userId, dividend, now),
      ]);

      if (remittances.length > 0) {
        this.store.appendRows(
          SHEET_NAMES.DIVIDEND_REMITS,
          remittances.map((r) => serializeDividendRemitRow(ctx.userId, r, now)),
        );
      }

      return hydrateDividendRecord(dividend, remittances);
    });
  }

  updateDividend(ctx: AuthContext, payload: unknown): DividendRecord {
    const { dividend } = validateDividendSourcePayload(payload);

    return this.lock.withLock(() => {
      const rows = this.readAllDividends();
      const { rowNumber } = this.findOwnedRowIndex(
        rows,
        (r) => r.dividend.id === dividend.id,
        ctx,
        'dividend',
      );

      this.store.updatePhysicalRow(
        SHEET_NAMES.DIVIDENDS,
        rowNumber,
        serializeDividendRow(ctx.userId, dividend, this.nowIso()),
      );

      const remits = this.readAllDividendRemits()
        .filter((r) => r.userId === ctx.userId && r.remit.dividendId === dividend.id)
        .map((r) => r.remit);

      return hydrateDividendRecord(dividend, remits);
    });
  }

  deleteDividend(ctx: AuthContext, payload: unknown): DeleteResponse {
    const body = asObject(payload);
    const id = requireNonEmptyString(body.id, 'id');

    return this.lock.withLock(() => {
      const divRows = this.readAllDividends();
      const { rowNumber } = this.findOwnedRowIndex(
        divRows,
        (r) => r.dividend.id === id,
        ctx,
        'dividend',
      );

      this.store.deletePhysicalRows(SHEET_NAMES.DIVIDENDS, [rowNumber]);

      // Cascade delete linked dividend_remits owned by caller
      const remitRows = this.readAllDividendRemits();
      const remitRowNumbers = remitRows
        .filter((r) => r.userId === ctx.userId && r.remit.dividendId === id)
        .map((r) => r.rowNumber);
      if (remitRowNumbers.length > 0) {
        this.store.deletePhysicalRows(SHEET_NAMES.DIVIDEND_REMITS, remitRowNumbers);
      }

      return { id, deleted: true };
    });
  }

  importBulkDividends(ctx: AuthContext, payload: unknown): DividendImportBulkResponse {
    const body = asObject(payload);
    if (!Array.isArray(body.dividends)) {
      throw new ApiError('VALIDATION_ERROR', 'dividends must be an array', {
        field: 'dividends',
      });
    }

    const parsedIncoming: Array<{
      dividend: StoredDividendSource;
      remittances: StoredDividendRemitSource[];
    }> = [];
    const seenIds = new Set<string>();
    const seenRemitIds = new Set<string>();
    for (const item of body.dividends) {
      const parsed = validateDividendSourcePayload(item);
      if (seenIds.has(parsed.dividend.id)) {
        throw new ApiError(
          'VALIDATION_ERROR',
          `Duplicate dividend id "${parsed.dividend.id}" in import payload`,
          { field: 'dividends' },
        );
      }
      for (const r of parsed.remittances) {
        if (seenRemitIds.has(r.id)) {
          throw new ApiError(
            'VALIDATION_ERROR',
            `Duplicate dividend remittance id "${r.id}" across import payload`,
            { field: 'dividends' },
          );
        }
        seenRemitIds.add(r.id);
      }
      seenIds.add(parsed.dividend.id);
      parsedIncoming.push(parsed);
    }

    return this.lock.withLock(() => {
      const now = this.nowIso();

      // 1. Prepare dividend rows in memory (do NOT write yet until remits validate)
      const allDividends = this.readAllDividends();
      const otherUsersDivRows = allDividends
        .filter((r) => r.userId !== ctx.userId)
        .map((r) => serializeDividendRow(r.userId, r.dividend, r.updatedAt));
      const callerDivRows = parsedIncoming.map((item) =>
        serializeDividendRow(ctx.userId, item.dividend, now),
      );

      // 2. Merge-safe dividend_remits: pre-validate ALL merged rows before writing either sheet
      const allRemits = this.readAllDividendRemits();
      const otherUsersRemitRows = allRemits
        .filter((r) => r.userId !== ctx.userId)
        .map((r) => serializeDividendRemitRow(r.userId, r.remit, r.updatedAt));

      const existingCallerRemitsByDiv = new Map<string, StoredDividendRemitSource[]>();
      for (const r of allRemits) {
        if (r.userId !== ctx.userId) continue;
        const list = existingCallerRemitsByDiv.get(r.remit.dividendId) ?? [];
        list.push(r.remit);
        existingCallerRemitsByDiv.set(r.remit.dividendId, list);
      }

      const callerMergedRemitRows: unknown[][] = [];
      const hydratedDividends: DividendRecord[] = [];

      for (const item of parsedIncoming) {
        const byId = new Map<string, StoredDividendRemitSource>();
        for (const existing of existingCallerRemitsByDiv.get(item.dividend.id) ?? []) {
          byId.set(existing.id, existing);
        }
        // Incoming wins on shared remittance ID while preserving stored docRef if omitted
        for (const incoming of item.remittances) {
          const prev = byId.get(incoming.id);
          byId.set(incoming.id, {
            ...incoming,
            ...(!incoming.docRef && prev?.docRef ? { docRef: prev.docRef } : {}),
          });
        }
        const mergedRemits = Array.from(byId.values()).sort(
          (a, b) => a.remitDate.localeCompare(b.remitDate) || a.id.localeCompare(b.id),
        );
        const totalMerged = mergedRemits.reduce((sum, r) => sum + r.amountUSD, 0);
        if (totalMerged > item.dividend.netAmountUSD + MONEY_TOLERANCE_USD + FLOAT_EPS) {
          throw new ApiError(
            'VALIDATION_ERROR',
            `Merged remittances exceed net dividend amount for "${item.dividend.id}"`,
            { field: 'dividends' },
          );
        }
        for (const r of mergedRemits) {
          callerMergedRemitRows.push(serializeDividendRemitRow(ctx.userId, r, now));
        }
        hydratedDividends.push(hydrateDividendRecord(item.dividend, mergedRemits));
      }

      // 3. All invariants validated — persist both tabs
      this.store.replaceAllRows(SHEET_NAMES.DIVIDENDS, [...otherUsersDivRows, ...callerDivRows]);
      this.store.replaceAllRows(SHEET_NAMES.DIVIDEND_REMITS, [
        ...otherUsersRemitRows,
        ...callerMergedRemitRows,
      ]);

      return {
        count: hydratedDividends.length,
        dividends: hydratedDividends,
      };
    });
  }

  clearAllDividends(ctx: AuthContext): ClearAllResponse {
    return this.lock.withLock(() => {
      const keptDivs = this.readAllDividends()
        .filter((r) => r.userId !== ctx.userId)
        .map((r) => serializeDividendRow(r.userId, r.dividend, r.updatedAt));
      this.store.replaceAllRows(SHEET_NAMES.DIVIDENDS, keptDivs);

      const keptRemits = this.readAllDividendRemits()
        .filter((r) => r.userId !== ctx.userId)
        .map((r) => serializeDividendRemitRow(r.userId, r.remit, r.updatedAt));
      this.store.replaceAllRows(SHEET_NAMES.DIVIDEND_REMITS, keptRemits);

      return { cleared: true };
    });
  }

  createDividendRemit(ctx: AuthContext, payload: unknown): DividendRemittance {
    const remit = validateDividendRemitPayload(payload);

    return this.lock.withLock(() => {
      const divRows = this.readAllDividends();
      const { row: parentDiv } = this.findOwnedRowIndex(
        divRows,
        (r) => r.dividend.id === remit.dividendId,
        ctx,
        'dividend',
      );

      if (remit.remitDate < parentDiv.dividend.date) {
        throw new ApiError(
          'VALIDATION_ERROR',
          `remitDate (${remit.remitDate}) cannot be earlier than dividend date (${parentDiv.dividend.date})`,
          { field: 'remitDate' },
        );
      }

      const existing = this.readAllDividendRemits();
      if (existing.some((r) => r.userId === ctx.userId && r.remit.id === remit.id)) {
        throw new ApiError('CONFLICT', `Dividend remittance "${remit.id}" already exists`);
      }

      const alreadyRemitted = existing
        .filter((r) => r.userId === ctx.userId && r.remit.dividendId === remit.dividendId)
        .reduce((sum, r) => sum + r.remit.amountUSD, 0);
      const remainingBefore = Math.max(0, parentDiv.dividend.netAmountUSD - alreadyRemitted);
      if (remit.amountUSD > remainingBefore + MONEY_TOLERANCE_USD + FLOAT_EPS) {
        throw new ApiError(
          'VALIDATION_ERROR',
          `Dividend remittance exceeds remaining net amount ($${remainingBefore.toFixed(2)})`,
          { field: 'amountUSD' },
        );
      }

      this.store.appendRows(SHEET_NAMES.DIVIDEND_REMITS, [
        serializeDividendRemitRow(ctx.userId, remit, this.nowIso()),
      ]);

      return hydrateDividendRemittance(remit, parentDiv.dividend, remainingBefore);
    });
  }

  deleteDividendRemit(
    ctx: AuthContext,
    payload: unknown,
  ): { id: string; dividendId: string; deleted: true } {
    const body = asObject(payload);
    const id = requireNonEmptyString(body.id, 'id');
    const dividendId = requireNonEmptyString(body.dividendId, 'dividendId');

    return this.lock.withLock(() => {
      const remits = this.readAllDividendRemits();
      const { rowNumber, row } = this.findOwnedRowIndex(
        remits,
        (r) => r.remit.id === id,
        ctx,
        'dividend remittance',
      );
      if (row.remit.dividendId !== dividendId) {
        throw new ApiError('NOT_FOUND', 'Dividend remittance not found for the specified dividend');
      }

      this.store.deletePhysicalRows(SHEET_NAMES.DIVIDEND_REMITS, [rowNumber]);
      return { id, dividendId, deleted: true };
    });
  }

  setDividendRemitDocRef(
    ctx: AuthContext,
    payload: unknown,
  ): { id: string; dividendId: string; docRef?: string } {
    const body = asObject(payload);
    const id = requireNonEmptyString(body.id, 'id');
    const dividendId = requireNonEmptyString(body.dividendId, 'dividendId');
    const docRef = validateDocRef(body.docRef, 'docRef');

    return this.lock.withLock(() => {
      const remits = this.readAllDividendRemits();
      const { rowNumber, row } = this.findOwnedRowIndex(
        remits,
        (r) => r.remit.id === id,
        ctx,
        'dividend remittance',
      );
      if (row.remit.dividendId !== dividendId) {
        throw new ApiError('NOT_FOUND', 'Dividend remittance not found for the specified dividend');
      }

      const updated: StoredDividendRemitSource = { ...row.remit };
      if (docRef !== undefined) updated.docRef = docRef;
      else delete updated.docRef;

      this.store.updatePhysicalRow(
        SHEET_NAMES.DIVIDEND_REMITS,
        rowNumber,
        serializeDividendRemitRow(ctx.userId, updated, this.nowIso()),
      );
      return docRef !== undefined ? { id, dividendId, docRef } : { id, dividendId };
    });
  }

  // ─── Filing Year Locks ─────────────────────────────────────────────────────
}
