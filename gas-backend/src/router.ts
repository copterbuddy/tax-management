// ─── Single-Entry RPC Router & Error Envelope Mapper ─────────────────────────
// Dispatches public and protected RPC actions, authenticates every protected
// route via requireAuth, and converts thrown errors into structured envelopes
// without ever leaking unhandled exceptions across the GAS boundary.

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

  return function handleApiRequest(requestInput: unknown): ApiResponse {
    try {
      const req = parseRequest(requestInput);

      // ─── Public Actions ────────────────────────────────────────────────────
      switch (req.action) {
        case 'auth.signup':
          return { ok: true, data: auth.signup(req.payload) };
        case 'auth.login':
          return { ok: true, data: auth.login(req.payload) };
        case 'auth.resetPassword':
          return { ok: true, data: auth.resetPassword(req.payload) };
        default:
          break;
      }

      // ─── Protected Actions (Server-Derived ctx.userId) ─────────────────────
      const dispatchProtected = (): unknown => {
        // Validate action name BEFORE or AFTER auth?
        // Spec: "WHEN a client sends a request whose action is not registered in the router
        // THEN the backend returns { ok: false, error: { code: 'VALIDATION_ERROR' } }"
        // Checking registration first ensures unknown actions always return VALIDATION_ERROR,
        // while every valid protected action strictly enforces requireAuth first.
        switch (req.action) {
          case 'auth.me': {
            const ctx = requireAuth(auth, req.token);
            return auth.me(ctx);
          }
          case 'auth.logout': {
            const ctx = requireAuth(auth, req.token);
            return auth.logout(ctx);
          }
          case 'auth.changePassword': {
            const ctx = requireAuth(auth, req.token);
            return auth.changePassword(ctx, req.payload);
          }
          case 'bootstrap.loadAll': {
            const ctx = requireAuth(auth, req.token);
            return ledger.bootstrapLoadAll(ctx);
          }
          case 'trades.create': {
            const ctx = requireAuth(auth, req.token);
            return ledger.createTrade(ctx, req.payload);
          }
          case 'trades.update': {
            const ctx = requireAuth(auth, req.token);
            return ledger.updateTrade(ctx, req.payload);
          }
          case 'trades.delete': {
            const ctx = requireAuth(auth, req.token);
            return ledger.deleteTrade(ctx, req.payload);
          }
          case 'trades.importBulk': {
            const ctx = requireAuth(auth, req.token);
            return ledger.importBulkTrades(ctx, req.payload);
          }
          case 'trades.clearAll': {
            const ctx = requireAuth(auth, req.token);
            return ledger.clearAllTrades(ctx);
          }
          case 'remittances.create': {
            const ctx = requireAuth(auth, req.token);
            return ledger.createRemittance(ctx, req.payload);
          }
          case 'remittances.update': {
            const ctx = requireAuth(auth, req.token);
            return ledger.updateRemittance(ctx, req.payload);
          }
          case 'remittances.delete': {
            const ctx = requireAuth(auth, req.token);
            return ledger.deleteRemittance(ctx, req.payload);
          }
          case 'remittances.setDocRef': {
            const ctx = requireAuth(auth, req.token);
            return ledger.setRemittanceDocRef(ctx, req.payload);
          }
          case 'saleMeta.upsert': {
            const ctx = requireAuth(auth, req.token);
            return ledger.upsertSaleMeta(ctx, req.payload);
          }
          case 'dividends.create': {
            const ctx = requireAuth(auth, req.token);
            return ledger.createDividend(ctx, req.payload);
          }
          case 'dividends.update': {
            const ctx = requireAuth(auth, req.token);
            return ledger.updateDividend(ctx, req.payload);
          }
          case 'dividends.delete': {
            const ctx = requireAuth(auth, req.token);
            return ledger.deleteDividend(ctx, req.payload);
          }
          case 'dividends.importBulk': {
            const ctx = requireAuth(auth, req.token);
            return ledger.importBulkDividends(ctx, req.payload);
          }
          case 'dividends.clearAll': {
            const ctx = requireAuth(auth, req.token);
            return ledger.clearAllDividends(ctx);
          }
          case 'dividendRemits.create': {
            const ctx = requireAuth(auth, req.token);
            return ledger.createDividendRemit(ctx, req.payload);
          }
          case 'dividendRemits.delete': {
            const ctx = requireAuth(auth, req.token);
            return ledger.deleteDividendRemit(ctx, req.payload);
          }
          case 'dividendRemits.setDocRef': {
            const ctx = requireAuth(auth, req.token);
            return ledger.setDividendRemitDocRef(ctx, req.payload);
          }
          case 'yearLocks.lock': {
            const ctx = requireAuth(auth, req.token);
            return ledger.lockYear(ctx, req.payload);
          }
          case 'yearLocks.unlock': {
            const ctx = requireAuth(auth, req.token);
            return ledger.unlockYear(ctx, req.payload);
          }
          default:
            throw new ApiError('VALIDATION_ERROR', `Unknown action: ${req.action}`, {
              action: req.action,
            });
        }
      };

      return { ok: true, data: dispatchProtected() };
    } catch (err) {
      if (err instanceof ApiError) {
        return {
          ok: false,
          error: {
            code: err.code,
            message: err.message,
            ...(err.details ? { details: err.details } : {}),
          },
        };
      }

      const message =
        err instanceof Error && err.message
          ? err.message
          : 'An unexpected internal error occurred';
      return {
        ok: false,
        error: {
          code: 'INTERNAL_ERROR',
          message,
        },
      };
    }
  };
}
