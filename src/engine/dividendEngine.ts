// ─── Dividend Engine ─────────────────────────────────────────────────────────
// Pure functions — no React/Redux/DOM side effects.
// Handles THB conversion, WHT credit calculation, remittance tracking,
// and annual summary computation for foreign dividend records.

import type {
  DividendRecord,
  DividendRemittance,
  DividendSummary,
  TradeTransaction,
} from '../types/trade';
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

export type ValidationErrorCode = 'nonPositive' | 'exceedsRemaining';

export interface ValidationResult {
  valid: boolean;
  code?: ValidationErrorCode;
  message?: string;
}

/**
 * Check that a remittance amount is finite, positive, and does not push
 * cumulative remittances past netAmountUSD + tolerance.
 */
export function validateRemittance(
  dividend: DividendRecord,
  amountUSD: number,
): ValidationResult {
  if (!Number.isFinite(amountUSD) || amountUSD <= 0) {
    return { valid: false, code: 'nonPositive', message: 'จำนวนเงินต้องมากกว่า 0' };
  }
  if (!Number.isFinite(dividend.netAmountUSD) || dividend.netAmountUSD <= 0) {
    return {
      valid: false,
      code: 'exceedsRemaining',
      message: 'จำนวนเงินเกินที่สามารถนำเข้าได้ ($ 0.00)',
    };
  }
  const priorRemitted = dividend.remittances.reduce((sum, r) => sum + r.amountUSD, 0);
  const effectivePrior = Math.max(
    dividend.totalRemittedUSD,
    priorRemitted,
    dividend.netAmountUSD - dividend.remainingToRemitUSD,
  );
  const trueRemaining = dividend.netAmountUSD - effectivePrior;
  if (
    trueRemaining <= FLOAT_EPS ||
    amountUSD > trueRemaining + MONEY_TOLERANCE_USD + FLOAT_EPS
  ) {
    const displayRemaining = Math.max(0, trueRemaining);
    return {
      valid: false,
      code: 'exceedsRemaining',
      message: `จำนวนเงินเกินที่สามารถนำเข้าได้ ($ ${displayRemaining.toFixed(2)})`,
    };
  }
  return { valid: true };
}

// ─── Apply Remittance to Dividend ───────────────────────────────────────────

/**
 * Record a remittance against a dividend record.
 * Returns a new DividendRecord with updated totals — does NOT mutate the original.
 * Throws if remittance exceeds remaining amount or mismatches dividendId.
 */
export function applyDividendRemittance(
  record: DividendRecord,
  remittance: DividendRemittance,
): DividendRecord {
  if (remittance.dividendId !== record.id) {
    throw new Error('Remittance does not match dividend record');
  }
  const validation = validateRemittance(record, remittance.amountUSD);
  if (!validation.valid) {
    throw new Error(validation.message);
  }
  if (!Number.isFinite(remittance.remitFxRate) || remittance.remitFxRate <= 0) {
    throw new Error('Remittance FX rate must be a finite positive number');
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

// ─── Get Available Symbols from BUY Trades ──────────────────────────────────

/**
 * Return unique stock symbols from BUY transactions.
 * Used for the Symbol dropdown in the dividend form.
 */
export function getAvailableSymbols(trades: TradeTransaction[]): string[] {
  const symbols = new Set<string>();
  for (const trade of trades) {
    if (trade.type === 'BUY') {
      const normalized = trade.symbol.trim().toUpperCase();
      if (normalized) symbols.add(normalized);
    }
  }
  return Array.from(symbols).sort();
}

// ─── Annual Summary ─────────────────────────────────────────────────────────

/**
 * Build an annual summary of dividends for a given remittance year.
 * Dividends are attributed to a tax year based on their REMITTANCE dates
 * (not dividend pay date), consistent with remittance-based taxation.
 *
 * A dividend contributes to the summary if AT LEAST ONE remittance
 * occurred in the given year.
 */
export function computeDividendSummary(
  records: DividendRecord[],
  year: number,
): DividendSummary {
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

    for (const remit of record.remittances) {
      const remainingBefore = Math.max(0, record.netAmountUSD - priorRemittedUSD);
      const effectiveUSD = Math.min(remit.amountUSD, remainingBefore);
      const maxCredit = calculateWhtCredit(
        remit.amountUSD,
        record.netAmountUSD,
        record.whtAmountUSD,
        remit.remitFxRate,
        remainingBefore,
      );
      const cappedCredit = Math.min(remit.whtCreditTHB, maxCredit);
      priorRemittedUSD += remit.amountUSD;

      if (remit.remitDate.startsWith(yearStr)) {
        hasRemitThisYear = true;
        yearRemittedUSD += remit.amountUSD;
        yearEffectiveNetUSD += effectiveUSD;
        yearReportableTHB += remit.reportableIncomeTHB;
        yearWhtCreditTHB += cappedCredit;
      }
    }

    if (!hasRemitThisYear) continue; // No remittance this year → skip

    // For partial remit across years, attribute proportional gross/WHT capped at 100%
    const remitProportion = record.netAmountUSD > 0
      ? Math.min(1, yearEffectiveNetUSD / record.netAmountUSD)
      : 0;

    totalGrossUSD += record.grossAmountUSD * remitProportion;
    totalWhtUSD += record.whtAmountUSD * remitProportion;
    totalNetUSD += yearRemittedUSD;
    totalRemittedUSD += yearRemittedUSD;
    totalReportableIncomeTHB += yearReportableTHB;
    totalWhtCreditTHB += yearWhtCreditTHB;
    // Gross = what was received + the tax already withheld on it, at the same
    // remittance-date rate. Reported beside the net figure, never instead of it.
    totalGrossEquivalentTHB += yearReportableTHB + yearWhtCreditTHB;
    recordCount++;
    remittedCount++;
  }

  // Sum unremitted across ALL records (not year-filtered)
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

/**
 * Return sorted (descending) list of years that have dividend remittances.
 */
export function getDividendYears(records: DividendRecord[]): number[] {
  const years = new Set<number>();
  for (const record of records) {
    for (const remit of record.remittances) {
      const year = parseInt(remit.remitDate.substring(0, 4), 10);
      if (!isNaN(year)) years.add(year);
    }
  }
  // Also include dividend date year for unremitted records
  for (const record of records) {
    if (record.remittances.length === 0) {
      const year = parseInt(record.date.substring(0, 4), 10);
      if (!isNaN(year)) years.add(year);
    }
  }
  return Array.from(years).sort((a, b) => b - a);
}
