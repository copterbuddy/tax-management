import {
  FLOAT_EPS,
  MONEY_TOLERANCE_USD,
  calculateSellRevenueUSD,
  type RemittanceRecord,
} from '@tax/domain';
import {
  asObject,
  optionalNonNegativeNumber,
  optionalString,
  requireNonEmptyString,
  validateDocRefDto as validateDocRef,
  validateRemittanceDto as validateRemittancePayload,
} from '@tax/contracts';
import { SHEET_NAMES, serializeRemittanceRow, serializeSaleMetadataRow } from '../schema';
import { ApiError, type AuthContext, type SaleMetadata } from '../types';
import { LedgerContext } from './ledgerContext';

export class RemittanceService extends LedgerContext {
  createRemittance(ctx: AuthContext, payload: unknown): RemittanceRecord {
    const remittance = validateRemittancePayload(payload);

    return this.lock.withLock(() => {
      const trades = this.readAllTrades();
      const { row: parentTrade } = this.findOwnedRowIndex(
        trades,
        (r) => r.trade.id === remittance.sellTradeId,
        ctx,
        'sell trade',
      );
      if (parentTrade.trade.type !== 'SELL') {
        throw new ApiError('VALIDATION_ERROR', 'Remittances can only be attached to SELL trades', {
          field: 'sellTradeId',
        });
      }

      if (remittance.remitDate < parentTrade.trade.date) {
        throw new ApiError(
          'VALIDATION_ERROR',
          `remitDate (${remittance.remitDate}) cannot be earlier than sell date (${parentTrade.trade.date})`,
          { field: 'remitDate' },
        );
      }

      const existing = this.readAllRemittances();
      if (existing.some((r) => r.userId === ctx.userId && r.remittance.id === remittance.id)) {
        throw new ApiError('CONFLICT', `Remittance "${remittance.id}" already exists`);
      }

      const sellRevenue = calculateSellRevenueUSD(parentTrade.trade);
      const alreadyRemitted = existing
        .filter(
          (r) => r.userId === ctx.userId && r.remittance.sellTradeId === remittance.sellTradeId,
        )
        .reduce((sum, r) => sum + r.remittance.amountUSD, 0);
      const metaRows = this.readAllSaleMetadata();
      const saleMeta = metaRows.find(
        (m) => m.userId === ctx.userId && m.metadata.sellTradeId === remittance.sellTradeId,
      );
      const reinvested = saleMeta?.metadata.reinvestedUSD ?? 0;
      const available = Math.max(0, sellRevenue - reinvested - alreadyRemitted);
      if (remittance.amountUSD > available + MONEY_TOLERANCE_USD + FLOAT_EPS) {
        throw new ApiError(
          'VALIDATION_ERROR',
          `Remittance exceeds remaining proceeds ($${available.toFixed(2)})`,
          { field: 'amountUSD' },
        );
      }

      this.store.appendRows(SHEET_NAMES.REMITTANCES, [
        serializeRemittanceRow(ctx.userId, remittance, this.nowIso()),
      ]);
      return remittance;
    });
  }

  updateRemittance(ctx: AuthContext, payload: unknown): RemittanceRecord {
    const remittance = validateRemittancePayload(payload);
    const bodyObj = payload as Record<string, unknown>;
    const hasExplicitDocRef = 'docRef' in bodyObj && bodyObj.docRef !== undefined;

    return this.lock.withLock(() => {
      const remits = this.readAllRemittances();
      const { rowNumber, row } = this.findOwnedRowIndex(
        remits,
        (r) => r.remittance.id === remittance.id,
        ctx,
        'remittance',
      );

      // Verify parent sellTradeId also belongs to caller and is a SELL trade
      const trades = this.readAllTrades();
      const { row: parentTrade } = this.findOwnedRowIndex(
        trades,
        (r) => r.trade.id === remittance.sellTradeId,
        ctx,
        'sell trade',
      );
      if (parentTrade.trade.type !== 'SELL') {
        throw new ApiError('VALIDATION_ERROR', 'Remittances can only be attached to SELL trades', {
          field: 'sellTradeId',
        });
      }

      if (remittance.remitDate < parentTrade.trade.date) {
        throw new ApiError(
          'VALIDATION_ERROR',
          `remitDate (${remittance.remitDate}) cannot be earlier than sell date (${parentTrade.trade.date})`,
          { field: 'remitDate' },
        );
      }

      const sellRevenue = calculateSellRevenueUSD(parentTrade.trade);
      const otherRemitted = remits
        .filter(
          (r) =>
            r.userId === ctx.userId &&
            r.remittance.sellTradeId === remittance.sellTradeId &&
            r.remittance.id !== remittance.id,
        )
        .reduce((sum, r) => sum + r.remittance.amountUSD, 0);
      const metaRows = this.readAllSaleMetadata();
      const saleMeta = metaRows.find(
        (m) => m.userId === ctx.userId && m.metadata.sellTradeId === remittance.sellTradeId,
      );
      const reinvested = saleMeta?.metadata.reinvestedUSD ?? 0;
      const available = Math.max(0, sellRevenue - reinvested - otherRemitted);
      if (remittance.amountUSD > available + MONEY_TOLERANCE_USD + FLOAT_EPS) {
        throw new ApiError(
          'VALIDATION_ERROR',
          `Remittance exceeds remaining proceeds ($${available.toFixed(2)})`,
          { field: 'amountUSD' },
        );
      }

      const nextRemittance: RemittanceRecord = {
        ...remittance,
        ...(!hasExplicitDocRef && row.remittance.docRef ? { docRef: row.remittance.docRef } : {}),
      };

      this.store.updatePhysicalRow(
        SHEET_NAMES.REMITTANCES,
        rowNumber,
        serializeRemittanceRow(ctx.userId, nextRemittance, this.nowIso()),
      );
      return nextRemittance;
    });
  }

  deleteRemittance(
    ctx: AuthContext,
    payload: unknown,
  ): { id: string; sellTradeId: string; deleted: true } {
    const body = asObject(payload);
    const id = requireNonEmptyString(body.id, 'id');
    const sellTradeId = requireNonEmptyString(body.sellTradeId, 'sellTradeId');

    return this.lock.withLock(() => {
      const remits = this.readAllRemittances();
      const { rowNumber, row } = this.findOwnedRowIndex(
        remits,
        (r) => r.remittance.id === id,
        ctx,
        'remittance',
      );
      if (row.remittance.sellTradeId !== sellTradeId) {
        throw new ApiError('NOT_FOUND', 'Remittance not found for the specified sell trade');
      }

      this.store.deletePhysicalRows(SHEET_NAMES.REMITTANCES, [rowNumber]);
      return { id, sellTradeId, deleted: true };
    });
  }

  setRemittanceDocRef(
    ctx: AuthContext,
    payload: unknown,
  ): { id: string; sellTradeId: string; docRef?: string } {
    const body = asObject(payload);
    const id = requireNonEmptyString(body.id, 'id');
    const sellTradeId = requireNonEmptyString(body.sellTradeId, 'sellTradeId');
    const docRef = validateDocRef(body.docRef, 'docRef');

    return this.lock.withLock(() => {
      const remits = this.readAllRemittances();
      const { rowNumber, row } = this.findOwnedRowIndex(
        remits,
        (r) => r.remittance.id === id,
        ctx,
        'remittance',
      );
      if (row.remittance.sellTradeId !== sellTradeId) {
        throw new ApiError('NOT_FOUND', 'Remittance not found for the specified sell trade');
      }

      const updated: RemittanceRecord = { ...row.remittance };
      if (docRef !== undefined) updated.docRef = docRef;
      else delete updated.docRef;

      this.store.updatePhysicalRow(
        SHEET_NAMES.REMITTANCES,
        rowNumber,
        serializeRemittanceRow(ctx.userId, updated, this.nowIso()),
      );
      return docRef !== undefined ? { id, sellTradeId, docRef } : { id, sellTradeId };
    });
  }

  upsertSaleMeta(ctx: AuthContext, payload: unknown): SaleMetadata {
    const body = asObject(payload);
    const sellTradeId = requireNonEmptyString(body.sellTradeId, 'sellTradeId');
    const hasReinvested = 'reinvestedUSD' in body;
    const hasNote = 'note' in body;
    const reinvestedUSD = hasReinvested
      ? optionalNonNegativeNumber(body.reinvestedUSD, 'reinvestedUSD')
      : undefined;
    const note = hasNote ? optionalString(body.note, 'note') : undefined;

    return this.lock.withLock(() => {
      const trades = this.readAllTrades();
      const { row: parentTrade } = this.findOwnedRowIndex(
        trades,
        (r) => r.trade.id === sellTradeId,
        ctx,
        'sell trade',
      );
      if (parentTrade.trade.type !== 'SELL') {
        throw new ApiError(
          'VALIDATION_ERROR',
          'Sale metadata can only be attached to SELL trades',
          { field: 'sellTradeId' },
        );
      }

      const rawReinvested = hasReinvested ? reinvestedUSD : undefined;
      const cleanedReinvested =
        rawReinvested !== undefined && rawReinvested > 0 ? rawReinvested : undefined;
      const cleanedNote = hasNote
        ? note && note.trim().length > 0
          ? note.trim()
          : undefined
        : undefined;

      const rows = this.readAllSaleMetadata();
      const existingRow = rows.find(
        (r) => r.userId === ctx.userId && r.metadata.sellTradeId === sellTradeId,
      );

      const existing = existingRow?.metadata;
      const merged: SaleMetadata = { sellTradeId };

      const finalReinvested = hasReinvested ? cleanedReinvested : existing?.reinvestedUSD;
      const finalNote = hasNote ? cleanedNote : existing?.note;

      if (finalReinvested !== undefined && finalReinvested > 0) {
        const sellRevenue = calculateSellRevenueUSD(parentTrade.trade);
        const totalRemitted = this.readAllRemittances()
          .filter((r) => r.userId === ctx.userId && r.remittance.sellTradeId === sellTradeId)
          .reduce((sum, r) => sum + r.remittance.amountUSD, 0);
        const maxReinvest = Math.max(0, sellRevenue - totalRemitted);
        if (finalReinvested > maxReinvest + MONEY_TOLERANCE_USD + FLOAT_EPS) {
          throw new ApiError(
            'VALIDATION_ERROR',
            `reinvestedUSD exceeds remaining proceeds ($${maxReinvest.toFixed(2)})`,
            { field: 'reinvestedUSD' },
          );
        }
        merged.reinvestedUSD = finalReinvested;
      }
      if (finalNote !== undefined) merged.note = finalNote;

      if (merged.reinvestedUSD === undefined && merged.note === undefined) {
        if (existingRow) {
          this.store.deletePhysicalRows(SHEET_NAMES.SALE_METADATA, [existingRow.rowNumber]);
        }
        return merged;
      }

      const serialized = serializeSaleMetadataRow(ctx.userId, merged, this.nowIso());
      if (existingRow) {
        this.store.updatePhysicalRow(SHEET_NAMES.SALE_METADATA, existingRow.rowNumber, serialized);
      } else {
        this.store.appendRows(SHEET_NAMES.SALE_METADATA, [serialized]);
      }

      return merged;
    });
  }

  // ─── Dividends, Dividend Remittances & Merge-Safe Import ───────────────────
}
