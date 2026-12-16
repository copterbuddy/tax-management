// ─── Sheet Store, Lock, Cache & Config Providers ─────────────────────────────
// Abstracts Google Apps Script services (SpreadsheetApp, LockService,
// CacheService, PropertiesService) behind testable interfaces with full
// in-memory implementations for Jest unit testing.

import type { GasSheet, GasSpreadsheet } from './gasGlobals';
import {
  ALL_SHEET_SCHEMAS,
  DEFAULT_TIME_ZONE,
  SHEET_SCHEMAS,
  type SheetName,
} from './schema';
import { ApiError } from './types';

export const DEFAULT_LOCK_TIMEOUT_MS = 10_000;

// ─── Interfaces ──────────────────────────────────────────────────────────────

export interface SetupSheetsResult {
  created: SheetName[];
  existing: SheetName[];
}

export interface SheetStore {
  getTimeZone(): string;
  setupSheets(): SetupSheetsResult;
  readAllRows(sheetName: SheetName): unknown[][];
  appendRows(sheetName: SheetName, rows: unknown[][]): void;
  updateRowAt(sheetName: SheetName, dataRowIndex: number, row: unknown[]): void;
  deleteRowIndices(sheetName: SheetName, dataRowIndices: number[]): void;
  replaceAllRows(sheetName: SheetName, rows: unknown[][]): void;
}

export interface LockProvider {
  withLock<T>(fn: () => T, timeoutMs?: number): T;
}

export interface CacheProvider {
  get(key: string): string | null;
  put(key: string, value: string, ttlSeconds: number): void;
  remove(key: string): void;
  removeAll(keys: string[]): void;
}

export interface ConfigProvider {
  getProperty(key: string): string | null;
}

// ─── Google Apps Script Implementations ──────────────────────────────────────

export class GasConfigProvider implements ConfigProvider {
  getProperty(key: string): string | null {
    return PropertiesService.getScriptProperties().getProperty(key);
  }
}

export class GasLockProvider implements LockProvider {
  withLock<T>(fn: () => T, timeoutMs = DEFAULT_LOCK_TIMEOUT_MS): T {
    const lock = LockService.getScriptLock();
    const acquired = lock.tryLock(timeoutMs);
    if (!acquired) {
      throw new ApiError(
        'LOCK_TIMEOUT',
        'Could not acquire script lock within timeout window. Please retry.',
      );
    }
    try {
      return fn();
    } finally {
      lock.releaseLock();
    }
  }
}

export class GasCacheProvider implements CacheProvider {
  get(key: string): string | null {
    return CacheService.getScriptCache().get(key);
  }

  put(key: string, value: string, ttlSeconds: number): void {
    // GAS CacheService max expiration is 21600s (6 hours)
    const clamped = Math.max(1, Math.min(21_600, Math.floor(ttlSeconds)));
    CacheService.getScriptCache().put(key, value, clamped);
  }

  remove(key: string): void {
    CacheService.getScriptCache().remove(key);
  }

  removeAll(keys: string[]): void {
    if (keys.length === 0) return;
    CacheService.getScriptCache().removeAll(keys);
  }
}

export class GasSheetStore implements SheetStore {
  private spreadsheet: GasSpreadsheet | null = null;
  private readonly explicitSpreadsheetId?: string;

  constructor(_config: ConfigProvider = new GasConfigProvider(), spreadsheetId?: string) {
    this.explicitSpreadsheetId = spreadsheetId;
  }

  private getSpreadsheet(): GasSpreadsheet {
    if (this.spreadsheet) return this.spreadsheet;
    const sheetId =
      this.explicitSpreadsheetId ??
      (typeof __GAS_SHEET_ID__ !== 'undefined' ? __GAS_SHEET_ID__ : '');
    if (!sheetId || !sheetId.trim()) {
      throw new ApiError(
        'INTERNAL_ERROR',
        'Spreadsheet ID is not configured at build time (GAS_SHEET_ID).',
      );
    }
    this.spreadsheet = SpreadsheetApp.openById(sheetId.trim());
    return this.spreadsheet;
  }

  private getSheet(sheetName: SheetName): GasSheet {
    const ss = this.getSpreadsheet();
    const sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      throw new ApiError(
        'INTERNAL_ERROR',
        `Sheet tab "${sheetName}" is missing. Run setupSheets() first.`,
      );
    }
    return sheet;
  }

  private assertHeadersAligned(sheet: GasSheet, sheetName: SheetName): void {
    if (typeof sheet.getRange !== 'function') return;
    if (sheet.getLastRow() < 1) return;
    const expected = SHEET_SCHEMAS[sheetName].headers;
    const actual = sheet.getRange(1, 1, 1, expected.length).getValues()[0] ?? [];
    for (let i = 0; i < expected.length; i++) {
      const col = String(actual[i] ?? '').trim();
      if (col !== expected[i]) {
        throw new ApiError(
          'INTERNAL_ERROR',
          `Header mismatch in sheet "${sheetName}" column ${i + 1}: expected "${expected[i]}", got "${col}"`,
        );
      }
    }
  }

  private applyPlainTextFormat(
    sheet: GasSheet,
    sheetName: SheetName,
    startRow: number,
    numRows: number,
  ): void {
    if (numRows <= 0) return;
    const schema = SHEET_SCHEMAS[sheetName];
    for (const colIndex of schema.plainTextColumns) {
      sheet.getRange(startRow, colIndex, numRows, 1).setNumberFormat('@');
    }
  }

  getTimeZone(): string {
    try {
      return this.getSpreadsheet().getSpreadsheetTimeZone() || DEFAULT_TIME_ZONE;
    } catch {
      return DEFAULT_TIME_ZONE;
    }
  }

  setupSheets(): SetupSheetsResult {
    const ss = this.getSpreadsheet();
    const created: SheetName[] = [];
    const existing: SheetName[] = [];

    for (const schema of ALL_SHEET_SCHEMAS) {
      let sheet = ss.getSheetByName(schema.name);
      if (!sheet) {
        sheet = ss.insertSheet(schema.name);
        created.push(schema.name);
      } else {
        existing.push(schema.name);
      }

      // Only write headers if row 1 is completely empty (idempotent)
      if (sheet.getLastRow() === 0) {
        sheet
          .getRange(1, 1, 1, schema.headers.length)
          .setValues([[...schema.headers]]);
        sheet.setFrozenRows(1);
      } else {
        this.assertHeadersAligned(sheet, schema.name);
      }

      // Apply Plain Text ('@') formatting to date & ID columns from row 2 downwards
      const maxRows = Math.max(sheet.getMaxRows(), 2);
      const dataRowCapacity = maxRows - 1;
      if (dataRowCapacity > 0) {
        this.applyPlainTextFormat(sheet, schema.name, 2, dataRowCapacity);
      }
    }

    return { created, existing };
  }

  readAllRows(sheetName: SheetName): unknown[][] {
    const sheet = this.getSheet(sheetName);
    this.assertHeadersAligned(sheet, sheetName);
    const lastRow = sheet.getLastRow();
    if (lastRow <= 1) return [];
    const colCount = SHEET_SCHEMAS[sheetName].headers.length;
    return sheet
      .getRange(2, 1, lastRow - 1, colCount)
      .getValues()
      .filter(row => row.some(cell => cell !== '' && cell !== null && cell !== undefined));
  }

  appendRows(sheetName: SheetName, rows: unknown[][]): void {
    if (rows.length === 0) return;
    const sheet = this.getSheet(sheetName);
    this.assertHeadersAligned(sheet, sheetName);
    const colCount = SHEET_SCHEMAS[sheetName].headers.length;
    const startRow = Math.max(sheet.getLastRow() + 1, 2);
    // Format as Plain Text BEFORE setValues so YYYY-MM-DD strings are never coerced to Date
    this.applyPlainTextFormat(sheet, sheetName, startRow, rows.length);
    sheet.getRange(startRow, 1, rows.length, colCount).setValues(rows);
  }

  updateRowAt(sheetName: SheetName, dataRowIndex: number, row: unknown[]): void {
    if (dataRowIndex < 0) {
      throw new ApiError('INTERNAL_ERROR', `Invalid row index: ${dataRowIndex}`);
    }
    const sheet = this.getSheet(sheetName);
    this.assertHeadersAligned(sheet, sheetName);
    const colCount = SHEET_SCHEMAS[sheetName].headers.length;
    const sheetRow = dataRowIndex + 2;
    this.applyPlainTextFormat(sheet, sheetName, sheetRow, 1);
    sheet.getRange(sheetRow, 1, 1, colCount).setValues([row]);
  }

  deleteRowIndices(sheetName: SheetName, dataRowIndices: number[]): void {
    if (dataRowIndices.length === 0) return;
    const sheet = this.getSheet(sheetName);
    this.assertHeadersAligned(sheet, sheetName);
    const colCount = SHEET_SCHEMAS[sheetName].headers.length;
    const sortedDesc = [...new Set(dataRowIndices)].sort((a, b) => b - a);
    for (const idx of sortedDesc) {
      if (idx >= 0) {
        const sheetRow = idx + 2;
        if (sheet.getMaxRows() <= 2) {
          sheet.getRange(sheetRow, 1, 1, colCount).clearContent();
        } else {
          sheet.deleteRow(sheetRow);
        }
      }
    }
  }

  replaceAllRows(sheetName: SheetName, rows: unknown[][]): void {
    const sheet = this.getSheet(sheetName);
    this.assertHeadersAligned(sheet, sheetName);
    const colCount = SHEET_SCHEMAS[sheetName].headers.length;
    const existingLastRow = sheet.getLastRow();

    if (rows.length > 0) {
      this.applyPlainTextFormat(sheet, sheetName, 2, rows.length);
      sheet.getRange(2, 1, rows.length, colCount).setValues(rows);
    }
    const existingDataRows = Math.max(0, existingLastRow - 1);
    if (existingDataRows > rows.length) {
      sheet
        .getRange(2 + rows.length, 1, existingDataRows - rows.length, colCount)
        .clearContent();
    }
  }
}

// ─── In-Memory Implementations (for Jest Unit Tests) ─────────────────────────

interface InMemoryTab {
  headers: string[];
  rows: unknown[][];
  plainTextColumns: Set<number>;
}

export class InMemorySheetStore implements SheetStore {
  private readonly tabs = new Map<SheetName, InMemoryTab>();
  private readonly timeZone: string;

  constructor(options?: { autoSetup?: boolean; timeZone?: string }) {
    this.timeZone = options?.timeZone ?? DEFAULT_TIME_ZONE;
    if (options?.autoSetup !== false) {
      this.setupSheets();
    }
  }

  getTimeZone(): string {
    return this.timeZone;
  }

  hasSheet(sheetName: SheetName): boolean {
    return this.tabs.has(sheetName);
  }

  getHeaders(sheetName: SheetName): string[] | undefined {
    return this.tabs.get(sheetName)?.headers.slice();
  }

  getPlainTextColumns(sheetName: SheetName): number[] {
    const cols = this.tabs.get(sheetName)?.plainTextColumns;
    return cols ? Array.from(cols).sort((a, b) => a - b) : [];
  }

  setupSheets(): SetupSheetsResult {
    const created: SheetName[] = [];
    const existing: SheetName[] = [];

    for (const schema of ALL_SHEET_SCHEMAS) {
      let tab = this.tabs.get(schema.name);
      if (!tab) {
        tab = {
          headers: [...schema.headers],
          rows: [],
          plainTextColumns: new Set<number>(schema.plainTextColumns),
        };
        this.tabs.set(schema.name, tab);
        created.push(schema.name);
      } else {
        existing.push(schema.name);
        if (tab.headers.length === 0) {
          tab.headers = [...schema.headers];
        }
        for (const col of schema.plainTextColumns) {
          tab.plainTextColumns.add(col);
        }
      }
    }

    return { created, existing };
  }

  private requireTab(sheetName: SheetName): InMemoryTab {
    const tab = this.tabs.get(sheetName);
    if (!tab) {
      throw new ApiError(
        'INTERNAL_ERROR',
        `Sheet tab "${sheetName}" is missing. Run setupSheets() first.`,
      );
    }
    return tab;
  }

  readAllRows(sheetName: SheetName): unknown[][] {
    const tab = this.requireTab(sheetName);
    return tab.rows.map(r => [...r]);
  }

  appendRows(sheetName: SheetName, rows: unknown[][]): void {
    const tab = this.requireTab(sheetName);
    for (const row of rows) {
      tab.rows.push([...row]);
    }
  }

  updateRowAt(sheetName: SheetName, dataRowIndex: number, row: unknown[]): void {
    const tab = this.requireTab(sheetName);
    if (dataRowIndex < 0 || dataRowIndex >= tab.rows.length) {
      throw new ApiError('INTERNAL_ERROR', `Row index out of bounds: ${dataRowIndex}`);
    }
    tab.rows[dataRowIndex] = [...row];
  }

  deleteRowIndices(sheetName: SheetName, dataRowIndices: number[]): void {
    const tab = this.requireTab(sheetName);
    const toRemove = new Set(dataRowIndices);
    tab.rows = tab.rows.filter((_, idx) => !toRemove.has(idx));
  }

  replaceAllRows(sheetName: SheetName, rows: unknown[][]): void {
    const tab = this.requireTab(sheetName);
    tab.rows = rows.map(r => [...r]);
  }
}

export class InMemoryLockProvider implements LockProvider {
  public locked = false;
  public simulateTimeout = false;
  public acquireCount = 0;
  public releaseCount = 0;

  withLock<T>(fn: () => T, _timeoutMs = DEFAULT_LOCK_TIMEOUT_MS): T {
    if (this.simulateTimeout || this.locked) {
      throw new ApiError(
        'LOCK_TIMEOUT',
        'Could not acquire script lock within timeout window. Please retry.',
      );
    }
    this.locked = true;
    this.acquireCount += 1;
    try {
      return fn();
    } finally {
      this.locked = false;
      this.releaseCount += 1;
    }
  }
}

export class InMemoryCacheProvider implements CacheProvider {
  private readonly entries = new Map<string, { value: string; expiresAtMs: number }>();
  private readonly now: () => number;

  constructor(now: () => number = () => Date.now()) {
    this.now = now;
  }

  get(key: string): string | null {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (this.now() >= entry.expiresAtMs) {
      this.entries.delete(key);
      return null;
    }
    return entry.value;
  }

  put(key: string, value: string, ttlSeconds: number): void {
    this.entries.set(key, {
      value,
      expiresAtMs: this.now() + ttlSeconds * 1000,
    });
  }

  remove(key: string): void {
    this.entries.delete(key);
  }

  removeAll(keys: string[]): void {
    for (const key of keys) {
      this.entries.delete(key);
    }
  }

  size(): number {
    return this.entries.size;
  }
}

export class InMemoryConfigProvider implements ConfigProvider {
  private readonly props = new Map<string, string>();

  constructor(initial?: Record<string, string>) {
    if (initial) {
      for (const [k, v] of Object.entries(initial)) {
        this.props.set(k, v);
      }
    }
  }

  getProperty(key: string): string | null {
    return this.props.get(key) ?? null;
  }

  setProperty(key: string, value: string): void {
    this.props.set(key, value);
  }
}
