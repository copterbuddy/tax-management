import type { RemittanceRecord } from '@tax/domain';
import {
  DEFAULT_TIME_ZONE,
  escapeOptionalFormulaCell,
  normalizeDateCell,
  normalizeNumberCell,
  normalizeOptionalTextCell,
  normalizeStringCell,
  normalizeTimestampCell,
  type StoredRemittanceRow,
} from './common';

export function serializeRemittanceRow(
  userId: string,
  remittance: RemittanceRecord,
  updatedAt: string,
): unknown[] {
  return [
    remittance.id,
    userId,
    remittance.sellTradeId,
    remittance.amountUSD,
    remittance.remitDate,
    remittance.fxRateTHB,
    escapeOptionalFormulaCell(remittance.notes),
    escapeOptionalFormulaCell(remittance.docRef),
    updatedAt,
  ];
}

export function deserializeRemittanceRow(
  row: unknown[],
  timeZone = DEFAULT_TIME_ZONE,
): StoredRemittanceRow {
  const notes = normalizeOptionalTextCell(row[6]);
  const docRef = normalizeOptionalTextCell(row[7]);

  const remittance: RemittanceRecord = {
    id: normalizeStringCell(row[0]),
    sellTradeId: normalizeStringCell(row[2]),
    amountUSD: normalizeNumberCell(row[3]),
    remitDate: normalizeDateCell(row[4], timeZone),
    fxRateTHB: normalizeNumberCell(row[5]),
  };
  if (notes !== undefined) remittance.notes = notes;
  if (docRef !== undefined) remittance.docRef = docRef;

  return {
    userId: normalizeStringCell(row[1]),
    remittance,
    updatedAt: normalizeTimestampCell(row[8]),
  };
}

// ─── Sale Metadata Serializers ───────────────────────────────────────────────
