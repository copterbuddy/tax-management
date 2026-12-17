import * as nodeCrypto from 'crypto';
import { AuthService, SESSION_TTL_MS } from './authService';
import { assertOwnership, requireAuth } from './authzGuard';
import { NodeCryptoProvider } from './test-helpers/nodeCryptoProvider';
import { LedgerService } from './ledgerService';
import { createApiRouter } from './router';
import { SHEET_NAMES, deserializeTradeRow } from './schema';
import {
  InMemoryCacheProvider,
  InMemoryConfigProvider,
  InMemoryLockProvider,
  InMemorySheetStore,
} from './test-helpers/inMemorySheetStore';
import { ApiError, type AuthSessionResponse } from './types';

function createAppFixture() {
  let nowMs = Date.parse('2025-07-01T00:00:00.000Z');
  const store = new InMemorySheetStore();
  const lock = new InMemoryLockProvider();
  const cache = new InMemoryCacheProvider(() => nowMs);
  const crypto = new NodeCryptoProvider(nodeCrypto);
  const config = new InMemoryConfigProvider({ PASSWORD_RESET_MODE: 'DIRECT' });

  const auth = new AuthService({
    store,
    lock,
    cache,
    crypto,
    config,
    now: () => nowMs,
    pbkdf2Iterations: 500,
  });
  const ledger = new LedgerService({ store, lock, now: () => nowMs });
  const api = createApiRouter({ auth, ledger });

  return {
    store,
    lock,
    cache,
    auth,
    ledger,
    api,
    advanceMs: (delta: number) => {
      nowMs += delta;
    },
  };
}

describe('authzGuard & RPC router', () => {
  it('accepts both JSON string and plain object requests', () => {
    const { api } = createAppFixture();
    const res = api(
      JSON.stringify({
        action: 'auth.signup',
        payload: {
          email: 'user1@example.com',
          password: 'Password123',
          displayName: 'User One',
        },
      }),
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      const data = res.data as AuthSessionResponse;
      const meRes = api({ action: 'auth.me', token: data.token, payload: {} });
      expect(meRes).toEqual({ ok: true, data: { user: data.user } });
    }
  });

  it('returns structured VALIDATION_ERROR for unknown actions and malformed JSON without throwing', () => {
    const { api } = createAppFixture();

    expect(api('not valid json')).toEqual({
      ok: false,
      error: { code: 'VALIDATION_ERROR', message: expect.any(String) },
    });

    expect(api({ action: 'nonexistent.action', token: null, payload: {} })).toEqual({
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: expect.stringContaining('nonexistent.action'),
        details: { action: 'nonexistent.action' },
      },
    });
  });

  it('rejects missing, invalid, revoked, and expired tokens with UNAUTHORIZED', () => {
    const { api, auth, advanceMs } = createAppFixture();

    expect(api({ action: 'bootstrap.loadAll', payload: {} })).toEqual({
      ok: false,
      error: { code: 'UNAUTHORIZED', message: expect.any(String) },
    });

    expect(api({ action: 'bootstrap.loadAll', token: 'bogus-token', payload: {} })).toEqual({
      ok: false,
      error: { code: 'UNAUTHORIZED', message: expect.any(String) },
    });

    const signupRes = api({
      action: 'auth.signup',
      payload: { email: 'alice@example.com', password: 'Password123', displayName: 'Alice' },
    });
    expect(signupRes.ok).toBe(true);
    const token1 = (signupRes as { ok: true; data: AuthSessionResponse }).data.token;

    // Logout revokes token1
    expect(api({ action: 'auth.logout', token: token1, payload: {} })).toEqual({
      ok: true,
      data: { loggedOut: true },
    });
    expect(api({ action: 'bootstrap.loadAll', token: token1, payload: {} })).toEqual({
      ok: false,
      error: { code: 'UNAUTHORIZED', message: expect.any(String) },
    });

    // Expired session rejected
    const loginRes = api({
      action: 'auth.login',
      payload: { email: 'alice@example.com', password: 'Password123' },
    });
    const token2 = (loginRes as { ok: true; data: AuthSessionResponse }).data.token;
    expect(requireAuth(auth, token2).user.email).toBe('alice@example.com');

    advanceMs(SESSION_TTL_MS + 5_000);
    expect(api({ action: 'auth.me', token: token2, payload: {} })).toEqual({
      ok: false,
      error: { code: 'UNAUTHORIZED', message: expect.any(String) },
    });
  });

  it('derives userId strictly from session and ignores spoofed client userId in payload', () => {
    const { api, store } = createAppFixture();
    const sA = (
      api({
        action: 'auth.signup',
        payload: { email: 'a@example.com', password: 'Password123', displayName: 'User A' },
      }) as { ok: true; data: AuthSessionResponse }
    ).data;
    const sB = (
      api({
        action: 'auth.signup',
        payload: { email: 'b@example.com', password: 'Password123', displayName: 'User B' },
      }) as { ok: true; data: AuthSessionResponse }
    ).data;

    // User B tries to spoof User A's userId in payload
    const createRes = api({
      action: 'trades.create',
      token: sB.token,
      payload: {
        id: 'spoof-trade-1',
        userId: sA.user.userId,
        user_id: sA.user.userId,
        date: '2025-05-10',
        symbol: 'NVDA',
        type: 'BUY',
        provider: 'Dime',
        quantity: 5,
        priceUSD: 120,
        commissionUSD: 1,
        exchangeFeeUSD: 0,
        tafFeeUSD: 0,
        commissionRebateUSD: 0,
        vatUSD: 0.07,
      },
    });
    expect(createRes.ok).toBe(true);

    // Persisted row MUST belong to User B, never User A
    const rows = store.readAllRows(SHEET_NAMES.TRADES).map((r) => deserializeTradeRow(r));
    expect(rows).toHaveLength(1);
    expect(rows[0].userId).toBe(sB.user.userId);
    expect(rows[0].userId).not.toBe(sA.user.userId);
  });

  it('assertOwnership throws FORBIDDEN when owner does not match ctx.userId', () => {
    expect(() =>
      assertOwnership('user-a', {
        userId: 'user-b',
        user: { userId: 'user-b', email: 'b@x.com', displayName: 'B', role: 'USER' },
        tokenHash: 'h',
      }),
    ).toThrow(ApiError);

    try {
      assertOwnership('user-a', {
        userId: 'user-b',
        user: { userId: 'user-b', email: 'b@x.com', displayName: 'B', role: 'USER' },
        tokenHash: 'h',
      });
    } catch (err) {
      expect((err as ApiError).code).toBe('FORBIDDEN');
    }
  });

  it('maps lock contention cleanly to LOCK_TIMEOUT without mutating sheets', () => {
    const { api, lock, store } = createAppFixture();
    const session = (
      api({
        action: 'auth.signup',
        payload: { email: 'lock@example.com', password: 'Password123', displayName: 'Lock' },
      }) as { ok: true; data: AuthSessionResponse }
    ).data;

    lock.simulateTimeout = true;
    const res = api({
      action: 'trades.create',
      token: session.token,
      payload: {
        id: 't-lock',
        date: '2025-05-10',
        symbol: 'AAPL',
        type: 'BUY',
        provider: 'Dime',
        quantity: 1,
        priceUSD: 200,
        commissionUSD: 0,
        exchangeFeeUSD: 0,
        tafFeeUSD: 0,
        commissionRebateUSD: 0,
        vatUSD: 0,
      },
    });

    expect(res).toEqual({
      ok: false,
      error: { code: 'LOCK_TIMEOUT', message: expect.any(String) },
    });
    expect(store.readAllRows(SHEET_NAMES.TRADES)).toHaveLength(0);
  });

  it('enforces auth across all 24 protected routes and redacts unexpected internal errors (Task 9.3)', () => {
    const { api, ledger } = createAppFixture();
    const protectedActions = [
      'auth.me',
      'auth.logout',
      'auth.changePassword',
      'bootstrap.loadAll',
      'trades.create',
      'trades.update',
      'trades.delete',
      'trades.importBulk',
      'trades.clearAll',
      'remittances.create',
      'remittances.update',
      'remittances.delete',
      'remittances.setDocRef',
      'saleMeta.upsert',
      'dividends.create',
      'dividends.update',
      'dividends.delete',
      'dividends.importBulk',
      'dividends.clearAll',
      'dividendRemits.create',
      'dividendRemits.delete',
      'dividendRemits.setDocRef',
      'yearLocks.lock',
      'yearLocks.unlock',
    ];
    expect(protectedActions).toHaveLength(24);

    for (const action of protectedActions) {
      expect(api({ action, payload: {} })).toEqual({
        ok: false,
        error: expect.objectContaining({ code: 'UNAUTHORIZED' }),
      });
    }

    // Internal error redaction: never leak raw error message (e.g. sheet IDs or stack text)
    const sRes = api({
      action: 'auth.signup',
      payload: { email: 'err@example.com', password: 'Password123', displayName: 'Err' },
    }) as { ok: true; data: AuthSessionResponse };
    jest.spyOn(ledger, 'bootstrapLoadAll').mockImplementationOnce(() => {
      throw new Error('SECRET_SHEET_ID_12345 permission denied at sheetRepo.ts:99');
    });

    const errRes = api({ action: 'bootstrap.loadAll', token: sRes.data.token, payload: {} });
    expect(errRes).toEqual({
      ok: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected internal error occurred',
      },
    });
  });
});
