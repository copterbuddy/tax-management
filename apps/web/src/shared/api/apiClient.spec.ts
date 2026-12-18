import {
  clearStoredToken,
  getStoredToken,
  SESSION_TOKEN_KEY,
  setStoredToken,
} from './tokenStorage';
import {
  GasApiClient,
  getApiClient,
  isGasRuntime,
  LocalApiClient,
  resetApiClient,
  setApiClient,
} from './apiClient';
import { isApiError, isApiOk, RPC_ACTIONS, type ApiClient, type ApiRequest } from './apiTypes';
import {
  STORAGE_KEYS,
  STORAGE_KEYS_DIVIDEND,
  STORAGE_KEYS_YEAR_LOCKS,
} from '@/shared/config/constants';

// Helper to install/remove mocked window.google.script.run.api
function setGasGlobal(
  impl?: (
    req: ApiRequest,
    onSuccess: (res: unknown) => void,
    onFailure: (err: unknown) => void,
  ) => void,
) {
  if (!impl) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (window as any).google;
    return;
  }

  let successHandler: (res: unknown) => void = () => {};
  let failureHandler: (err: unknown) => void = () => {};

  const runner = {
    withSuccessHandler(fn: (res: unknown) => void) {
      successHandler = fn;
      return runner;
    },
    withFailureHandler(fn: (err: unknown) => void) {
      failureHandler = fn;
      return runner;
    },
    api(req: ApiRequest) {
      impl(req, successHandler, failureHandler);
    },
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (window as any).google = {
    script: {
      run: runner,
    },
  };
}

describe('tokenStorage', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    clearStoredToken();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('persists and clears token using localStorage by default', () => {
    expect(getStoredToken()).toBeNull();
    setStoredToken('tok_local_123');
    expect(localStorage.getItem(SESSION_TOKEN_KEY)).toBe('tok_local_123');
    expect(getStoredToken()).toBe('tok_local_123');

    clearStoredToken();
    expect(localStorage.getItem(SESSION_TOKEN_KEY)).toBeNull();
    expect(getStoredToken()).toBeNull();
  });

  it('falls back to sessionStorage when localStorage throws', () => {
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (this === localStorage) {
        throw new Error('SecurityError: localStorage blocked');
      }
      // Write into sessionStorage via raw mock
      Object.defineProperty(this, key, { value, configurable: true, writable: true });
    });
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(function (
      this: Storage,
      key: string,
    ) {
      if (this === localStorage) {
        throw new Error('SecurityError: localStorage blocked');
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return ((this as any)[key] as string | undefined) ?? null;
    });

    expect(() => setStoredToken('tok_session_456')).not.toThrow();
    expect(getStoredToken()).toBe('tok_session_456');
  });

  it('falls back to in-memory storage when both localStorage and sessionStorage throw', () => {
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('SecurityError: storage blocked');
    });
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError: storage blocked');
    });
    jest.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('SecurityError: storage blocked');
    });

    expect(() => setStoredToken('tok_memory_789')).not.toThrow();
    expect(getStoredToken()).toBe('tok_memory_789');

    expect(() => clearStoredToken()).not.toThrow();
    expect(getStoredToken()).toBeNull();
  });
});

describe('isGasRuntime & apiClient selection', () => {
  afterEach(() => {
    setGasGlobal(undefined);
    resetApiClient();
    clearStoredToken();
    localStorage.clear();
  });

  it('detects non-GAS runtime when window.google.script.run.api is absent', () => {
    expect(isGasRuntime()).toBe(false);
    expect(getApiClient()).toBeInstanceOf(LocalApiClient);
  });

  it('detects GAS runtime when window.google.script.run.api exists', () => {
    setGasGlobal((_req, onSuccess) => onSuccess({ ok: true, data: {} }));
    expect(isGasRuntime()).toBe(true);
    expect(getApiClient()).toBeInstanceOf(GasApiClient);
  });

  it('supports injecting and resetting a custom ApiClient for tests', async () => {
    const custom = {
      call: jest.fn().mockResolvedValue({ ok: true, data: { custom: true } }),
    } as unknown as ApiClient;

    setApiClient(custom);
    expect(getApiClient()).toBe(custom);

    const res = await getApiClient().call('test.action', {});
    expect(res).toEqual({ ok: true, data: { custom: true } });

    resetApiClient();
    expect(getApiClient()).toBeInstanceOf(LocalApiClient);
  });
});

describe('GasApiClient', () => {
  afterEach(() => {
    setGasGlobal(undefined);
    clearStoredToken();
    localStorage.clear();
  });

  it('passes action, stored token, and payload to google.script.run.api', async () => {
    setStoredToken('secret-session-token');
    let captured: ApiRequest | null = null;

    setGasGlobal((req, onSuccess) => {
      captured = req;
      onSuccess({
        ok: true,
        data: {
          user: {
            userId: 'u1',
            email: 'a@b.com',
            displayName: 'Alice',
            role: 'USER',
          },
        },
      });
    });

    const client = new GasApiClient();
    const res = await client.authMe();

    expect(captured).toEqual({
      action: RPC_ACTIONS.AUTH_ME,
      token: 'secret-session-token',
      payload: {},
    });
    expect(res.ok).toBe(true);
    if (isApiOk(res)) {
      expect(res.data.user.email).toBe('a@b.com');
    }
  });

  it('sends token: null for public auth actions (login, signup, resetPassword)', async () => {
    setStoredToken('stale-token');
    const capturedRequests: ApiRequest[] = [];

    setGasGlobal((req, onSuccess) => {
      capturedRequests.push(req);
      onSuccess({ ok: true, data: { reset: true } });
    });

    const client = new GasApiClient();
    await client.authLogin({ email: 'a@b.com', password: 'password123' });
    await client.authSignup({
      email: 'a@b.com',
      password: 'password123',
      displayName: 'Alice',
    });
    await client.authResetPassword({
      email: 'a@b.com',
      newPassword: 'newpassword123',
      verificationCode: '123456',
    });

    expect(capturedRequests.map((r) => ({ action: r.action, token: r.token }))).toEqual([
      { action: 'auth.login', token: null },
      { action: 'auth.signup', token: null },
      { action: 'auth.resetPassword', token: null },
    ]);
  });

  it('parses JSON-stringified responses from GAS backend', async () => {
    setGasGlobal((_req, onSuccess) => {
      onSuccess(JSON.stringify({ ok: true, data: { loggedOut: true } }));
    });

    const client = new GasApiClient();
    const res = await client.authLogout();
    expect(res).toEqual({ ok: true, data: { loggedOut: true } });
  });

  it('converts failureHandler errors into structured INTERNAL_ERROR responses tagged as transport', async () => {
    setGasGlobal((_req, _onSuccess, onFailure) => {
      onFailure(new Error('Network timeout'));
    });

    const client = new GasApiClient();
    const res = await client.bootstrapLoadAll();
    expect(res).toEqual({
      ok: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Network timeout',
        details: { transport: true },
      },
    });
  });

  it('does not tag server-returned JSON errors as transport failures', async () => {
    setGasGlobal((_req, onSuccess) => {
      onSuccess({
        ok: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid field' },
      });
    });

    const client = new GasApiClient();
    const res = await client.tradesCreate({} as never);
    expect(res).toEqual({
      ok: false,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid field' },
    });
    if (isApiError(res)) {
      expect(res.error.details?.transport).toBeUndefined();
    }
  });

  it('returns INTERNAL_ERROR when GAS runtime is unavailable', async () => {
    const client = new GasApiClient();
    const res = await client.authMe();
    expect(res.ok).toBe(false);
    if (isApiError(res)) {
      expect(res.error.code).toBe('INTERNAL_ERROR');
    }
  });
});

describe('LocalApiClient', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('bootstraps trades, remittances, saleMetadata, dividends, and yearLocks from localStorage', async () => {
    localStorage.setItem(
      STORAGE_KEYS.TRADES,
      JSON.stringify([{ id: 't1', symbol: 'AAPL', date: '2026-01-01', type: 'BUY' }]),
    );
    localStorage.setItem(
      STORAGE_KEYS.GAINS,
      JSON.stringify([
        {
          sellTradeId: 's1',
          reinvestedUSD: 100,
          note: 'Reinvested in MSFT',
          remittances: [
            { id: 'r1', sellTradeId: 's1', amountUSD: 200, remitDate: '2026-03-01', fxRateTHB: 33 },
          ],
        },
      ]),
    );
    localStorage.setItem(
      STORAGE_KEYS_DIVIDEND.DIVIDENDS,
      JSON.stringify([
        {
          id: 'd1',
          remittances: [
            {
              id: 'dr1',
              dividendId: 'd1',
              amountUSD: 50,
              remitDate: '2026-04-01',
              remitFxRate: 34,
            },
          ],
        },
      ]),
    );
    localStorage.setItem(
      STORAGE_KEYS_YEAR_LOCKS.LOCKS,
      JSON.stringify({ 2026: { lockedAt: '2026-12-31T00:00:00Z', figures: { year: 2026 } } }),
    );

    const client = new LocalApiClient();
    const res = await client.bootstrapLoadAll();

    expect(res.ok).toBe(true);
    if (isApiOk(res)) {
      expect(res.data.trades).toHaveLength(1);
      expect(res.data.remittances).toHaveLength(1);
      expect(res.data.saleMetadata).toEqual([
        { sellTradeId: 's1', reinvestedUSD: 100, note: 'Reinvested in MSFT' },
      ]);
      expect(res.data.dividends).toHaveLength(1);
      expect(res.data.dividendRemits).toHaveLength(1);
      expect(res.data.yearLocks[2026]).toBeDefined();
    }
  });

  it('returns ok responses for auth and ledger actions locally', async () => {
    const client = new LocalApiClient();
    const login = await client.authLogin({ email: 'DEV@Example.com', password: 'password123' });
    expect(login.ok).toBe(true);
    if (isApiOk(login)) {
      expect(login.data.user.email).toBe('dev@example.com');
    }

    const logout = await client.authLogout();
    expect(logout).toEqual({ ok: true, data: { loggedOut: true } });

    const reset = await client.authResetPassword({
      email: 'dev@example.com',
      newPassword: 'newpassword123',
    });
    expect(reset).toEqual({ ok: true, data: { reset: true } });
  });
});

describe('tokenStorage & GasApiClient hardening (Task 11.1)', () => {
  afterEach(() => {
    clearStoredToken();
    setGasGlobal();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('prevents stale localStorage token from shadowing sessionStorage token after quota failure', () => {
    setStoredToken('old-local-token');
    expect(getStoredToken()).toBe('old-local-token');

    const origSetItem = Storage.prototype.setItem;
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      k: string,
      v: string,
    ) {
      if (this === window.localStorage) {
        throw new DOMException('QuotaExceededError');
      }
      return origSetItem.call(this, k, v);
    });

    setStoredToken('fresh-session-token');
    expect(getStoredToken()).toBe('fresh-session-token');
  });

  it('GasApiClient times out stalled calls and rejects malformed envelopes like { ok: true } without data', async () => {
    jest.useFakeTimers();
    setGasGlobal(() => {
      // Never resolves
    });
    const client = new GasApiClient();
    const pending = client.call('auth.me', {});
    jest.advanceTimersByTime(30_000);
    const res = await pending;
    expect(isApiError(res)).toBe(true);
    if (isApiError(res)) {
      expect(res.error.details?.transport).toBe(true);
    }

    // Malformed envelope missing `data`
    setGasGlobal((_req, onSuccess) => {
      onSuccess({ ok: true });
    });
    const malformed = await client.call('auth.me', {});
    expect(isApiError(malformed)).toBe(true);
  });
});
