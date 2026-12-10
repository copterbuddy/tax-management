// ─── Shared Frontend RPC Types ──────────────────────────────────────────────
// Matches the single-entry GAS backend RPC contract (`api(request)`).

import type {
  DividendRecord,
  DividendRemittance,
  RemittanceRecord,
  TradeTransaction,
} from '../types/trade';
import type { FilingFigures } from '../engine/filingSummary';

export type ApiErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'VALIDATION_ERROR'
  | 'CONFLICT'
  | 'NOT_FOUND'
  | 'LOCK_TIMEOUT'
  | 'INTERNAL_ERROR';

export interface ApiError {
  code: ApiErrorCode;
  message: string;
  details?: Record<string, unknown>;
}

export interface ApiRequest<TPayload = unknown> {
  action: string;
  token?: string | null;
  payload?: TPayload;
}

export type ApiResponse<TData = unknown> =
  | { ok: true; data: TData }
  | { ok: false; error: ApiError };

export function isApiOk<TData>(
  res: ApiResponse<TData>,
): res is { ok: true; data: TData } {
  return res.ok === true;
}

export function isApiError<TData>(
  res: ApiResponse<TData>,
): res is { ok: false; error: ApiError } {
  return res.ok === false;
}

export interface AuthUser {
  userId: string;
  email: string;
  displayName: string;
  role: 'USER' | 'ADMIN';
}

export interface AuthSessionResponse {
  token: string;
  expiresAt: string;
  user: AuthUser;
}

export interface SignupPayload {
  email: string;
  password: string;
  displayName: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
}

export interface ResetPasswordPayload {
  email: string;
  newPassword: string;
  verificationCode?: string;
}

export interface SaleMetadata {
  sellTradeId: string;
  reinvestedUSD?: number;
  note?: string;
}

export interface YearLockRecord {
  lockedAt: string;
  figures: FilingFigures;
}

/**
 * Dividend row as returned from Google Sheets (derived THB/totals may be
 * absent and are always recomputed client-side during hydration).
 */
export type RawDividendRecord = Omit<
  DividendRecord,
  | 'grossAmountTHB'
  | 'whtAmountTHB'
  | 'netAmountTHB'
  | 'totalRemittedUSD'
  | 'remainingToRemitUSD'
  | 'remittances'
> & {
  grossAmountTHB?: number;
  whtAmountTHB?: number;
  netAmountTHB?: number;
  totalRemittedUSD?: number;
  remainingToRemitUSD?: number;
  remittances?: DividendRemittance[];
};

/**
 * Dividend remittance row as returned from Google Sheets (derived THB/WHT
 * credit fields may be absent and are recomputed client-side during hydration).
 */
export type RawDividendRemittance = Omit<
  DividendRemittance,
  'remitTHB' | 'reportableIncomeTHB' | 'whtCreditTHB'
> & {
  remitTHB?: number;
  reportableIncomeTHB?: number;
  whtCreditTHB?: number;
};

export interface BootstrapData {
  trades: TradeTransaction[];
  remittances: RemittanceRecord[];
  saleMetadata: SaleMetadata[];
  dividends: RawDividendRecord[];
  dividendRemits: RawDividendRemittance[];
  yearLocks: Record<number, YearLockRecord>;
}

export const RPC_ACTIONS = {
  AUTH_SIGNUP: 'auth.signup',
  AUTH_LOGIN: 'auth.login',
  AUTH_ME: 'auth.me',
  AUTH_LOGOUT: 'auth.logout',
  AUTH_CHANGE_PASSWORD: 'auth.changePassword',
  AUTH_RESET_PASSWORD: 'auth.resetPassword',
  BOOTSTRAP_LOAD_ALL: 'bootstrap.loadAll',
  TRADES_CREATE: 'trades.create',
  TRADES_UPDATE: 'trades.update',
  TRADES_DELETE: 'trades.delete',
  TRADES_IMPORT_BULK: 'trades.importBulk',
  TRADES_CLEAR_ALL: 'trades.clearAll',
  REMITTANCES_CREATE: 'remittances.create',
  REMITTANCES_UPDATE: 'remittances.update',
  REMITTANCES_DELETE: 'remittances.delete',
  REMITTANCES_SET_DOC_REF: 'remittances.setDocRef',
  SALE_META_UPSERT: 'saleMeta.upsert',
  DIVIDENDS_CREATE: 'dividends.create',
  DIVIDENDS_UPDATE: 'dividends.update',
  DIVIDENDS_DELETE: 'dividends.delete',
  DIVIDENDS_IMPORT_BULK: 'dividends.importBulk',
  DIVIDENDS_CLEAR_ALL: 'dividends.clearAll',
  DIVIDEND_REMITS_CREATE: 'dividendRemits.create',
  DIVIDEND_REMITS_DELETE: 'dividendRemits.delete',
  DIVIDEND_REMITS_SET_DOC_REF: 'dividendRemits.setDocRef',
  YEAR_LOCKS_LOCK: 'yearLocks.lock',
  YEAR_LOCKS_UNLOCK: 'yearLocks.unlock',
} as const;

export type RpcAction = (typeof RPC_ACTIONS)[keyof typeof RPC_ACTIONS];

export interface ApiClient {
  call<TData = unknown, TPayload = unknown>(
    action: string,
    payload?: TPayload,
    tokenOverride?: string | null,
  ): Promise<ApiResponse<TData>>;

  // Auth
  authSignup(payload: SignupPayload): Promise<ApiResponse<AuthSessionResponse>>;
  authLogin(payload: LoginPayload): Promise<ApiResponse<AuthSessionResponse>>;
  authMe(): Promise<ApiResponse<{ user: AuthUser }>>;
  authLogout(): Promise<ApiResponse<{ loggedOut: true }>>;
  authChangePassword(payload: ChangePasswordPayload): Promise<ApiResponse<{ changed: true }>>;
  authResetPassword(payload: ResetPasswordPayload): Promise<ApiResponse<{ reset: true }>>;

  // Bootstrap
  bootstrapLoadAll(): Promise<ApiResponse<BootstrapData>>;

  // Trades & Capital-Gain Remittances
  tradesCreate(trade: TradeTransaction): Promise<ApiResponse<unknown>>;
  tradesUpdate(trade: TradeTransaction): Promise<ApiResponse<unknown>>;
  tradesDelete(payload: { id: string }): Promise<ApiResponse<unknown>>;
  tradesImportBulk(payload: { trades: TradeTransaction[] }): Promise<ApiResponse<unknown>>;
  tradesClearAll(): Promise<ApiResponse<unknown>>;
  remittancesCreate(remittance: RemittanceRecord): Promise<ApiResponse<unknown>>;
  remittancesUpdate(remittance: RemittanceRecord): Promise<ApiResponse<unknown>>;
  remittancesDelete(payload: { id: string; sellTradeId: string }): Promise<ApiResponse<unknown>>;
  remittancesSetDocRef(payload: {
    id: string;
    sellTradeId: string;
    docRef?: string;
  }): Promise<ApiResponse<unknown>>;
  saleMetaUpsert(payload: SaleMetadata): Promise<ApiResponse<unknown>>;

  // Dividends & Dividend Remittances
  dividendsCreate(dividend: DividendRecord): Promise<ApiResponse<unknown>>;
  dividendsUpdate(dividend: DividendRecord): Promise<ApiResponse<unknown>>;
  dividendsDelete(payload: { id: string }): Promise<ApiResponse<unknown>>;
  dividendsImportBulk(payload: { dividends: DividendRecord[] }): Promise<ApiResponse<unknown>>;
  dividendsClearAll(): Promise<ApiResponse<unknown>>;
  dividendRemitsCreate(remittance: DividendRemittance): Promise<ApiResponse<unknown>>;
  dividendRemitsDelete(payload: {
    id: string;
    dividendId: string;
  }): Promise<ApiResponse<unknown>>;
  dividendRemitsSetDocRef(payload: {
    id: string;
    dividendId: string;
    docRef?: string;
  }): Promise<ApiResponse<unknown>>;

  // Filing Year Locks
  yearLocksLock(payload: {
    year: number;
    lockedAt: string;
    figures: FilingFigures;
  }): Promise<ApiResponse<unknown>>;
  yearLocksUnlock(payload: { year: number }): Promise<ApiResponse<unknown>>;
}
