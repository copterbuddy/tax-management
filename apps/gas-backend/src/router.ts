// ─── Single-Entry RPC Router & Error Envelope Mapper ─────────────────────────
// Dispatches public and protected RPC actions, authenticates every protected
// route via requireAuth, and converts thrown errors into structured envelopes
// without ever leaking unhandled exceptions across the GAS boundary.

import { ContractValidationError, type ActionMap, type RpcAction } from '@tax/contracts';
import type { AuthService } from './authService';
import { requireAuth } from './authzGuard';
import type { LedgerService } from './ledgerService';
import { ApiError, type ApiRequest, type ApiResponse } from './types';

export interface RouterDeps {
  auth: AuthService;
  ledger: LedgerService;
}

function parseRequest(raw: unknown): ApiRequest {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new ApiError('VALIDATION_ERROR', 'Malformed JSON request');
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new ApiError('VALIDATION_ERROR', 'Request must be an object or JSON string');
  }

  const obj = parsed as Record<string, unknown>;
  if (typeof obj.action !== 'string' || !obj.action.trim()) {
    throw new ApiError('VALIDATION_ERROR', 'Request action is required', {
      field: 'action',
    });
  }

  return {
    action: obj.action.trim(),
    token:
      obj.token === undefined || obj.token === null
        ? null
        : typeof obj.token === 'string'
          ? obj.token
          : null,
    payload: obj.payload,
  };
}

export function createApiRouter(deps: RouterDeps) {
  const { auth, ledger } = deps;

  // Compile-time exhaustive dispatch table over every key of ActionMap
  const handlers: { [K in RpcAction]: (req: ApiRequest) => ActionMap[K]['res'] } = {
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
    'saleMeta.upsert': (req) => {
      const ctx = requireAuth(auth, req.token);
      return ledger.upsertSaleMeta(ctx, req.payload);
    },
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
    'yearLocks.lock': (req) => {
      const ctx = requireAuth(auth, req.token);
      return ledger.lockYear(ctx, req.payload);
    },
    'yearLocks.unlock': (req) => {
      const ctx = requireAuth(auth, req.token);
      return ledger.unlockYear(ctx, req.payload);
    },
  };

  return function handleApiRequest(requestInput: unknown): ApiResponse {
    try {
      const req = parseRequest(requestInput);
      const handler = Object.prototype.hasOwnProperty.call(handlers, req.action)
        ? handlers[req.action as RpcAction]
        : undefined;
      if (!handler) {
        throw new ApiError('VALIDATION_ERROR', `Unknown action: ${req.action}`, {
          action: req.action,
        });
      }
      return { ok: true, data: handler(req) };
    } catch (err) {
      if (err instanceof ApiError || err instanceof ContractValidationError) {
        return {
          ok: false,
          error: {
            code: err.code,
            message: err.message,
            ...(err.details ? { details: err.details } : {}),
          },
        };
      }

      const action =
        requestInput && typeof requestInput === 'object' && 'action' in requestInput
          ? String((requestInput as { action?: unknown }).action ?? '')
          : 'unknown';
      const message = err instanceof Error ? err.message : String(err);
      console.error('[gas-backend/router] Unexpected error', {
        action,
        message,
      });

      return {
        ok: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected internal error occurred',
        },
      };
    }
  };
}
