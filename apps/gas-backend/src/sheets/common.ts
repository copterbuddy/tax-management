// ─── Google Sheets 8-Tab Schema & Row Serializers ────────────────────────────
// Single source of truth for tab names, exact column orders, Plain Text (@)
// date/ID column indexes, and defensive Date-to-YYYY-MM-DD normalization.

import { type TradeTransaction, type RemittanceRecord, type CountryCode } from '@tax/domain';
import type { SaleMetadata, YearLock } from '../types';

// ─── Tab Names & Schema Definitions ──────────────────────────────────────────

export const SHEET_NAMES = {
  USERS: 'users',
  SESSIONS: 'sessions',
  TRADES: 'trades',
  REMITTANCES: 'remittances',
  SALE_METADATA: 'sale_metadata',
  DIVIDENDS: 'dividends',
  DIVIDEND_REMITS: 'dividend_remits',
  YEAR_LOCKS: 'year_locks',
} as const;

export type SheetName = (typeof SHEET_NAMES)[keyof typeof SHEET_NAMES];

export interface SheetTabSchema {
  readonly name: SheetName;
  readonly headers: readonly string[];
  /** 1-based column indexes that MUST be formatted as Plain Text ('@'). */
  readonly plainTextColumns: readonly number[];
}

export const SHEET_SCHEMAS: Record<SheetName, SheetTabSchema> = {
  [SHEET_NAMES.USERS]: {
    name: SHEET_NAMES.USERS,
    headers: [
      'user_id',
      'email',
      'display_name',
      'password_hash',
      'password_salt',
      'role',
      'status',
      'created_at',
      'updated_at',
    ],
    plainTextColumns: [1, 2, 3, 4, 5, 8, 9],
  },
  [SHEET_NAMES.SESSIONS]: {
    name: SHEET_NAMES.SESSIONS,
    headers: ['token_hash', 'user_id', 'expires_at', 'revoked', 'created_at'],
    plainTextColumns: [1, 2, 3, 5],
  },
  [SHEET_NAMES.TRADES]: {
    name: SHEET_NAMES.TRADES,
    headers: [
      'id',
      'user_id',
      'date',
      'symbol',
      'type',
      'provider',
      'quantity',
      'price_usd',
      'gross_amount_usd',
      'commission_usd',
      'exchange_fee_usd',
      'taf_fee_usd',
      'commission_rebate_usd',
      'vat_usd',
      'notes',
      'updated_at',
    ],
    plainTextColumns: [1, 2, 3, 4, 15, 16],
  },
  [SHEET_NAMES.REMITTANCES]: {
    name: SHEET_NAMES.REMITTANCES,
    headers: [
      'id',
      'user_id',
      'sell_trade_id',
      'amount_usd',
      'remit_date',
      'fx_rate_thb',
      'notes',
      'doc_ref',
      'updated_at',
    ],
    plainTextColumns: [1, 2, 3, 5, 7, 8, 9],
  },
  [SHEET_NAMES.SALE_METADATA]: {
    name: SHEET_NAMES.SALE_METADATA,
    headers: ['sell_trade_id', 'user_id', 'reinvested_usd', 'note', 'updated_at'],
    plainTextColumns: [1, 2, 4, 5],
  },
  [SHEET_NAMES.DIVIDENDS]: {
    name: SHEET_NAMES.DIVIDENDS,
    headers: [
      'id',
      'user_id',
      'date',
      'symbol',
      'country',
      'gross_amount_usd',
      'wht_rate',
      'wht_amount_usd',
      'net_amount_usd',
      'dividend_fx_rate',
      'notes',
      'updated_at',
    ],
    plainTextColumns: [1, 2, 3, 4, 11, 12],
  },
  [SHEET_NAMES.DIVIDEND_REMITS]: {
    name: SHEET_NAMES.DIVIDEND_REMITS,
    headers: [
      'id',
      'user_id',
      'dividend_id',
      'amount_usd',
      'remit_date',
      'remit_fx_rate',
      'notes',
      'doc_ref',
      'updated_at',
    ],
    plainTextColumns: [1, 2, 3, 5, 7, 8, 9],
  },
  [SHEET_NAMES.YEAR_LOCKS]: {
    name: SHEET_NAMES.YEAR_LOCKS,
    headers: ['user_id', 'tax_year', 'locked_at', 'figures_json'],
    plainTextColumns: [1, 3, 4],
  },
};

export const ALL_SHEET_SCHEMAS: readonly SheetTabSchema[] = [
  SHEET_SCHEMAS[SHEET_NAMES.USERS],
  SHEET_SCHEMAS[SHEET_NAMES.SESSIONS],
  SHEET_SCHEMAS[SHEET_NAMES.TRADES],
  SHEET_SCHEMAS[SHEET_NAMES.REMITTANCES],
  SHEET_SCHEMAS[SHEET_NAMES.SALE_METADATA],
  SHEET_SCHEMAS[SHEET_NAMES.DIVIDENDS],
  SHEET_SCHEMAS[SHEET_NAMES.DIVIDEND_REMITS],
  SHEET_SCHEMAS[SHEET_NAMES.YEAR_LOCKS],
];

export const DEFAULT_TIME_ZONE = 'Asia/Bangkok';

// ─── Cell Normalization Helpers ──────────────────────────────────────────────

/**
 * Defensively normalize a Google Sheets cell into a YYYY-MM-DD date string.
 * Handles Date objects (auto-coerced by Sheets) using the spreadsheet timezone
 * to avoid UTC+7 off-by-one-day shifts, as well as ISO/slash date strings.
 */
export function normalizeDateCell(value: unknown, timeZone = DEFAULT_TIME_ZONE): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    if (typeof Utilities !== 'undefined' && typeof Utilities.formatDate === 'function') {
      return Utilities.formatDate(value, timeZone, 'yyyy-MM-dd');
    }
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(value);
    const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
    const month = parts.find((p) => p.type === 'month')?.value ?? '01';
    const day = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${year}-${month}-${day}`;
  }

  const raw = String(value ?? '').trim();
  if (!raw) return '';

  const isoMatch = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    return normalizeDateCell(parsed, timeZone);
  }
  return raw;
}

export function normalizeTimestampCell(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  return String(value ?? '').trim();
}

export function normalizeStringCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value);
}

export function escapeFormulaCell(value: string): string {
  if (!value) return value;
  if (/^[=+\-@]/.test(value) || /^'[=+\-@']/.test(value)) {
    return `'${value}`;
  }
  return value;
}

export function unescapeFormulaCell(value: string): string {
  if (!value) return value;
  if (/^'[=+\-@']/.test(value)) {
    return value.slice(1);
  }
  return value;
}

export function escapeOptionalFormulaCell(value: string | undefined): string {
  if (value === undefined || value === '') return '';
  return escapeFormulaCell(value);
}

export function normalizeTextCell(value: unknown): string {
  return unescapeFormulaCell(normalizeStringCell(value));
}

export function normalizeOptionalStringCell(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  const s = String(value);
  return s.length > 0 ? s : undefined;
}

export function normalizeOptionalTextCell(value: unknown): string | undefined {
  const s = normalizeOptionalStringCell(value);
  return s === undefined ? undefined : unescapeFormulaCell(s);
}

export function normalizeNumberCell(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value === '' || value === null || value === undefined) return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function normalizeOptionalNumberCell(value: unknown): number | undefined {
  if (value === '' || value === null || value === undefined) return undefined;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : undefined;
}

export function normalizeBooleanCell(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  const s = String(value ?? '')
    .trim()
    .toLowerCase();
  return s === 'true' || s === '1' || s === 'yes';
}

// ─── Persisted Row Wrapper Types (with userId + updatedAt) ───────────────────

export interface StoredTradeRow {
  userId: string;
  trade: TradeTransaction;
  updatedAt: string;
}

export interface StoredRemittanceRow {
  userId: string;
  remittance: RemittanceRecord;
  updatedAt: string;
}

export interface StoredSaleMetadataRow {
  userId: string;
  metadata: SaleMetadata;
  updatedAt: string;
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

export interface StoredDividendRow {
  userId: string;
  dividend: StoredDividendSource;
  updatedAt: string;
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

export interface StoredDividendRemitRow {
  userId: string;
  remit: StoredDividendRemitSource;
  updatedAt: string;
}

export interface StoredYearLockRow {
  userId: string;
  taxYear: number;
  lock: YearLock;
}
