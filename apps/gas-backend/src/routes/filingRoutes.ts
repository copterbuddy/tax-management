import type { FilingActionMap } from '@tax/contracts';
import type { AuthService } from '../authService';
import { requireAuth } from '../authzGuard';
import type { LedgerService } from '../ledgerService';
import type { ApiRequest } from '../types';

export function createFilingRoutes(
  auth: AuthService,
  ledger: LedgerService,
): {
  [K in keyof FilingActionMap]: (req: ApiRequest) => FilingActionMap[K]['res'];
} {
  return {
    'yearLocks.lock': (req) => {
      const ctx = requireAuth(auth, req.token);
      return ledger.lockYear(ctx, req.payload);
    },
    'yearLocks.unlock': (req) => {
      const ctx = requireAuth(auth, req.token);
      return ledger.unlockYear(ctx, req.payload);
    },
  };
}
