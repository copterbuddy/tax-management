import type { FifoMatchDetail, ProviderType } from './trade';

export type RemittanceOutcome = 'gain' | 'loss' | 'breakeven' | 'unapplied';

export interface RemittanceTaxBreakdown {
  remittanceId: string;
  sellTradeId: string;
  symbol: string;
  provider: ProviderType;
  sellDate: string;
  remitDate: string;
  isCrossYearSale: boolean;
  unapplied: boolean;
  notes?: string;
  docRef?: string;
  /** 1-based position among the applied tranches of the sale (0 when unapplied). */
  trancheIndex: number;
  trancheCount: number;
  sellRevenueUSD: number;
  buyCostBasisUSD: number;
  saleGainUSD: number;
  gainPercent: number;
  matchedLots: FifoMatchDetail[];
  reinvestedUSD: number;
  remainingProceedsUSD: number;
  amountUSD: number;
  fxRateTHB: number;
  amountTHB: number;
  outcome: RemittanceOutcome;
  taxableGainUSD: number;
  taxFreePrincipalUSD: number;
  excludedLossUSD: number;
  assessableIncomeTHB: number;
  taxFreePrincipalTHB: number;
  /** Share of the remitted amount that is assessable, in [0, 1]. */
  taxableShareRatio: number;
}

export interface MonthlyRemittancePoint {
  month: number; // 1..12
  remitCount: number;
  remittedUSD: number;
  remittedTHB: number;
  principalTHB: number;
  assessableTHB: number;
  cumulativeRemittedTHB: number;
  cumulativePrincipalTHB: number;
  cumulativeAssessableTHB: number;
  hasCrossYearSale: boolean;
  hasLossRemittance: boolean;
}

export interface TaxYearJourneySummary {
  taxYear: number;
  // Stage 1 — pool (USD)
  saleYearRevenueUSD: number;
  saleYearProfitableRevenueUSD: number;
  saleYearLossRevenueUSD: number;
  fromPriorYearSalesUSD: number;
  poolTotalUSD: number;
  // Stage 2 — fate (USD)
  yearRemittedUSD: number;
  yearRemittedFromSameYearUSD: number;
  yearRemittedFromPriorYearsUSD: number;
  cohortRemittedOtherYearsUSD: number;
  cohortReinvestedUSD: number;
  cohortRemainingOffshoreUSD: number;
  fateTotalUSD: number;
  hasUnclampedOverflow: boolean;
  // Stage 3 — tax result
  totalRemittedTHB: number;
  taxFreePrincipalTHB: number;
  assessableGainTHB: number;
  assessableGainUSD: number;
  excludedLossesUSD: number;
  cohortRemainingGainSalesUSD: number;
  cohortRemainingLossSalesUSD: number;
  cohortRemainingPotentialGainUSD: number;
  // Diagnostics & timeline
  unappliedCount: number;
  unappliedAmountUSD: number;
  months: MonthlyRemittancePoint[];
  activeMonthCount: number;
  showMonthlyChart: boolean;
}
