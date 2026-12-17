import type { SaleMetadata } from '../types';
import {
  escapeOptionalFormulaCell,
  normalizeOptionalNumberCell,
  normalizeOptionalTextCell,
  normalizeStringCell,
  normalizeTimestampCell,
  type StoredSaleMetadataRow,
} from './common';

export function serializeSaleMetadataRow(
  userId: string,
  metadata: SaleMetadata,
  updatedAt: string,
): unknown[] {
  return [
    metadata.sellTradeId,
    userId,
    metadata.reinvestedUSD ?? '',
    escapeOptionalFormulaCell(metadata.note),
    updatedAt,
  ];
}

export function deserializeSaleMetadataRow(row: unknown[]): StoredSaleMetadataRow {
  const reinvestedUSD = normalizeOptionalNumberCell(row[2]);
  const note = normalizeOptionalTextCell(row[3]);

  const metadata: SaleMetadata = {
    sellTradeId: normalizeStringCell(row[0]),
  };
  if (reinvestedUSD !== undefined) metadata.reinvestedUSD = reinvestedUSD;
  if (note !== undefined) metadata.note = note;

  return {
    userId: normalizeStringCell(row[1]),
    metadata,
    updatedAt: normalizeTimestampCell(row[4]),
  };
}

// ─── Dividends Serializers ───────────────────────────────────────────────────
