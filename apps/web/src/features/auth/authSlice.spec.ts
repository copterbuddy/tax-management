import { configureStore } from '@reduxjs/toolkit';
import authReducer, {
  changeUserPassword,
  clearAuthError,
  handleUnauthorized,
  initAuthSession,
  loginUser,
  logoutUser,
  resetUserPassword,
  selectAuthError,
  selectAuthStatus,
  selectAuthUser,
  selectIsAuthenticated,
  signupUser,
} from './authSlice';
import { tradeReducer } from '@/features/trades';
import { dividendReducer } from '@/features/dividends';
import { filingReducer } from '@/features/filing';
import { resetApiClient, setApiClient } from '@/shared/api/apiClient';
import { clearStoredToken, getStoredToken, setStoredToken } from '@/shared/api/tokenStorage';
import type { ApiClient, AuthUser, BootstrapData } from '@/shared/api/apiTypes';

const TEST_USER: AuthUser = {
  userId: 'usr_1',
  email: 'alice@example.com',
  displayName: 'Alice',
  role: 'USER',
};

const SAMPLE_BOOTSTRAP: BootstrapData = {
  trades: [
    {
      id: 'b1',
      date: '2026-01-05',
      symbol: 'AAPL',
      type: 'BUY',
      provider: 'Dime',
      quantity: 10,
      priceUSD: 150,
      commissionUSD: 1,
      exchangeFeeUSD: 0,
      tafFeeUSD: 0,
      commissionRebateUSD: 0,
      vatUSD: 0,
    },
    {
      id: 's1',
      date: '2026-02-10',
      symbol: 'AAPL',
      type: 'SELL',
      provider: 'Dime',
      quantity: 5,
      priceUSD: 200,
      commissionUSD: 1,
      exchangeFeeUSD: 0,
      tafFeeUSD: 0,
      commissionRebateUSD: 0,
      vatUSD: 0,
    },
  ],
  remittances: [
    {
      id: 'rem_1',
      sellTradeId: 's1',
      amountUSD: 200,
      remitDate: '2026-03-01',
      fxRateTHB: 33,
    },
  ],
  saleMetadata: [{ sellTradeId: 's1', reinvestedUSD: 100, note: 'Bought MSFT' }],
  dividends: [
    {
      id: 'div_1',
      date: '2026-01-20',
      symbol: 'AAPL',
      country: 'US',
      grossAmountUSD: 100,
      whtRate: 15,
      whtAmountUSD: 15,
      netAmountUSD: 85,
      dividendFxRate: 34,
    },
  ],
  dividendRemits: [
    {
      id: 'drem_1',
      dividendId: 'div_1',
      amountUSD: 50,
      remitDate: '2026-04-01',
      remitFxRate: 35,
    },
  ],
  yearLocks: {
    2026: {
      lockedAt: '2026-12-31T10:00:00.000Z',
      figures: {
        year: 2026,
        dividendGrossTHB: 2000,
        dividendCreditTHB: 300,
        capitalGainTHB: 1500,
        totalAssessableTHB: 3500,
        remittedUSD: 200,
      },
    },
  },
};

function createMockClient(overrides: Partial<ApiClient> = {}): ApiClient {
  return {
    call: jest.fn(),
    authSignup: jest.fn().mockResolvedValue({
      ok: true,
      data: { token: 'tok_signup', expiresAt: '2027-01-01T00:00:00Z', user: TEST_USER },
    }),
    authLogin: jest.fn().mockResolvedValue({
      ok: true,
      data: { token: 'tok_login', expiresAt: '2027-01-01T00:00:00Z', user: TEST_USER },
    }),
    authMe: jest.fn().mockResolvedValue({ ok: true, data: { user: TEST_USER } }),
    authLogout: jest.fn().mockResolvedValue({ ok: true, data: { loggedOut: true } }),
    authChangePassword: jest.fn().mockResolvedValue({ ok: true, data: { changed: true } }),
    authResetPassword: jest.fn().mockResolvedValue({ ok: true, data: { reset: true } }),
    bootstrapLoadAll: jest.fn().mockResolvedValue({ ok: true, data: SAMPLE_BOOTSTRAP }),
    tradesCreate: jest.fn(),
    tradesUpdate: jest.fn(),
    tradesDelete: jest.fn(),
    tradesImportBulk: jest.fn(),
    tradesClearAll: jest.fn(),
    remittancesCreate: jest.fn(),
    remittancesUpdate: jest.fn(),
    remittancesDelete: jest.fn(),
    remittancesSetDocRef: jest.fn(),
    saleMetaUpsert: jest.fn(),
    dividendsCreate: jest.fn(),
    dividendsUpdate: jest.fn(),
    dividendsDelete: jest.fn(),
    dividendsImportBulk: jest.fn(),
    dividendsClearAll: jest.fn(),
    dividendRemitsCreate: jest.fn(),
    dividendRemitsDelete: jest.fn(),
    dividendRemitsSetDocRef: jest.fn(),
    yearLocksLock: jest.fn(),
    yearLocksUnlock: jest.fn(),
    ...overrides,
  };
}

function createFullStore() {
  return configureStore({
    reducer: {
      auth: authReducer,
      trade: tradeReducer,
      dividend: dividendReducer,
      filing: filingReducer,
    },
  });
}

describe('authSlice', () => {
  beforeEach(() => {
    clearStoredToken();
    localStorage.clear();
    resetApiClient();
  });

  afterEach(() => {
    clearStoredToken();
    resetApiClient();
  });

  describe('initAuthSession', () => {
    it('sets status to unauthenticated immediately when no stored token exists', async () => {
      const mockClient = createMockClient();
      setApiClient(mockClient);
      const store = createFullStore();

      await store.dispatch(initAuthSession());

      expect(selectAuthStatus(store.getState())).toBe('unauthenticated');
      expect(selectIsAuthenticated(store.getState())).toBe(false);
      expect(mockClient.authMe).not.toHaveBeenCalled();
    });

    it('verifies stored token via auth.me and hydrates trades, dividends, and year locks', async () => {
      setStoredToken('valid_tok');
      const mockClient = createMockClient();
      setApiClient(mockClient);
      const store = createFullStore();

      await store.dispatch(initAuthSession());

      const state = store.getState();
      expect(selectAuthStatus(state)).toBe('authenticated');
      expect(selectAuthUser(state)).toEqual(TEST_USER);
      expect(mockClient.authMe).toHaveBeenCalledTimes(1);
      expect(mockClient.bootstrapLoadAll).toHaveBeenCalledTimes(1);

      // Verify all 3 ledger slices hydrated properly
      expect(state.trade.trades).toHaveLength(2);
      expect(state.trade.gains).toHaveLength(1);
      expect(state.trade.gains[0].remittances).toHaveLength(1);
      expect(state.trade.gains[0].reinvestedUSD).toBe(100);
      expect(state.trade.gains[0].note).toBe('Bought MSFT');

      expect(state.dividend.records).toHaveLength(1);
      expect(state.dividend.records[0].remittances).toHaveLength(1);
      expect(state.dividend.records[0].remittances[0].remitTHB).toBe(50 * 35);
      expect(state.dividend.records[0].totalRemittedUSD).toBe(50);

      expect(state.filing.locks[2026]?.figures.totalAssessableTHB).toBe(3500);
    });

    it('clears stored token and resets ledger when auth.me fails with UNAUTHORIZED', async () => {
      setStoredToken('expired_tok');
      const mockClient = createMockClient({
        authMe: jest.fn().mockResolvedValue({
          ok: false,
          error: { code: 'UNAUTHORIZED', message: 'Token expired' },
        }),
      });
      setApiClient(mockClient);
      const store = createFullStore();

      await store.dispatch(initAuthSession());

      expect(selectAuthStatus(store.getState())).toBe('unauthenticated');
      expect(getStoredToken()).toBeNull();
      expect(mockClient.bootstrapLoadAll).not.toHaveBeenCalled();
    });
  });

  describe('signupUser & loginUser', () => {
    it('stores token, authenticates user, and hydrates ledger on signup', async () => {
      const mockClient = createMockClient();
      setApiClient(mockClient);
      const store = createFullStore();

      await store.dispatch(
        signupUser({ email: 'alice@example.com', password: 'password123', displayName: 'Alice' }),
      );

      expect(selectIsAuthenticated(store.getState())).toBe(true);
      expect(getStoredToken()).toBe('tok_signup');
      expect(store.getState().trade.trades).toHaveLength(2);
    });

    it('records CONFLICT error on duplicate email signup', async () => {
      const mockClient = createMockClient({
        authSignup: jest.fn().mockResolvedValue({
          ok: false,
          error: { code: 'CONFLICT', message: 'Email already registered' },
        }),
      });
      setApiClient(mockClient);
      const store = createFullStore();

      const action = await store.dispatch(
        signupUser({ email: 'alice@example.com', password: 'password123', displayName: 'Alice' }),
      );

      expect(signupUser.rejected.match(action)).toBe(true);
      expect(selectAuthError(store.getState())).toEqual({
        code: 'CONFLICT',
        message: 'Email already registered',
      });
      expect(getStoredToken()).toBeNull();
    });

    it('stores token and hydrates ledger on login', async () => {
      const mockClient = createMockClient();
      setApiClient(mockClient);
      const store = createFullStore();

      await store.dispatch(loginUser({ email: 'alice@example.com', password: 'password123' }));

      expect(selectIsAuthenticated(store.getState())).toBe(true);
      expect(getStoredToken()).toBe('tok_login');
      expect(store.getState().filing.locks[2026]).toBeDefined();
    });

    it('records UNAUTHORIZED error on bad login credentials and clears error via clearAuthError', async () => {
      const mockClient = createMockClient({
        authLogin: jest.fn().mockResolvedValue({
          ok: false,
          error: { code: 'UNAUTHORIZED', message: 'Invalid credentials' },
        }),
      });
      setApiClient(mockClient);
      const store = createFullStore();

      await store.dispatch(loginUser({ email: 'alice@example.com', password: 'wrong' }));

      expect(selectAuthStatus(store.getState())).toBe('unauthenticated');
      expect(selectAuthError(store.getState())?.code).toBe('UNAUTHORIZED');

      store.dispatch(clearAuthError());
      expect(selectAuthError(store.getState())).toBeNull();
    });
  });

  describe('logoutUser & handleUnauthorized', () => {
    it('revokes session, clears stored token, and resets all ledger slices on logout', async () => {
      const mockClient = createMockClient();
      setApiClient(mockClient);
      const store = createFullStore();

      await store.dispatch(loginUser({ email: 'alice@example.com', password: 'password123' }));
      expect(store.getState().trade.trades).toHaveLength(2);

      await store.dispatch(logoutUser());

      expect(mockClient.authLogout).toHaveBeenCalledTimes(1);
      expect(getStoredToken()).toBeNull();
      expect(selectAuthStatus(store.getState())).toBe('unauthenticated');
      expect(store.getState().trade.trades).toEqual([]);
      expect(store.getState().dividend.records).toEqual([]);
      expect(store.getState().filing.locks).toEqual({});
    });

    it('clears token, sets unauthenticated, and resets all ledgers on handleUnauthorized', async () => {
      const mockClient = createMockClient();
      setApiClient(mockClient);
      const store = createFullStore();

      await store.dispatch(loginUser({ email: 'alice@example.com', password: 'password123' }));
      expect(store.getState().trade.trades).toHaveLength(2);
      expect(getStoredToken()).toBe('tok_login');

      await store.dispatch(handleUnauthorized());

      expect(getStoredToken()).toBeNull();
      expect(selectAuthStatus(store.getState())).toBe('unauthenticated');
      expect(selectAuthUser(store.getState())).toBeNull();
      expect(store.getState().trade.trades).toEqual([]);
      expect(store.getState().dividend.records).toEqual([]);
      expect(store.getState().filing.locks).toEqual({});
    });
  });

  describe('changeUserPassword & resetUserPassword', () => {
    it('keeps user authenticated when changeUserPassword fails with wrong current password', async () => {
      const mockClient = createMockClient({
        authChangePassword: jest.fn().mockResolvedValue({
          ok: false,
          error: { code: 'UNAUTHORIZED', message: 'Current password is incorrect' },
        }),
      });
      setApiClient(mockClient);
      const store = createFullStore();

      await store.dispatch(loginUser({ email: 'alice@example.com', password: 'password123' }));
      const action = await store.dispatch(
        changeUserPassword({ currentPassword: 'wrong', newPassword: 'newpassword123' }),
      );

      expect(changeUserPassword.rejected.match(action)).toBe(true);
      expect(selectIsAuthenticated(store.getState())).toBe(true);
      expect(selectAuthError(store.getState())?.code).toBe('UNAUTHORIZED');
    });

    it('succeeds on resetUserPassword and handles NOT_FOUND', async () => {
      const mockClient = createMockClient();
      setApiClient(mockClient);
      const store = createFullStore();

      const okAction = await store.dispatch(
        resetUserPassword({ email: 'alice@example.com', newPassword: 'newpassword123' }),
      );
      expect(resetUserPassword.fulfilled.match(okAction)).toBe(true);

      setApiClient(
        createMockClient({
          authResetPassword: jest.fn().mockResolvedValue({
            ok: false,
            error: { code: 'NOT_FOUND', message: 'User not found' },
          }),
        }),
      );
      const failAction = await store.dispatch(
        resetUserPassword({ email: 'nobody@example.com', newPassword: 'newpassword123' }),
      );
      expect(resetUserPassword.rejected.match(failAction)).toBe(true);
      expect(selectAuthError(store.getState())?.code).toBe('NOT_FOUND');
    });
  });

  describe('token lifecycle resilience (Task 11.1)', () => {
    it('keeps stored token when initAuthSession encounters a transient non-UNAUTHORIZED auth.me error', async () => {
      setStoredToken('tok_keep');
      setApiClient(
        createMockClient({
          authMe: jest.fn().mockResolvedValue({
            ok: false,
            error: { code: 'LOCK_TIMEOUT', message: 'Busy' },
          }),
        }),
      );
      const store = createFullStore();
      const action = await store.dispatch(initAuthSession());

      expect(initAuthSession.rejected.match(action)).toBe(true);
      expect(getStoredToken()).toBe('tok_keep');
    });

    it('cleans up stored token if login or signup fails during bootstrapLoadAll with INTERNAL_ERROR', async () => {
      setApiClient(
        createMockClient({
          bootstrapLoadAll: jest.fn().mockResolvedValue({
            ok: false,
            error: { code: 'INTERNAL_ERROR', message: 'Sheet unavailable' },
          }),
        }),
      );
      const store = createFullStore();
      const action = await store.dispatch(loginUser({ email: 'a@b.com', password: 'password123' }));

      expect(loginUser.rejected.match(action)).toBe(true);
      expect(getStoredToken()).toBeNull();
    });
  });
});
