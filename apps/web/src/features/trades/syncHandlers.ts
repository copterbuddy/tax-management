import { computeAllRealizedGains } from '@tax/domain';
import type { TradeTransaction } from '../../../../../src/types/trade';
import { addTrade, deleteTrade, updateTrade } from '../../../../../src/store/tradeSlice';
import { approxEqual, type SyncOpHandler } from '../../shared/store/syncTypes';

const tradeCreateHandler: SyncOpHandler<'trade.create'> = {
  kind: 'trade.create',
  owningSlices: ['trade'],
  rollbackKind: 'removed',
  isCreate: true,
  applyToSnapshot: (next, trade: TradeTransaction) => {
    if (!next.trades.some((t) => t.id === trade.id)) {
      next.trades.push({ ...trade });
    }
    try {
      computeAllRealizedGains(next.trades);
    } catch (err) {
      return { ok: false, reason: err instanceof Error ? err.message : 'FIFO lots conflict' };
    }
    return { ok: true, next };
  },
  applyLocal: (dispatch, trade) => {
    dispatch(addTrade(trade));
  },
  executeRpc: (client, trade) => client.tradesCreate(trade),
  verifyInBootstrap: (_payload, data, entityId) => data.trades.some((t) => t.id === entityId),
  dependsOn: () => false,
};

const tradeUpdateHandler: SyncOpHandler<'trade.update'> = {
  kind: 'trade.update',
  owningSlices: ['trade'],
  rollbackKind: 'restoredEdit',
  applyToSnapshot: (next, trade: TradeTransaction) => {
    const idx = next.trades.findIndex((t) => t.id === trade.id);
    if (idx === -1) return { ok: false, reason: 'Trade not found' };
    next.trades[idx] = { ...trade };
    try {
      computeAllRealizedGains(next.trades);
    } catch (err) {
      return { ok: false, reason: err instanceof Error ? err.message : 'FIFO lots conflict' };
    }
    return { ok: true, next };
  },
  applyLocal: (dispatch, trade) => {
    dispatch(updateTrade(trade));
  },
  executeRpc: (client, trade) => client.tradesUpdate(trade),
  verifyInBootstrap: (p, data) => {
    const srv = data.trades.find((t) => t.id === p.id);
    if (!srv) return false;
    return (
      srv.date === p.date &&
      srv.symbol.toUpperCase() === p.symbol.trim().toUpperCase() &&
      srv.type === p.type &&
      srv.provider === p.provider &&
      approxEqual(srv.quantity, p.quantity) &&
      approxEqual(srv.priceUSD, p.priceUSD) &&
      approxEqual(srv.grossAmountUSD, p.grossAmountUSD) &&
      approxEqual(srv.commissionUSD, p.commissionUSD) &&
      approxEqual(srv.exchangeFeeUSD, p.exchangeFeeUSD) &&
      approxEqual(srv.tafFeeUSD, p.tafFeeUSD) &&
      approxEqual(srv.commissionRebateUSD, p.commissionRebateUSD) &&
      approxEqual(srv.vatUSD, p.vatUSD) &&
      (srv.notes ?? undefined) === (p.notes ?? undefined)
    );
  },
  dependsOn: () => false,
};

const tradeDeleteHandler: SyncOpHandler<'trade.delete'> = {
  kind: 'trade.delete',
  owningSlices: ['trade'],
  rollbackKind: 'restoredDelete',
  applyToSnapshot: (next, { id }) => {
    const target = next.trades.find((t) => t.id === id);
    if (target?.type === 'SELL' && next.remittances.some((r) => r.sellTradeId === id)) {
      return { ok: false, reason: 'Cannot delete a SELL trade that has recorded remittances' };
    }
    next.trades = next.trades.filter((t) => t.id !== id);
    if (target?.type === 'BUY') {
      try {
        computeAllRealizedGains(next.trades);
      } catch (err) {
        return {
          ok: false,
          reason:
            err instanceof Error ? err.message : 'Cannot delete BUY trade: FIFO lots conflict',
        };
      }
    }
    next.remittances = next.remittances.filter((r) => r.sellTradeId !== id);
    next.saleMetadata = next.saleMetadata.filter((m) => m.sellTradeId !== id);
    return { ok: true, next };
  },
  applyLocal: (dispatch, payload) => {
    dispatch(deleteTrade(payload.id));
  },
  executeRpc: (client, payload) => client.tradesDelete(payload),
  verifyInBootstrap: (_payload, data, entityId) => !data.trades.some((t) => t.id === entityId),
  dependsOn: () => false,
};

export const tradeSyncHandlers = [
  tradeCreateHandler,
  tradeUpdateHandler,
  tradeDeleteHandler,
] as const;
