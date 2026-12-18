import { VALIDATION, type FilingFigures } from '@tax/domain';
import { ContractValidationError, asObject, optionalString, requireFiniteNumber } from './common';

export interface YearLockRecord {
  lockedAt: string;
  figures: FilingFigures;
}

export interface YearLockPayload {
  year: number;
  lockedAt?: string;
  figures: FilingFigures;
}

export interface YearLockResponse {
  year: number;
  lockedAt: string;
  figures: FilingFigures;
}

export interface YearUnlockPayload {
  year: number;
}

export interface YearUnlockResponse {
  year: number;
  unlocked: true;
}

export interface FilingActionMap {
  'yearLocks.lock': { req: YearLockPayload; res: YearLockResponse };
  'yearLocks.unlock': { req: YearUnlockPayload; res: YearUnlockResponse };
}

export function validateFilingFiguresDto(raw: unknown, expectedYear: number): FilingFigures {
  const body = asObject(raw, 'figures');
  const year =
    body.year === undefined ? expectedYear : requireFiniteNumber(body.year, 'figures.year');
  if (year !== expectedYear) {
    throw new ContractValidationError(
      `figures.year (${year}) must match locked year (${expectedYear})`,
      { field: 'figures.year' },
    );
  }
  return {
    year,
    dividendGrossTHB: requireFiniteNumber(body.dividendGrossTHB, 'figures.dividendGrossTHB'),
    dividendCreditTHB: requireFiniteNumber(body.dividendCreditTHB, 'figures.dividendCreditTHB'),
    capitalGainTHB: requireFiniteNumber(body.capitalGainTHB, 'figures.capitalGainTHB'),
    totalAssessableTHB: requireFiniteNumber(body.totalAssessableTHB, 'figures.totalAssessableTHB'),
    remittedUSD: requireFiniteNumber(body.remittedUSD, 'figures.remittedUSD'),
  };
}

export function validateYearLockDto(raw: unknown): {
  year: number;
  lockedAt?: string;
  figures: FilingFigures;
} {
  const body = asObject(raw, 'yearLock');
  const year = requireFiniteNumber(body.year, 'year');
  if (!Number.isInteger(year) || year < VALIDATION.EARLIEST_YEAR || year > 2100) {
    throw new ContractValidationError(
      `year must be an integer between ${VALIDATION.EARLIEST_YEAR} and 2100`,
      { field: 'year' },
    );
  }
  const lockedAt = optionalString(body.lockedAt, 'lockedAt');
  const figures = validateFilingFiguresDto(body.figures, year);
  return { year, ...(lockedAt !== undefined ? { lockedAt } : {}), figures };
}
