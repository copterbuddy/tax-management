import type {
  TradeTransaction,
  FifoLot,
  FifoMatchDetail,
  RealizedGainResult,
  RemittanceRecord,
  TaxSummary,
  ProviderType,
  ProviderBreakdown,
  OutstandingProceedsRow,
} from '../types';
import { FLOAT_EPS, MONEY_TOLERANCE_USD, PROVIDER_OPTIONS, QTY_EPSILON } from '../constants';

// ─── Key generation ──────────────────────────────────────────────────────
function lotKey(symbol: string, provider: ProviderType): string {
  return `${symbol.trim().toUpperCase()}|${provider}`;
}

// ─── USD helpers ─────────────────────────────────────────────────────────

/**
 * Pre-fee trade value in USD. The broker slip's gross amount is authoritative
 * when present; older trades without one fall back to quantity × price.
 */
export type NotionalTrade = Pick<TradeTransaction, 'quantity' | 'priceUSD' | 'grossAmountUSD'>;

export function notionalUSD(trade: NotionalTrade): number {
  return trade.grossAmountUSD ?? trade.quantity * trade.priceUSD;
}

/** True when the notional had to be derived instead of read from the slip. */
export function isNotionalFromFallback(trade: NotionalTrade): boolean {
  return trade.grossAmountUSD === undefined;
}

export interface NotionalMismatch {
  derived: number;
  gross: number;
  delta: number;
}

const MISMATCH_REL_TOLERANCE = 0.005;
const MISMATCH_ABS_TOLERANCE = 0.01;

/**
 * Compare the slip gross amount with quantity × price.
 * Returns null when the field is absent or the gap is within tolerance
 * (half a cent per share plus one cent for rounding).
 */
export function notionalMismatchUSD(trade: NotionalTrade): NotionalMismatch | null {
  const gross = trade.grossAmountUSD;
  if (gross === undefined) return null;
  const derived = trade.quantity * trade.priceUSD;
  const delta = gross - derived;
  const tolerance = trade.quantity * MISMATCH_REL_TOLERANCE + MISMATCH_ABS_TOLERANCE;
  return Math.abs(delta) > tolerance + FLOAT_EPS ? { derived, gross, delta } : null;
}

export function calculateBuyCostUSD(trade: TradeTransaction): number {
  if (trade.type !== 'BUY') return 0;
  return (
    notionalUSD(trade) +
    trade.commissionUSD +
    (trade.exchangeFeeUSD ?? 0) +
    (trade.vatUSD ?? 0) -
    (trade.commissionRebateUSD ?? 0)
  );
}

export function calculateSellRevenueUSD(trade: TradeTransaction): number {
  if (trade.type !== 'SELL') return 0;
  return (
    notionalUSD(trade) -
    trade.commissionUSD -
    (trade.exchangeFeeUSD ?? 0) -
    (trade.tafFeeUSD ?? 0) -
    (trade.vatUSD ?? 0) +
    (trade.commissionRebateUSD ?? 0)
  );
}

export function calculateUnitCostUSD(trade: TradeTransaction): number {
  if (trade.type !== 'BUY' || trade.quantity === 0) return 0;
  return calculateBuyCostUSD(trade) / trade.quantity;
}

// ─── Lot validation ──────────────────────────────────────────────────────

export type LotValidationErrorCode = 'nonPositive' | 'insufficientLots';

export interface LotValidationResult {
  valid: boolean;
  availableQuantity: number;
  requestedQuantity: number;
  symbol: string;
  provider: ProviderType;
  code?: LotValidationErrorCode;
}

export function validateSellLots(sell: TradeTransaction, lots: FifoLot[]): LotValidationResult {
  const totalAvailable = lots.reduce((sum, lot) => sum + lot.remainingQuantity, 0);
  if (!Number.isFinite(sell.quantity) || sell.quantity <= 0) {
    return {
      valid: false,
      availableQuantity: totalAvailable,
      requestedQuantity: sell.quantity,
      symbol: sell.symbol,
      provider: sell.provider,
      code: 'nonPositive',
    };
  }
  const valid = totalAvailable + QTY_EPSILON >= sell.quantity;
  return {
    valid,
    availableQuantity: totalAvailable,
    requestedQuantity: sell.quantity,
    symbol: sell.symbol,
    provider: sell.provider,
    ...(valid ? {} : { code: 'insufficientLots' as const }),
  };
}

// ─── FIFO sell processor (USD) ───────────────────────────────────────────

export function processSellTrade(
  sell: TradeTransaction,
  lots: FifoLot[],
): { result: RealizedGainResult; updatedLots: FifoLot[] } {
  if (!Number.isFinite(sell.quantity) || sell.quantity <= 0) {
    throw new Error('SELL_QUANTITY_NON_POSITIVE');
  }
  const sellRevenueUSD = calculateSellRevenueUSD(sell);
  let remainingSellQty = sell.quantity;
  const matchedLots: FifoMatchDetail[] = [];
  const updatedLots: FifoLot[] = [];
  let totalBuyCostUSD = 0;

  for (const lot of lots) {
    if (remainingSellQty <= QTY_EPSILON) {
      if (lot.remainingQuantity > QTY_EPSILON) {
        updatedLots.push(lot);
      }
      continue;
    }
    if (lot.remainingQuantity <= QTY_EPSILON) {
      continue;
    }
    const matchedQty = Math.min(remainingSellQty, lot.remainingQuantity);
    const matchedCost = matchedQty * lot.unitCostUSD;
    totalBuyCostUSD += matchedCost;
    remainingSellQty -= matchedQty;

    matchedLots.push({
      buyTradeId: lot.tradeId,
      buyDate: lot.date,
      buyProvider: lot.provider,
      matchedQuantity: matchedQty,
      buyUnitCostUSD: lot.unitCostUSD,
      buyTotalCostUSD: matchedCost,
    });

    const newRemaining = lot.remainingQuantity - matchedQty;
    if (newRemaining > QTY_EPSILON) {
      updatedLots.push({ ...lot, remainingQuantity: newRemaining });
    }
  }

  if (remainingSellQty > QTY_EPSILON) {
    throw new Error(`INSUFFICIENT_LOTS:${sell.symbol}:${sell.provider}`);
  }

  const gainUSD = sellRevenueUSD - totalBuyCostUSD;
  const gainPercent = sellRevenueUSD > 0 ? gainUSD / sellRevenueUSD : 0;

  return {
    result: {
      sellTradeId: sell.id,
      sellDate: sell.date,
      symbol: sell.symbol.trim().toUpperCase(),
      provider: sell.provider,
      sellQuantity: sell.quantity,
      sellRevenueUSD,
      buyCostBasisUSD: totalBuyCostUSD,
      gainUSD,
      gainPercent,
      matchedLots,
      totalRemittedUSD: 0,
      remainingProceedsUSD: sellRevenueUSD,
      remittances: [],
      taxableGainTHB: 0,
    },
    updatedLots,
  };
}

// ─── Full FIFO computation across all trades ─────────────────────────────

export function computeAllRealizedGains(
  trades: TradeTransaction[],
  excludeSellId?: string,
): {
  gains: RealizedGainResult[];
  remainingLots: FifoLot[];
} {
  const source = excludeSellId ? trades.filter((t) => t.id !== excludeSellId) : trades;
  // Sort chronologically; on the same date, process BUY before SELL, then id tie-break
  const sorted = [...source].sort((a, b) => {
    const dateCompare = a.date.localeCompare(b.date);
    if (dateCompare !== 0) return dateCompare;
    if (a.type === 'BUY' && b.type === 'SELL') return -1;
    if (a.type === 'SELL' && b.type === 'BUY') return 1;
    return a.id.localeCompare(b.id);
  });

  const lotsByKey: Record<string, FifoLot[]> = {};
  const gains: RealizedGainResult[] = [];

  for (const trade of sorted) {
    const key = lotKey(trade.symbol, trade.provider);

    if (trade.type === 'BUY') {
      if (!lotsByKey[key]) lotsByKey[key] = [];
      lotsByKey[key].push({
        tradeId: trade.id,
        date: trade.date,
        symbol: trade.symbol.trim().toUpperCase(),
        provider: trade.provider,
        unitCostUSD: calculateUnitCostUSD(trade),
        remainingQuantity: trade.quantity,
        originalQuantity: trade.quantity,
      });
    } else if (trade.type === 'SELL') {
      const symbolLots = lotsByKey[key] || [];
      const validation = validateSellLots(trade, symbolLots);
      if (!validation.valid) {
        throw new Error(
          validation.code === 'nonPositive'
            ? 'SELL_QUANTITY_NON_POSITIVE'
            : `INSUFFICIENT_LOTS:${trade.symbol}:${trade.provider}`,
        );
      }
      const { result, updatedLots } = processSellTrade(trade, symbolLots);
      lotsByKey[key] = updatedLots;
      gains.push(result);
    }
  }

  const remainingLots: FifoLot[] = Object.values(lotsByKey).flat();
  return { gains, remainingLots };
}

// ─── Remittance tax calculation (Thai law) ───────────────────────────────

/**
 * Apply a remittance to a realized gain result.
 * Per Thai Revenue Code: only the gain portion is taxable,
 * converted at the exchange rate on the remittance date.
 */
export function applyRemittance(
  gainResult: RealizedGainResult,
  remittance: RemittanceRecord,
): RealizedGainResult {
  const validation = validateRemittance(gainResult, remittance);
  if (!validation.valid) {
    throw new Error(`INVALID_REMITTANCE:${validation.code ?? 'unknown'}`);
  }

  const reinvested = reinvestedUSDOf(gainResult);
  const newTotalRemitted = gainResult.totalRemittedUSD + remittance.amountUSD;

  // Only the gain portion is taxable — gainPercent × amountUSD
  // Losses cannot create a negative taxable amount
  const taxableUSD = Math.max(0, remittance.amountUSD * gainResult.gainPercent);
  const taxableTHB = taxableUSD * remittance.fxRateTHB;

  return {
    ...gainResult,
    totalRemittedUSD: newTotalRemitted,
    remainingProceedsUSD: Math.max(0, gainResult.sellRevenueUSD - newTotalRemitted - reinvested),
    remittances: [...gainResult.remittances, remittance],
    taxableGainTHB: gainResult.taxableGainTHB + taxableTHB,
  };
}

// ─── Remittance validation ───────────────────────────────────────────────

export type TradeValidationErrorCode = 'nonPositive' | 'saleMismatch' | 'exceedsProceeds';

export interface TradeValidationResult {
  valid: boolean;
  code?: TradeValidationErrorCode;
  availableUSD?: number;
}

function remittableRevenueOf(gain: RealizedGainResult): number {
  return gain.sellRevenueUSD - reinvestedUSDOf(gain);
}

function hasNonPositiveAmount(amountUSD: number): boolean {
  return !Number.isFinite(amountUSD) || amountUSD <= 0;
}

function belongsToAnotherSale(gain: RealizedGainResult, remittance: RemittanceRecord): boolean {
  return remittance.sellTradeId !== gain.sellTradeId;
}

function availableForRemittance(gain: RealizedGainResult): number {
  return remittableRevenueOf(gain) - gain.totalRemittedUSD;
}

function exceedsRemittableProceeds(gain: RealizedGainResult, amountUSD: number): boolean {
  return amountUSD > availableForRemittance(gain) + MONEY_TOLERANCE_USD + FLOAT_EPS;
}

/**
 * Decide whether a remittance may be applied, returning a structured error code when not.
 */
export function validateRemittance(
  gain: RealizedGainResult,
  remittance: RemittanceRecord,
): TradeValidationResult {
  if (hasNonPositiveAmount(remittance.amountUSD)) {
    return { valid: false, code: 'nonPositive' };
  }
  if (belongsToAnotherSale(gain, remittance)) {
    return { valid: false, code: 'saleMismatch' };
  }
  if (exceedsRemittableProceeds(gain, remittance.amountUSD)) {
    return {
      valid: false,
      code: 'exceedsProceeds',
      availableUSD: Math.max(0, availableForRemittance(gain)),
    };
  }
  return { valid: true };
}

// ─── Reinvested proceeds ─────────────────────────────────────────────────

/** USD amount of a gain's proceeds spent on another offshore purchase. */
export function reinvestedUSDOf(gain: RealizedGainResult): number {
  const amount = gain.reinvestedUSD ?? 0;
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

/**
 * Record (or replace) the proceeds of a sale that were spent on another
 * offshore purchase. The amount may not exceed what is left after
 * remittances, so it can only ever reduce the outstanding balance.
 */
export function applyReinvestedAmount(
  gainResult: RealizedGainResult,
  amountUSD: number,
): RealizedGainResult {
  if (!Number.isFinite(amountUSD)) {
    throw new Error('REINVESTED_NOT_FINITE');
  }
  if (amountUSD < 0) {
    throw new Error('REINVESTED_NEGATIVE');
  }
  const limit = gainResult.sellRevenueUSD - gainResult.totalRemittedUSD;
  if (amountUSD === 0) {
    return {
      ...gainResult,
      reinvestedUSD: 0,
      remainingProceedsUSD: Math.max(0, limit),
    };
  }
  if (amountUSD > limit + MONEY_TOLERANCE_USD + FLOAT_EPS) {
    throw new Error('REINVESTED_EXCEEDS_BALANCE');
  }

  return {
    ...gainResult,
    reinvestedUSD: amountUSD,
    remainingProceedsUSD: Math.max(0, limit - amountUSD),
  };
}

export interface GainSummary {
  totalReinvestedUSD: number;
  unremittedUSD: number;
  rows: OutstandingProceedsRow[];
}

export function computeGainSummary(gains: RealizedGainResult[]): GainSummary {
  let totalReinvestedUSD = 0;
  let unremittedUSD = 0;
  const rows: OutstandingProceedsRow[] = [];

  for (const g of gains) {
    const reinvested = reinvestedUSDOf(g);
    totalReinvestedUSD += reinvested;
    const balance = g.sellRevenueUSD - g.totalRemittedUSD - reinvested;
    if (balance > MONEY_TOLERANCE_USD) {
      unremittedUSD += balance;
      rows.push({
        sellTradeId: g.sellTradeId,
        sellDate: g.sellDate,
        symbol: g.symbol,
        provider: g.provider,
        sellRevenueUSD: g.sellRevenueUSD,
        totalRemittedUSD: g.totalRemittedUSD,
        reinvestedUSD: reinvested,
        availableBalanceUSD: balance,
      });
    }
  }

  rows.sort((a, b) => a.sellDate.localeCompare(b.sellDate) || a.symbol.localeCompare(b.symbol));
  return { totalReinvestedUSD, unremittedUSD, rows };
}

// ─── Tax summary ─────────────────────────────────────────────────────────

export function computeTaxSummary(
  trades: TradeTransaction[],
  taxYear: number,
  allGains: RealizedGainResult[] = [],
): TaxSummary {
  const year = String(taxYear);
  const baseGains = allGains.length ? allGains : computeAllRealizedGains(trades).gains;

  const saleYearGains = baseGains.filter((g) => g.sellDate.startsWith(year));
  const yearRemittances = baseGains.flatMap((g) =>
    g.remittances
      .filter((r) => r.remitDate.startsWith(year) && r.unapplied !== true)
      .map((r) => ({ gain: g, remittance: r })),
  );

  const totalRevenueUSD = saleYearGains.reduce((s, g) => s + g.sellRevenueUSD, 0);
  const totalCostBasisUSD = saleYearGains.reduce((s, g) => s + g.buyCostBasisUSD, 0);
  const netGainUSD = saleYearGains.reduce((s, g) => s + g.gainUSD, 0);

  const totalRemittedUSD = yearRemittances.reduce((s, x) => s + x.remittance.amountUSD, 0);

  const taxableUSDOf = (x: (typeof yearRemittances)[number]) =>
    Math.max(0, x.remittance.amountUSD * x.gain.gainPercent);

  const taxableGainUSD = yearRemittances.reduce((s, x) => s + taxableUSDOf(x), 0);

  const taxableGainTHB = yearRemittances.reduce(
    (s, x) => s + taxableUSDOf(x) * x.remittance.fxRateTHB,
    0,
  );

  const excludedLossesUSD = yearRemittances.reduce(
    (s, x) => s + Math.max(0, -(x.remittance.amountUSD * x.gain.gainPercent)),
    0,
  );

  const remittedSellCount = new Set(yearRemittances.map((x) => x.remittance.sellTradeId)).size;

  const providerBreakdown: ProviderBreakdown[] = PROVIDER_OPTIONS.flatMap((provider) => {
    const rows = yearRemittances.filter((x) => x.gain.provider === provider);
    if (rows.length === 0) return [];
    const gainUSD = rows.reduce((s, x) => s + taxableUSDOf(x), 0);
    return [
      {
        provider,
        taxableGainTHB: rows.reduce((s, x) => s + taxableUSDOf(x) * x.remittance.fxRateTHB, 0),
        totalRemittedUSD: rows.reduce((s, x) => s + x.remittance.amountUSD, 0),
        taxableGainUSD: gainUSD,
        gainInRemittancesUSD: gainUSD,
        sellCount: new Set(rows.map((x) => x.remittance.sellTradeId)).size,
      },
    ];
  });

  const {
    totalReinvestedUSD,
    unremittedUSD,
    rows: outstandingRows,
  } = computeGainSummary(saleYearGains);

  const yearTrades = trades.filter((t) => t.date.startsWith(year));

  return {
    taxYear,
    totalRevenueUSD,
    totalCostBasisUSD,
    netGainUSD,
    totalRemittedUSD,
    taxableGainUSD,
    taxableGainTHB,
    excludedLossesUSD,
    totalTransactions: yearTrades.length,
    totalBuyCount: yearTrades.filter((t) => t.type === 'BUY').length,
    totalSellCount: saleYearGains.length,
    totalRemittanceCount: yearRemittances.length,
    remittedSellCount,
    totalReinvestedUSD,
    unremittedUSD,
    outstandingRows,
    providerBreakdown,
  };
}
