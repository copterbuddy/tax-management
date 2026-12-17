// ─── Backend-Specific Auth/Sheet Types & @tax/contracts Re-Exports ────────────
import type { ApiErrorCode, AuthUser, YearLockRecord } from '@tax/contracts';

export {
  RPC_ACTIONS,
  type ActionMap,
  type ApiActionName,
  type ApiErrorCode,
  type ApiErrorShape as ApiErrorBody,
  type ApiRequest,
  type ApiResponse,
  type AuthSessionResponse,
  type AuthUser,
  type BootstrapData,
  type ChangePasswordPayload as AuthChangePasswordPayload,
  type ClearAllResponse,
  type DeleteResponse,
  type DividendDeletePayload,
  type DividendImportBulkPayload,
  type DividendImportBulkResponse,
  type DividendRemitDeletePayload,
  type DividendRemitSetDocRefPayload,
  type LoginPayload as AuthLoginPayload,
  type ProtectedActionName,
  type PublicActionName,
  type RemittanceDeletePayload,
  type RemittanceSetDocRefPayload,
  type ResetPasswordPayload as AuthResetPasswordPayload,
  type RpcAction,
  type SaleMetaUpsertPayload,
  type SaleMetadata,
  type SignupPayload as AuthSignupPayload,
  type TradeDeletePayload,
  type TradeImportBulkPayload,
  type TradeImportBulkResponse,
  type YearLockPayload,
  type YearLockResponse,
  type YearUnlockPayload,
  type YearUnlockResponse,
} from '@tax/contracts';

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

export type UserRole = 'USER' | 'ADMIN';
export type UserStatus = 'ACTIVE' | 'DISABLED';
export type PasswordResetMode = 'DISABLED' | 'DIRECT' | 'EMAIL_OTP';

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

export type YearLock = YearLockRecord;

export interface AuthMeResponse {
  user: AuthUser;
}

export interface AuthLogoutResponse {
  loggedOut: true;
}

export interface AuthChangePasswordResponse {
  changed: true;
}

export interface AuthResetPasswordResponse {
  reset: true;
}
