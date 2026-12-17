import type {
  CountryCode,
  DividendRecord,
  DividendRemittance,
  FilingFigures,
  RemittanceRecord,
  TradeTransaction,
} from '@tax/domain';

export type ApiErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'VALIDATION_ERROR'
  | 'CONFLICT'
  | 'NOT_FOUND'
  | 'LOCK_TIMEOUT'
  | 'INTERNAL_ERROR';

export interface ApiErrorShape {
  code: ApiErrorCode;
  message: string;
  details?: Record<string, unknown>;
}

export class ContractValidationError extends Error {
  readonly code: ApiErrorCode = 'VALIDATION_ERROR';
  readonly details?: Record<string, unknown>;

  constructor(message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'ContractValidationError';
    this.details = details;
  }
}

export interface ApiRequest<TPayload = unknown> {
  action: string;
  token?: string | null;
  payload?: TPayload;
}

export type ApiResponse<TData = unknown> =
  { ok: true; data: TData } | { ok: false; error: ApiErrorShape };

export function isApiOk<TData>(res: ApiResponse<TData>): res is { ok: true; data: TData } {
  return res.ok === true;
}

export function isApiError<TData>(
  res: ApiResponse<TData>,
): res is { ok: false; error: ApiErrorShape } {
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
 * credit fields may be absent and are always recomputed client-side during hydration).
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

export interface StoredDividendSource {
  id: string;
  date: string;
  symbol: string;
  country: CountryCode;
  grossAmountUSD: number;
  whtRate: number;
  whtAmountUSD: number;
  netAmountUSD: number;
  dividendFxRate: number;
  notes?: string;
}

export interface StoredDividendRemitSource {
  id: string;
  dividendId: string;
  amountUSD: number;
  remitDate: string;
  remitFxRate: number;
  notes?: string;
  docRef?: string;
}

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
