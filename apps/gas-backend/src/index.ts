// ─── Google Apps Script Entry Points ─────────────────────────────────────────
// Bundled into gas-deploy/server.js with top-level global wrappers for
// doGet(), api(req), and setupSheets().

import type {} from './gasGlobals';
import { AuthService } from './authService';
import { GasCryptoProvider } from './crypto';
import { LedgerService } from './ledgerService';
import { createApiRouter } from './router';
import {
  GasCacheProvider,
  GasConfigProvider,
  GasLockProvider,
  GasSheetStore,
  type SetupSheetsResult,
} from './sheetRepo';
import type { ApiResponse } from './types';

function createGasRuntimeRouter() {
  const config = new GasConfigProvider();
  const store = new GasSheetStore(config);
  const lock = new GasLockProvider();
  const cache = new GasCacheProvider();
  const crypto = new GasCryptoProvider();

  const auth = new AuthService({ store, lock, cache, crypto, config });
  const ledger = new LedgerService({ store, lock });
  return createApiRouter({ auth, ledger });
}

export function doGet() {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('Tax Management')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

export function api(requestJson: unknown): ApiResponse {
  const handle = createGasRuntimeRouter();
  return handle(requestJson);
}

export function setupSheets(): SetupSheetsResult {
  const config = new GasConfigProvider();
  const store = new GasSheetStore(config);
  return store.setupSheets();
}
