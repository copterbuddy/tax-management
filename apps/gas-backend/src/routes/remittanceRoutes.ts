import type { RemittancesActionMap } from '@tax/contracts';
import type { AuthService } from '../authService';
import { requireAuth } from '../authzGuard';
import type { LedgerService } from '../ledgerService';
import type { ApiRequest } from '../types';

export function createRemittanceRoutes(
  auth: AuthService,
  ledger: LedgerService,
): {
  [K in keyof RemittancesActionMap]: (req: ApiRequest) => RemittancesActionMap[K]['res'];
} {
  return {
    'remittances.create': (req) => {
      const ctx = requireAuth(auth, req.token);
      return ledger.createRemittance(ctx, req.payload);
    },
    'remittances.update': (req) => {
      const ctx = requireAuth(auth, req.token);
      return ledger.updateRemittance(ctx, req.payload);
    },
    'remittances.delete': (req) => {
      const ctx = requireAuth(auth, req.token);
      return ledger.deleteRemittance(ctx, req.payload);
    },
    'remittances.setDocRef': (req) => {
      const ctx = requireAuth(auth, req.token);
      return ledger.setRemittanceDocRef(ctx, req.payload);
    },
  };
}
