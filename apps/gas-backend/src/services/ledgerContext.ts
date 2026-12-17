import { VALIDATION } from '@tax/domain';
import { requireFiniteNumber } from '@tax/contracts';
import { assertOwnership } from '../authzGuard';
import {
  SHEET_NAMES,
  deserializeDividendRemitRow,
  deserializeDividendRow,
  deserializeRemittanceRow,
  deserializeSaleMetadataRow,
  deserializeTradeRow,
  deserializeYearLockRow,
} from '../schema';
import type { LockProvider, SheetStore } from '../sheetRepo';
import { ApiError, type AuthContext } from '../types';

export interface LedgerServiceDeps {
  store: SheetStore;
  lock: LockProvider;
  now?: () => number;
}

export function validateTaxYear(raw: unknown): number {
  const year = requireFiniteNumber(raw, 'year');
  if (!Number.isInteger(year) || year < VALIDATION.EARLIEST_YEAR || year > 2100) {
    throw new ApiError(
      'VALIDATION_ERROR',
      `year must be an integer between ${VALIDATION.EARLIEST_YEAR} and 2100`,
      { field: 'year' },
    );
  }
  return year;
}

export class LedgerContext {
  protected readonly store: SheetStore;
  protected readonly lock: LockProvider;
  protected readonly now: () => number;

  constructor(deps: LedgerServiceDeps) {
    this.store = deps.store;
    this.lock = deps.lock;
    this.now = deps.now ?? (() => Date.now());
  }

  protected nowIso(): string {
    return new Date(this.now()).toISOString();
  }

  protected tz(): string {
    return this.store.getTimeZone();
  }

  protected readAllTrades() {
    const tz = this.tz();
    return this.store
      .readAllRowsWithRowNumbers(SHEET_NAMES.TRADES)
      .map((entry) => ({ ...deserializeTradeRow(entry.values, tz), rowNumber: entry.rowNumber }));
  }

  protected readAllRemittances() {
    const tz = this.tz();
    return this.store.readAllRowsWithRowNumbers(SHEET_NAMES.REMITTANCES).map((entry) => ({
      ...deserializeRemittanceRow(entry.values, tz),
      rowNumber: entry.rowNumber,
    }));
  }

  protected readAllSaleMetadata() {
    return this.store.readAllRowsWithRowNumbers(SHEET_NAMES.SALE_METADATA).map((entry) => ({
      ...deserializeSaleMetadataRow(entry.values),
      rowNumber: entry.rowNumber,
    }));
  }

  protected readAllDividends() {
    const tz = this.tz();
    return this.store.readAllRowsWithRowNumbers(SHEET_NAMES.DIVIDENDS).map((entry) => ({
      ...deserializeDividendRow(entry.values, tz),
      rowNumber: entry.rowNumber,
    }));
  }

  protected readAllDividendRemits() {
    const tz = this.tz();
    return this.store.readAllRowsWithRowNumbers(SHEET_NAMES.DIVIDEND_REMITS).map((entry) => ({
      ...deserializeDividendRemitRow(entry.values, tz),
      rowNumber: entry.rowNumber,
    }));
  }

  protected readAllYearLocks() {
    return this.store
      .readAllRowsWithRowNumbers(SHEET_NAMES.YEAR_LOCKS)
      .map((entry) => ({ ...deserializeYearLockRow(entry.values), rowNumber: entry.rowNumber }));
  }

  /**
   * Look up a row by ID, preferring the caller's own row if duplicate IDs exist
   * across users, and enforcing ownership via assertOwnership if only another
   * user's row matches.
   */
  protected findOwnedRowIndex<T extends { userId: string; rowNumber: number }>(
    rows: T[],
    matchesId: (row: T) => boolean,
    ctx: AuthContext,
    resourceLabel: string,
  ): { rowNumber: number; row: T } {
    const ownedIndex = rows.findIndex((r) => matchesId(r) && r.userId === ctx.userId);
    if (ownedIndex !== -1) {
      return { rowNumber: rows[ownedIndex].rowNumber, row: rows[ownedIndex] };
    }

    const foreignRow = rows.find((r) => matchesId(r));
    if (foreignRow) {
      assertOwnership(foreignRow.userId, ctx, resourceLabel);
    }

    throw new ApiError('NOT_FOUND', `${resourceLabel} not found`);
  }
}
