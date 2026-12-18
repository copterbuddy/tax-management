import type { DividendsActionMap } from '@tax/contracts';
import type { AuthService } from '../authService';
import { requireAuth } from '../authzGuard';
import type { LedgerService } from '../ledgerService';
import type { ApiRequest } from '../types';

export function createDividendRoutes(
  auth: AuthService,
  ledger: LedgerService,
): {
  [K in keyof DividendsActionMap]: (req: ApiRequest) => DividendsActionMap[K]['res'];
} {
  return {
    'dividends.create': (req) => {
      const ctx = requireAuth(auth, req.token);
      return ledger.createDividend(ctx, req.payload);
    },
    'dividends.update': (req) => {
      const ctx = requireAuth(auth, req.token);
      return ledger.updateDividend(ctx, req.payload);
    },
    'dividends.delete': (req) => {
      const ctx = requireAuth(auth, req.token);
      return ledger.deleteDividend(ctx, req.payload);
    },
    'dividends.importBulk': (req) => {
      const ctx = requireAuth(auth, req.token);
      return ledger.importBulkDividends(ctx, req.payload);
    },
    'dividends.clearAll': (req) => {
      const ctx = requireAuth(auth, req.token);
      return ledger.clearAllDividends(ctx);
    },
    'dividendRemits.create': (req) => {
      const ctx = requireAuth(auth, req.token);
      return ledger.createDividendRemit(ctx, req.payload);
    },
    'dividendRemits.delete': (req) => {
      const ctx = requireAuth(auth, req.token);
      return ledger.deleteDividendRemit(ctx, req.payload);
    },
    'dividendRemits.setDocRef': (req) => {
      const ctx = requireAuth(auth, req.token);
      return ledger.setDividendRemitDocRef(ctx, req.payload);
    },
  };
}
