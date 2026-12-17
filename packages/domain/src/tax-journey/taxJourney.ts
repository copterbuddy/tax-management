import { MONEY_TOLERANCE_USD, VALIDATION } from '../constants';
import type {
  MonthlyRemittancePoint,
  RealizedGainResult,
  RemittanceOutcome,
  RemittanceRecord,
  RemittanceTaxBreakdown,
  TaxYearJourneySummary,
} from '../types';
import { reinvestedUSDOf } from '../fifo/fifoEngine';

const yearOf = (date: string): number => Number(date.slice(0, 4));

export function computeRemittanceBreakdown(
  gain: RealizedGainResult,
  remit: RemittanceRecord,
  trancheIndex: number,
  trancheCount: number,
): RemittanceTaxBreakdown {
  const unapplied = remit.unapplied === true;
  const amountUSD = remit.amountUSD;
  const amountTHB = amountUSD * remit.fxRateTHB;
  const rawGainUSD = amountUSD * gain.gainPercent;
  const taxableGainUSD = unapplied ? 0 : Math.min(amountUSD, Math.max(0, rawGainUSD));
  const excludedLossUSD = unapplied ? 0 : Math.max(0, -rawGainUSD);
  const taxFreePrincipalUSD = unapplied ? 0 : Math.max(0, amountUSD - taxableGainUSD);
  const assessableIncomeTHB = taxableGainUSD * remit.fxRateTHB;
  const taxFreePrincipalTHB = unapplied ? 0 : taxFreePrincipalUSD * remit.fxRateTHB;

  let outcome: RemittanceOutcome;
  if (unapplied) outcome = 'unapplied';
  else if (taxableGainUSD > 0) outcome = 'gain';
  else if (excludedLossUSD > 0) outcome = 'loss';
  else outcome = 'breakeven';

  return {
    remittanceId: remit.id,
    sellTradeId: remit.sellTradeId,
    symbol: gain.symbol,
    provider: gain.provider,
    sellDate: gain.sellDate,
    remitDate: remit.remitDate,
    isCrossYearSale: gain.sellDate.slice(0, 4) !== remit.remitDate.slice(0, 4),
    unapplied,
    ...(remit.notes ? { notes: remit.notes } : {}),
    ...(remit.docRef ? { docRef: remit.docRef } : {}),
    trancheIndex,
    trancheCount,
    sellRevenueUSD: gain.sellRevenueUSD,
    buyCostBasisUSD: gain.buyCostBasisUSD,
    saleGainUSD: gain.gainUSD,
    gainPercent: gain.gainPercent,
    matchedLots: gain.matchedLots,
    reinvestedUSD: reinvestedUSDOf(gain),
    remainingProceedsUSD: gain.remainingProceedsUSD,
    amountUSD,
    fxRateTHB: remit.fxRateTHB,
    amountTHB,
    outcome,
    taxableGainUSD,
    taxFreePrincipalUSD,
    excludedLossUSD,
    assessableIncomeTHB,
    taxFreePrincipalTHB,
    taxableShareRatio: !unapplied && amountUSD > 0 ? Math.min(1, taxableGainUSD / amountUSD) : 0,
  };
}

const byDateThenId = (a: RemittanceRecord, b: RemittanceRecord) =>
  a.remitDate.localeCompare(b.remitDate) || a.id.localeCompare(b.id);

export function computeYearRemittanceBreakdowns(
  gains: RealizedGainResult[],
  taxYear: number,
): RemittanceTaxBreakdown[] {
  const out: RemittanceTaxBreakdown[] = [];
  for (const g of gains) {
    const applied = g.remittances.filter((r) => r.unapplied !== true).sort(byDateThenId);
    for (const r of g.remittances) {
      if (yearOf(r.remitDate) !== taxYear) continue;
      const index = r.unapplied === true ? 0 : applied.findIndex((a) => a.id === r.id) + 1;
      out.push(computeRemittanceBreakdown(g, r, index, applied.length));
    }
  }
  return out;
}

export function computeTaxYearJourney(
  gains: RealizedGainResult[],
  taxYear: number,
): TaxYearJourneySummary {
  const breakdowns = computeYearRemittanceBreakdowns(gains, taxYear);
  const applied = breakdowns.filter((b) => !b.unapplied);
  const unapplied = breakdowns.filter((b) => b.unapplied);

  let saleYearRevenueUSD = 0;
  let saleYearProfitableRevenueUSD = 0;
  let saleYearLossRevenueUSD = 0;
  let cohortRemittedOtherYearsUSD = 0;
  let cohortReinvestedUSD = 0;
  let cohortRemainingOffshoreUSD = 0;
  let cohortRemainingGainSalesUSD = 0;
  let cohortRemainingLossSalesUSD = 0;
  let cohortRemainingPotentialGainUSD = 0;
  let hasUnclampedOverflow = false;

  for (const g of gains) {
    if (yearOf(g.sellDate) !== taxYear) continue;
    const effectiveRev = Math.max(0, g.sellRevenueUSD);
    saleYearRevenueUSD += effectiveRev;
    if (g.gainUSD > 0) saleYearProfitableRevenueUSD += effectiveRev;
    else if (g.gainUSD < 0) saleYearLossRevenueUSD += effectiveRev;
    for (const r of g.remittances) {
      if (r.unapplied !== true && yearOf(r.remitDate) !== taxYear)
        cohortRemittedOtherYearsUSD += r.amountUSD;
    }
    const reinvested = reinvestedUSDOf(g);
    cohortReinvestedUSD += reinvested;
    const balance = effectiveRev - g.totalRemittedUSD - reinvested;
    if (balance < -MONEY_TOLERANCE_USD) hasUnclampedOverflow = true;
    const remaining = Math.max(0, balance);
    cohortRemainingOffshoreUSD += remaining;
    if (g.gainUSD > 0) {
      cohortRemainingGainSalesUSD += remaining;
      cohortRemainingPotentialGainUSD += remaining * Math.max(0, g.gainPercent);
    } else if (g.gainUSD < 0) {
      cohortRemainingLossSalesUSD += remaining;
    }
  }

  const yearRemittedUSD = applied.reduce((s, b) => s + b.amountUSD, 0);
  const yearRemittedFromPriorYearsUSD = applied
    .filter((b) => yearOf(b.sellDate) !== taxYear)
    .reduce((s, b) => s + b.amountUSD, 0);
  const fromPriorYearSalesUSD = yearRemittedFromPriorYearsUSD;
  const yearRemittedFromSameYearUSD = yearRemittedUSD - yearRemittedFromPriorYearsUSD;

  const months: MonthlyRemittancePoint[] = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    remitCount: 0,
    remittedUSD: 0,
    remittedTHB: 0,
    principalTHB: 0,
    assessableTHB: 0,
    cumulativeRemittedTHB: 0,
    cumulativePrincipalTHB: 0,
    cumulativeAssessableTHB: 0,
    hasCrossYearSale: false,
    hasLossRemittance: false,
  }));
  for (const b of applied) {
    const m = months[Number(b.remitDate.slice(5, 7)) - 1];
    if (!m) continue;
    m.remitCount += 1;
    m.remittedUSD += b.amountUSD;
    m.remittedTHB += b.amountTHB;
    m.principalTHB += b.taxFreePrincipalTHB;
    m.assessableTHB += b.assessableIncomeTHB;
    if (b.isCrossYearSale) m.hasCrossYearSale = true;
    if (b.outcome === 'loss') m.hasLossRemittance = true;
  }
  let cumR = 0;
  let cumP = 0;
  let cumA = 0;
  for (const m of months) {
    cumR += m.remittedTHB;
    cumP += m.principalTHB;
    cumA += m.assessableTHB;
    m.cumulativeRemittedTHB = cumR;
    m.cumulativePrincipalTHB = cumP;
    m.cumulativeAssessableTHB = cumA;
  }
  const activeMonthCount = months.filter((m) => m.remitCount > 0).length;

  return {
    taxYear,
    saleYearRevenueUSD,
    saleYearProfitableRevenueUSD,
    saleYearLossRevenueUSD,
    fromPriorYearSalesUSD,
    poolTotalUSD: saleYearRevenueUSD + fromPriorYearSalesUSD,
    yearRemittedUSD,
    yearRemittedFromSameYearUSD,
    yearRemittedFromPriorYearsUSD,
    cohortRemittedOtherYearsUSD,
    cohortReinvestedUSD,
    cohortRemainingOffshoreUSD,
    fateTotalUSD:
      yearRemittedUSD +
      cohortRemittedOtherYearsUSD +
      cohortReinvestedUSD +
      cohortRemainingOffshoreUSD,
    hasUnclampedOverflow,
    totalRemittedTHB: applied.reduce((s, b) => s + b.amountTHB, 0),
    taxFreePrincipalTHB: applied.reduce((s, b) => s + b.taxFreePrincipalTHB, 0),
    assessableGainTHB: applied.reduce((s, b) => s + b.assessableIncomeTHB, 0),
    assessableGainUSD: applied.reduce((s, b) => s + b.taxableGainUSD, 0),
    excludedLossesUSD: applied.reduce((s, b) => s + b.excludedLossUSD, 0),
    cohortRemainingGainSalesUSD,
    cohortRemainingLossSalesUSD,
    cohortRemainingPotentialGainUSD,
    unappliedCount: unapplied.length,
    unappliedAmountUSD: unapplied.reduce((s, b) => s + b.amountUSD, 0),
    months,
    activeMonthCount,
    showMonthlyChart: activeMonthCount >= 2,
  };
}

/** Opt-in estimate only: THB for a hypothetical FX inside the accepted range, otherwise null. */
export function simulateOffshoreGainTHB(
  potentialGainUSD: number,
  fxRateTHB: number,
): number | null {
  if (!Number.isFinite(fxRateTHB) || !Number.isFinite(potentialGainUSD)) return null;
  if (fxRateTHB < VALIDATION.FX_RATE_MIN || fxRateTHB > VALIDATION.FX_RATE_MAX) return null;
  return potentialGainUSD * fxRateTHB;
}
