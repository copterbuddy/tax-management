import type { TradesActionMap } from '@tax/contracts';
import type { AuthService } from '../authService';
import { requireAuth } from '../authzGuard';
import type { LedgerService } from '../ledgerService';
import type { ApiRequest } from '../types';

export function createTradesRoutes(
  auth: AuthService,
  ledger: LedgerService,
): {
  [K in keyof TradesActionMap]: (req: ApiRequest) => TradesActionMap[K]['res'];
} {
  return {
    'trades.create': (req) => {
      const ctx = requireAuth(auth, req.token);
      return ledger.createTrade(ctx, req.payload);
    },
    'trades.update': (req) => {
      const ctx = requireAuth(auth, req.token);
      return ledger.updateTrade(ctx, req.payload);
    },
    'trades.delete': (req) => {
      const ctx = requireAuth(auth, req.token);
      return ledger.deleteTrade(ctx, req.payload);
    },
    'trades.importBulk': (req) => {
      const ctx = requireAuth(auth, req.token);
      return ledger.importBulkTrades(ctx, req.payload);
    },
    'trades.clearAll': (req) => {
      const ctx = requireAuth(auth, req.token);
      return ledger.clearAllTrades(ctx);
    },
    'saleMeta.upsert': (req) => {
      const ctx = requireAuth(auth, req.token);
      return ledger.upsertSaleMeta(ctx, req.payload);
    },
  };
}
