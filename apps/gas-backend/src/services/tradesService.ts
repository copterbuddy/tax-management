import {
  FLOAT_EPS,
  MONEY_TOLERANCE_USD,
  calculateSellRevenueUSD,
  computeAllRealizedGains,
  type TradeTransaction,
} from '@tax/domain';
import {
  asObject,
  requireNonEmptyString,
  validateTradeDto as validateTradePayload,
} from '@tax/contracts';
import {
  SHEET_NAMES,
  serializeRemittanceRow,
  serializeSaleMetadataRow,
  serializeTradeRow,
} from '../schema';
import {
  ApiError,
  type AuthContext,
  type ClearAllResponse,
  type DeleteResponse,
  type TradeImportBulkResponse,
} from '../types';
import { LedgerContext } from './ledgerContext';

export class TradesService extends LedgerContext {
  createTrade(ctx: AuthContext, payload: unknown): TradeTransaction {
    const trade = validateTradePayload(payload);

    return this.lock.withLock(() => {
      const existing = this.readAllTrades();
      if (existing.some((r) => r.userId === ctx.userId && r.trade.id === trade.id)) {
        throw new ApiError('CONFLICT', `Trade "${trade.id}" already exists`);
      }

      this.store.appendRows(SHEET_NAMES.TRADES, [
        serializeTradeRow(ctx.userId, trade, this.nowIso()),
      ]);
      return trade;
    });
  }

  updateTrade(ctx: AuthContext, payload: unknown): TradeTransaction {
    const trade = validateTradePayload(payload);

    return this.lock.withLock(() => {
      const rows = this.readAllTrades();
      const { rowNumber, row } = this.findOwnedRowIndex(
        rows,
        (r) => r.trade.id === trade.id,
        ctx,
        'trade',
      );

      const candidateTrades = rows
        .filter((r) => r.userId === ctx.userId)
        .map((r) => (r.trade.id === trade.id ? trade : r.trade));
      try {
        computeAllRealizedGains(candidateTrades);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Updated trade breaks FIFO lot coverage';
        throw new ApiError('VALIDATION_ERROR', msg, { field: 'quantity' });
      }

      const remitRows = this.readAllRemittances();
      const metaRows = this.readAllSaleMetadata();
      const convertingSellToBuy = row.trade.type === 'SELL' && trade.type === 'BUY';

      if (trade.type === 'SELL') {
        const newProceeds = calculateSellRevenueUSD(trade);
        const totalRemitted = remitRows
          .filter((r) => r.userId === ctx.userId && r.remittance.sellTradeId === trade.id)
          .reduce((sum, r) => sum + r.remittance.amountUSD, 0);
        const existingReinvested =
          metaRows.find((m) => m.userId === ctx.userId && m.metadata.sellTradeId === trade.id)
            ?.metadata.reinvestedUSD ?? 0;

        if (totalRemitted + existingReinvested > newProceeds + MONEY_TOLERANCE_USD + FLOAT_EPS) {
          throw new ApiError(
            'VALIDATION_ERROR',
            `Updated sale proceeds ($${newProceeds.toFixed(2)}) are below recorded remittances + reinvested ($${(totalRemitted + existingReinvested).toFixed(2)})`,
            { field: 'quantity' },
          );
        }
      }

      this.store.updatePhysicalRow(
        SHEET_NAMES.TRADES,
        rowNumber,
        serializeTradeRow(ctx.userId, trade, this.nowIso()),
      );

      if (convertingSellToBuy) {
        const remitRowNumbersToDelete = remitRows
          .filter((r) => r.userId === ctx.userId && r.remittance.sellTradeId === trade.id)
          .map((r) => r.rowNumber);
        if (remitRowNumbersToDelete.length > 0) {
          this.store.deletePhysicalRows(SHEET_NAMES.REMITTANCES, remitRowNumbersToDelete);
        }

        const metaRowNumbersToDelete = metaRows
          .filter((m) => m.userId === ctx.userId && m.metadata.sellTradeId === trade.id)
          .map((m) => m.rowNumber);
        if (metaRowNumbersToDelete.length > 0) {
          this.store.deletePhysicalRows(SHEET_NAMES.SALE_METADATA, metaRowNumbersToDelete);
        }
      }
      return trade;
    });
  }

  deleteTrade(ctx: AuthContext, payload: unknown): DeleteResponse {
    const body = asObject(payload);
    const id = requireNonEmptyString(body.id, 'id');

    return this.lock.withLock(() => {
      const tradeRows = this.readAllTrades();
      const { rowNumber, row } = this.findOwnedRowIndex(
        tradeRows,
        (r) => r.trade.id === id,
        ctx,
        'trade',
      );

      const remitRows = this.readAllRemittances();
      if (
        row.trade.type === 'SELL' &&
        remitRows.some((r) => r.userId === ctx.userId && r.remittance.sellTradeId === id)
      ) {
        throw new ApiError('CONFLICT', 'Cannot delete a SELL trade that has recorded remittances');
      }

      if (row.trade.type === 'BUY') {
        const remainingTrades = tradeRows
          .filter((r) => r.userId === ctx.userId && r.trade.id !== id)
          .map((r) => r.trade);
        try {
          computeAllRealizedGains(remainingTrades);
        } catch {
          throw new ApiError(
            'CONFLICT',
            'Cannot delete BUY trade: existing SELL trades depend on its FIFO lots',
          );
        }
      }

      this.store.deletePhysicalRows(SHEET_NAMES.TRADES, [rowNumber]);

      // Cascade delete linked sale_metadata owned by caller
      const metaRows = this.readAllSaleMetadata();
      const metaRowNumbersToDelete = metaRows
        .filter((m) => m.userId === ctx.userId && m.metadata.sellTradeId === id)
        .map((m) => m.rowNumber);
      if (metaRowNumbersToDelete.length > 0) {
        this.store.deletePhysicalRows(SHEET_NAMES.SALE_METADATA, metaRowNumbersToDelete);
      }

      return { id, deleted: true };
    });
  }

  importBulkTrades(ctx: AuthContext, payload: unknown): TradeImportBulkResponse {
    const body = asObject(payload);
    if (!Array.isArray(body.trades)) {
      throw new ApiError('VALIDATION_ERROR', 'trades must be an array', {
        field: 'trades',
      });
    }

    const incomingTrades: TradeTransaction[] = [];
    const seenIds = new Set<string>();
    for (const item of body.trades) {
      const trade = validateTradePayload(item);
      if (seenIds.has(trade.id)) {
        throw new ApiError(
          'VALIDATION_ERROR',
          `Duplicate trade id "${trade.id}" in import payload`,
          { field: 'trades' },
        );
      }
      seenIds.add(trade.id);
      incomingTrades.push(trade);
    }

    const survivingSellIds = new Set<string>(
      incomingTrades.filter((t) => t.type === 'SELL').map((t) => t.id),
    );

    return this.lock.withLock(() => {
      const updatedAt = this.nowIso();

      // 1. Replace ONLY caller's trades; preserve other users' rows untouched
      const allTrades = this.readAllTrades();
      const otherUsersTradeRows = allTrades
        .filter((r) => r.userId !== ctx.userId)
        .map((r) => serializeTradeRow(r.userId, r.trade, r.updatedAt));
      const callerTradeRows = incomingTrades.map((t) =>
        serializeTradeRow(ctx.userId, t, updatedAt),
      );
      this.store.replaceAllRows(SHEET_NAMES.TRADES, [...otherUsersTradeRows, ...callerTradeRows]);

      // 2. Preserve caller's remittances for surviving SELL trades; drop orphaned ones
      const allRemits = this.readAllRemittances();
      let preservedRemittances = 0;
      let removedRemittances = 0;
      const nextRemitRows: unknown[][] = [];

      for (const r of allRemits) {
        if (r.userId !== ctx.userId) {
          nextRemitRows.push(serializeRemittanceRow(r.userId, r.remittance, r.updatedAt));
        } else if (survivingSellIds.has(r.remittance.sellTradeId)) {
          preservedRemittances += 1;
          nextRemitRows.push(serializeRemittanceRow(r.userId, r.remittance, r.updatedAt));
        } else {
          removedRemittances += 1;
        }
      }
      this.store.replaceAllRows(SHEET_NAMES.REMITTANCES, nextRemitRows);

      // 3. Preserve caller's sale_metadata for surviving SELL trades; drop orphaned ones
      const allMeta = this.readAllSaleMetadata();
      const nextMetaRows: unknown[][] = [];
      for (const m of allMeta) {
        if (m.userId !== ctx.userId || survivingSellIds.has(m.metadata.sellTradeId)) {
          nextMetaRows.push(serializeSaleMetadataRow(m.userId, m.metadata, m.updatedAt));
        }
      }
      this.store.replaceAllRows(SHEET_NAMES.SALE_METADATA, nextMetaRows);

      return {
        count: incomingTrades.length,
        trades: incomingTrades,
        preservedRemittances,
        removedRemittances,
      };
    });
  }

  clearAllTrades(ctx: AuthContext): ClearAllResponse {
    return this.lock.withLock(() => {
      const keptTrades = this.readAllTrades()
        .filter((r) => r.userId !== ctx.userId)
        .map((r) => serializeTradeRow(r.userId, r.trade, r.updatedAt));
      this.store.replaceAllRows(SHEET_NAMES.TRADES, keptTrades);

      const keptRemits = this.readAllRemittances()
        .filter((r) => r.userId !== ctx.userId)
        .map((r) => serializeRemittanceRow(r.userId, r.remittance, r.updatedAt));
      this.store.replaceAllRows(SHEET_NAMES.REMITTANCES, keptRemits);

      const keptMeta = this.readAllSaleMetadata()
        .filter((r) => r.userId !== ctx.userId)
        .map((m) => serializeSaleMetadataRow(m.userId, m.metadata, m.updatedAt));
      this.store.replaceAllRows(SHEET_NAMES.SALE_METADATA, keptMeta);

      return { cleared: true };
    });
  }

  // ─── Capital-Gain Remittances & Sale Metadata ──────────────────────────────
}
