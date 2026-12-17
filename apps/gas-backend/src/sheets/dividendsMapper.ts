import type { CountryCode, DividendRecord } from '@tax/domain';
import {
  DEFAULT_TIME_ZONE,
  escapeFormulaCell,
  escapeOptionalFormulaCell,
  normalizeDateCell,
  normalizeNumberCell,
  normalizeOptionalTextCell,
  normalizeStringCell,
  normalizeTextCell,
  normalizeTimestampCell,
  type StoredDividendRemitSource,
  type StoredDividendRow,
  type StoredDividendSource,
} from './common';
import { hydrateDividendRemittance } from './dividendRemitsMapper';

export function serializeDividendRow(
  userId: string,
  dividend: StoredDividendSource,
  updatedAt: string,
): unknown[] {
  return [
    dividend.id,
    userId,
    dividend.date,
    escapeFormulaCell(dividend.symbol),
    dividend.country,
    dividend.grossAmountUSD,
    dividend.whtRate,
    dividend.whtAmountUSD,
    dividend.netAmountUSD,
    dividend.dividendFxRate,
    escapeOptionalFormulaCell(dividend.notes),
    updatedAt,
  ];
}

export function deserializeDividendRow(
  row: unknown[],
  timeZone = DEFAULT_TIME_ZONE,
): StoredDividendRow {
  const notes = normalizeOptionalTextCell(row[10]);

  const dividend: StoredDividendSource = {
    id: normalizeStringCell(row[0]),
    date: normalizeDateCell(row[2], timeZone),
    symbol: normalizeTextCell(row[3]),
    country: normalizeStringCell(row[4]) as CountryCode,
    grossAmountUSD: normalizeNumberCell(row[5]),
    whtRate: normalizeNumberCell(row[6]),
    whtAmountUSD: normalizeNumberCell(row[7]),
    netAmountUSD: normalizeNumberCell(row[8]),
    dividendFxRate: normalizeNumberCell(row[9]),
  };
  if (notes !== undefined) dividend.notes = notes;

  return {
    userId: normalizeStringCell(row[1]),
    dividend,
    updatedAt: normalizeTimestampCell(row[11]),
  };
}

// ─── Dividend Remittances Serializers ────────────────────────────────────────

export function hydrateDividendRecord(
  dividend: StoredDividendSource,
  remits: StoredDividendRemitSource[],
): DividendRecord {
  const sortedSources = [...remits].sort((a, b) => a.remitDate.localeCompare(b.remitDate));
  let remittedSoFar = 0;
  const hydratedRemits = sortedSources.map((r) => {
    const remainingBefore = Math.max(0, dividend.netAmountUSD - remittedSoFar);
    remittedSoFar += r.amountUSD;
    return hydrateDividendRemittance(r, dividend, remainingBefore);
  });

  const totalRemittedUSD = hydratedRemits.reduce((sum, r) => sum + r.amountUSD, 0);

  const record: DividendRecord = {
    id: dividend.id,
    date: dividend.date,
    symbol: dividend.symbol,
    country: dividend.country,
    grossAmountUSD: dividend.grossAmountUSD,
    whtRate: dividend.whtRate,
    whtAmountUSD: dividend.whtAmountUSD,
    netAmountUSD: dividend.netAmountUSD,
    dividendFxRate: dividend.dividendFxRate,
    grossAmountTHB: dividend.grossAmountUSD * dividend.dividendFxRate,
    whtAmountTHB: dividend.whtAmountUSD * dividend.dividendFxRate,
    netAmountTHB: dividend.netAmountUSD * dividend.dividendFxRate,
    totalRemittedUSD,
    remainingToRemitUSD: Math.max(0, dividend.netAmountUSD - totalRemittedUSD),
    remittances: hydratedRemits,
  };
  if (dividend.notes !== undefined) record.notes = dividend.notes;
  return record;
}

// ─── Year Locks Serializers ──────────────────────────────────────────────────
