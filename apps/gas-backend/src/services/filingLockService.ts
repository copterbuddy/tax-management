import { asObject, validateFilingFiguresDto as validateFilingFigures } from '@tax/contracts';
import { SHEET_NAMES, serializeYearLockRow } from '../schema';
import {
  type AuthContext,
  type YearLock,
  type YearLockResponse,
  type YearUnlockResponse,
} from '../types';
import { LedgerContext, validateTaxYear } from './ledgerContext';

export class FilingLockService extends LedgerContext {
  lockYear(ctx: AuthContext, payload: unknown): YearLockResponse {
    const body = asObject(payload);
    const year = validateTaxYear(body.year);
    const lockedAt =
      typeof body.lockedAt === 'string' && body.lockedAt.trim().length > 0
        ? body.lockedAt.trim()
        : this.nowIso();
    const figures = validateFilingFigures(body.figures, year);

    return this.lock.withLock(() => {
      const rows = this.readAllYearLocks();
      const existingRow = rows.find((r) => r.userId === ctx.userId && r.taxYear === year);
      const lock: YearLock = { lockedAt, figures };
      const serialized = serializeYearLockRow(ctx.userId, year, lock);

      if (existingRow) {
        this.store.updatePhysicalRow(SHEET_NAMES.YEAR_LOCKS, existingRow.rowNumber, serialized);
      } else {
        this.store.appendRows(SHEET_NAMES.YEAR_LOCKS, [serialized]);
      }

      return { year, lockedAt, figures };
    });
  }

  unlockYear(ctx: AuthContext, payload: unknown): YearUnlockResponse {
    const body = asObject(payload);
    const year = validateTaxYear(body.year);

    return this.lock.withLock(() => {
      const rows = this.readAllYearLocks();
      const rowNumbers = rows
        .filter((r) => r.userId === ctx.userId && r.taxYear === year)
        .map((r) => r.rowNumber);
      if (rowNumbers.length > 0) {
        this.store.deletePhysicalRows(SHEET_NAMES.YEAR_LOCKS, rowNumbers);
      }
      return { year, unlocked: true };
    });
  }
}
