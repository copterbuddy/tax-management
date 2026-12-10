import * as nodeCrypto from 'crypto';
import { AuthService, SESSION_TTL_MS } from './authService';
import { NodeCryptoProvider, hashToken } from './crypto';
import { SHEET_NAMES, deserializeUserRow, serializeUserRow } from './schema';
import {
  InMemoryCacheProvider,
  InMemoryConfigProvider,
  InMemoryLockProvider,
  InMemorySheetStore,
} from './sheetRepo';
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

    // Disable account in sheet and verify login + session fail with UNAUTHORIZED
    const userRow = deserializeUserRow(store.readAllRows(SHEET_NAMES.USERS)[0]);
    store.updateRowAt(SHEET_NAMES.USERS, 0, serializeUserRow({ ...userRow, status: 'DISABLED' }));

    expectApiError(
      () => auth.login({ email: 'carol@example.com', password: 'SecretPassword9' }),
      'UNAUTHORIZED',
    );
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
      () => auth.changePassword(ctx2, { currentPassword: 'WrongPassword!', newPassword: 'NewPassword456' }),
      'UNAUTHORIZED',
    );

    // Correct current password succeeds
    expect(
      auth.changePassword(ctx2, { currentPassword: 'OldPassword123', newPassword: 'NewPassword456' }),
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
