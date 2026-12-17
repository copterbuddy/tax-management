import type { FilingFigures } from '@tax/domain';
import { ApiError, type YearLock } from '../types';
import {
  normalizeNumberCell,
  normalizeStringCell,
  normalizeTimestampCell,
  type StoredYearLockRow,
} from './common';

export function serializeYearLockRow(userId: string, taxYear: number, lock: YearLock): unknown[] {
  return [userId, taxYear, lock.lockedAt, JSON.stringify(lock.figures)];
}

export function deserializeYearLockRow(row: unknown[]): StoredYearLockRow {
  const figuresRaw = normalizeStringCell(row[3]).trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(figuresRaw);
  } catch {
    throw new ApiError('INTERNAL_ERROR', 'Corrupt year_locks.figures_json: invalid JSON');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new ApiError('INTERNAL_ERROR', 'Corrupt year_locks.figures_json: expected JSON object');
  }
  const obj = parsed as Record<string, unknown>;
  const reqFields = [
    'year',
    'dividendGrossTHB',
    'dividendCreditTHB',
    'capitalGainTHB',
    'totalAssessableTHB',
    'remittedUSD',
  ] as const;
  for (const key of reqFields) {
    if (typeof obj[key] !== 'number' || !Number.isFinite(obj[key] as number)) {
      throw new ApiError(
        'INTERNAL_ERROR',
        `Corrupt year_locks.figures_json: invalid numeric field "${key}"`,
      );
    }
  }
  const figures: FilingFigures = {
    year: obj.year as number,
    dividendGrossTHB: obj.dividendGrossTHB as number,
    dividendCreditTHB: obj.dividendCreditTHB as number,
    capitalGainTHB: obj.capitalGainTHB as number,
    totalAssessableTHB: obj.totalAssessableTHB as number,
    remittedUSD: obj.remittedUSD as number,
  };

  return {
    userId: normalizeStringCell(row[0]),
    taxYear: normalizeNumberCell(row[1]),
    lock: {
      lockedAt: normalizeTimestampCell(row[2]),
      figures,
    },
  };
}
