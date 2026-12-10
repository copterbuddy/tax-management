// Minimal ambient declarations for Google Apps Script V8 runtime globals
// so gas-backend compiles strictly in tsc, ts-jest, and Vite without external @types/google-apps-script.

export interface GasRange {
  getValues(): unknown[][];
  setValues(values: unknown[][]): GasRange;
  setNumberFormat(numberFormat: string): GasRange;
  clearContent(): GasRange;
}

export interface GasSheet {
  getName(): string;
  getLastRow(): number;
  getLastColumn(): number;
  getMaxRows(): number;
  getRange(row: number, column: number, numRows?: number, numColumns?: number): GasRange;
  appendRow(rowContents: unknown[]): GasSheet;
  deleteRow(rowPosition: number): GasSheet;
  deleteRows(rowPosition: number, howMany: number): void;
  clearContents(): GasSheet;
  setFrozenRows(rows: number): void;
}

export interface GasSpreadsheet {
  getSheetByName(name: string): GasSheet | null;
  insertSheet(sheetName: string): GasSheet;
  getSpreadsheetTimeZone(): string;
}

export interface GasSpreadsheetAppStatic {
  openById(id: string): GasSpreadsheet;
}

export interface GasLock {
  tryLock(timeoutInMillis: number): boolean;
  waitLock(timeoutInMillis: number): void;
  releaseLock(): void;
}

export interface GasLockServiceStatic {
  getScriptLock(): GasLock;
}

export interface GasCache {
  get(key: string): string | null;
  put(key: string, value: string, expirationInSeconds?: number): void;
  remove(key: string): void;
  removeAll(keys: string[]): void;
}

export interface GasCacheServiceStatic {
  getScriptCache(): GasCache;
}

export interface GasProperties {
  getProperty(key: string): string | null;
  setProperty(key: string, value: string): GasProperties;
}

export interface GasPropertiesServiceStatic {
  getScriptProperties(): GasProperties;
}

export interface GasHtmlOutput {
  setTitle(title: string): GasHtmlOutput;
  addMetaTag(name: string, content: string): GasHtmlOutput;
  setXFrameOptionsMode(mode: unknown): GasHtmlOutput;
}

export interface GasHtmlServiceStatic {
  XFrameOptionsMode: {
    ALLOWALL: unknown;
    IFRAME: unknown;
  };
  createHtmlOutputFromFile(filename: string): GasHtmlOutput;
}

export interface GasUtilitiesStatic {
  DigestAlgorithm: {
    SHA_256: unknown;
  };
  Charset: {
    UTF_8: unknown;
  };
  computeDigest(algorithm: unknown, value: string | number[], charset?: unknown): number[];
  computeHmacSha256Signature(
    value: string | number[],
    key: string | number[],
    charset?: unknown,
  ): number[];
  getUuid(): string;
  formatDate(date: Date, timeZone: string, format: string): string;
}

export interface GasSessionStatic {
  getScriptTimeZone(): string;
}

declare global {
  const SpreadsheetApp: GasSpreadsheetAppStatic;
  const LockService: GasLockServiceStatic;
  const CacheService: GasCacheServiceStatic;
  const PropertiesService: GasPropertiesServiceStatic;
  const HtmlService: GasHtmlServiceStatic;
  const Utilities: GasUtilitiesStatic;
  const Session: GasSessionStatic;
  const __GAS_SHEET_ID__: string | undefined;
}
