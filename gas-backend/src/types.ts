// ─── Shared Backend RPC Envelope, Error Codes & Payload Contracts ─────────────
// Reuses domain interfaces directly from src/types/trade.ts and src/engine/filingSummary.ts
// so backend and frontend stay 100% schema-aligned.

import type {
  TradeTransaction,
  RemittanceRecord,
  DividendRecord,
  DividendRemittance,
} from '../../src/types/trade';
import type { FilingFigures } from '../../src/engine/filingSummary';

// ─── RPC Envelope & Errors ────────────────────────────────────────────────────

export type ApiErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'VALIDATION_ERROR'
  | 'CONFLICT'
  | 'NOT_FOUND'
  | 'LOCK_TIMEOUT'
  | 'INTERNAL_ERROR';

export interface ApiRequest<TPayload = unknown> {
  action: string;
  token?: string | null;
  payload?: TPayload;
}

export interface ApiErrorBody {
  code: ApiErrorCode;
  message: string;
  details?: Record<string, unknown>;
}

export type ApiResponse<TData = unknown> =
  | { ok: true; data: TData }
  | { ok: false; error: ApiErrorBody };

export class ApiError extends Error {
  public readonly code: ApiErrorCode;
  public readonly details?: Record<string, unknown>;

  constructor(code: ApiErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.details = details;
  }
}

// ─── Auth Domain Types ────────────────────────────────────────────────────────

export type UserRole = 'USER' | 'ADMIN';
export type UserStatus = 'ACTIVE' | 'DISABLED';
export type PasswordResetMode = 'DISABLED' | 'DIRECT' | 'EMAIL_OTP';

export interface AuthUser {
  userId: string;
  email: string;
  displayName: string;
  role: UserRole;
}

export interface UserRecord {
  userId: string;
  email: string;
  displayName: string;
  passwordHash: string;
  passwordSalt: string;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
  updatedAt: string;
}

export interface SessionRecord {
  tokenHash: string;
  userId: string;
  expiresAt: string;
  revoked: boolean;
  createdAt: string;
}

export interface AuthContext {
  userId: string;
  user: AuthUser;
  tokenHash: string;
}

// ─── Ledger Domain Helpers ────────────────────────────────────────────────────

export interface SaleMetadata {
  sellTradeId: string;
  reinvestedUSD?: number;
  note?: string;
}

export interface YearLock {
  lockedAt: string;
  figures: FilingFigures;
}

export interface BootstrapData {
  trades: TradeTransaction[];
  remittances: RemittanceRecord[];
  saleMetadata: SaleMetadata[];
  dividends: DividendRecord[];
  dividendRemits: DividendRemittance[];
  yearLocks: Record<number, YearLock>;
}

// ─── Auth RPC Payloads & Responses ────────────────────────────────────────────

export interface AuthSignupPayload {
  email: string;
  password: string;
  displayName: string;
}

export interface AuthLoginPayload {
  email: string;
  password: string;
}

export interface AuthSessionResponse {
  token: string;
  expiresAt: string;
  user: AuthUser;
}

export interface AuthMeResponse {
  user: AuthUser;
}

export interface AuthLogoutResponse {
  loggedOut: true;
}

export interface AuthChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
}

export interface AuthChangePasswordResponse {
  changed: true;
}

export interface AuthResetPasswordPayload {
  email: string;
  newPassword: string;
  verificationCode?: string;
}

export interface AuthResetPasswordResponse {
  reset: true;
}

// ─── Ledger RPC Payloads & Responses ──────────────────────────────────────────

export interface TradeDeletePayload {
  id: string;
}

export interface TradeImportBulkPayload {
  trades: TradeTransaction[];
}

export interface TradeImportBulkResponse {
  count: number;
  trades: TradeTransaction[];
  preservedRemittances: number;
  removedRemittances: number;
}

export interface RemittanceDeletePayload {
  id: string;
  sellTradeId: string;
}

export interface RemittanceSetDocRefPayload {
  id: string;
  sellTradeId: string;
  docRef?: string;
}

export interface SaleMetaUpsertPayload {
  sellTradeId: string;
  reinvestedUSD?: number;
  note?: string;
}

export interface DividendDeletePayload {
  id: string;
}

export interface DividendImportBulkPayload {
  dividends: DividendRecord[];
}

export interface DividendImportBulkResponse {
  count: number;
  dividends: DividendRecord[];
}

export interface DividendRemitDeletePayload {
  id: string;
  dividendId: string;
}

export interface DividendRemitSetDocRefPayload {
  id: string;
  dividendId: string;
  docRef?: string;
}

export interface YearLockPayload {
  year: number;
  lockedAt?: string;
  figures: FilingFigures;
}

export interface YearLockResponse {
  year: number;
  lockedAt: string;
  figures: FilingFigures;
}

export interface YearUnlockPayload {
  year: number;
}

export interface YearUnlockResponse {
  year: number;
  unlocked: true;
}

export interface DeleteResponse {
  id: string;
  deleted: true;
}

export interface ClearAllResponse {
  cleared: true;
}

// ─── Registered Action Names ──────────────────────────────────────────────────

export type PublicActionName =
  | 'auth.signup'
  | 'auth.login'
  | 'auth.resetPassword';

export type ProtectedActionName =
  | 'auth.me'
  | 'auth.logout'
  | 'auth.changePassword'
  | 'bootstrap.loadAll'
  | 'trades.create'
  | 'trades.update'
  | 'trades.delete'
  | 'trades.importBulk'
  | 'trades.clearAll'
  | 'remittances.create'
  | 'remittances.update'
  | 'remittances.delete'
  | 'remittances.setDocRef'
  | 'saleMeta.upsert'
  | 'dividends.create'
  | 'dividends.update'
  | 'dividends.delete'
  | 'dividends.importBulk'
  | 'dividends.clearAll'
  | 'dividendRemits.create'
  | 'dividendRemits.delete'
  | 'dividendRemits.setDocRef'
  | 'yearLocks.lock'
  | 'yearLocks.unlock';

export type ApiActionName = PublicActionName | ProtectedActionName;
