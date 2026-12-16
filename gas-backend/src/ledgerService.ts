// ─── Ledger CRUD, Bootstrap & Import-Safe Bulk Service ───────────────────────
// Implements bootstrap.loadAll and all user-scoped CRUD, cascade-delete,
// trade-import-safety, dividend-import-safety, and year-lock handlers.
// Every mutating operation acquires LockService and enforces ctx.userId ownership.

import { COUNTRY_WHT_INFO, FLOAT_EPS, MONEY_TOLERANCE_USD, PROVIDER_OPTIONS, VALIDATION } from '../../src/constants';
import { calculateSellRevenueUSD, computeAllRealizedGains } from '../../src/engine/fifoEngine';
import type {
  CountryCode,
  DividendRecord,
  DividendRemittance,
  ProviderType,
  RemittanceRecord,
  TradeTransaction,
  TradeType,
} from '../../src/types/trade';
import type { FilingFigures } from '../../src/engine/filingSummary';
import { assertOwnership } from './authzGuard';
import {
  SHEET_NAMES,
  deserializeDividendRemitRow,
  deserializeDividendRow,
  deserializeRemittanceRow,
  deserializeSaleMetadataRow,
  deserializeTradeRow,
  deserializeYearLockRow,
  hydrateDividendRecord,
  hydrateDividendRemittance,
  serializeDividendRemitRow,
  serializeDividendRow,
  serializeRemittanceRow,
  serializeSaleMetadataRow,
  serializeTradeRow,
  serializeYearLockRow,
  type StoredDividendRemitSource,
  type StoredDividendSource,
} from './schema';
import type { LockProvider, SheetStore } from './sheetRepo';
import {
  ApiError,
  type AuthContext,
  type BootstrapData,
  type ClearAllResponse,
  type DeleteResponse,
  type DividendImportBulkResponse,
  type SaleMetadata,
  type TradeImportBulkResponse,
  type YearLock,
  type YearLockResponse,
  type YearUnlockResponse,
} from './types';

export interface LedgerServiceDeps {
  store: SheetStore;
  lock: LockProvider;
  now?: () => number;
}

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const isHttpOrHttpsUrl = (trimmed: string): boolean => {
  if (!trimmed || /\s/.test(trimmed)) return false;
  try {
    const u = new URL(trimmed);
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.length > 0;
  } catch {
    return false;
  }
};
const VALID_PROVIDERS = new Set<string>(PROVIDER_OPTIONS);
const VALID_COUNTRIES = new Set<string>(Object.keys(COUNTRY_WHT_INFO));

// ─── Validation Helpers ──────────────────────────────────────────────────────

function asObject(value: unknown, label = 'payload'): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError('VALIDATION_ERROR', `${label} must be an object`);
  }
  return value as Record<string, unknown>;
}

function requireNonEmptyString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ApiError('VALIDATION_ERROR', `${field} is required`, { field });
  }
  return value.trim();
}

function optionalString(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') {
    throw new ApiError('VALIDATION_ERROR', `${field} must be a string`, { field });
  }
  return value;
}

function requireDateString(value: unknown, field: string): string {
  const s = requireNonEmptyString(value, field);
  if (!DATE_REGEX.test(s)) {
    throw new ApiError('VALIDATION_ERROR', `${field} must be in YYYY-MM-DD format`, {
      field,
    });
  }
  const [yStr, mStr, dStr] = s.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    year < VALIDATION.EARLIEST_YEAR ||
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    throw new ApiError('VALIDATION_ERROR', `${field} is not a valid calendar date`, {
      field,
    });
  }
  return s;
}

function requireFiniteNumber(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new ApiError('VALIDATION_ERROR', `${field} must be a finite number`, { field });
  }
  return value;
}

function optionalNonNegativeNumber(value: unknown, field: string): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const n = requireFiniteNumber(value, field);
  if (n < 0) {
    throw new ApiError('VALIDATION_ERROR', `${field} must be >= 0`, { field });
  }
  return n;
}

function validateDocRef(value: unknown, field = 'docRef'): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') {
    throw new ApiError('VALIDATION_ERROR', `${field} must be a string`, { field });
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) return undefined;
  if (!isHttpOrHttpsUrl(trimmed)) {
    throw new ApiError(
      'VALIDATION_ERROR',
      `${field} must be a valid http:// or https:// URL`,
      { field },
    );
  }
  return trimmed;
}

function validateFxRate(value: unknown, field: string): number {
  const fx = requireFiniteNumber(value, field);
  if (fx <= 0) {
    throw new ApiError(
      'VALIDATION_ERROR',
      `${field} must be greater than 0`,
      { field },
    );
  }
  return fx;
}

function validateTradePayload(raw: unknown): TradeTransaction {
  const body = asObject(raw, 'trade');
  const id = requireNonEmptyString(body.id, 'id');
  const date = requireDateString(body.date, 'date');
  const symbol = requireNonEmptyString(body.symbol, 'symbol').toUpperCase();
  if (symbol.length > VALIDATION.SYMBOL_MAX_LENGTH) {
    throw new ApiError(
      'VALIDATION_ERROR',
      `symbol must be at most ${VALIDATION.SYMBOL_MAX_LENGTH} characters`,
      { field: 'symbol' },
    );
  }

  const type = requireNonEmptyString(body.type, 'type');
  if (type !== 'BUY' && type !== 'SELL') {
    throw new ApiError('VALIDATION_ERROR', 'type must be BUY or SELL', { field: 'type' });
  }

  const provider = requireNonEmptyString(body.provider, 'provider');
  if (!VALID_PROVIDERS.has(provider)) {
    throw new ApiError('VALIDATION_ERROR', `Unsupported provider: ${provider}`, {
      field: 'provider',
    });
  }

  const quantity = requireFiniteNumber(body.quantity, 'quantity');
  if (quantity <= 0 || quantity > VALIDATION.QUANTITY_MAX) {
    throw new ApiError(
      'VALIDATION_ERROR',
      `quantity must be > 0 and <= ${VALIDATION.QUANTITY_MAX}`,
      { field: 'quantity' },
    );
  }

  const priceUSD = requireFiniteNumber(body.priceUSD, 'priceUSD');
  if (priceUSD < VALIDATION.PRICE_MIN || priceUSD > VALIDATION.PRICE_MAX) {
    throw new ApiError(
      'VALIDATION_ERROR',
      `priceUSD must be between ${VALIDATION.PRICE_MIN} and ${VALIDATION.PRICE_MAX}`,
      { field: 'priceUSD' },
    );
  }

  const grossAmountUSD = optionalNonNegativeNumber(body.grossAmountUSD, 'grossAmountUSD');
  const commissionUSD = requireFiniteNumber(body.commissionUSD, 'commissionUSD');
  if (commissionUSD < 0) {
    throw new ApiError('VALIDATION_ERROR', 'commissionUSD must be >= 0', {
      field: 'commissionUSD',
    });
  }

  const exchangeFeeUSD = optionalNonNegativeNumber(body.exchangeFeeUSD, 'exchangeFeeUSD') ?? 0;
  const tafFeeUSD = optionalNonNegativeNumber(body.tafFeeUSD, 'tafFeeUSD') ?? 0;
  const commissionRebateUSD =
    optionalNonNegativeNumber(body.commissionRebateUSD, 'commissionRebateUSD') ?? 0;
  const vatUSD = optionalNonNegativeNumber(body.vatUSD, 'vatUSD') ?? 0;
  if (type === 'BUY' && tafFeeUSD > 0) {
    throw new ApiError('VALIDATION_ERROR', 'BUY trades must not have a TAF fee', {
      field: 'tafFeeUSD',
    });
  }
  const totalFees = commissionUSD + exchangeFeeUSD + tafFeeUSD + vatUSD;
  if (commissionRebateUSD > totalFees + FLOAT_EPS) {
    throw new ApiError('VALIDATION_ERROR', 'commissionRebateUSD cannot exceed total fees', {
      field: 'commissionRebateUSD',
    });
  }
  const notes = optionalString(body.notes, 'notes');

  // Explicitly reconstruct object so any client-supplied userId is stripped
  const trade: TradeTransaction = {
    id,
    date,
    symbol,
    type: type as TradeType,
    provider: provider as ProviderType,
    quantity,
    priceUSD,
    commissionUSD,
    exchangeFeeUSD,
    tafFeeUSD,
    commissionRebateUSD,
    vatUSD,
  };
  if (grossAmountUSD !== undefined) trade.grossAmountUSD = grossAmountUSD;
  if (notes !== undefined) trade.notes = notes;
  return trade;
}

function validateRemittancePayload(raw: unknown): RemittanceRecord {
  const body = asObject(raw, 'remittance');
  const id = requireNonEmptyString(body.id, 'id');
  const sellTradeId = requireNonEmptyString(body.sellTradeId, 'sellTradeId');
  const amountUSD = requireFiniteNumber(body.amountUSD, 'amountUSD');
  if (amountUSD <= 0) {
    throw new ApiError('VALIDATION_ERROR', 'amountUSD must be > 0', {
      field: 'amountUSD',
    });
  }
  const remitDate = requireDateString(body.remitDate, 'remitDate');
  const fxRateTHB = validateFxRate(body.fxRateTHB, 'fxRateTHB');
  const notes = optionalString(body.notes, 'notes');
  const docRef = validateDocRef(body.docRef, 'docRef');

  const remittance: RemittanceRecord = {
    id,
    sellTradeId,
    amountUSD,
    remitDate,
    fxRateTHB,
  };
  if (notes !== undefined) remittance.notes = notes;
  if (docRef !== undefined) remittance.docRef = docRef;
  return remittance;
}

function validateDividendSourcePayload(raw: unknown): {
  dividend: StoredDividendSource;
  remittances: StoredDividendRemitSource[];
} {
  const body = asObject(raw, 'dividend');
  const id = requireNonEmptyString(body.id, 'id');
  const date = requireDateString(body.date, 'date');
  const symbol = requireNonEmptyString(body.symbol, 'symbol').toUpperCase();
  if (symbol.length > VALIDATION.SYMBOL_MAX_LENGTH) {
    throw new ApiError(
      'VALIDATION_ERROR',
      `symbol must be at most ${VALIDATION.SYMBOL_MAX_LENGTH} characters`,
      { field: 'symbol' },
    );
  }

  const country = requireNonEmptyString(body.country, 'country');
  if (!VALID_COUNTRIES.has(country)) {
    throw new ApiError('VALIDATION_ERROR', `Unsupported country: ${country}`, {
      field: 'country',
    });
  }

  const grossAmountUSD = requireFiniteNumber(body.grossAmountUSD, 'grossAmountUSD');
  if (grossAmountUSD <= 0) {
    throw new ApiError('VALIDATION_ERROR', 'grossAmountUSD must be > 0', {
      field: 'grossAmountUSD',
    });
  }

  const whtRate = requireFiniteNumber(body.whtRate, 'whtRate');
  if (whtRate < 0 || whtRate >= 100) {
    throw new ApiError('VALIDATION_ERROR', 'whtRate must be >= 0 and < 100', {
      field: 'whtRate',
    });
  }

  const whtAmountUSD =
    body.whtAmountUSD === undefined
      ? grossAmountUSD * (whtRate / 100)
      : requireFiniteNumber(body.whtAmountUSD, 'whtAmountUSD');
  if (whtAmountUSD < 0) {
    throw new ApiError('VALIDATION_ERROR', 'whtAmountUSD must be >= 0', {
      field: 'whtAmountUSD',
    });
  }

  const netAmountUSD =
    body.netAmountUSD === undefined
      ? grossAmountUSD - whtAmountUSD
      : requireFiniteNumber(body.netAmountUSD, 'netAmountUSD');
  if (netAmountUSD <= 0) {
    throw new ApiError('VALIDATION_ERROR', 'netAmountUSD must be > 0', {
      field: 'netAmountUSD',
    });
  }

  const dividendFxRate = validateFxRate(body.dividendFxRate, 'dividendFxRate');
  const notes = optionalString(body.notes, 'notes');

  const dividend: StoredDividendSource = {
    id,
    date,
    symbol,
    country: country as CountryCode,
    grossAmountUSD,
    whtRate,
    whtAmountUSD,
    netAmountUSD,
    dividendFxRate,
  };
  if (notes !== undefined) dividend.notes = notes;

  const remittances: StoredDividendRemitSource[] = [];
  if (body.remittances !== undefined) {
    if (!Array.isArray(body.remittances)) {
      throw new ApiError('VALIDATION_ERROR', 'remittances must be an array', {
        field: 'remittances',
      });
    }
    let nestedTotal = 0;
    const seenRemitIds = new Set<string>();
    for (const item of body.remittances) {
      const remit = validateDividendRemitPayload(item);
      if (remit.remitDate < date) {
        throw new ApiError(
          'VALIDATION_ERROR',
          `remitDate (${remit.remitDate}) cannot be earlier than dividend date (${date})`,
          { field: 'remitDate' },
        );
      }
      if (seenRemitIds.has(remit.id)) {
        throw new ApiError('VALIDATION_ERROR', `Duplicate remittance id "${remit.id}"`, {
          field: 'remittances',
        });
      }
      seenRemitIds.add(remit.id);
      nestedTotal += remit.amountUSD;
      remittances.push({ ...remit, dividendId: id });
    }
    if (nestedTotal > netAmountUSD + MONEY_TOLERANCE_USD) {
      throw new ApiError(
        'VALIDATION_ERROR',
        'Total dividend remittances exceed net dividend amount',
        { field: 'remittances' },
      );
    }
  }

  return { dividend, remittances };
}

function validateDividendRemitPayload(raw: unknown): StoredDividendRemitSource {
  const body = asObject(raw, 'dividendRemit');
  const id = requireNonEmptyString(body.id, 'id');
  const dividendId = requireNonEmptyString(body.dividendId, 'dividendId');
  const amountUSD = requireFiniteNumber(body.amountUSD, 'amountUSD');
  if (amountUSD <= 0) {
    throw new ApiError('VALIDATION_ERROR', 'amountUSD must be > 0', {
      field: 'amountUSD',
    });
  }
  const remitDate = requireDateString(body.remitDate, 'remitDate');
  const remitFxRate = validateFxRate(body.remitFxRate, 'remitFxRate');
  const notes = optionalString(body.notes, 'notes');
  const docRef = validateDocRef(body.docRef, 'docRef');

  const remit: StoredDividendRemitSource = {
    id,
    dividendId,
    amountUSD,
    remitDate,
    remitFxRate,
  };
  if (notes !== undefined) remit.notes = notes;
  if (docRef !== undefined) remit.docRef = docRef;
  return remit;
}

function validateFilingFigures(raw: unknown, expectedYear: number): FilingFigures {
  const body = asObject(raw, 'figures');
  const year = body.year === undefined ? expectedYear : requireFiniteNumber(body.year, 'figures.year');
  if (year !== expectedYear) {
    throw new ApiError(
      'VALIDATION_ERROR',
      `figures.year (${year}) must match locked year (${expectedYear})`,
      { field: 'figures.year' },
    );
  }
  return {
    year,
    dividendGrossTHB: requireFiniteNumber(body.dividendGrossTHB, 'figures.dividendGrossTHB'),
    dividendCreditTHB: requireFiniteNumber(body.dividendCreditTHB, 'figures.dividendCreditTHB'),
    capitalGainTHB: requireFiniteNumber(body.capitalGainTHB, 'figures.capitalGainTHB'),
    totalAssessableTHB: requireFiniteNumber(body.totalAssessableTHB, 'figures.totalAssessableTHB'),
    remittedUSD: requireFiniteNumber(body.remittedUSD, 'figures.remittedUSD'),
  };
}

function validateTaxYear(raw: unknown): number {
  const year = requireFiniteNumber(raw, 'year');
  if (!Number.isInteger(year) || year < VALIDATION.EARLIEST_YEAR || year > 2100) {
    throw new ApiError(
      'VALIDATION_ERROR',
      `year must be an integer between ${VALIDATION.EARLIEST_YEAR} and 2100`,
      { field: 'year' },
    );
  }
  return year;
}

// ─── Service Implementation ──────────────────────────────────────────────────

export class LedgerService {
  private readonly store: SheetStore;
  private readonly lock: LockProvider;
  private readonly now: () => number;

  constructor(deps: LedgerServiceDeps) {
    this.store = deps.store;
    this.lock = deps.lock;
    this.now = deps.now ?? (() => Date.now());
  }

  private nowIso(): string {
    return new Date(this.now()).toISOString();
  }

  private tz(): string {
    return this.store.getTimeZone();
  }

  private readAllTrades() {
    const tz = this.tz();
    return this.store
      .readAllRows(SHEET_NAMES.TRADES)
      .map(row => deserializeTradeRow(row, tz));
  }

  private readAllRemittances() {
    const tz = this.tz();
    return this.store
      .readAllRows(SHEET_NAMES.REMITTANCES)
      .map(row => deserializeRemittanceRow(row, tz));
  }

  private readAllSaleMetadata() {
    return this.store
      .readAllRows(SHEET_NAMES.SALE_METADATA)
      .map(row => deserializeSaleMetadataRow(row));
  }

  private readAllDividends() {
    const tz = this.tz();
    return this.store
      .readAllRows(SHEET_NAMES.DIVIDENDS)
      .map(row => deserializeDividendRow(row, tz));
  }

  private readAllDividendRemits() {
    const tz = this.tz();
    return this.store
      .readAllRows(SHEET_NAMES.DIVIDEND_REMITS)
      .map(row => deserializeDividendRemitRow(row, tz));
  }

  private readAllYearLocks() {
    return this.store
      .readAllRows(SHEET_NAMES.YEAR_LOCKS)
      .map(row => deserializeYearLockRow(row));
  }

  /**
   * Look up a row by ID, preferring the caller's own row if duplicate IDs exist
   * across users, and enforcing ownership via assertOwnership if only another
   * user's row matches.
   */
  private findOwnedRowIndex<T extends { userId: string }>(
    rows: T[],
    matchesId: (row: T) => boolean,
    ctx: AuthContext,
    resourceLabel: string,
  ): { index: number; row: T } {
    const ownedIndex = rows.findIndex(r => matchesId(r) && r.userId === ctx.userId);
    if (ownedIndex !== -1) {
      return { index: ownedIndex, row: rows[ownedIndex] };
    }

    const foreignRow = rows.find(r => matchesId(r));
    if (foreignRow) {
      assertOwnership(foreignRow.userId, ctx, resourceLabel);
    }

    throw new ApiError('NOT_FOUND', `${resourceLabel} not found`);
  }

  // ─── Bootstrap ─────────────────────────────────────────────────────────────

  bootstrapLoadAll(ctx: AuthContext): BootstrapData {
    return this.lock.withLock(() => this.loadBootstrapUnlocked(ctx));
  }

  private loadBootstrapUnlocked(ctx: AuthContext): BootstrapData {
    const trades = this.readAllTrades()
      .filter(r => r.userId === ctx.userId)
      .map(r => r.trade);

    const remittances = this.readAllRemittances()
      .filter(r => r.userId === ctx.userId)
      .map(r => r.remittance);

    const saleMetadata = this.readAllSaleMetadata()
      .filter(r => r.userId === ctx.userId)
      .map(r => r.metadata);

    const userDividendRows = this.readAllDividends().filter(r => r.userId === ctx.userId);
    const userDivRemitRows = this.readAllDividendRemits().filter(
      r => r.userId === ctx.userId,
    );

    const divById = new Map<string, StoredDividendSource>();
    const remitsByDivId = new Map<string, StoredDividendRemitSource[]>();
    for (const d of userDividendRows) {
      divById.set(d.dividend.id, d.dividend);
      remitsByDivId.set(d.dividend.id, []);
    }
    for (const r of userDivRemitRows) {
      const list = remitsByDivId.get(r.remit.dividendId);
      if (list) list.push(r.remit);
    }

    const dividends: DividendRecord[] = userDividendRows.map(d =>
      hydrateDividendRecord(d.dividend, remitsByDivId.get(d.dividend.id) ?? []),
    );

    const dividendRemits: DividendRemittance[] = dividends.flatMap(d => d.remittances);

    const yearLocks: Record<number, YearLock> = {};
    for (const row of this.readAllYearLocks()) {
      if (row.userId === ctx.userId) {
        yearLocks[row.taxYear] = row.lock;
      }
    }

    return {
      trades,
      remittances,
      saleMetadata,
      dividends,
      dividendRemits,
      yearLocks,
    };
  }

  // ─── Trades CRUD & Import-Safe Bulk ────────────────────────────────────────

  createTrade(ctx: AuthContext, payload: unknown): TradeTransaction {
    const trade = validateTradePayload(payload);

    return this.lock.withLock(() => {
      const existing = this.readAllTrades();
      if (existing.some(r => r.userId === ctx.userId && r.trade.id === trade.id)) {
        throw new ApiError('CONFLICT', `Trade "${trade.id}" already exists`);
      }

      this.store.appendRows(SHEET_NAMES.TRADES, [
        serializeTradeRow(ctx.userId, trade, this.nowIso()),
      ]);
      return trade;
    });
  }

  updateTrade(ctx: AuthContext, payload: unknown): TradeTransaction {
    const trade = validateTradePayload(payload);

    return this.lock.withLock(() => {
      const rows = this.readAllTrades();
      const { index, row } = this.findOwnedRowIndex(
        rows,
        r => r.trade.id === trade.id,
        ctx,
        'trade',
      );

      this.store.updateRowAt(
        SHEET_NAMES.TRADES,
        index,
        serializeTradeRow(ctx.userId, trade, this.nowIso()),
      );

      if (row.trade.type === 'SELL' && trade.type === 'BUY') {
        const remitRows = this.readAllRemittances();
        const remitIndicesToDelete: number[] = [];
        remitRows.forEach((r, idx) => {
          if (r.userId === ctx.userId && r.remittance.sellTradeId === trade.id) {
            remitIndicesToDelete.push(idx);
          }
        });
        if (remitIndicesToDelete.length > 0) {
          this.store.deleteRowIndices(SHEET_NAMES.REMITTANCES, remitIndicesToDelete);
        }

        const metaRows = this.readAllSaleMetadata();
        const metaIndicesToDelete: number[] = [];
        metaRows.forEach((m, idx) => {
          if (m.userId === ctx.userId && m.metadata.sellTradeId === trade.id) {
            metaIndicesToDelete.push(idx);
          }
        });
        if (metaIndicesToDelete.length > 0) {
          this.store.deleteRowIndices(SHEET_NAMES.SALE_METADATA, metaIndicesToDelete);
        }
      }
      return trade;
    });
  }

  deleteTrade(ctx: AuthContext, payload: unknown): DeleteResponse {
    const body = asObject(payload);
    const id = requireNonEmptyString(body.id, 'id');

    return this.lock.withLock(() => {
      const tradeRows = this.readAllTrades();
      const { index, row } = this.findOwnedRowIndex(
        tradeRows,
        r => r.trade.id === id,
        ctx,
        'trade',
      );

      const remitRows = this.readAllRemittances();
      if (
        row.trade.type === 'SELL' &&
        remitRows.some(r => r.userId === ctx.userId && r.remittance.sellTradeId === id)
      ) {
        throw new ApiError(
          'CONFLICT',
          'Cannot delete a SELL trade that has recorded remittances',
        );
      }

      if (row.trade.type === 'BUY') {
        const remainingTrades = tradeRows
          .filter(r => r.userId === ctx.userId && r.trade.id !== id)
          .map(r => r.trade);
        try {
          computeAllRealizedGains(remainingTrades);
        } catch {
          throw new ApiError(
            'CONFLICT',
            'Cannot delete BUY trade: existing SELL trades depend on its FIFO lots',
          );
        }
      }

      this.store.deleteRowIndices(SHEET_NAMES.TRADES, [index]);

      // Cascade delete linked sale_metadata owned by caller
      const metaRows = this.readAllSaleMetadata();
      const metaIndicesToDelete: number[] = [];
      metaRows.forEach((m, idx) => {
        if (m.userId === ctx.userId && m.metadata.sellTradeId === id) {
          metaIndicesToDelete.push(idx);
        }
      });
      if (metaIndicesToDelete.length > 0) {
        this.store.deleteRowIndices(SHEET_NAMES.SALE_METADATA, metaIndicesToDelete);
      }

      return { id, deleted: true };
    });
  }

  importBulkTrades(ctx: AuthContext, payload: unknown): TradeImportBulkResponse {
    const body = asObject(payload);
    if (!Array.isArray(body.trades)) {
      throw new ApiError('VALIDATION_ERROR', 'trades must be an array', {
        field: 'trades',
      });
    }

    const incomingTrades: TradeTransaction[] = [];
    const seenIds = new Set<string>();
    for (const item of body.trades) {
      const trade = validateTradePayload(item);
      if (seenIds.has(trade.id)) {
        throw new ApiError(
          'VALIDATION_ERROR',
          `Duplicate trade id "${trade.id}" in import payload`,
          { field: 'trades' },
        );
      }
      seenIds.add(trade.id);
      incomingTrades.push(trade);
    }

    const survivingSellIds = new Set<string>(
      incomingTrades.filter(t => t.type === 'SELL').map(t => t.id),
    );

    return this.lock.withLock(() => {
      const updatedAt = this.nowIso();

      // 1. Replace ONLY caller's trades; preserve other users' rows untouched
      const allTrades = this.readAllTrades();
      const otherUsersTradeRows = allTrades
        .filter(r => r.userId !== ctx.userId)
        .map(r => serializeTradeRow(r.userId, r.trade, r.updatedAt));
      const callerTradeRows = incomingTrades.map(t =>
        serializeTradeRow(ctx.userId, t, updatedAt),
      );
      this.store.replaceAllRows(SHEET_NAMES.TRADES, [
        ...otherUsersTradeRows,
        ...callerTradeRows,
      ]);

      // 2. Preserve caller's remittances for surviving SELL trades; drop orphaned ones
      const allRemits = this.readAllRemittances();
      let preservedRemittances = 0;
      let removedRemittances = 0;
      const nextRemitRows: unknown[][] = [];

      for (const r of allRemits) {
        if (r.userId !== ctx.userId) {
          nextRemitRows.push(serializeRemittanceRow(r.userId, r.remittance, r.updatedAt));
        } else if (survivingSellIds.has(r.remittance.sellTradeId)) {
          preservedRemittances += 1;
          nextRemitRows.push(serializeRemittanceRow(r.userId, r.remittance, r.updatedAt));
        } else {
          removedRemittances += 1;
        }
      }
      this.store.replaceAllRows(SHEET_NAMES.REMITTANCES, nextRemitRows);

      // 3. Preserve caller's sale_metadata for surviving SELL trades; drop orphaned ones
      const allMeta = this.readAllSaleMetadata();
      const nextMetaRows: unknown[][] = [];
      for (const m of allMeta) {
        if (m.userId !== ctx.userId || survivingSellIds.has(m.metadata.sellTradeId)) {
          nextMetaRows.push(serializeSaleMetadataRow(m.userId, m.metadata, m.updatedAt));
        }
      }
      this.store.replaceAllRows(SHEET_NAMES.SALE_METADATA, nextMetaRows);

      return {
        count: incomingTrades.length,
        trades: incomingTrades,
        preservedRemittances,
        removedRemittances,
      };
    });
  }

  clearAllTrades(ctx: AuthContext): ClearAllResponse {
    return this.lock.withLock(() => {
      const keptTrades = this.readAllTrades()
        .filter(r => r.userId !== ctx.userId)
        .map(r => serializeTradeRow(r.userId, r.trade, r.updatedAt));
      this.store.replaceAllRows(SHEET_NAMES.TRADES, keptTrades);

      const keptRemits = this.readAllRemittances()
        .filter(r => r.userId !== ctx.userId)
        .map(r => serializeRemittanceRow(r.userId, r.remittance, r.updatedAt));
      this.store.replaceAllRows(SHEET_NAMES.REMITTANCES, keptRemits);

      const keptMeta = this.readAllSaleMetadata()
        .filter(r => r.userId !== ctx.userId)
        .map(m => serializeSaleMetadataRow(m.userId, m.metadata, m.updatedAt));
      this.store.replaceAllRows(SHEET_NAMES.SALE_METADATA, keptMeta);

      return { cleared: true };
    });
  }

  // ─── Capital-Gain Remittances & Sale Metadata ──────────────────────────────

  createRemittance(ctx: AuthContext, payload: unknown): RemittanceRecord {
    const remittance = validateRemittancePayload(payload);

    return this.lock.withLock(() => {
      const trades = this.readAllTrades();
      const { row: parentTrade } = this.findOwnedRowIndex(
        trades,
        r => r.trade.id === remittance.sellTradeId,
        ctx,
        'sell trade',
      );
      if (parentTrade.trade.type !== 'SELL') {
        throw new ApiError(
          'VALIDATION_ERROR',
          'Remittances can only be attached to SELL trades',
          { field: 'sellTradeId' },
        );
      }

      if (remittance.remitDate < parentTrade.trade.date) {
        throw new ApiError(
          'VALIDATION_ERROR',
          `remitDate (${remittance.remitDate}) cannot be earlier than sell date (${parentTrade.trade.date})`,
          { field: 'remitDate' },
        );
      }

      const existing = this.readAllRemittances();
      if (existing.some(r => r.userId === ctx.userId && r.remittance.id === remittance.id)) {
        throw new ApiError('CONFLICT', `Remittance "${remittance.id}" already exists`);
      }

      const sellRevenue = calculateSellRevenueUSD(parentTrade.trade);
      const alreadyRemitted = existing
        .filter(r => r.userId === ctx.userId && r.remittance.sellTradeId === remittance.sellTradeId)
        .reduce((sum, r) => sum + r.remittance.amountUSD, 0);
      const metaRows = this.readAllSaleMetadata();
      const saleMeta = metaRows.find(
        m => m.userId === ctx.userId && m.metadata.sellTradeId === remittance.sellTradeId,
      );
      const reinvested = saleMeta?.metadata.reinvestedUSD ?? 0;
      const available = Math.max(0, sellRevenue - reinvested - alreadyRemitted);
      if (remittance.amountUSD > available + MONEY_TOLERANCE_USD) {
        throw new ApiError(
          'VALIDATION_ERROR',
          `Remittance exceeds remaining proceeds ($${available.toFixed(2)})`,
          { field: 'amountUSD' },
        );
      }

      this.store.appendRows(SHEET_NAMES.REMITTANCES, [
        serializeRemittanceRow(ctx.userId, remittance, this.nowIso()),
      ]);
      return remittance;
    });
  }

  updateRemittance(ctx: AuthContext, payload: unknown): RemittanceRecord {
    const remittance = validateRemittancePayload(payload);
    const bodyObj = payload as Record<string, unknown>;
    const hasExplicitDocRef = 'docRef' in bodyObj && bodyObj.docRef !== undefined;

    return this.lock.withLock(() => {
      const remits = this.readAllRemittances();
      const { index, row } = this.findOwnedRowIndex(
        remits,
        r => r.remittance.id === remittance.id,
        ctx,
        'remittance',
      );

      // Verify parent sellTradeId also belongs to caller and is a SELL trade
      const trades = this.readAllTrades();
      const { row: parentTrade } = this.findOwnedRowIndex(
        trades,
        r => r.trade.id === remittance.sellTradeId,
        ctx,
        'sell trade',
      );
      if (parentTrade.trade.type !== 'SELL') {
        throw new ApiError(
          'VALIDATION_ERROR',
          'Remittances can only be attached to SELL trades',
          { field: 'sellTradeId' },
        );
      }

      if (remittance.remitDate < parentTrade.trade.date) {
        throw new ApiError(
          'VALIDATION_ERROR',
          `remitDate (${remittance.remitDate}) cannot be earlier than sell date (${parentTrade.trade.date})`,
          { field: 'remitDate' },
        );
      }

      const sellRevenue = calculateSellRevenueUSD(parentTrade.trade);
      const otherRemitted = remits
        .filter(
          r =>
            r.userId === ctx.userId &&
            r.remittance.sellTradeId === remittance.sellTradeId &&
            r.remittance.id !== remittance.id,
        )
        .reduce((sum, r) => sum + r.remittance.amountUSD, 0);
      const metaRows = this.readAllSaleMetadata();
      const saleMeta = metaRows.find(
        m => m.userId === ctx.userId && m.metadata.sellTradeId === remittance.sellTradeId,
      );
      const reinvested = saleMeta?.metadata.reinvestedUSD ?? 0;
      const available = Math.max(0, sellRevenue - reinvested - otherRemitted);
      if (remittance.amountUSD > available + MONEY_TOLERANCE_USD) {
        throw new ApiError(
          'VALIDATION_ERROR',
          `Remittance exceeds remaining proceeds ($${available.toFixed(2)})`,
          { field: 'amountUSD' },
        );
      }

      const nextRemittance: RemittanceRecord = {
        ...remittance,
        ...(!hasExplicitDocRef && row.remittance.docRef ? { docRef: row.remittance.docRef } : {}),
      };

      this.store.updateRowAt(
        SHEET_NAMES.REMITTANCES,
        index,
        serializeRemittanceRow(ctx.userId, nextRemittance, this.nowIso()),
      );
      return nextRemittance;
    });
  }

  deleteRemittance(
    ctx: AuthContext,
    payload: unknown,
  ): { id: string; sellTradeId: string; deleted: true } {
    const body = asObject(payload);
    const id = requireNonEmptyString(body.id, 'id');
    const sellTradeId = requireNonEmptyString(body.sellTradeId, 'sellTradeId');

    return this.lock.withLock(() => {
      const remits = this.readAllRemittances();
      const { index, row } = this.findOwnedRowIndex(
        remits,
        r => r.remittance.id === id,
        ctx,
        'remittance',
      );
      if (row.remittance.sellTradeId !== sellTradeId) {
        throw new ApiError('NOT_FOUND', 'Remittance not found for the specified sell trade');
      }

      this.store.deleteRowIndices(SHEET_NAMES.REMITTANCES, [index]);
      return { id, sellTradeId, deleted: true };
    });
  }

  setRemittanceDocRef(
    ctx: AuthContext,
    payload: unknown,
  ): { id: string; sellTradeId: string; docRef?: string } {
    const body = asObject(payload);
    const id = requireNonEmptyString(body.id, 'id');
    const sellTradeId = requireNonEmptyString(body.sellTradeId, 'sellTradeId');
    const docRef = validateDocRef(body.docRef, 'docRef');

    return this.lock.withLock(() => {
      const remits = this.readAllRemittances();
      const { index, row } = this.findOwnedRowIndex(
        remits,
        r => r.remittance.id === id,
        ctx,
        'remittance',
      );
      if (row.remittance.sellTradeId !== sellTradeId) {
        throw new ApiError('NOT_FOUND', 'Remittance not found for the specified sell trade');
      }

      const updated: RemittanceRecord = { ...row.remittance };
      if (docRef !== undefined) updated.docRef = docRef;
      else delete updated.docRef;

      this.store.updateRowAt(
        SHEET_NAMES.REMITTANCES,
        index,
        serializeRemittanceRow(ctx.userId, updated, this.nowIso()),
      );
      return docRef !== undefined ? { id, sellTradeId, docRef } : { id, sellTradeId };
    });
  }

  upsertSaleMeta(ctx: AuthContext, payload: unknown): SaleMetadata {
    const body = asObject(payload);
    const sellTradeId = requireNonEmptyString(body.sellTradeId, 'sellTradeId');
    const hasReinvested = 'reinvestedUSD' in body;
    const hasNote = 'note' in body;
    const reinvestedUSD = hasReinvested
      ? optionalNonNegativeNumber(body.reinvestedUSD, 'reinvestedUSD')
      : undefined;
    const note = hasNote ? optionalString(body.note, 'note') : undefined;

    return this.lock.withLock(() => {
      const trades = this.readAllTrades();
      const { row: parentTrade } = this.findOwnedRowIndex(
        trades,
        r => r.trade.id === sellTradeId,
        ctx,
        'sell trade',
      );
      if (parentTrade.trade.type !== 'SELL') {
        throw new ApiError(
          'VALIDATION_ERROR',
          'Sale metadata can only be attached to SELL trades',
          { field: 'sellTradeId' },
        );
      }

      const rawReinvested = hasReinvested ? reinvestedUSD : undefined;
      const cleanedReinvested = rawReinvested !== undefined && rawReinvested > 0 ? rawReinvested : undefined;
      const cleanedNote = hasNote ? (note && note.trim().length > 0 ? note.trim() : undefined) : undefined;

      const rows = this.readAllSaleMetadata();
      const idx = rows.findIndex(
        r => r.userId === ctx.userId && r.metadata.sellTradeId === sellTradeId,
      );

      const existing = idx !== -1 ? rows[idx].metadata : undefined;
      const merged: SaleMetadata = { sellTradeId };

      const finalReinvested = hasReinvested ? cleanedReinvested : existing?.reinvestedUSD;
      const finalNote = hasNote ? cleanedNote : existing?.note;

      if (finalReinvested !== undefined && finalReinvested > 0) {
        const sellRevenue = calculateSellRevenueUSD(parentTrade.trade);
        const totalRemitted = this.readAllRemittances()
          .filter(r => r.userId === ctx.userId && r.remittance.sellTradeId === sellTradeId)
          .reduce((sum, r) => sum + r.remittance.amountUSD, 0);
        const maxReinvest = Math.max(0, sellRevenue - totalRemitted);
        if (finalReinvested > maxReinvest + MONEY_TOLERANCE_USD) {
          throw new ApiError(
            'VALIDATION_ERROR',
            `reinvestedUSD exceeds remaining proceeds ($${maxReinvest.toFixed(2)})`,
            { field: 'reinvestedUSD' },
          );
        }
        merged.reinvestedUSD = finalReinvested;
      }
      if (finalNote !== undefined) merged.note = finalNote;

      if (merged.reinvestedUSD === undefined && merged.note === undefined) {
        if (idx !== -1) {
          this.store.deleteRowIndices(SHEET_NAMES.SALE_METADATA, [idx]);
        }
        return merged;
      }

      const serialized = serializeSaleMetadataRow(ctx.userId, merged, this.nowIso());
      if (idx !== -1) {
        this.store.updateRowAt(SHEET_NAMES.SALE_METADATA, idx, serialized);
      } else {
        this.store.appendRows(SHEET_NAMES.SALE_METADATA, [serialized]);
      }

      return merged;
    });
  }

  // ─── Dividends, Dividend Remittances & Merge-Safe Import ───────────────────

  createDividend(ctx: AuthContext, payload: unknown): DividendRecord {
    const { dividend, remittances } = validateDividendSourcePayload(payload);

    return this.lock.withLock(() => {
      const existing = this.readAllDividends();
      if (existing.some(r => r.userId === ctx.userId && r.dividend.id === dividend.id)) {
        throw new ApiError('CONFLICT', `Dividend "${dividend.id}" already exists`);
      }

      if (remittances.length > 0) {
        const existingRemits = this.readAllDividendRemits();
        const existingIds = new Set(
          existingRemits.filter(r => r.userId === ctx.userId).map(r => r.remit.id),
        );
        for (const r of remittances) {
          if (existingIds.has(r.id)) {
            throw new ApiError('CONFLICT', `Dividend remittance "${r.id}" already exists`);
          }
        }
      }

      const now = this.nowIso();
      this.store.appendRows(SHEET_NAMES.DIVIDENDS, [
        serializeDividendRow(ctx.userId, dividend, now),
      ]);

      if (remittances.length > 0) {
        this.store.appendRows(
          SHEET_NAMES.DIVIDEND_REMITS,
          remittances.map(r => serializeDividendRemitRow(ctx.userId, r, now)),
        );
      }

      return hydrateDividendRecord(dividend, remittances);
    });
  }

  updateDividend(ctx: AuthContext, payload: unknown): DividendRecord {
    const { dividend } = validateDividendSourcePayload(payload);

    return this.lock.withLock(() => {
      const rows = this.readAllDividends();
      const { index } = this.findOwnedRowIndex(
        rows,
        r => r.dividend.id === dividend.id,
        ctx,
        'dividend',
      );

      this.store.updateRowAt(
        SHEET_NAMES.DIVIDENDS,
        index,
        serializeDividendRow(ctx.userId, dividend, this.nowIso()),
      );

      const remits = this.readAllDividendRemits()
        .filter(r => r.userId === ctx.userId && r.remit.dividendId === dividend.id)
        .map(r => r.remit);

      return hydrateDividendRecord(dividend, remits);
    });
  }

  deleteDividend(ctx: AuthContext, payload: unknown): DeleteResponse {
    const body = asObject(payload);
    const id = requireNonEmptyString(body.id, 'id');

    return this.lock.withLock(() => {
      const divRows = this.readAllDividends();
      const { index } = this.findOwnedRowIndex(
        divRows,
        r => r.dividend.id === id,
        ctx,
        'dividend',
      );

      this.store.deleteRowIndices(SHEET_NAMES.DIVIDENDS, [index]);

      // Cascade delete linked dividend_remits owned by caller
      const remitRows = this.readAllDividendRemits();
      const remitIndices: number[] = [];
      remitRows.forEach((r, idx) => {
        if (r.userId === ctx.userId && r.remit.dividendId === id) {
          remitIndices.push(idx);
        }
      });
      if (remitIndices.length > 0) {
        this.store.deleteRowIndices(SHEET_NAMES.DIVIDEND_REMITS, remitIndices);
      }

      return { id, deleted: true };
    });
  }

  importBulkDividends(ctx: AuthContext, payload: unknown): DividendImportBulkResponse {
    const body = asObject(payload);
    if (!Array.isArray(body.dividends)) {
      throw new ApiError('VALIDATION_ERROR', 'dividends must be an array', {
        field: 'dividends',
      });
    }

    const parsedIncoming: Array<{
      dividend: StoredDividendSource;
      remittances: StoredDividendRemitSource[];
    }> = [];
    const seenIds = new Set<string>();
    const seenRemitIds = new Set<string>();
    for (const item of body.dividends) {
      const parsed = validateDividendSourcePayload(item);
      if (seenIds.has(parsed.dividend.id)) {
        throw new ApiError(
          'VALIDATION_ERROR',
          `Duplicate dividend id "${parsed.dividend.id}" in import payload`,
          { field: 'dividends' },
        );
      }
      for (const r of parsed.remittances) {
        if (seenRemitIds.has(r.id)) {
          throw new ApiError(
            'VALIDATION_ERROR',
            `Duplicate dividend remittance id "${r.id}" across import payload`,
            { field: 'dividends' },
          );
        }
        seenRemitIds.add(r.id);
      }
      seenIds.add(parsed.dividend.id);
      parsedIncoming.push(parsed);
    }

    return this.lock.withLock(() => {
      const now = this.nowIso();

      // 1. Replace ONLY caller's dividends; preserve other users untouched
      const allDividends = this.readAllDividends();
      const otherUsersDivRows = allDividends
        .filter(r => r.userId !== ctx.userId)
        .map(r => serializeDividendRow(r.userId, r.dividend, r.updatedAt));
      const callerDivRows = parsedIncoming.map(item =>
        serializeDividendRow(ctx.userId, item.dividend, now),
      );
      this.store.replaceAllRows(SHEET_NAMES.DIVIDENDS, [
        ...otherUsersDivRows,
        ...callerDivRows,
      ]);

      // 2. Merge-safe dividend_remits: preserve existing caller remittances for
      //    retained dividend IDs; incoming wins on matching remittance ID.
      const allRemits = this.readAllDividendRemits();
      const otherUsersRemitRows = allRemits
        .filter(r => r.userId !== ctx.userId)
        .map(r => serializeDividendRemitRow(r.userId, r.remit, r.updatedAt));

      const existingCallerRemitsByDiv = new Map<string, StoredDividendRemitSource[]>();
      for (const r of allRemits) {
        if (r.userId !== ctx.userId) continue;
        const list = existingCallerRemitsByDiv.get(r.remit.dividendId) ?? [];
        list.push(r.remit);
        existingCallerRemitsByDiv.set(r.remit.dividendId, list);
      }

      const callerMergedRemitRows: unknown[][] = [];
      const hydratedDividends: DividendRecord[] = [];

      for (const item of parsedIncoming) {
        const byId = new Map<string, StoredDividendRemitSource>();
        for (const existing of existingCallerRemitsByDiv.get(item.dividend.id) ?? []) {
          byId.set(existing.id, existing);
        }
        // Incoming wins on shared remittance ID while preserving stored docRef if omitted
        for (const incoming of item.remittances) {
          const prev = byId.get(incoming.id);
          byId.set(incoming.id, {
            ...incoming,
            ...(!incoming.docRef && prev?.docRef ? { docRef: prev.docRef } : {}),
          });
        }
        const mergedRemits = Array.from(byId.values()).sort((a, b) =>
          a.remitDate.localeCompare(b.remitDate),
        );
        const totalMerged = mergedRemits.reduce((sum, r) => sum + r.amountUSD, 0);
        if (totalMerged > item.dividend.netAmountUSD + MONEY_TOLERANCE_USD) {
          throw new ApiError(
            'VALIDATION_ERROR',
            `Merged remittances exceed net dividend amount for "${item.dividend.id}"`,
            { field: 'dividends' },
          );
        }
        for (const r of mergedRemits) {
          callerMergedRemitRows.push(serializeDividendRemitRow(ctx.userId, r, now));
        }
        hydratedDividends.push(hydrateDividendRecord(item.dividend, mergedRemits));
      }

      this.store.replaceAllRows(SHEET_NAMES.DIVIDEND_REMITS, [
        ...otherUsersRemitRows,
        ...callerMergedRemitRows,
      ]);

      return {
        count: hydratedDividends.length,
        dividends: hydratedDividends,
      };
    });
  }

  clearAllDividends(ctx: AuthContext): ClearAllResponse {
    return this.lock.withLock(() => {
      const keptDivs = this.readAllDividends()
        .filter(r => r.userId !== ctx.userId)
        .map(r => serializeDividendRow(r.userId, r.dividend, r.updatedAt));
      this.store.replaceAllRows(SHEET_NAMES.DIVIDENDS, keptDivs);

      const keptRemits = this.readAllDividendRemits()
        .filter(r => r.userId !== ctx.userId)
        .map(r => serializeDividendRemitRow(r.userId, r.remit, r.updatedAt));
      this.store.replaceAllRows(SHEET_NAMES.DIVIDEND_REMITS, keptRemits);

      return { cleared: true };
    });
  }

  createDividendRemit(ctx: AuthContext, payload: unknown): DividendRemittance {
    const remit = validateDividendRemitPayload(payload);

    return this.lock.withLock(() => {
      const divRows = this.readAllDividends();
      const { row: parentDiv } = this.findOwnedRowIndex(
        divRows,
        r => r.dividend.id === remit.dividendId,
        ctx,
        'dividend',
      );

      if (remit.remitDate < parentDiv.dividend.date) {
        throw new ApiError(
          'VALIDATION_ERROR',
          `remitDate (${remit.remitDate}) cannot be earlier than dividend date (${parentDiv.dividend.date})`,
          { field: 'remitDate' },
        );
      }

      const existing = this.readAllDividendRemits();
      if (existing.some(r => r.userId === ctx.userId && r.remit.id === remit.id)) {
        throw new ApiError('CONFLICT', `Dividend remittance "${remit.id}" already exists`);
      }

      const alreadyRemitted = existing
        .filter(r => r.userId === ctx.userId && r.remit.dividendId === remit.dividendId)
        .reduce((sum, r) => sum + r.remit.amountUSD, 0);
      const remainingBefore = Math.max(0, parentDiv.dividend.netAmountUSD - alreadyRemitted);
      if (remit.amountUSD > remainingBefore + MONEY_TOLERANCE_USD) {
        throw new ApiError(
          'VALIDATION_ERROR',
          `Dividend remittance exceeds remaining net amount ($${remainingBefore.toFixed(2)})`,
          { field: 'amountUSD' },
        );
      }

      this.store.appendRows(SHEET_NAMES.DIVIDEND_REMITS, [
        serializeDividendRemitRow(ctx.userId, remit, this.nowIso()),
      ]);

      return hydrateDividendRemittance(remit, parentDiv.dividend, remainingBefore);
    });
  }

  deleteDividendRemit(
    ctx: AuthContext,
    payload: unknown,
  ): { id: string; dividendId: string; deleted: true } {
    const body = asObject(payload);
    const id = requireNonEmptyString(body.id, 'id');
    const dividendId = requireNonEmptyString(body.dividendId, 'dividendId');

    return this.lock.withLock(() => {
      const remits = this.readAllDividendRemits();
      const { index, row } = this.findOwnedRowIndex(
        remits,
        r => r.remit.id === id,
        ctx,
        'dividend remittance',
      );
      if (row.remit.dividendId !== dividendId) {
        throw new ApiError(
          'NOT_FOUND',
          'Dividend remittance not found for the specified dividend',
        );
      }

      this.store.deleteRowIndices(SHEET_NAMES.DIVIDEND_REMITS, [index]);
      return { id, dividendId, deleted: true };
    });
  }

  setDividendRemitDocRef(
    ctx: AuthContext,
    payload: unknown,
  ): { id: string; dividendId: string; docRef?: string } {
    const body = asObject(payload);
    const id = requireNonEmptyString(body.id, 'id');
    const dividendId = requireNonEmptyString(body.dividendId, 'dividendId');
    const docRef = validateDocRef(body.docRef, 'docRef');

    return this.lock.withLock(() => {
      const remits = this.readAllDividendRemits();
      const { index, row } = this.findOwnedRowIndex(
        remits,
        r => r.remit.id === id,
        ctx,
        'dividend remittance',
      );
      if (row.remit.dividendId !== dividendId) {
        throw new ApiError(
          'NOT_FOUND',
          'Dividend remittance not found for the specified dividend',
        );
      }

      const updated: StoredDividendRemitSource = { ...row.remit };
      if (docRef !== undefined) updated.docRef = docRef;
      else delete updated.docRef;

      this.store.updateRowAt(
        SHEET_NAMES.DIVIDEND_REMITS,
        index,
        serializeDividendRemitRow(ctx.userId, updated, this.nowIso()),
      );
      return docRef !== undefined ? { id, dividendId, docRef } : { id, dividendId };
    });
  }

  // ─── Filing Year Locks ─────────────────────────────────────────────────────

  lockYear(ctx: AuthContext, payload: unknown): YearLockResponse {
    const body = asObject(payload);
    const year = validateTaxYear(body.year);
    const lockedAt =
      typeof body.lockedAt === 'string' && body.lockedAt.trim().length > 0
        ? body.lockedAt.trim()
        : this.nowIso();
    const figures = validateFilingFigures(body.figures, year);

    return this.lock.withLock(() => {
      const rows = this.readAllYearLocks();
      const idx = rows.findIndex(r => r.userId === ctx.userId && r.taxYear === year);
      const lock: YearLock = { lockedAt, figures };
      const serialized = serializeYearLockRow(ctx.userId, year, lock);

      if (idx !== -1) {
        this.store.updateRowAt(SHEET_NAMES.YEAR_LOCKS, idx, serialized);
      } else {
        this.store.appendRows(SHEET_NAMES.YEAR_LOCKS, [serialized]);
      }

      return { year, lockedAt, figures };
    });
  }

  unlockYear(ctx: AuthContext, payload: unknown): YearUnlockResponse {
    const body = asObject(payload);
    const year = validateTaxYear(body.year);

    return this.lock.withLock(() => {
      const rows = this.readAllYearLocks();
      const indices: number[] = [];
      rows.forEach((r, idx) => {
        if (r.userId === ctx.userId && r.taxYear === year) {
          indices.push(idx);
        }
      });
      if (indices.length > 0) {
        this.store.deleteRowIndices(SHEET_NAMES.YEAR_LOCKS, indices);
      }
      return { year, unlocked: true };
    });
  }
}
