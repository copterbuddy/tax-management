import type { AuthActionMap, BootstrapActionMap } from '@tax/contracts';
import type { AuthService } from '../authService';
import { requireAuth } from '../authzGuard';
import type { LedgerService } from '../ledgerService';
import type { ApiRequest } from '../types';

type AuthAndBootstrapMap = AuthActionMap & BootstrapActionMap;

export function createAuthRoutes(
  auth: AuthService,
  ledger: LedgerService,
): {
  [K in keyof AuthAndBootstrapMap]: (req: ApiRequest) => AuthAndBootstrapMap[K]['res'];
} {
  return {
    'auth.signup': (req) => auth.signup(req.payload),
    'auth.login': (req) => auth.login(req.payload),
    'auth.resetPassword': (req) => auth.resetPassword(req.payload),
    'auth.me': (req) => {
      const ctx = requireAuth(auth, req.token);
      return auth.me(ctx);
    },
    'auth.logout': (req) => {
      const ctx = requireAuth(auth, req.token);
      return auth.logout(ctx);
    },
    'auth.changePassword': (req) => {
      const ctx = requireAuth(auth, req.token);
      return auth.changePassword(ctx, req.payload);
    },
    'bootstrap.loadAll': (req) => {
      const ctx = requireAuth(auth, req.token);
      return ledger.bootstrapLoadAll(ctx);
    },
  };
}
