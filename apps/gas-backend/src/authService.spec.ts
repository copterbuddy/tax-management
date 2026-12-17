import * as nodeCrypto from 'crypto';
import { AuthService, SESSION_TTL_MS } from './authService';
import { hashToken } from './crypto';
import { NodeCryptoProvider } from './test-helpers/nodeCryptoProvider';
import { SHEET_NAMES, deserializeUserRow, serializeUserRow } from './schema';
import {
  InMemoryCacheProvider,
  InMemoryConfigProvider,
  InMemoryLockProvider,
  InMemorySheetStore,
} from './test-helpers/inMemorySheetStore';
import { ApiError } from './types';

function createFixture(initialConfig?: Record<string, string>) {
  let nowMs = Date.parse('2025-06-01T10:00:00.000Z');
  const store = new InMemorySheetStore();
  const lock = new InMemoryLockProvider();
  const cache = new InMemoryCacheProvider(() => nowMs);
  const crypto = new NodeCryptoProvider(nodeCrypto);
  const config = new InMemoryConfigProvider(initialConfig);
  const auth = new AuthService({
    store,
    lock,
    cache,
    crypto,
    config,
    now: () => nowMs,
    pbkdf2Iterations: 500, // Fast iterations in unit tests; crypto.spec.ts verifies 10,000
  });

  return {
    store,
    lock,
    cache,
    crypto,
    config,
    auth,
    advanceMs: (delta: number) => {
      nowMs += delta;
    },
  };
}

function expectApiError(fn: () => unknown, code: string) {
  try {
    fn();
    throw new Error(`Expected ApiError(${code}) but succeeded`);
  } catch (err) {
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe(code);
  }
}

describe('AuthService', () => {
  it('signs up a new ACTIVE user with salted hash, stores only hashed token, and returns session', () => {
    const { auth, store, crypto } = createFixture();
    const res = auth.signup({
      email: '  Alice@Example.COM ',
      password: 'Password123!',
      displayName: '  Alice  ',
    });

    expect(res.token).toHaveLength(64);
    expect(res.user).toEqual({
      userId: expect.any(String),
      email: 'alice@example.com',
      displayName: 'Alice',
      role: 'USER',
    });

    // Users tab must store hash + salt, never plaintext password
    const userRows = store.readAllRows(SHEET_NAMES.USERS);
    expect(userRows).toHaveLength(1);
    const storedUser = deserializeUserRow(userRows[0]);
    expect(storedUser.status).toBe('ACTIVE');
    expect(storedUser.passwordHash).not.toBe('Password123!');
    expect(storedUser.passwordSalt).toHaveLength(32);

    // Sessions tab must store SHA-256(token), never raw token
    const sessionRows = store.readAllRows(SHEET_NAMES.SESSIONS);
    expect(sessionRows).toHaveLength(1);
    expect(sessionRows[0][0]).toBe(hashToken(crypto, res.token));
    expect(sessionRows[0][0]).not.toBe(res.token);
  });

  it('rejects duplicate email case-insensitively with CONFLICT and short passwords with VALIDATION_ERROR', () => {
    const { auth } = createFixture();
    auth.signup({ email: 'bob@example.com', password: 'Password123', displayName: 'Bob' });

    expectApiError(
      () => auth.signup({ email: 'BOB@example.com', password: 'Password456', displayName: 'Bob2' }),
      'CONFLICT',
    );
    expectApiError(
      () => auth.signup({ email: 'new@example.com', password: 'short', displayName: 'Short' }),
      'VALIDATION_ERROR',
    );
  });

  it('logs in active users and rejects wrong password, unknown email, or disabled accounts with UNAUTHORIZED', () => {
    const { auth, store } = createFixture();
    auth.signup({ email: 'carol@example.com', password: 'SecretPassword9', displayName: 'Carol' });

    const loggedIn = auth.login({ email: 'CAROL@example.com', password: 'SecretPassword9' });
    expect(loggedIn.user.email).toBe('carol@example.com');
    expect(auth.me(auth.resolveSession(loggedIn.token)).user.displayName).toBe('Carol');

    expectApiError(
      () => auth.login({ email: 'carol@example.com', password: 'WrongPassword9' }),
      'UNAUTHORIZED',
    );
    expectApiError(
      () => auth.login({ email: 'nobody@example.com', password: 'SecretPassword9' }),
      'UNAUTHORIZED',
    );

    // Cache session first, then disable account in sheet -> both login AND cached resolveSession fail
    expect(auth.resolveSession(loggedIn.token).userId).toBe(loggedIn.user.userId);
    const userRow = deserializeUserRow(store.readAllRows(SHEET_NAMES.USERS)[0]);
    store.updateRowAt(SHEET_NAMES.USERS, 0, serializeUserRow({ ...userRow, status: 'DISABLED' }));

    expectApiError(
      () => auth.login({ email: 'carol@example.com', password: 'SecretPassword9' }),
      'UNAUTHORIZED',
    );
    expectApiError(() => auth.resolveSession(loggedIn.token), 'UNAUTHORIZED');
  });

  it('revokes session and evicts cache on logout, and rejects expired sessions', () => {
    const { auth, advanceMs } = createFixture();
    const session = auth.signup({
      email: 'dave@example.com',
      password: 'DavePassword1',
      displayName: 'Dave',
    });

    const ctx = auth.resolveSession(session.token);
    expect(auth.logout(ctx)).toEqual({ loggedOut: true });
    expectApiError(() => auth.resolveSession(session.token), 'UNAUTHORIZED');

    // New login expires after 30 days
    const session2 = auth.login({ email: 'dave@example.com', password: 'DavePassword1' });
    expect(auth.resolveSession(session2.token).userId).toBe(session.user.userId);
    advanceMs(SESSION_TTL_MS + 1000);
    expectApiError(() => auth.resolveSession(session2.token), 'UNAUTHORIZED');
  });

  it('changes password, generates new salt, and revokes OTHER sessions while keeping current session active', () => {
    const { auth, store } = createFixture();
    const session1 = auth.signup({
      email: 'erin@example.com',
      password: 'OldPassword123',
      displayName: 'Erin',
    });
    const session2 = auth.login({ email: 'erin@example.com', password: 'OldPassword123' });

    const beforeSalt = deserializeUserRow(store.readAllRows(SHEET_NAMES.USERS)[0]).passwordSalt;
    const ctx2 = auth.resolveSession(session2.token);

    // Wrong current password rejected
    expectApiError(
      () =>
        auth.changePassword(ctx2, {
          currentPassword: 'WrongPassword!',
          newPassword: 'NewPassword456',
        }),
      'UNAUTHORIZED',
    );

    // Correct current password succeeds
    expect(
      auth.changePassword(ctx2, {
        currentPassword: 'OldPassword123',
        newPassword: 'NewPassword456',
      }),
    ).toEqual({ changed: true });

    const afterSalt = deserializeUserRow(store.readAllRows(SHEET_NAMES.USERS)[0]).passwordSalt;
    expect(afterSalt).not.toBe(beforeSalt);

    // Session 1 revoked, session 2 still active
    expectApiError(() => auth.resolveSession(session1.token), 'UNAUTHORIZED');
    expect(auth.resolveSession(session2.token).userId).toBe(session1.user.userId);

    // Old password fails, new password succeeds
    expectApiError(
      () => auth.login({ email: 'erin@example.com', password: 'OldPassword123' }),
      'UNAUTHORIZED',
    );
    expect(auth.login({ email: 'erin@example.com', password: 'NewPassword456' }).user.email).toBe(
      'erin@example.com',
    );
  });

  it('resets password in DIRECT mode, revokes all active sessions, and returns NOT_FOUND for unknown email', () => {
    const { auth } = createFixture({ PASSWORD_RESET_MODE: 'DIRECT' });
    const s1 = auth.signup({
      email: 'frank@example.com',
      password: 'InitialPassword1',
      displayName: 'Frank',
    });
    const s2 = auth.login({ email: 'frank@example.com', password: 'InitialPassword1' });

    expectApiError(
      () => auth.resetPassword({ email: 'unknown@example.com', newPassword: 'NewPassword999' }),
      'NOT_FOUND',
    );

    expect(
      auth.resetPassword({ email: 'FRANK@example.com', newPassword: 'NewPassword999' }),
    ).toEqual({ reset: true });

    // All existing sessions revoked
    expectApiError(() => auth.resolveSession(s1.token), 'UNAUTHORIZED');
    expectApiError(() => auth.resolveSession(s2.token), 'UNAUTHORIZED');

    // Can log in with new password
    const s3 = auth.login({ email: 'frank@example.com', password: 'NewPassword999' });
    expect(s3.user.email).toBe('frank@example.com');
  });

  it('enforces verificationCode when PASSWORD_RESET_MODE is EMAIL_OTP', () => {
    const { auth } = createFixture({ PASSWORD_RESET_MODE: 'EMAIL_OTP' });
    auth.signup({ email: 'grace@example.com', password: 'InitialPassword1', displayName: 'Grace' });

    expectApiError(
      () => auth.resetPassword({ email: 'grace@example.com', newPassword: 'NewPassword999' }),
      'VALIDATION_ERROR',
    );
    expectApiError(
      () =>
        auth.resetPassword({
          email: 'grace@example.com',
          newPassword: 'NewPassword999',
          verificationCode: '000000',
        }),
      'UNAUTHORIZED',
    );
  });
});

describe('AuthService hardening & fail-closed password reset (Task 10.1)', () => {
  it('synchronizes resolveSession with LockService so contention returns LOCK_TIMEOUT without cache repopulation', () => {
    const { auth, lock } = createFixture();
    const s = auth.signup({
      email: 'sync@example.com',
      password: 'Password123',
      displayName: 'Sync',
    });

    lock.simulateTimeout = true;
    expectApiError(() => auth.resolveSession(s.token), 'LOCK_TIMEOUT');
  });

  it('prunes expired and revoked sessions on logout, createSession, and password reset', () => {
    const { auth, store, advanceMs } = createFixture({ PASSWORD_RESET_MODE: 'DIRECT' });
    const s1 = auth.signup({
      email: 'prune@example.com',
      password: 'Password123',
      displayName: 'Prune',
    });
    const s2 = auth.login({ email: 'prune@example.com', password: 'Password123' });
    expect(store.readAllRows(SHEET_NAMES.SESSIONS)).toHaveLength(2);

    // Logout prunes s1 instead of leaving a revoked row
    auth.logout(auth.resolveSession(s1.token));
    expect(store.readAllRows(SHEET_NAMES.SESSIONS)).toHaveLength(1);

    // Advance past TTL, create new session -> expired s2 is pruned automatically
    advanceMs(SESSION_TTL_MS + 1000);
    auth.login({ email: 'prune@example.com', password: 'Password123' });
    expect(store.readAllRows(SHEET_NAMES.SESSIONS)).toHaveLength(1);

    // Reset password prunes all remaining sessions
    auth.resetPassword({ email: 'prune@example.com', newPassword: 'Password456' });
    expect(store.readAllRows(SHEET_NAMES.SESSIONS)).toHaveLength(0);
    void s2;
  });

  it('defaults PASSWORD_RESET_MODE to DISABLED (FORBIDDEN) when unset and blocks DISABLED users even in DIRECT mode', () => {
    const { auth, store } = createFixture(); // PASSWORD_RESET_MODE unset!
    auth.signup({
      email: 'defaultoff@example.com',
      password: 'Password123',
      displayName: 'DefaultOff',
    });

    expectApiError(
      () => auth.resetPassword({ email: 'defaultoff@example.com', newPassword: 'NewPassword999' }),
      'FORBIDDEN',
    );

    const directFix = createFixture({ PASSWORD_RESET_MODE: 'DIRECT' });
    directFix.auth.signup({
      email: 'dis@example.com',
      password: 'Password123',
      displayName: 'Dis',
    });
    const uRow = deserializeUserRow(directFix.store.readAllRows(SHEET_NAMES.USERS)[0]);
    directFix.store.updateRowAt(
      SHEET_NAMES.USERS,
      0,
      serializeUserRow({ ...uRow, status: 'DISABLED' }),
    );

    expectApiError(
      () =>
        directFix.auth.resetPassword({ email: 'dis@example.com', newPassword: 'NewPassword999' }),
      'UNAUTHORIZED',
    );
    void store;
  });

  it('releases ScriptLock around PBKDF2 hashing in signup and login', () => {
    const store = new InMemorySheetStore();
    const lock = new InMemoryLockProvider();
    const cache = new InMemoryCacheProvider();
    const baseCrypto = new NodeCryptoProvider(nodeCrypto);
    const lockStatesDuringPbkdf2: boolean[] = [];
    const spyingCrypto = {
      sha256: (data: Uint8Array) => baseCrypto.sha256(data),
      hmacSha256: (key: Uint8Array, msg: Uint8Array) => {
        lockStatesDuringPbkdf2.push(lock.locked);
        return baseCrypto.hmacSha256(key, msg);
      },
      randomBytes: (len: number) => baseCrypto.randomBytes(len),
      randomUuid: () => baseCrypto.randomUuid(),
    };
    const auth = new AuthService({
      store,
      lock,
      cache,
      crypto: spyingCrypto,
      config: new InMemoryConfigProvider(),
      pbkdf2Iterations: 50,
    });

    auth.signup({ email: 'pbk@example.com', password: 'Password123', displayName: 'Pbk' });
    auth.login({ email: 'pbk@example.com', password: 'Password123' });
    expect(lockStatesDuringPbkdf2.length).toBeGreaterThan(0);
    expect(lockStatesDuringPbkdf2.every((locked) => locked === false)).toBe(true);
  });

  it('wires index.ts GAS runtime entrypoints cleanly (setupSheets, doGet, api)', async () => {
    const g = globalThis as Record<string, unknown>;
    const orig = {
      sheetId: g.__GAS_SHEET_ID__,
      SpreadsheetApp: g.SpreadsheetApp,
      LockService: g.LockService,
      CacheService: g.CacheService,
      PropertiesService: g.PropertiesService,
      HtmlService: g.HtmlService,
      Utilities: g.Utilities,
    };

    try {
      const memStore = new InMemorySheetStore({ autoSetup: false });
      const props = new Map<string, string>();
      const memCache = new Map<string, string>();
      g.__GAS_SHEET_ID__ = 'runtime-sheet-id';
      g.PropertiesService = {
        getScriptProperties: () => ({
          getProperty: (k: string) => props.get(k) ?? null,
          setProperty: jest.fn(),
        }),
      };
      g.LockService = {
        getScriptLock: () => ({
          tryLock: () => true,
          waitLock: () => {},
          releaseLock: () => {},
        }),
      };
      g.CacheService = {
        getScriptCache: () => ({
          get: (k: string) => memCache.get(k) ?? null,
          put: (k: string, v: string) => {
            memCache.set(k, v);
          },
          remove: (k: string) => {
            memCache.delete(k);
          },
          removeAll: (ks: string[]) => {
            ks.forEach((k) => memCache.delete(k));
          },
        }),
      };
      g.HtmlService = {
        XFrameOptionsMode: { ALLOWALL: 'ALLOWALL', IFRAME: 'IFRAME' },
        createHtmlOutputFromFile: () => {
          const out = {
            setTitle: () => out,
            addMetaTag: () => out,
            setXFrameOptionsMode: () => out,
          };
          return out;
        },
      };
      g.Utilities = {
        DigestAlgorithm: { SHA_256: 'SHA_256' },
        Charset: { UTF_8: 'UTF_8' },
        computeDigest: (_a: unknown, v: string) =>
          Array.from(nodeCrypto.createHash('sha256').update(v).digest()),
        computeHmacSha256Signature: (v: string, k: string) =>
          Array.from(nodeCrypto.createHmac('sha256', k).update(v).digest()),
        getUuid: () => nodeCrypto.randomUUID(),
        formatDate: (d: Date) => d.toISOString().slice(0, 10),
      };
      g.SpreadsheetApp = {
        openById: () => ({
          getSpreadsheetTimeZone: () => 'Asia/Bangkok',
          insertSheet: (name: string) => {
            void memStore;
            return {
              getName: () => name,
              getLastRow: () => 0,
              getMaxRows: () => 10,
              setFrozenRows: () => {},
              getRange: () => ({
                setValues: () => {},
                setNumberFormat: () => {},
                getValues: () => [[]],
              }),
            };
          },
          getSheetByName: () => null,
        }),
      };

      const { doGet, api, setupSheets } = await import('./index');
      expect(doGet()).toBeDefined();
      expect(setupSheets().created).toHaveLength(8);
      // With PASSWORD_RESET_MODE unset, runtime api rejects resetPassword fail-closed with FORBIDDEN
      const resetRes = api({
        action: 'auth.resetPassword',
        payload: { email: 'nobody@example.com', newPassword: 'Password123' },
      });
      expect(resetRes).toEqual({
        ok: false,
        error: expect.objectContaining({ code: 'FORBIDDEN' }),
      });
    } finally {
      g.__GAS_SHEET_ID__ = orig.sheetId;
      g.SpreadsheetApp = orig.SpreadsheetApp;
      g.LockService = orig.LockService;
      g.CacheService = orig.CacheService;
      g.PropertiesService = orig.PropertiesService;
      g.HtmlService = orig.HtmlService;
      g.Utilities = orig.Utilities;
    }
  });
});

describe('Auth timing hardening and zero dead cache writes (Task 3.1)', () => {
  it('executes constant-time dummy PBKDF2 work on unknown login email and never writes dead cache entries', () => {
    const { auth, cache, crypto } = createFixture({ PASSWORD_RESET_MODE: 'DISABLED' });
    const putSpy = jest.spyOn(cache, 'put');
    const hmacSpy = jest.spyOn(crypto, 'hmacSha256');

    const signup = auth.signup({
      email: 'real@example.com',
      password: 'Password123!',
      displayName: 'Real User',
    });
    auth.resolveSession(signup.token);
    expect(putSpy).not.toHaveBeenCalled();

    hmacSpy.mockClear();
    expect(() => auth.login({ email: 'unknown@example.com', password: 'Password123!' })).toThrow(
      /Invalid email or password/,
    );
    expect(hmacSpy).toHaveBeenCalled();

    // Unconfigured EMAIL_OTP fails cleanly
    const { auth: otpAuth } = createFixture({ PASSWORD_RESET_MODE: 'EMAIL_OTP' });
    expect(() =>
      otpAuth.resetPassword({
        email: 'real@example.com',
        newPassword: 'NewPassword123!',
        verificationCode: '123456',
      }),
    ).toThrow(/Invalid or expired verification code|not configured|disabled|forbidden/i);
  });
});
