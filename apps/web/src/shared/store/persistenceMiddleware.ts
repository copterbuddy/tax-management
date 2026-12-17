import { createListenerMiddleware } from '@reduxjs/toolkit';
import type { UnknownAction } from '@reduxjs/toolkit';
import { STORAGE_KEY_REGISTRY, writeStorageJson } from '../lib/storage';

export interface PersistableRootState {
  trade?: {
    trades: unknown[];
    gains: unknown[];
  };
  dividend?: {
    records?: unknown[];
    dividends?: unknown[];
  };
  filing?: {
    locks?: Record<string, unknown>;
    yearLocks?: Record<string, unknown>;
  };
}

export interface PersistenceMiddlewareOptions {
  isGasRuntime?: () => boolean;
}

function defaultIsGasRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(
      (window as { google?: { script?: { run?: { api?: unknown } } } }).google?.script?.run?.api,
    )
  );
}

const SKIP_PERSIST_SUFFIXES = [
  '/hydrateTrades',
  '/resetTradeState',
  '/hydrateDividends',
  '/resetDividendState',
  '/hydrateLocks',
  '/resetFilingState',
];

function isPersistableMutation(action: UnknownAction, prefix: string): boolean {
  const type = typeof action.type === 'string' ? action.type : '';
  if (!type.startsWith(prefix)) return false;
  return !SKIP_PERSIST_SUFFIXES.some((suffix) => type.endsWith(suffix));
}

export function createPersistenceMiddleware(options: PersistenceMiddlewareOptions = {}) {
  const checkGasRuntime = options.isGasRuntime ?? defaultIsGasRuntime;
  const listenerMiddleware = createListenerMiddleware<PersistableRootState>();

  listenerMiddleware.startListening({
    predicate: (action) =>
      isPersistableMutation(action, 'trade/') ||
      isPersistableMutation(action, 'dividend/') ||
      isPersistableMutation(action, 'filing/'),
    effect: (action, listenerApi) => {
      if (checkGasRuntime()) return;
      const state = listenerApi.getState();
      const type = typeof action.type === 'string' ? action.type : '';

      if (type.startsWith('trade/') && state.trade) {
        writeStorageJson(STORAGE_KEY_REGISTRY.TRADES, state.trade.trades);
        writeStorageJson(STORAGE_KEY_REGISTRY.GAINS, state.trade.gains);
      } else if (type.startsWith('dividend/') && state.dividend) {
        const dividends = state.dividend.records ?? state.dividend.dividends ?? [];
        writeStorageJson(STORAGE_KEY_REGISTRY.DIVIDENDS, dividends);
      } else if (type.startsWith('filing/') && state.filing) {
        const locks = state.filing.locks ?? state.filing.yearLocks ?? {};
        writeStorageJson(STORAGE_KEY_REGISTRY.YEAR_LOCKS, locks);
      }
    },
  });

  return listenerMiddleware.middleware;
}

export const persistenceMiddleware = createPersistenceMiddleware();
