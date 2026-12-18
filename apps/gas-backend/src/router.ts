// ─── Single-Entry RPC Router & Error Envelope Mapper ─────────────────────────
// Dispatches public and protected RPC actions, authenticates every protected
// route via requireAuth, and converts thrown errors into structured envelopes
// without ever leaking unhandled exceptions across the GAS boundary.

import { ContractValidationError, type ActionMap, type RpcAction } from '@tax/contracts';
import type { AuthService } from './authService';
import type { LedgerService } from './ledgerService';
import { createAuthRoutes } from './routes/authRoutes';
import { createDividendRoutes } from './routes/dividendRoutes';
import { createFilingRoutes } from './routes/filingRoutes';
import { createRemittanceRoutes } from './routes/remittanceRoutes';
import { createTradesRoutes } from './routes/tradesRoutes';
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

  // Compile-time exhaustive dispatch table composed from domain route modules
  const handlers: { [K in RpcAction]: (req: ApiRequest) => ActionMap[K]['res'] } = {
    ...createAuthRoutes(auth, ledger),
    ...createTradesRoutes(auth, ledger),
    ...createRemittanceRoutes(auth, ledger),
    ...createDividendRoutes(auth, ledger),
    ...createFilingRoutes(auth, ledger),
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
