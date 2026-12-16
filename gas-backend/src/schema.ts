// ─── Google Sheets 8-Tab Schema & Row Serializers ────────────────────────────
// Single source of truth for tab names, exact column orders, Plain Text (@)
// date/ID column indexes, and defensive Date-to-YYYY-MM-DD normalization.

import { ApiError } from './types';
import { calculateWhtCredit } from '../../src/engine/dividendEngine';
import type {} from './gasGlobals';
import type {
  TradeTransaction,
  TradeType,
  ProviderType,
  RemittanceRecord,
  DividendRecord,
  DividendRemittance,
  CountryCode,
} from '../../src/types/trade';
import type { FilingFigures } from '../../src/engine/filingSummary';
import type {
  UserRecord,
  UserRole,
  UserStatus,
  SessionRecord,
  SaleMetadata,
  YearLock,
} from './types';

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
    const year = parts.find(p => p.type === 'year')?.value ?? '1970';
    const month = parts.find(p => p.type === 'month')?.value ?? '01';
    const day = parts.find(p => p.type === 'day')?.value ?? '01';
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
  const s = String(value ?? '').trim().toLowerCase();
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

// ─── Users Serializers ───────────────────────────────────────────────────────

export function serializeUserRow(user: UserRecord): unknown[] {
  return [
    user.userId,
    user.email,
    escapeFormulaCell(user.displayName),
    user.passwordHash,
    user.passwordSalt,
    user.role,
    user.status,
    user.createdAt,
    user.updatedAt,
  ];
}

export function deserializeUserRow(row: unknown[]): UserRecord {
  const roleRaw = normalizeStringCell(row[5]).toUpperCase();
  const statusRaw = normalizeStringCell(row[6]).toUpperCase();
  return {
    userId: normalizeStringCell(row[0]),
    email: normalizeStringCell(row[1]).trim().toLowerCase(),
    displayName: normalizeTextCell(row[2]),
    passwordHash: normalizeStringCell(row[3]),
    passwordSalt: normalizeStringCell(row[4]),
    role: (roleRaw === 'ADMIN' ? 'ADMIN' : 'USER') as UserRole,
    status: (statusRaw === 'DISABLED' ? 'DISABLED' : 'ACTIVE') as UserStatus,
    createdAt: normalizeTimestampCell(row[7]),
    updatedAt: normalizeTimestampCell(row[8]),
  };
}

// ─── Sessions Serializers ────────────────────────────────────────────────────

export function serializeSessionRow(session: SessionRecord): unknown[] {
  return [
    session.tokenHash,
    session.userId,
    session.expiresAt,
    session.revoked,
    session.createdAt,
  ];
}

export function deserializeSessionRow(row: unknown[]): SessionRecord {
  return {
    tokenHash: normalizeStringCell(row[0]),
    userId: normalizeStringCell(row[1]),
    expiresAt: normalizeTimestampCell(row[2]),
    revoked: normalizeBooleanCell(row[3]),
    createdAt: normalizeTimestampCell(row[4]),
  };
}

// ─── Trades Serializers ──────────────────────────────────────────────────────

export function serializeTradeRow(
  userId: string,
  trade: TradeTransaction,
  updatedAt: string,
): unknown[] {
  return [
    trade.id,
    userId,
    trade.date,
    escapeFormulaCell(trade.symbol),
    trade.type,
    trade.provider,
    trade.quantity,
    trade.priceUSD,
    trade.grossAmountUSD ?? '',
    trade.commissionUSD,
    trade.exchangeFeeUSD,
    trade.tafFeeUSD,
    trade.commissionRebateUSD,
    trade.vatUSD,
    escapeOptionalFormulaCell(trade.notes),
    updatedAt,
  ];
}

export function deserializeTradeRow(
  row: unknown[],
  timeZone = DEFAULT_TIME_ZONE,
): StoredTradeRow {
  const grossAmountUSD = normalizeOptionalNumberCell(row[8]);
  const notes = normalizeOptionalTextCell(row[14]);

  const trade: TradeTransaction = {
    id: normalizeStringCell(row[0]),
    date: normalizeDateCell(row[2], timeZone),
    symbol: normalizeTextCell(row[3]),
    type: normalizeStringCell(row[4]) as TradeType,
    provider: normalizeStringCell(row[5]) as ProviderType,
    quantity: normalizeNumberCell(row[6]),
    priceUSD: normalizeNumberCell(row[7]),
    commissionUSD: normalizeNumberCell(row[9]),
    exchangeFeeUSD: normalizeNumberCell(row[10]),
    tafFeeUSD: normalizeNumberCell(row[11]),
    commissionRebateUSD: normalizeNumberCell(row[12]),
    vatUSD: normalizeNumberCell(row[13]),
  };
  if (grossAmountUSD !== undefined) trade.grossAmountUSD = grossAmountUSD;
  if (notes !== undefined) trade.notes = notes;

  return {
    userId: normalizeStringCell(row[1]),
    trade,
    updatedAt: normalizeTimestampCell(row[15]),
  };
}

// ─── Remittances Serializers ─────────────────────────────────────────────────

export function serializeRemittanceRow(
  userId: string,
  remittance: RemittanceRecord,
  updatedAt: string,
): unknown[] {
  return [
    remittance.id,
    userId,
    remittance.sellTradeId,
    remittance.amountUSD,
    remittance.remitDate,
    remittance.fxRateTHB,
    escapeOptionalFormulaCell(remittance.notes),
    escapeOptionalFormulaCell(remittance.docRef),
    updatedAt,
  ];
}

export function deserializeRemittanceRow(
  row: unknown[],
  timeZone = DEFAULT_TIME_ZONE,
): StoredRemittanceRow {
  const notes = normalizeOptionalTextCell(row[6]);
  const docRef = normalizeOptionalTextCell(row[7]);

  const remittance: RemittanceRecord = {
    id: normalizeStringCell(row[0]),
    sellTradeId: normalizeStringCell(row[2]),
    amountUSD: normalizeNumberCell(row[3]),
    remitDate: normalizeDateCell(row[4], timeZone),
    fxRateTHB: normalizeNumberCell(row[5]),
  };
  if (notes !== undefined) remittance.notes = notes;
  if (docRef !== undefined) remittance.docRef = docRef;

  return {
    userId: normalizeStringCell(row[1]),
    remittance,
    updatedAt: normalizeTimestampCell(row[8]),
  };
}

// ─── Sale Metadata Serializers ───────────────────────────────────────────────

export function serializeSaleMetadataRow(
  userId: string,
  metadata: SaleMetadata,
  updatedAt: string,
): unknown[] {
  return [
    metadata.sellTradeId,
    userId,
    metadata.reinvestedUSD ?? '',
    escapeOptionalFormulaCell(metadata.note),
    updatedAt,
  ];
}

export function deserializeSaleMetadataRow(row: unknown[]): StoredSaleMetadataRow {
  const reinvestedUSD = normalizeOptionalNumberCell(row[2]);
  const note = normalizeOptionalTextCell(row[3]);

  const metadata: SaleMetadata = {
    sellTradeId: normalizeStringCell(row[0]),
  };
  if (reinvestedUSD !== undefined) metadata.reinvestedUSD = reinvestedUSD;
  if (note !== undefined) metadata.note = note;

  return {
    userId: normalizeStringCell(row[1]),
    metadata,
    updatedAt: normalizeTimestampCell(row[4]),
  };
}

// ─── Dividends Serializers ───────────────────────────────────────────────────

export function serializeDividendRow(
  userId: string,
  dividend: StoredDividendSource,
  updatedAt: string,
): unknown[] {
  return [
    dividend.id,
    userId,
    dividend.date,
    escapeFormulaCell(dividend.symbol),
    dividend.country,
    dividend.grossAmountUSD,
    dividend.whtRate,
    dividend.whtAmountUSD,
    dividend.netAmountUSD,
    dividend.dividendFxRate,
    escapeOptionalFormulaCell(dividend.notes),
    updatedAt,
  ];
}

export function deserializeDividendRow(
  row: unknown[],
  timeZone = DEFAULT_TIME_ZONE,
): StoredDividendRow {
  const notes = normalizeOptionalTextCell(row[10]);

  const dividend: StoredDividendSource = {
    id: normalizeStringCell(row[0]),
    date: normalizeDateCell(row[2], timeZone),
    symbol: normalizeTextCell(row[3]),
    country: normalizeStringCell(row[4]) as CountryCode,
    grossAmountUSD: normalizeNumberCell(row[5]),
    whtRate: normalizeNumberCell(row[6]),
    whtAmountUSD: normalizeNumberCell(row[7]),
    netAmountUSD: normalizeNumberCell(row[8]),
    dividendFxRate: normalizeNumberCell(row[9]),
  };
  if (notes !== undefined) dividend.notes = notes;

  return {
    userId: normalizeStringCell(row[1]),
    dividend,
    updatedAt: normalizeTimestampCell(row[11]),
  };
}

// ─── Dividend Remittances Serializers ────────────────────────────────────────

export function serializeDividendRemitRow(
  userId: string,
  remit: StoredDividendRemitSource,
  updatedAt: string,
): unknown[] {
  return [
    remit.id,
    userId,
    remit.dividendId,
    remit.amountUSD,
    remit.remitDate,
    remit.remitFxRate,
    escapeOptionalFormulaCell(remit.notes),
    escapeOptionalFormulaCell(remit.docRef),
    updatedAt,
  ];
}

export function deserializeDividendRemitRow(
  row: unknown[],
  timeZone = DEFAULT_TIME_ZONE,
): StoredDividendRemitRow {
  const notes = normalizeOptionalTextCell(row[6]);
  const docRef = normalizeOptionalTextCell(row[7]);

  const remit: StoredDividendRemitSource = {
    id: normalizeStringCell(row[0]),
    dividendId: normalizeStringCell(row[2]),
    amountUSD: normalizeNumberCell(row[3]),
    remitDate: normalizeDateCell(row[4], timeZone),
    remitFxRate: normalizeNumberCell(row[5]),
  };
  if (notes !== undefined) remit.notes = notes;
  if (docRef !== undefined) remit.docRef = docRef;

  return {
    userId: normalizeStringCell(row[1]),
    remit,
    updatedAt: normalizeTimestampCell(row[8]),
  };
}

// ─── Dividend Hydration Helpers ──────────────────────────────────────────────

export function hydrateDividendRemittance(
  remit: StoredDividendRemitSource,
  parent: StoredDividendSource,
  remainingNetUSD = parent.netAmountUSD,
): DividendRemittance {
  const remitTHB = remit.amountUSD * remit.remitFxRate;
  const whtCreditTHB = calculateWhtCredit(
    remit.amountUSD,
    parent.netAmountUSD,
    parent.whtAmountUSD,
    remit.remitFxRate,
    remainingNetUSD,
  );

  const result: DividendRemittance = {
    id: remit.id,
    dividendId: remit.dividendId,
    amountUSD: remit.amountUSD,
    remitDate: remit.remitDate,
    remitFxRate: remit.remitFxRate,
    remitTHB,
    reportableIncomeTHB: remitTHB,
    whtCreditTHB,
  };
  if (remit.notes !== undefined) result.notes = remit.notes;
  if (remit.docRef !== undefined) result.docRef = remit.docRef;
  return result;
}

export function hydrateDividendRecord(
  dividend: StoredDividendSource,
  remits: StoredDividendRemitSource[],
): DividendRecord {
  const sortedSources = [...remits].sort((a, b) => a.remitDate.localeCompare(b.remitDate));
  let remittedSoFar = 0;
  const hydratedRemits = sortedSources.map(r => {
    const remainingBefore = Math.max(0, dividend.netAmountUSD - remittedSoFar);
    remittedSoFar += r.amountUSD;
    return hydrateDividendRemittance(r, dividend, remainingBefore);
  });

  const totalRemittedUSD = hydratedRemits.reduce((sum, r) => sum + r.amountUSD, 0);

  const record: DividendRecord = {
    id: dividend.id,
    date: dividend.date,
    symbol: dividend.symbol,
    country: dividend.country,
    grossAmountUSD: dividend.grossAmountUSD,
    whtRate: dividend.whtRate,
    whtAmountUSD: dividend.whtAmountUSD,
    netAmountUSD: dividend.netAmountUSD,
    dividendFxRate: dividend.dividendFxRate,
    grossAmountTHB: dividend.grossAmountUSD * dividend.dividendFxRate,
    whtAmountTHB: dividend.whtAmountUSD * dividend.dividendFxRate,
    netAmountTHB: dividend.netAmountUSD * dividend.dividendFxRate,
    totalRemittedUSD,
    remainingToRemitUSD: Math.max(0, dividend.netAmountUSD - totalRemittedUSD),
    remittances: hydratedRemits,
  };
  if (dividend.notes !== undefined) record.notes = dividend.notes;
  return record;
}

// ─── Year Locks Serializers ──────────────────────────────────────────────────

export function serializeYearLockRow(
  userId: string,
  taxYear: number,
  lock: YearLock,
): unknown[] {
  return [userId, taxYear, lock.lockedAt, JSON.stringify(lock.figures)];
}

export function deserializeYearLockRow(row: unknown[]): StoredYearLockRow {
  const figuresRaw = normalizeStringCell(row[3]).trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(figuresRaw);
  } catch {
    throw new ApiError('INTERNAL_ERROR', 'Corrupt year_locks.figures_json: invalid JSON');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new ApiError('INTERNAL_ERROR', 'Corrupt year_locks.figures_json: expected JSON object');
  }
  const obj = parsed as Record<string, unknown>;
  const reqFields = [
    'year',
    'dividendGrossTHB',
    'dividendCreditTHB',
    'capitalGainTHB',
    'totalAssessableTHB',
    'remittedUSD',
  ] as const;
  for (const key of reqFields) {
    if (typeof obj[key] !== 'number' || !Number.isFinite(obj[key] as number)) {
      throw new ApiError(
        'INTERNAL_ERROR',
        `Corrupt year_locks.figures_json: invalid numeric field "${key}"`,
      );
    }
  }
  const figures: FilingFigures = {
    year: obj.year as number,
    dividendGrossTHB: obj.dividendGrossTHB as number,
    dividendCreditTHB: obj.dividendCreditTHB as number,
    capitalGainTHB: obj.capitalGainTHB as number,
    totalAssessableTHB: obj.totalAssessableTHB as number,
    remittedUSD: obj.remittedUSD as number,
  };

  return {
    userId: normalizeStringCell(row[0]),
    taxYear: normalizeNumberCell(row[1]),
    lock: {
      lockedAt: normalizeTimestampCell(row[2]),
      figures,
    },
  };
}
