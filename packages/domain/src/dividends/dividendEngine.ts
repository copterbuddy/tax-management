import type { DividendRecord, DividendRemittance, DividendSummary } from '../types';
import { FLOAT_EPS, MONEY_TOLERANCE_USD } from '../constants';

// ─── THB Snapshot at Dividend Date ──────────────────────────────────────────

export interface DividendSnapshot {
  grossAmountTHB: number;
  whtAmountTHB: number;
  netAmountTHB: number;
}

/**
 * Compute THB snapshot from USD dividend amounts + FX rate at dividend date.
 * All values are reference only — not used for tax calculation.
 */
export function calculateDividendTHB(
  grossAmountUSD: number,
  whtRate: number,
  fxRate: number,
): DividendSnapshot {
  const whtAmountUSD = grossAmountUSD * (whtRate / 100);
  const netAmountUSD = grossAmountUSD - whtAmountUSD;

  return {
    grossAmountTHB: grossAmountUSD * fxRate,
    whtAmountTHB: whtAmountUSD * fxRate,
    netAmountTHB: netAmountUSD * fxRate,
  };
}

// ─── WHT Credit Calculation (Remittance Date FX) ────────────────────────────

/**
 * Calculate WHT credit in THB for a remittance.
 * Uses remittance-date FX rate per Thai Revenue Department rules.
 * Credit is proportional to the fraction of net dividend remitted, capped at 100%.
 */
export function calculateWhtCredit(
  remitAmountUSD: number,
  netAmountUSD: number,
  whtAmountUSD: number,
  remitFxRate: number,
  remainingNetAmountUSD?: number,
): number {
  if (
    !Number.isFinite(remitAmountUSD) ||
    !Number.isFinite(netAmountUSD) ||
    !Number.isFinite(whtAmountUSD) ||
    !Number.isFinite(remitFxRate) ||
    remitAmountUSD <= 0 ||
    netAmountUSD <= 0 ||
    whtAmountUSD <= 0 ||
    remitFxRate <= 0
  ) {
    return 0;
  }
  const capNet =
    remainingNetAmountUSD !== undefined
      ? Number.isFinite(remainingNetAmountUSD)
        ? Math.min(netAmountUSD, Math.max(0, remainingNetAmountUSD))
        : 0
      : netAmountUSD;
  const effectiveRemitUSD = Math.min(remitAmountUSD, capNet);
  const proportion = Math.min(1, effectiveRemitUSD / netAmountUSD);
  return proportion * whtAmountUSD * remitFxRate;
}

// ─── Validate Remittance ────────────────────────────────────────────────────

export type DividendValidationErrorCode = 'nonPositive' | 'exceedsRemaining';

export interface DividendValidationResult {
  valid: boolean;
  code?: DividendValidationErrorCode;
  availableUSD?: number;
}

/**
 * Check that a remittance amount is finite, positive, and does not push
 * cumulative remittances past netAmountUSD + tolerance.
 */
export function validateRemittance(
  dividend: DividendRecord,
  amountUSD: number,
): DividendValidationResult {
  if (!Number.isFinite(amountUSD) || amountUSD <= 0) {
    return { valid: false, code: 'nonPositive' };
  }
  if (!Number.isFinite(dividend.netAmountUSD) || dividend.netAmountUSD <= 0) {
    return {
      valid: false,
      code: 'exceedsRemaining',
      availableUSD: 0,
    };
  }
  const priorRemitted = dividend.remittances.reduce((sum, r) => sum + r.amountUSD, 0);
  const effectivePrior = Math.max(
    dividend.totalRemittedUSD,
    priorRemitted,
    dividend.netAmountUSD - dividend.remainingToRemitUSD,
  );
  const trueRemaining = dividend.netAmountUSD - effectivePrior;
  if (trueRemaining <= FLOAT_EPS || amountUSD > trueRemaining + MONEY_TOLERANCE_USD + FLOAT_EPS) {
    return {
      valid: false,
      code: 'exceedsRemaining',
      availableUSD: Math.max(0, trueRemaining),
    };
  }
  return { valid: true };
}

// ─── Apply Remittance to Dividend ───────────────────────────────────────────

export function applyDividendRemittance(
  record: DividendRecord,
  remittance: DividendRemittance,
): DividendRecord {
  if (remittance.dividendId !== record.id) {
    throw new Error('DIVIDEND_REMITTANCE_MISMATCH');
  }
  const validation = validateRemittance(record, remittance.amountUSD);
  if (!validation.valid) {
    throw new Error(`INVALID_DIVIDEND_REMITTANCE:${validation.code ?? 'unknown'}`);
  }
  if (!Number.isFinite(remittance.remitFxRate) || remittance.remitFxRate <= 0) {
    throw new Error('DIVIDEND_REMIT_FX_NON_POSITIVE');
  }

  const priorRemitted = record.remittances.reduce((sum, r) => sum + r.amountUSD, 0);
  const remainingBefore = Math.max(0, record.netAmountUSD - priorRemitted);
  const maxWhtCredit = calculateWhtCredit(
    remittance.amountUSD,
    record.netAmountUSD,
    record.whtAmountUSD,
    remittance.remitFxRate,
    remainingBefore,
  );
  const cappedRemittance: DividendRemittance = {
    ...remittance,
    whtCreditTHB: Math.min(remittance.whtCreditTHB, maxWhtCredit),
  };

  const updatedRemittances = [...record.remittances, cappedRemittance];
  const totalRemittedUSD = updatedRemittances.reduce((sum, r) => sum + r.amountUSD, 0);

  return {
    ...record,
    totalRemittedUSD,
    remainingToRemitUSD: Math.max(0, record.netAmountUSD - totalRemittedUSD),
    remittances: updatedRemittances,
  };
}

// ─── Annual Summary ─────────────────────────────────────────────────────────

export function computeDividendSummary(records: DividendRecord[], year: number): DividendSummary {
  const yearStr = String(year);
  let totalGrossUSD = 0;
  let totalWhtUSD = 0;
  let totalNetUSD = 0;
  let totalRemittedUSD = 0;
  let totalReportableIncomeTHB = 0;
  let totalWhtCreditTHB = 0;
  let totalGrossEquivalentTHB = 0;
  let totalUnremittedUSD = 0;
  let recordCount = 0;
  let remittedCount = 0;

  for (const record of records) {
    let priorRemittedUSD = 0;
    let hasRemitThisYear = false;
    let yearRemittedUSD = 0;
    let yearEffectiveNetUSD = 0;
    let yearReportableTHB = 0;
    let yearWhtCreditTHB = 0;

    const sortedRemittances = [...record.remittances].sort(
      (a, b) => a.remitDate.localeCompare(b.remitDate) || a.id.localeCompare(b.id),
    );

    for (const remit of sortedRemittances) {
      const remainingBefore = Math.max(0, record.netAmountUSD - priorRemittedUSD);
      const effectiveNet = Math.min(remit.amountUSD, remainingBefore);
      if (remit.remitDate.startsWith(yearStr)) {
        hasRemitThisYear = true;
        yearRemittedUSD += remit.amountUSD;
        yearEffectiveNetUSD += effectiveNet;
        yearReportableTHB += remit.reportableIncomeTHB;
        const maxWhtCredit = calculateWhtCredit(
          remit.amountUSD,
          record.netAmountUSD,
          record.whtAmountUSD,
          remit.remitFxRate,
          remainingBefore,
        );
        yearWhtCreditTHB += Math.min(remit.whtCreditTHB, maxWhtCredit);
      }
      priorRemittedUSD += remit.amountUSD;
    }

    if (!hasRemitThisYear) continue;

    const ratio =
      record.netAmountUSD > 0 ? Math.min(1, yearEffectiveNetUSD / record.netAmountUSD) : 0;
    totalGrossUSD += record.grossAmountUSD * ratio;
    totalWhtUSD += record.whtAmountUSD * ratio;
    totalNetUSD += record.netAmountUSD * ratio;
    totalRemittedUSD += yearRemittedUSD;
    totalReportableIncomeTHB += yearReportableTHB;
    totalWhtCreditTHB += yearWhtCreditTHB;
    totalGrossEquivalentTHB += yearReportableTHB + yearWhtCreditTHB;
    recordCount++;
    remittedCount++;
  }

  totalUnremittedUSD = records.reduce((sum, r) => sum + Math.max(0, r.remainingToRemitUSD), 0);

  return {
    taxYear: year,
    totalGrossUSD,
    totalWhtUSD,
    totalNetUSD,
    totalRemittedUSD,
    totalReportableIncomeTHB,
    totalWhtCreditTHB,
    totalGrossEquivalentTHB,
    totalUnremittedUSD,
    recordCount,
    remittedCount,
  };
}

// ─── Get Available Remittance Years ─────────────────────────────────────────

export function getDividendYears(records: DividendRecord[]): number[] {
  const years = new Set<number>();
  for (const record of records) {
    for (const remit of record.remittances) {
      const year = parseInt(remit.remitDate.substring(0, 4), 10);
      if (!isNaN(year)) years.add(year);
    }
  }
  for (const record of records) {
    if (record.remittances.length === 0) {
      const year = parseInt(record.date.substring(0, 4), 10);
      if (!isNaN(year)) years.add(year);
    }
  }
  return Array.from(years).sort((a, b) => b - a);
}
