// ─── Environment-Aware API Client ───────────────────────────────────────────
// Routes RPC requests to Google Apps Script (`google.script.run.api`) when
// running inside GAS, and falls back to `LocalApiClient` for local dev / Jest.

import {
  STORAGE_KEYS,
  STORAGE_KEYS_DIVIDEND,
  STORAGE_KEYS_YEAR_LOCKS,
} from '@/shared/config/constants';
import type {
  DividendRecord,
  DividendRemittance,
  RealizedGainResult,
  RemittanceRecord,
  TradeTransaction,
} from '@tax/domain';
import type { FilingFigures } from '@tax/domain';
import { getStoredToken } from './tokenStorage';
import {
  RPC_ACTIONS,
  type ActionMap,
  type ApiClient,
  type ApiRequest,
  type ApiResponse,
  type AuthSessionResponse,
  type AuthUser,
  type BootstrapData,
  type ChangePasswordPayload,
  type LoginPayload,
  type ResetPasswordPayload,
  type SaleMetadata,
  type SignupPayload,
  type YearLockRecord,
} from './apiTypes';

// ─── GAS Runtime Detection ──────────────────────────────────────────────────

interface GasScriptRunner {
  withSuccessHandler(handler: (result: unknown) => void): GasScriptRunner;
  withFailureHandler(handler: (error: unknown) => void): GasScriptRunner;
  api(request: ApiRequest): void;
}

/**
 * Returns true only when executing inside Google Apps Script HTML Service
 * with the global `api` RPC function exposed on `window.google.script.run`.
 */
export function isGasRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    Boolean((window as any).google?.script?.run?.api)
  );
}

function getGasRunner(): GasScriptRunner | null {
  if (!isGasRuntime()) return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (window as any).google.script.run as GasScriptRunner;
}

function normalizeGasResponse<TData>(raw: unknown): ApiResponse<TData> {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return {
        ok: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Invalid JSON response from GAS backend',
        },
      };
    }
  }

  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && 'ok' in parsed) {
    const obj = parsed as Record<string, unknown>;
    if (obj.ok === true && 'data' in obj) {
      return obj as unknown as ApiResponse<TData>;
    }
    if (
      obj.ok === false &&
      obj.error &&
      typeof obj.error === 'object' &&
      !Array.isArray(obj.error) &&
      typeof (obj.error as Record<string, unknown>).code === 'string' &&
      typeof (obj.error as Record<string, unknown>).message === 'string'
    ) {
      return obj as unknown as ApiResponse<TData>;
    }
  }

  return {
    ok: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Malformed response from GAS backend',
    },
  };
}

// ─── Base Abstract Helper ───────────────────────────────────────────────────

abstract class BaseApiClient implements ApiClient {
  abstract call<TData = unknown, TPayload = unknown>(
    action: string,
    payload?: TPayload,
    tokenOverride?: string | null,
  ): Promise<ApiResponse<TData>>;

  authSignup(payload: SignupPayload): Promise<ApiResponse<AuthSessionResponse>> {
    return this.call<AuthSessionResponse, SignupPayload>(RPC_ACTIONS.AUTH_SIGNUP, payload, null);
  }

  authLogin(payload: LoginPayload): Promise<ApiResponse<AuthSessionResponse>> {
    return this.call<AuthSessionResponse, LoginPayload>(RPC_ACTIONS.AUTH_LOGIN, payload, null);
  }

  authMe(): Promise<ApiResponse<{ user: AuthUser }>> {
    return this.call<{ user: AuthUser }>(RPC_ACTIONS.AUTH_ME, {});
  }

  authLogout(): Promise<ApiResponse<{ loggedOut: true }>> {
    return this.call<{ loggedOut: true }>(RPC_ACTIONS.AUTH_LOGOUT, {});
  }

  authChangePassword(payload: ChangePasswordPayload): Promise<ApiResponse<{ changed: true }>> {
    return this.call<{ changed: true }, ChangePasswordPayload>(
      RPC_ACTIONS.AUTH_CHANGE_PASSWORD,
      payload,
    );
  }

  authResetPassword(payload: ResetPasswordPayload): Promise<ApiResponse<{ reset: true }>> {
    return this.call<{ reset: true }, ResetPasswordPayload>(
      RPC_ACTIONS.AUTH_RESET_PASSWORD,
      payload,
      null,
    );
  }

  bootstrapLoadAll(): Promise<ApiResponse<BootstrapData>> {
    return this.call<BootstrapData>(RPC_ACTIONS.BOOTSTRAP_LOAD_ALL, {});
  }

  tradesCreate(trade: TradeTransaction): Promise<ApiResponse<ActionMap['trades.create']['res']>> {
    return this.call(RPC_ACTIONS.TRADES_CREATE, trade);
  }

  tradesUpdate(trade: TradeTransaction): Promise<ApiResponse<ActionMap['trades.update']['res']>> {
    return this.call(RPC_ACTIONS.TRADES_UPDATE, trade);
  }

  tradesDelete(payload: { id: string }): Promise<ApiResponse<ActionMap['trades.delete']['res']>> {
    return this.call(RPC_ACTIONS.TRADES_DELETE, payload);
  }

  tradesImportBulk(payload: {
    trades: TradeTransaction[];
  }): Promise<ApiResponse<ActionMap['trades.importBulk']['res']>> {
    return this.call(RPC_ACTIONS.TRADES_IMPORT_BULK, payload);
  }

  tradesClearAll(): Promise<ApiResponse<ActionMap['trades.clearAll']['res']>> {
    return this.call(RPC_ACTIONS.TRADES_CLEAR_ALL, {});
  }

  remittancesCreate(
    remittance: RemittanceRecord,
  ): Promise<ApiResponse<ActionMap['remittances.create']['res']>> {
    return this.call(RPC_ACTIONS.REMITTANCES_CREATE, remittance);
  }

  remittancesUpdate(
    remittance: RemittanceRecord,
  ): Promise<ApiResponse<ActionMap['remittances.update']['res']>> {
    return this.call(RPC_ACTIONS.REMITTANCES_UPDATE, remittance);
  }

  remittancesDelete(payload: {
    id: string;
    sellTradeId: string;
  }): Promise<ApiResponse<ActionMap['remittances.delete']['res']>> {
    return this.call(RPC_ACTIONS.REMITTANCES_DELETE, payload);
  }

  remittancesSetDocRef(payload: {
    id: string;
    sellTradeId: string;
    docRef?: string;
  }): Promise<ApiResponse<ActionMap['remittances.setDocRef']['res']>> {
    return this.call(RPC_ACTIONS.REMITTANCES_SET_DOC_REF, payload);
  }

  saleMetaUpsert(payload: SaleMetadata): Promise<ApiResponse<ActionMap['saleMeta.upsert']['res']>> {
    return this.call(RPC_ACTIONS.SALE_META_UPSERT, payload);
  }

  dividendsCreate(
    dividend: DividendRecord,
  ): Promise<ApiResponse<ActionMap['dividends.create']['res']>> {
    return this.call(RPC_ACTIONS.DIVIDENDS_CREATE, dividend);
  }

  dividendsUpdate(
    dividend: DividendRecord,
  ): Promise<ApiResponse<ActionMap['dividends.update']['res']>> {
    return this.call(RPC_ACTIONS.DIVIDENDS_UPDATE, dividend);
  }

  dividendsDelete(payload: {
    id: string;
  }): Promise<ApiResponse<ActionMap['dividends.delete']['res']>> {
    return this.call(RPC_ACTIONS.DIVIDENDS_DELETE, payload);
  }

  dividendsImportBulk(payload: {
    dividends: DividendRecord[];
  }): Promise<ApiResponse<ActionMap['dividends.importBulk']['res']>> {
    return this.call(RPC_ACTIONS.DIVIDENDS_IMPORT_BULK, payload);
  }

  dividendsClearAll(): Promise<ApiResponse<ActionMap['dividends.clearAll']['res']>> {
    return this.call(RPC_ACTIONS.DIVIDENDS_CLEAR_ALL, {});
  }

  dividendRemitsCreate(
    remittance: DividendRemittance,
  ): Promise<ApiResponse<ActionMap['dividendRemits.create']['res']>> {
    return this.call(RPC_ACTIONS.DIVIDEND_REMITS_CREATE, remittance);
  }

  dividendRemitsDelete(payload: {
    id: string;
    dividendId: string;
  }): Promise<ApiResponse<ActionMap['dividendRemits.delete']['res']>> {
    return this.call(RPC_ACTIONS.DIVIDEND_REMITS_DELETE, payload);
  }

  dividendRemitsSetDocRef(payload: {
    id: string;
    dividendId: string;
    docRef?: string;
  }): Promise<ApiResponse<ActionMap['dividendRemits.setDocRef']['res']>> {
    return this.call(RPC_ACTIONS.DIVIDEND_REMITS_SET_DOC_REF, payload);
  }

  yearLocksLock(payload: {
    year: number;
    lockedAt: string;
    figures: FilingFigures;
  }): Promise<ApiResponse<ActionMap['yearLocks.lock']['res']>> {
    return this.call(RPC_ACTIONS.YEAR_LOCKS_LOCK, payload);
  }

  yearLocksUnlock(payload: {
    year: number;
  }): Promise<ApiResponse<ActionMap['yearLocks.unlock']['res']>> {
    return this.call(RPC_ACTIONS.YEAR_LOCKS_UNLOCK, payload);
  }
}

// ─── GAS API Client ─────────────────────────────────────────────────────────

export const DEFAULT_GAS_TIMEOUT_MS = 30_000;

export class GasApiClient extends BaseApiClient {
  private readonly timeoutMs: number;

  constructor(timeoutMs = DEFAULT_GAS_TIMEOUT_MS) {
    super();
    this.timeoutMs = timeoutMs;
  }

  call<TData = unknown, TPayload = unknown>(
    action: string,
    payload?: TPayload,
    tokenOverride?: string | null,
  ): Promise<ApiResponse<TData>> {
    const runner = getGasRunner();
    if (!runner) {
      return Promise.resolve({
        ok: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Google Apps Script runtime is not available',
        },
      });
    }

    const token = tokenOverride !== undefined ? tokenOverride : getStoredToken();
    const request: ApiRequest<TPayload> = {
      action,
      token: token ?? null,
      payload: (payload ?? {}) as TPayload,
    };

    return new Promise<ApiResponse<TData>>((resolve) => {
      let settled = false;
      let timerId: ReturnType<typeof setTimeout> | null = null;
      const finish = (response: ApiResponse<TData>) => {
        if (settled) return;
        settled = true;
        if (timerId !== null) {
          clearTimeout(timerId);
          timerId = null;
        }
        resolve(response);
      };

      if (this.timeoutMs > 0) {
        timerId = setTimeout(() => {
          finish({
            ok: false,
            error: {
              code: 'INTERNAL_ERROR',
              message: `GAS RPC timed out after ${this.timeoutMs}ms`,
              details: { transport: true, timeout: true },
            },
          });
        }, this.timeoutMs);
      }

      try {
        runner
          .withSuccessHandler((raw: unknown) => {
            const normalized = normalizeGasResponse<TData>(raw);
            if ('error' in normalized) {
              console.error('[GasApiClient]', action, normalized.error);
            }
            finish(normalized);
          })
          .withFailureHandler((err: unknown) => {
            const message =
              err instanceof Error
                ? err.message
                : typeof err === 'string' && err.length > 0
                  ? err
                  : 'GAS RPC invocation failed';
            finish({
              ok: false,
              error: {
                code: 'INTERNAL_ERROR',
                message,
                details: { transport: true },
              },
            });
          })
          .api(request);
      } catch (err) {
        finish({
          ok: false,
          error: {
            code: 'INTERNAL_ERROR',
            message: err instanceof Error ? err.message : String(err),
            details: { transport: true },
          },
        });
      }
    });
  }
}

// ─── Local Fallback API Client ──────────────────────────────────────────────

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const LOCAL_DEV_USER: AuthUser = {
  userId: 'local-dev-user',
  email: 'local@dev.invalid',
  displayName: 'Local User',
  role: 'USER',
};

export class LocalApiClient extends BaseApiClient {
  async call<TData = unknown, TPayload = unknown>(
    action: string,
    payload?: TPayload,
  ): Promise<ApiResponse<TData>> {
    switch (action) {
      case RPC_ACTIONS.AUTH_SIGNUP: {
        const p = (payload ?? {}) as Partial<SignupPayload>;
        const user: AuthUser = {
          userId: 'local-dev-user',
          email: (p.email ?? LOCAL_DEV_USER.email).trim().toLowerCase(),
          displayName: p.displayName ?? LOCAL_DEV_USER.displayName,
          role: 'USER',
        };
        const result: AuthSessionResponse = {
          token: 'local-dev-token',
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          user,
        };
        return { ok: true, data: result as TData };
      }

      case RPC_ACTIONS.AUTH_LOGIN: {
        const p = (payload ?? {}) as Partial<LoginPayload>;
        const user: AuthUser = {
          userId: 'local-dev-user',
          email: (p.email ?? LOCAL_DEV_USER.email).trim().toLowerCase(),
          displayName: LOCAL_DEV_USER.displayName,
          role: 'USER',
        };
        const result: AuthSessionResponse = {
          token: 'local-dev-token',
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          user,
        };
        return { ok: true, data: result as TData };
      }

      case RPC_ACTIONS.AUTH_ME:
        return { ok: true, data: { user: LOCAL_DEV_USER } as TData };

      case RPC_ACTIONS.AUTH_LOGOUT:
        return { ok: true, data: { loggedOut: true } as TData };

      case RPC_ACTIONS.AUTH_CHANGE_PASSWORD:
        return { ok: true, data: { changed: true } as TData };

      case RPC_ACTIONS.AUTH_RESET_PASSWORD:
        return { ok: true, data: { reset: true } as TData };

      case RPC_ACTIONS.BOOTSTRAP_LOAD_ALL: {
        const trades = readJsonStorage<TradeTransaction[]>(STORAGE_KEYS.TRADES, []);
        const gains = readJsonStorage<RealizedGainResult[]>(STORAGE_KEYS.GAINS, []);
        const remittances: RemittanceRecord[] = gains.flatMap((g) => g.remittances ?? []);
        const saleMetadata: SaleMetadata[] = gains
          .filter((g) => (g.reinvestedUSD !== undefined && g.reinvestedUSD > 0) || Boolean(g.note))
          .map((g) => ({
            sellTradeId: g.sellTradeId,
            ...(g.reinvestedUSD !== undefined ? { reinvestedUSD: g.reinvestedUSD } : {}),
            ...(g.note ? { note: g.note } : {}),
          }));
        const dividends = readJsonStorage<DividendRecord[]>(STORAGE_KEYS_DIVIDEND.DIVIDENDS, []);
        const dividendRemits: DividendRemittance[] = dividends.flatMap((d) => d.remittances ?? []);
        const yearLocks = readJsonStorage<Record<number, YearLockRecord>>(
          STORAGE_KEYS_YEAR_LOCKS.LOCKS,
          {},
        );

        const data: BootstrapData = {
          trades,
          remittances,
          saleMetadata,
          dividends,
          dividendRemits,
          yearLocks,
        };
        return { ok: true, data: data as TData };
      }

      default:
        return { ok: true, data: (payload ?? {}) as TData };
    }
  }
}

// ─── Injectable Singleton ───────────────────────────────────────────────────

let customClient: ApiClient | null = null;
const defaultGasClient = new GasApiClient();
const defaultLocalClient = new LocalApiClient();

export function setApiClient(client: ApiClient): void {
  customClient = client;
}

export function resetApiClient(): void {
  customClient = null;
}

export function hasCustomApiClient(): boolean {
  return customClient !== null;
}

export function getApiClient(): ApiClient {
  if (customClient) return customClient;
  return isGasRuntime() ? defaultGasClient : defaultLocalClient;
}
