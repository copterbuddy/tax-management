import type {
  DividendRecord,
  DividendRemittance,
  RemittanceRecord,
  TradeTransaction,
} from '@tax/domain';
import type {
  AuthActionMap,
  ChangePasswordPayload,
  LoginPayload,
  ResetPasswordPayload,
  SignupPayload,
} from './auth';
import type { BootstrapActionMap } from './bootstrap';
import type { ApiResponse } from './common';
import type {
  DividendDeletePayload,
  DividendImportBulkPayload,
  DividendRemitDeletePayload,
  DividendRemitSetDocRefPayload,
  DividendsActionMap,
} from './dividends';
import type { FilingActionMap, YearLockPayload, YearUnlockPayload } from './filing';
import type {
  RemittanceDeletePayload,
  RemittanceSetDocRefPayload,
  RemittancesActionMap,
} from './remittances';
import type {
  SaleMetaUpsertPayload,
  TradeDeletePayload,
  TradeImportBulkPayload,
  TradesActionMap,
} from './trades';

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

export type PublicActionName = 'auth.signup' | 'auth.login' | 'auth.resetPassword';

export type ProtectedActionName = Exclude<RpcAction, PublicActionName>;

export type ApiActionName = RpcAction;

export type ActionMap = AuthActionMap &
  BootstrapActionMap &
  TradesActionMap &
  RemittancesActionMap &
  DividendsActionMap &
  FilingActionMap;

export interface ApiClient {
  call<TData = unknown, TPayload = unknown>(
    action: string,
    payload?: TPayload,
    tokenOverride?: string | null,
  ): Promise<ApiResponse<TData>>;

  // Auth
  authSignup(payload: SignupPayload): Promise<ApiResponse<ActionMap['auth.signup']['res']>>;
  authLogin(payload: LoginPayload): Promise<ApiResponse<ActionMap['auth.login']['res']>>;
  authMe(): Promise<ApiResponse<ActionMap['auth.me']['res']>>;
  authLogout(): Promise<ApiResponse<ActionMap['auth.logout']['res']>>;
  authChangePassword(
    payload: ChangePasswordPayload,
  ): Promise<ApiResponse<ActionMap['auth.changePassword']['res']>>;
  authResetPassword(
    payload: ResetPasswordPayload,
  ): Promise<ApiResponse<ActionMap['auth.resetPassword']['res']>>;

  // Bootstrap
  bootstrapLoadAll(): Promise<ApiResponse<ActionMap['bootstrap.loadAll']['res']>>;

  // Trades & Capital-Gain Remittances
  tradesCreate(trade: TradeTransaction): Promise<ApiResponse<ActionMap['trades.create']['res']>>;
  tradesUpdate(trade: TradeTransaction): Promise<ApiResponse<ActionMap['trades.update']['res']>>;
  tradesDelete(
    payload: TradeDeletePayload,
  ): Promise<ApiResponse<ActionMap['trades.delete']['res']>>;
  tradesImportBulk(
    payload: TradeImportBulkPayload,
  ): Promise<ApiResponse<ActionMap['trades.importBulk']['res']>>;
  tradesClearAll(): Promise<ApiResponse<ActionMap['trades.clearAll']['res']>>;
  remittancesCreate(
    remittance: RemittanceRecord,
  ): Promise<ApiResponse<ActionMap['remittances.create']['res']>>;
  remittancesUpdate(
    remittance: RemittanceRecord,
  ): Promise<ApiResponse<ActionMap['remittances.update']['res']>>;
  remittancesDelete(
    payload: RemittanceDeletePayload,
  ): Promise<ApiResponse<ActionMap['remittances.delete']['res']>>;
  remittancesSetDocRef(
    payload: RemittanceSetDocRefPayload,
  ): Promise<ApiResponse<ActionMap['remittances.setDocRef']['res']>>;
  saleMetaUpsert(
    payload: SaleMetaUpsertPayload,
  ): Promise<ApiResponse<ActionMap['saleMeta.upsert']['res']>>;

  // Dividends & Dividend Remittances
  dividendsCreate(
    dividend: DividendRecord,
  ): Promise<ApiResponse<ActionMap['dividends.create']['res']>>;
  dividendsUpdate(
    dividend: DividendRecord,
  ): Promise<ApiResponse<ActionMap['dividends.update']['res']>>;
  dividendsDelete(
    payload: DividendDeletePayload,
  ): Promise<ApiResponse<ActionMap['dividends.delete']['res']>>;
  dividendsImportBulk(
    payload: DividendImportBulkPayload,
  ): Promise<ApiResponse<ActionMap['dividends.importBulk']['res']>>;
  dividendsClearAll(): Promise<ApiResponse<ActionMap['dividends.clearAll']['res']>>;
  dividendRemitsCreate(
    remittance: DividendRemittance,
  ): Promise<ApiResponse<ActionMap['dividendRemits.create']['res']>>;
  dividendRemitsDelete(
    payload: DividendRemitDeletePayload,
  ): Promise<ApiResponse<ActionMap['dividendRemits.delete']['res']>>;
  dividendRemitsSetDocRef(
    payload: DividendRemitSetDocRefPayload,
  ): Promise<ApiResponse<ActionMap['dividendRemits.setDocRef']['res']>>;

  // Filing Year Locks
  yearLocksLock(payload: YearLockPayload): Promise<ApiResponse<ActionMap['yearLocks.lock']['res']>>;
  yearLocksUnlock(
    payload: YearUnlockPayload,
  ): Promise<ApiResponse<ActionMap['yearLocks.unlock']['res']>>;
}
