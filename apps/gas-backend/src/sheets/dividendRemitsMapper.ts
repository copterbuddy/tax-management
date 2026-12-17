import { calculateWhtCredit, type DividendRemittance } from '@tax/domain';
import {
  DEFAULT_TIME_ZONE,
  escapeOptionalFormulaCell,
  normalizeDateCell,
  normalizeNumberCell,
  normalizeOptionalTextCell,
  normalizeStringCell,
  normalizeTimestampCell,
  type StoredDividendRemitRow,
  type StoredDividendRemitSource,
  type StoredDividendSource,
} from './common';

export function serializeDividendRemitRow(
  userId: string,
  remit: StoredDividendRemitSource,
  updatedAt: string,
): unknown[] {
  return [
    remit.id,
    userId,
    remit.dividendId,
    remit.amountUSD,
    remit.remitDate,
    remit.remitFxRate,
    escapeOptionalFormulaCell(remit.notes),
    escapeOptionalFormulaCell(remit.docRef),
    updatedAt,
  ];
}

export function deserializeDividendRemitRow(
  row: unknown[],
  timeZone = DEFAULT_TIME_ZONE,
): StoredDividendRemitRow {
  const notes = normalizeOptionalTextCell(row[6]);
  const docRef = normalizeOptionalTextCell(row[7]);

  const remit: StoredDividendRemitSource = {
    id: normalizeStringCell(row[0]),
    dividendId: normalizeStringCell(row[2]),
    amountUSD: normalizeNumberCell(row[3]),
    remitDate: normalizeDateCell(row[4], timeZone),
    remitFxRate: normalizeNumberCell(row[5]),
  };
  if (notes !== undefined) remit.notes = notes;
  if (docRef !== undefined) remit.docRef = docRef;

  return {
    userId: normalizeStringCell(row[1]),
    remit,
    updatedAt: normalizeTimestampCell(row[8]),
  };
}

// ─── Dividend Hydration Helpers ──────────────────────────────────────────────

export function hydrateDividendRemittance(
  remit: StoredDividendRemitSource,
  parent: StoredDividendSource,
  remainingNetUSD = parent.netAmountUSD,
): DividendRemittance {
  const remitTHB = remit.amountUSD * remit.remitFxRate;
  const whtCreditTHB = calculateWhtCredit(
    remit.amountUSD,
    parent.netAmountUSD,
    parent.whtAmountUSD,
    remit.remitFxRate,
    remainingNetUSD,
  );

  const result: DividendRemittance = {
    id: remit.id,
    dividendId: remit.dividendId,
    amountUSD: remit.amountUSD,
    remitDate: remit.remitDate,
    remitFxRate: remit.remitFxRate,
    remitTHB,
    reportableIncomeTHB: remitTHB,
    whtCreditTHB,
  };
  if (remit.notes !== undefined) result.notes = remit.notes;
  if (remit.docRef !== undefined) result.docRef = remit.docRef;
  return result;
}
