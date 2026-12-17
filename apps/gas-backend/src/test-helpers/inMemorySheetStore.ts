import { ALL_SHEET_SCHEMAS, DEFAULT_TIME_ZONE, type SheetName } from '../schema';
import { ApiError } from '../types';
import {
  DEFAULT_LOCK_TIMEOUT_MS,
  type CacheProvider,
  type ConfigProvider,
  type LockProvider,
  type PhysicalSheetRow,
  type SetupSheetsResult,
  type SheetStore,
} from '../sheetRepo';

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
    return this.readAllRowsWithRowNumbers(sheetName).map((entry) => entry.values);
  }

  readAllRowsWithRowNumbers(sheetName: SheetName): PhysicalSheetRow[] {
    const tab = this.requireTab(sheetName);
    const out: PhysicalSheetRow[] = [];
    for (let i = 0; i < tab.rows.length; i++) {
      const row = tab.rows[i];
      if (row.some((cell) => cell !== '' && cell !== null && cell !== undefined)) {
        out.push({ rowNumber: i + 2, values: [...row] });
      }
    }
    return out;
  }

  injectBlankRowForTest(sheetName: SheetName): void {
    const tab = this.requireTab(sheetName);
    tab.rows.push(new Array(tab.headers.length).fill(''));
  }

  appendRows(sheetName: SheetName, rows: unknown[][]): void {
    const tab = this.requireTab(sheetName);
    for (const row of rows) {
      tab.rows.push([...row]);
    }
  }

  updateRowAt(sheetName: SheetName, dataRowIndex: number, row: unknown[]): void {
    this.updatePhysicalRow(sheetName, dataRowIndex + 2, row);
  }

  updatePhysicalRow(sheetName: SheetName, rowNumber: number, row: unknown[]): void {
    const tab = this.requireTab(sheetName);
    const idx = rowNumber - 2;
    if (idx < 0 || idx >= tab.rows.length) {
      throw new ApiError('INTERNAL_ERROR', `Physical row out of bounds: ${rowNumber}`);
    }
    tab.rows[idx] = [...row];
  }

  deleteRowIndices(sheetName: SheetName, dataRowIndices: number[]): void {
    this.deletePhysicalRows(
      sheetName,
      dataRowIndices.map((idx) => idx + 2),
    );
  }

  deletePhysicalRows(sheetName: SheetName, rowNumbers: number[]): void {
    const tab = this.requireTab(sheetName);
    const toRemove = new Set(rowNumbers.map((rn) => rn - 2));
    tab.rows = tab.rows.filter((_, idx) => !toRemove.has(idx));
  }

  replaceAllRows(sheetName: SheetName, rows: unknown[][]): void {
    const tab = this.requireTab(sheetName);
    tab.rows = rows.map((r) => [...r]);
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
