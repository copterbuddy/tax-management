import type { ProviderType, TradeTransaction, TradeType } from '@tax/domain';
import {
  DEFAULT_TIME_ZONE,
  escapeFormulaCell,
  escapeOptionalFormulaCell,
  normalizeDateCell,
  normalizeNumberCell,
  normalizeOptionalNumberCell,
  normalizeOptionalTextCell,
  normalizeStringCell,
  normalizeTextCell,
  normalizeTimestampCell,
  type StoredTradeRow,
} from './common';

export function serializeTradeRow(
  userId: string,
  trade: TradeTransaction,
  updatedAt: string,
): unknown[] {
  return [
    trade.id,
    userId,
    trade.date,
    escapeFormulaCell(trade.symbol),
    trade.type,
    trade.provider,
    trade.quantity,
    trade.priceUSD,
    trade.grossAmountUSD ?? '',
    trade.commissionUSD,
    trade.exchangeFeeUSD,
    trade.tafFeeUSD,
    trade.commissionRebateUSD,
    trade.vatUSD,
    escapeOptionalFormulaCell(trade.notes),
    updatedAt,
  ];
}

export function deserializeTradeRow(row: unknown[], timeZone = DEFAULT_TIME_ZONE): StoredTradeRow {
  const grossAmountUSD = normalizeOptionalNumberCell(row[8]);
  const notes = normalizeOptionalTextCell(row[14]);

  const trade: TradeTransaction = {
    id: normalizeStringCell(row[0]),
    date: normalizeDateCell(row[2], timeZone),
    symbol: normalizeTextCell(row[3]),
    type: normalizeStringCell(row[4]) as TradeType,
    provider: normalizeStringCell(row[5]) as ProviderType,
    quantity: normalizeNumberCell(row[6]),
    priceUSD: normalizeNumberCell(row[7]),
    commissionUSD: normalizeNumberCell(row[9]),
    exchangeFeeUSD: normalizeNumberCell(row[10]),
    tafFeeUSD: normalizeNumberCell(row[11]),
    commissionRebateUSD: normalizeNumberCell(row[12]),
    vatUSD: normalizeNumberCell(row[13]),
  };
  if (grossAmountUSD !== undefined) trade.grossAmountUSD = grossAmountUSD;
  if (notes !== undefined) trade.notes = notes;

  return {
    userId: normalizeStringCell(row[1]),
    trade,
    updatedAt: normalizeTimestampCell(row[15]),
  };
}

// ─── Remittances Serializers ─────────────────────────────────────────────────
