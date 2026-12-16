// ─── Authentication & Session Management Service ─────────────────────────────
// Implements auth.signup, auth.login, auth.me, auth.logout, auth.changePassword,
// and dev-phase auth.resetPassword (with EMAIL_OTP extension point).

import {
  PBKDF2_ITERATIONS,
  generateSessionToken,
  hashPassword,
  hashToken,
  verifyPassword,
  type CryptoProvider,
} from './crypto';
import {
  SHEET_NAMES,
  deserializeSessionRow,
  deserializeUserRow,
  serializeSessionRow,
  serializeUserRow,
} from './schema';
import type {
  CacheProvider,
  ConfigProvider,
  LockProvider,
  SheetStore,
} from './sheetRepo';
import {
  ApiError,
  type AuthChangePasswordResponse,
  type AuthContext,
  type AuthLogoutResponse,
  type AuthMeResponse,
  type AuthResetPasswordResponse,
  type AuthSessionResponse,
  type AuthUser,
  type PasswordResetMode,
  type SessionRecord,
  type UserRecord,
} from './types';

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const SESSION_CACHE_TTL_SECONDS = 3600; // 1 hour
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;
export const MAX_DISPLAY_NAME_LENGTH = 100;

const SESSION_CACHE_PREFIX = 'session:';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface CachedSession {
  user: AuthUser;
  expiresAt: string;
}

export interface AuthServiceDeps {
  store: SheetStore;
  lock: LockProvider;
  cache: CacheProvider;
  crypto: CryptoProvider;
  config: ConfigProvider;
  now?: () => number;
  pbkdf2Iterations?: number;
  /** Optional hook for future EMAIL_OTP mode verification. */
  verifyResetCode?: (email: string, code: string) => boolean;
}

function toAuthUser(record: UserRecord): AuthUser {
  return {
    userId: record.userId,
    email: record.email,
    displayName: record.displayName,
    role: record.role,
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError('VALIDATION_ERROR', 'Request payload must be an object');
  }
  return value as Record<string, unknown>;
}

function normalizeAndValidateEmail(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new ApiError('VALIDATION_ERROR', 'Email is required', { field: 'email' });
  }
  const normalized = raw.trim().toLowerCase();
  if (!normalized || !EMAIL_REGEX.test(normalized)) {
    throw new ApiError('VALIDATION_ERROR', 'Invalid email address', { field: 'email' });
  }
  return normalized;
}

function validatePassword(raw: unknown, field = 'password'): string {
  if (typeof raw !== 'string' || raw.length < MIN_PASSWORD_LENGTH) {
    throw new ApiError(
      'VALIDATION_ERROR',
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
      { field, minLength: MIN_PASSWORD_LENGTH },
    );
  }
  if (raw.length > MAX_PASSWORD_LENGTH) {
    throw new ApiError(
      'VALIDATION_ERROR',
      `Password must not exceed ${MAX_PASSWORD_LENGTH} characters`,
      { field, maxLength: MAX_PASSWORD_LENGTH },
    );
  }
  return raw;
}

function validateDisplayName(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new ApiError('VALIDATION_ERROR', 'Display name is required', {
      field: 'displayName',
    });
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    throw new ApiError('VALIDATION_ERROR', 'Display name cannot be empty', {
      field: 'displayName',
    });
  }
  if (trimmed.length > MAX_DISPLAY_NAME_LENGTH) {
    throw new ApiError(
      'VALIDATION_ERROR',
      `Display name must not exceed ${MAX_DISPLAY_NAME_LENGTH} characters`,
      { field: 'displayName' },
    );
  }
  return trimmed;
}

export class AuthService {
  private readonly store: SheetStore;
  private readonly lock: LockProvider;
  private readonly cache: CacheProvider;
  private readonly crypto: CryptoProvider;
  private readonly config: ConfigProvider;
  private readonly now: () => number;
  private readonly pbkdf2Iterations: number;
  private readonly verifyResetCode?: (email: string, code: string) => boolean;

  constructor(deps: AuthServiceDeps) {
    this.store = deps.store;
    this.lock = deps.lock;
    this.cache = deps.cache;
    this.crypto = deps.crypto;
    this.config = deps.config;
    this.now = deps.now ?? (() => Date.now());
    this.pbkdf2Iterations = deps.pbkdf2Iterations ?? PBKDF2_ITERATIONS;
    this.verifyResetCode = deps.verifyResetCode;
  }

  private cacheKey(tokenHash: string): string {
    return `${SESSION_CACHE_PREFIX}${tokenHash}`;
  }

  private getPasswordResetMode(): PasswordResetMode {
    const raw = (this.config.getProperty('PASSWORD_RESET_MODE') ?? 'DISABLED')
      .trim()
      .toUpperCase();
    if (raw === 'DIRECT') return 'DIRECT';
    if (raw === 'EMAIL_OTP') return 'EMAIL_OTP';
    return 'DISABLED';
  }

  private readUsers(): UserRecord[] {
    return this.store.readAllRows(SHEET_NAMES.USERS).map(row => deserializeUserRow(row));
  }

  private readSessions(): SessionRecord[] {
    return this.store
      .readAllRows(SHEET_NAMES.SESSIONS)
      .map(row => deserializeSessionRow(row));
  }

  private isSessionActive(session: SessionRecord, nowMs: number): boolean {
    if (session.revoked) return false;
    const exp = Date.parse(session.expiresAt);
    return Number.isFinite(exp) && exp > nowMs;
  }

  private createSessionForUser(user: AuthUser): AuthSessionResponse {
    const nowMs = this.now();
    const existing = this.readSessions();
    const staleKeys: string[] = [];
    const survivingRows: unknown[][] = [];
    for (const s of existing) {
      if (this.isSessionActive(s, nowMs)) {
        survivingRows.push(serializeSessionRow(s));
      } else {
        staleKeys.push(this.cacheKey(s.tokenHash));
      }
    }

    const createdAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + SESSION_TTL_MS).toISOString();
    const token = generateSessionToken(this.crypto);
    const tokenHash = hashToken(this.crypto, token);

    const sessionRecord: SessionRecord = {
      tokenHash,
      userId: user.userId,
      expiresAt,
      revoked: false,
      createdAt,
    };

    if (staleKeys.length > 0) {
      survivingRows.push(serializeSessionRow(sessionRecord));
      this.store.replaceAllRows(SHEET_NAMES.SESSIONS, survivingRows);
      this.cache.removeAll(staleKeys);
    } else {
      this.store.appendRows(SHEET_NAMES.SESSIONS, [serializeSessionRow(sessionRecord)]);
    }

    const cached: CachedSession = { user, expiresAt };
    this.cache.put(
      this.cacheKey(tokenHash),
      JSON.stringify(cached),
      SESSION_CACHE_TTL_SECONDS,
    );

    return { token, expiresAt, user };
  }

  private revokeUserSessions(userId: string, keepTokenHash?: string): void {
    const nowMs = this.now();
    const sessions = this.readSessions();
    const keysToEvict: string[] = [];
    const survivingRows: unknown[][] = [];

    for (const session of sessions) {
      const revokedTarget =
        session.userId === userId && session.tokenHash !== keepTokenHash;
      if (!revokedTarget && this.isSessionActive(session, nowMs)) {
        survivingRows.push(serializeSessionRow(session));
      } else {
        keysToEvict.push(this.cacheKey(session.tokenHash));
      }
    }

    if (survivingRows.length !== sessions.length) {
      this.store.replaceAllRows(SHEET_NAMES.SESSIONS, survivingRows);
      this.cache.removeAll(keysToEvict);
    }
  }

  /**
   * Resolve an opaque session token into a server-verified AuthContext.
   * Checks CacheService first, then falls back to the `sessions` and `users` tabs.
   */
  resolveSession(token: string | null | undefined): AuthContext {
    if (typeof token !== 'string' || !token.trim()) {
      throw new ApiError('UNAUTHORIZED', 'Authentication token is required');
    }

    const tokenHash = hashToken(this.crypto, token.trim());
    const key = this.cacheKey(tokenHash);

    return this.lock.withLock(() => {
      const nowMs = this.now();
      const sessions = this.readSessions();
      const session = sessions.find(s => s.tokenHash === tokenHash);
      if (!session || !this.isSessionActive(session, nowMs)) {
        this.cache.remove(key);
        throw new ApiError('UNAUTHORIZED', 'Invalid, revoked, or expired session');
      }

      const users = this.readUsers();
      const userRecord = users.find(u => u.userId === session.userId);
      if (!userRecord || userRecord.status !== 'ACTIVE') {
        this.cache.remove(key);
        throw new ApiError('UNAUTHORIZED', 'Account is inactive or unavailable');
      }

      const user = toAuthUser(userRecord);
      const expiresAtMs = Date.parse(session.expiresAt);
      const remainingSec = Math.max(1, Math.floor((expiresAtMs - nowMs) / 1000));
      const ttl = Math.min(SESSION_CACHE_TTL_SECONDS, remainingSec);
      const cached: CachedSession = { user, expiresAt: session.expiresAt };
      this.cache.put(key, JSON.stringify(cached), ttl);

      return {
        userId: user.userId,
        user,
        tokenHash,
      };
    });
  }

  /**
   * Public: auth.signup
   * Creates an ACTIVE user with role USER, salted PBKDF2 hash, and immediate session.
   */
  signup(payload: unknown): AuthSessionResponse {
    const body = asRecord(payload);
    const email = normalizeAndValidateEmail(body.email);
    const password = validatePassword(body.password, 'password');
    const displayName = validateDisplayName(body.displayName);

    // Derive PBKDF2 hash outside ScriptLock so other users are not serialized during CPU work
    const { hash, salt } = hashPassword(
      this.crypto,
      password,
      undefined,
      this.pbkdf2Iterations,
    );

    return this.lock.withLock(() => {
      const users = this.readUsers();
      if (users.some(u => u.email === email)) {
        throw new ApiError('CONFLICT', 'An account with this email already exists', {
          field: 'email',
        });
      }

      const nowIso = new Date(this.now()).toISOString();
      const record: UserRecord = {
        userId: this.crypto.randomUuid(),
        email,
        displayName,
        passwordHash: hash,
        passwordSalt: salt,
        role: 'USER',
        status: 'ACTIVE',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      this.store.appendRows(SHEET_NAMES.USERS, [serializeUserRow(record)]);
      return this.createSessionForUser(toAuthUser(record));
    });
  }

  /**
   * Public: auth.login
   * Verifies password using constant-time equality and checks ACTIVE status.
   */
  login(payload: unknown): AuthSessionResponse {
    const body = asRecord(payload);
    if (typeof body.email !== 'string' || !body.email.trim()) {
      throw new ApiError('VALIDATION_ERROR', 'Email is required', { field: 'email' });
    }
    if (typeof body.password !== 'string' || body.password.length === 0) {
      throw new ApiError('VALIDATION_ERROR', 'Password is required', {
        field: 'password',
      });
    }

    const email = body.email.trim().toLowerCase();
    const password = body.password;

    const snapshotUser = this.lock.withLock(() => {
      const user = this.readUsers().find(u => u.email === email);
      if (!user || user.status !== 'ACTIVE') {
        throw new ApiError('UNAUTHORIZED', 'Invalid email or password');
      }
      return user;
    });

    const valid = verifyPassword(
      this.crypto,
      password,
      snapshotUser.passwordSalt,
      snapshotUser.passwordHash,
      this.pbkdf2Iterations,
    );
    if (!valid) {
      throw new ApiError('UNAUTHORIZED', 'Invalid email or password');
    }

    return this.lock.withLock(() => {
      const freshUser = this.readUsers().find(u => u.userId === snapshotUser.userId);
      if (!freshUser || freshUser.status !== 'ACTIVE') {
        throw new ApiError('UNAUTHORIZED', 'Invalid email or password');
      }
      return this.createSessionForUser(toAuthUser(freshUser));
    });
  }

  /**
   * Protected: auth.me
   */
  me(ctx: AuthContext): AuthMeResponse {
    return { user: ctx.user };
  }

  /**
   * Protected: auth.logout
   * Revokes the current session in the `sessions` tab and evicts it from CacheService.
   */
  logout(ctx: AuthContext): AuthLogoutResponse {
    this.lock.withLock(() => {
      const nowMs = this.now();
      const sessions = this.readSessions();
      const keysToEvict = [this.cacheKey(ctx.tokenHash)];
      const survivingRows: unknown[][] = [];
      for (const s of sessions) {
        const isCurrent = s.tokenHash === ctx.tokenHash && s.userId === ctx.userId;
        if (!isCurrent && this.isSessionActive(s, nowMs)) {
          survivingRows.push(serializeSessionRow(s));
        } else {
          keysToEvict.push(this.cacheKey(s.tokenHash));
        }
      }
      if (survivingRows.length !== sessions.length) {
        this.store.replaceAllRows(SHEET_NAMES.SESSIONS, survivingRows);
      }
      this.cache.removeAll(keysToEvict);
    });
    return { loggedOut: true };
  }

  /**
   * Protected: auth.changePassword
   * Verifies current password, generates new salt + hash, and revokes all other sessions.
   */
  changePassword(ctx: AuthContext, payload: unknown): AuthChangePasswordResponse {
    const body = asRecord(payload);
    if (typeof body.currentPassword !== 'string' || body.currentPassword.length === 0) {
      throw new ApiError('VALIDATION_ERROR', 'Current password is required', {
        field: 'currentPassword',
      });
    }
    const newPassword = validatePassword(body.newPassword, 'newPassword');
    const currentPassword = body.currentPassword;

    const snapshotUser = this.lock.withLock(() => {
      const user = this.readUsers().find(u => u.userId === ctx.userId);
      if (!user || user.status !== 'ACTIVE') {
        throw new ApiError('UNAUTHORIZED', 'Account is inactive or unavailable');
      }
      return user;
    });

    const matches = verifyPassword(
      this.crypto,
      currentPassword,
      snapshotUser.passwordSalt,
      snapshotUser.passwordHash,
      this.pbkdf2Iterations,
    );
    if (!matches) {
      throw new ApiError('UNAUTHORIZED', 'Current password is incorrect');
    }

    const { hash, salt } = hashPassword(
      this.crypto,
      newPassword,
      undefined,
      this.pbkdf2Iterations,
    );

    this.lock.withLock(() => {
      const users = this.readUsers();
      const idx = users.findIndex(u => u.userId === ctx.userId);
      if (idx === -1 || users[idx].status !== 'ACTIVE') {
        throw new ApiError('UNAUTHORIZED', 'Account is inactive or unavailable');
      }
      const updatedUser: UserRecord = {
        ...users[idx],
        passwordHash: hash,
        passwordSalt: salt,
        updatedAt: new Date(this.now()).toISOString(),
      };
      this.store.updateRowAt(SHEET_NAMES.USERS, idx, serializeUserRow(updatedUser));
      this.revokeUserSessions(ctx.userId, ctx.tokenHash);
    });

    return { changed: true };
  }

  /**
   * Public: auth.resetPassword
   * Dev-phase DIRECT mode resets by email + newPassword and revokes all active sessions.
   * Accepts optional verificationCode so upgrading to EMAIL_OTP preserves the contract.
   */
  resetPassword(payload: unknown): AuthResetPasswordResponse {
    const body = asRecord(payload);
    const email = normalizeAndValidateEmail(body.email);
    const newPassword = validatePassword(body.newPassword, 'newPassword');
    const verificationCode =
      body.verificationCode === undefined ? undefined : String(body.verificationCode);

    const mode = this.getPasswordResetMode();
    if (mode === 'DISABLED') {
      throw new ApiError('FORBIDDEN', 'Password reset is disabled');
    }
    if (mode === 'EMAIL_OTP') {
      if (!verificationCode || !verificationCode.trim()) {
        throw new ApiError('VALIDATION_ERROR', 'Verification code is required', {
          field: 'verificationCode',
        });
      }
      if (!this.verifyResetCode || !this.verifyResetCode(email, verificationCode.trim())) {
        throw new ApiError('UNAUTHORIZED', 'Invalid or expired verification code');
      }
    }

    const targetUser = this.lock.withLock(() => {
      const user = this.readUsers().find(u => u.email === email);
      if (!user) {
        throw new ApiError('NOT_FOUND', 'No account found for this email');
      }
      if (user.status !== 'ACTIVE') {
        throw new ApiError('UNAUTHORIZED', 'Account is inactive or unavailable');
      }
      return user;
    });

    const { hash, salt } = hashPassword(
      this.crypto,
      newPassword,
      undefined,
      this.pbkdf2Iterations,
    );

    this.lock.withLock(() => {
      const users = this.readUsers();
      const idx = users.findIndex(u => u.userId === targetUser.userId);
      if (idx === -1 || users[idx].status !== 'ACTIVE') {
        throw new ApiError('UNAUTHORIZED', 'Account is inactive or unavailable');
      }
      const updatedUser: UserRecord = {
        ...users[idx],
        passwordHash: hash,
        passwordSalt: salt,
        updatedAt: new Date(this.now()).toISOString(),
      };

      this.store.updateRowAt(SHEET_NAMES.USERS, idx, serializeUserRow(updatedUser));
      this.revokeUserSessions(targetUser.userId);
    });

    return { reset: true };
  }
}
