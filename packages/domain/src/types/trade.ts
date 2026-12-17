export type TradeType = 'BUY' | 'SELL';
export type ProviderType = 'Dime' | 'Liberator' | 'FinansiaSyrus';

export interface TradeTransaction {
  id: string;
  date: string; // YYYY-MM-DD
  symbol: string;
  type: TradeType;
  provider: ProviderType;
  quantity: number;
  priceUSD: number; // Unit price in USD
  grossAmountUSD?: number; // Pre-fee notional printed on the broker slip — authoritative when present
  commissionUSD: number; // Total commission in USD
  exchangeFeeUSD: number; // Exchange/market fee in USD
  tafFeeUSD: number; // TAF (Trading Activity Fee) in USD — SELL only
  commissionRebateUSD: number; // Commission rebate/promotional discount in USD
  vatUSD: number; // VAT (Value Added Tax) in USD — 7% on fees
  notes?: string;
}

export interface RemittanceRecord {
  id: string;
  sellTradeId: string;
  amountUSD: number; // Amount remitted in USD
  remitDate: string; // YYYY-MM-DD — date funds arrived in Thailand
  fxRateTHB: number; // Exchange rate on remittance date
  notes?: string;
  /**
   * True when the sale can no longer support this record (its proceeds shrank
   * below what was remitted). Kept for the audit trail, excluded from totals.
   */
  unapplied?: boolean;
  /** Link to the supporting document (bank slip, broker note) — http(s) only. */
  docRef?: string;
}

export interface FifoLot {
  tradeId: string;
  date: string;
  symbol: string;
  provider: ProviderType;
  unitCostUSD: number; // Cost per unit in USD
  remainingQuantity: number;
  originalQuantity: number;
}

export interface FifoMatchDetail {
  buyTradeId: string;
  buyDate: string;
  buyProvider: ProviderType;
  matchedQuantity: number;
  buyUnitCostUSD: number;
  buyTotalCostUSD: number;
}

export interface RealizedGainResult {
  sellTradeId: string;
  sellDate: string;
  symbol: string;
  provider: ProviderType;
  sellQuantity: number;
  sellRevenueUSD: number; // Total USD revenue after deducting commission
  buyCostBasisUSD: number; // Total USD cost of matched buy lots
  gainUSD: number; // Revenue minus cost basis (USD)
  gainPercent: number; // gainUSD / sellRevenueUSD (0-1)
  matchedLots: FifoMatchDetail[];
  // Remittance tracking
  totalRemittedUSD: number;
  remainingProceedsUSD: number; // revenue − remitted − reinvested
  remittances: RemittanceRecord[];
  taxableGainTHB: number; // Sum of (remitUSD × gainPercent × remitFX) across all remittances
  /** Proceeds spent on another offshore purchase (USD). Absent means 0. */
  reinvestedUSD?: number;
  /**
   * Free-text explanation the user attaches to a sale ("proceeds went into
   * SPGI"). Describes the result; never feeds any computation.
   */
  note?: string;
}

export interface ProviderBreakdown {
  provider: ProviderType;
  taxableGainTHB: number;
  totalRemittedUSD: number;
  /** Gain represented by the money remitted this year. */
  taxableGainUSD: number;
  /** Same figure as `taxableGainUSD`, named for the row's USD role. */
  gainInRemittancesUSD: number;
  sellCount: number; // Distinct sales with a remittance in the year
}

/** One gain that still has proceeds outside Thailand, as the Trades tab lists it. */
export interface OutstandingProceedsRow {
  sellTradeId: string;
  sellDate: string;
  symbol: string;
  provider: ProviderType;
  sellRevenueUSD: number;
  totalRemittedUSD: number;
  reinvestedUSD: number;
  availableBalanceUSD: number;
}

export interface TaxSummary {
  taxYear: number;
  totalRevenueUSD: number; // Sales dated in the tax year
  totalCostBasisUSD: number; // Sales dated in the tax year
  netGainUSD: number; // Sales dated in the tax year
  totalRemittedUSD: number; // Remittances dated in the tax year
  taxableGainUSD: number; // Gain portion of remittances (USD)
  taxableGainTHB: number; // Gain converted at remittance FX rates
  excludedLossesUSD: number; // Losses not deductible
  totalTransactions: number;
  totalBuyCount: number;
  totalSellCount: number;
  totalRemittanceCount: number;
  remittedSellCount: number; // Distinct sales remitted in the tax year
  totalReinvestedUSD: number; // Reinvested proceed of sales dated in the tax year
  unremittedUSD: number; // Proceeds still outside Thailand, Σ per-gain clamped
  outstandingRows: OutstandingProceedsRow[];
  providerBreakdown: ProviderBreakdown[]; // Per-provider KPI
}

/**
 * Why the last ledger write was refused, as the UI needs it.
 */
export type LedgerError = { code: 'reinvestedExceedsBalance' };
