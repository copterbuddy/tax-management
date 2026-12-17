import type { RealizedGainResult, RemittanceRecord } from '../types/trade';
import {
  computeRemittanceBreakdown,
  computeTaxYearJourney,
  computeYearRemittanceBreakdowns,
  simulateOffshoreGainTHB,
} from './taxJourney';

function remit(
  id: string,
  sellTradeId: string,
  amountUSD: number,
  remitDate: string,
  fxRateTHB: number,
  unapplied = false,
): RemittanceRecord {
  return {
    id,
    sellTradeId,
    amountUSD,
    remitDate,
    fxRateTHB,
    ...(unapplied ? { unapplied: true } : {}),
  };
}

function gain(
  over: Partial<RealizedGainResult> & { sellTradeId: string; sellDate: string },
  remittances: RemittanceRecord[] = [],
): RealizedGainResult {
  const revenue = over.sellRevenueUSD ?? 1000;
  const cost = over.buyCostBasisUSD ?? 980;
  const applied = remittances.filter((r) => !r.unapplied).reduce((s, r) => s + r.amountUSD, 0);
  const reinvested = over.reinvestedUSD ?? 0;
  return {
    symbol: 'AAPL',
    provider: 'Dime',
    sellQuantity: 1,
    sellRevenueUSD: revenue,
    buyCostBasisUSD: cost,
    gainUSD: revenue - cost,
    gainPercent: (revenue - cost) / revenue,
    matchedLots: [],
    totalRemittedUSD: applied,
    remainingProceedsUSD: revenue - applied - reinvested,
    remittances,
    taxableGainTHB: 0,
    ...over,
  };
}

describe('computeRemittanceBreakdown', () => {
  it('splits a profitable remittance into principal and assessable THB', () => {
    const r = remit('r1', 's1', 500, '2026-03-10', 35);
    const g = gain({ sellTradeId: 's1', sellDate: '2026-02-01' }, [r]);
    const b = computeRemittanceBreakdown(g, r, 1, 1);
    expect(b.outcome).toBe('gain');
    expect(b.taxableGainUSD).toBeCloseTo(10, 6);
    expect(b.taxFreePrincipalUSD).toBeCloseTo(490, 6);
    expect(b.amountTHB).toBeCloseTo(17500, 6);
    expect(b.assessableIncomeTHB).toBeCloseTo(350, 6);
    expect(b.taxFreePrincipalTHB + b.assessableIncomeTHB).toBeCloseTo(b.amountTHB, 6);
    expect(b.taxableShareRatio).toBeCloseTo(0.02, 6);
    expect(b.isCrossYearSale).toBe(false);
  });

  it('clamps a loss remittance to 0 assessable THB', () => {
    const r = remit('r1', 's1', 500, '2026-03-10', 35);
    const g = gain({ sellTradeId: 's1', sellDate: '2026-02-01', buyCostBasisUSD: 1100 }, [r]);
    const b = computeRemittanceBreakdown(g, r, 1, 1);
    expect(b.outcome).toBe('loss');
    expect(b.assessableIncomeTHB).toBe(0);
    expect(b.taxFreePrincipalTHB).toBeCloseTo(b.amountTHB, 6);
    expect(b.excludedLossUSD).toBeGreaterThan(0);
  });

  it('handles extreme loss gainPercent below -1', () => {
    const r = remit('r1', 's1', 500, '2026-03-10', 35);
    const g = gain({ sellTradeId: 's1', sellDate: '2026-02-01', gainPercent: -1.25 }, [r]);
    const b = computeRemittanceBreakdown(g, r, 1, 1);
    expect(b.assessableIncomeTHB).toBe(0);
    expect(b.taxFreePrincipalUSD).toBe(500);
    expect(b.excludedLossUSD).toBeCloseTo(625, 6);
  });

  it('never produces NaN for zero gain or zero revenue', () => {
    const r = remit('r1', 's1', 0, '2026-03-10', 35);
    const g = gain(
      {
        sellTradeId: 's1',
        sellDate: '2026-02-01',
        sellRevenueUSD: 0,
        buyCostBasisUSD: 0,
        gainPercent: 0,
      },
      [r],
    );
    const b = computeRemittanceBreakdown(g, r, 1, 1);
    expect(b.outcome).toBe('breakeven');
    expect(b.taxableShareRatio).toBe(0);
    expect(Number.isNaN(b.assessableIncomeTHB)).toBe(false);
  });

  it('marks unapplied records and zeroes the split', () => {
    const r = remit('r1', 's1', 500, '2026-03-10', 35, true);
    const g = gain({ sellTradeId: 's1', sellDate: '2026-02-01' }, [r]);
    const b = computeRemittanceBreakdown(g, r, 0, 0);
    expect(b.outcome).toBe('unapplied');
    expect(b.unapplied).toBe(true);
    expect(b.assessableIncomeTHB).toBe(0);
  });

  it('flags a cross-year sale', () => {
    const r = remit('r1', 's1', 100, '2026-03-10', 35);
    const g = gain({ sellTradeId: 's1', sellDate: '2025-12-20' }, [r]);
    expect(computeRemittanceBreakdown(g, r, 1, 1).isCrossYearSale).toBe(true);
  });
});

describe('computeYearRemittanceBreakdowns', () => {
  it('returns only the tax year and numbers tranches chronologically', () => {
    const r1 = remit('r2', 's1', 100, '2026-05-10', 35);
    const r2 = remit('r1', 's1', 100, '2026-03-10', 35);
    const r3 = remit('r3', 's1', 100, '2027-01-10', 35);
    const g = gain({ sellTradeId: 's1', sellDate: '2026-02-01' }, [r1, r2, r3]);
    const list = computeYearRemittanceBreakdowns([g], 2026);
    expect(list).toHaveLength(2);
    const byId = Object.fromEntries(list.map((b) => [b.remittanceId, b]));
    expect(byId['r1'].trancheIndex).toBe(1);
    expect(byId['r2'].trancheIndex).toBe(2);
    expect(byId['r1'].trancheCount).toBe(3);
  });
});

describe('computeTaxYearJourney', () => {
  it('conserves proceeds across years (stage 1 === stage 2)', () => {
    const g2026 = gain(
      { sellTradeId: 'a', sellDate: '2026-02-01', sellRevenueUSD: 1000, reinvestedUSD: 100 },
      [remit('r1', 'a', 300, '2026-03-01', 35), remit('r2', 'a', 200, '2027-01-05', 35)],
    );
    const g2025 = gain({ sellTradeId: 'b', sellDate: '2025-11-01', sellRevenueUSD: 800 }, [
      remit('r3', 'b', 150, '2026-04-01', 34),
    ]);
    const j = computeTaxYearJourney([g2026, g2025], 2026);
    expect(j.saleYearRevenueUSD).toBe(1000);
    expect(j.fromPriorYearSalesUSD).toBe(150);
    expect(j.yearRemittedUSD).toBe(450);
    expect(j.yearRemittedFromSameYearUSD).toBe(300);
    expect(j.yearRemittedFromPriorYearsUSD).toBe(150);
    expect(j.cohortRemittedOtherYearsUSD).toBe(200);
    expect(j.cohortReinvestedUSD).toBe(100);
    expect(j.cohortRemainingOffshoreUSD).toBe(400);
    expect(j.poolTotalUSD).toBeCloseTo(j.fateTotalUSD, 6);
    expect(j.hasUnclampedOverflow).toBe(false);
  });

  it('splits sale revenue into profitable and loss sales', () => {
    const w = gain({
      sellTradeId: 'w',
      sellDate: '2026-01-10',
      sellRevenueUSD: 1000,
      buyCostBasisUSD: 900,
    });
    const l = gain({
      sellTradeId: 'l',
      sellDate: '2026-01-11',
      sellRevenueUSD: 500,
      buyCostBasisUSD: 600,
    });
    const j = computeTaxYearJourney([w, l], 2026);
    expect(j.saleYearProfitableRevenueUSD).toBe(1000);
    expect(j.saleYearLossRevenueUSD).toBe(500);
    expect(j.cohortRemainingGainSalesUSD).toBe(1000);
    expect(j.cohortRemainingLossSalesUSD).toBe(500);
    expect(j.cohortRemainingPotentialGainUSD).toBeCloseTo(100, 6);
  });

  it('reports a zero-remittance year cleanly', () => {
    const g = gain({ sellTradeId: 'a', sellDate: '2026-02-01', buyCostBasisUSD: 1200 });
    const j = computeTaxYearJourney([g], 2026);
    expect(j.yearRemittedUSD).toBe(0);
    expect(j.totalRemittedTHB).toBe(0);
    expect(j.cohortRemainingPotentialGainUSD).toBe(0);
    expect(j.activeMonthCount).toBe(0);
    expect(j.showMonthlyChart).toBe(false);
    expect(j.months).toHaveLength(12);
  });

  it('computes the tax result stage and excludes losses', () => {
    const w = gain(
      { sellTradeId: 'w', sellDate: '2026-01-10', sellRevenueUSD: 1000, buyCostBasisUSD: 900 },
      [remit('r1', 'w', 500, '2026-02-01', 35)],
    );
    const l = gain(
      { sellTradeId: 'l', sellDate: '2026-01-11', sellRevenueUSD: 500, buyCostBasisUSD: 600 },
      [remit('r2', 'l', 100, '2026-02-02', 35)],
    );
    const j = computeTaxYearJourney([w, l], 2026);
    expect(j.totalRemittedTHB).toBeCloseTo(21000, 6);
    expect(j.assessableGainUSD).toBeCloseTo(50, 6);
    expect(j.assessableGainTHB).toBeCloseTo(1750, 6);
    expect(j.taxFreePrincipalTHB).toBeCloseTo(19250, 6);
    expect(j.excludedLossesUSD).toBeCloseTo(20, 6);
  });

  it('builds months, cumulative totals, and ignores unapplied', () => {
    const g = gain({ sellTradeId: 'a', sellDate: '2026-01-10', sellRevenueUSD: 1000 }, [
      remit('r1', 'a', 100, '2026-02-03', 35),
      remit('r2', 'a', 100, '2026-04-03', 35),
      remit('r3', 'a', 100, '2026-04-20', 35, true),
    ]);
    const j = computeTaxYearJourney([g], 2026);
    expect(j.months[1].remitCount).toBe(1);
    expect(j.months[3].remitCount).toBe(1);
    expect(j.months[3].cumulativeRemittedTHB).toBeCloseTo(7000, 6);
    expect(j.activeMonthCount).toBe(2);
    expect(j.showMonthlyChart).toBe(true);
    expect(j.unappliedCount).toBe(1);
    expect(j.unappliedAmountUSD).toBe(100);
  });

  it('does not count a month holding only unapplied remittances as active', () => {
    const g = gain({ sellTradeId: 'a', sellDate: '2026-01-10' }, [
      remit('r1', 'a', 100, '2026-02-03', 35),
      remit('r2', 'a', 100, '2026-04-03', 35, true),
    ]);
    const j = computeTaxYearJourney([g], 2026);
    expect(j.activeMonthCount).toBe(1);
    expect(j.showMonthlyChart).toBe(false);
  });

  it('marks months with cross-year sales and loss remittances', () => {
    const g = gain({ sellTradeId: 'a', sellDate: '2025-12-10', buyCostBasisUSD: 1100 }, [
      remit('r1', 'a', 100, '2026-01-03', 35),
    ]);
    const j = computeTaxYearJourney([g], 2026);
    expect(j.months[0].hasCrossYearSale).toBe(true);
    expect(j.months[0].hasLossRemittance).toBe(true);
  });
});

describe('simulateOffshoreGainTHB', () => {
  it('multiplies by FX inside 20..50', () => {
    expect(simulateOffshoreGainTHB(400, 34.5)).toBeCloseTo(13800, 6);
    expect(simulateOffshoreGainTHB(400, 20)).toBe(8000);
    expect(simulateOffshoreGainTHB(400, 50)).toBe(20000);
  });
  it('returns null outside the allowed range', () => {
    expect(simulateOffshoreGainTHB(400, 15)).toBeNull();
    expect(simulateOffshoreGainTHB(400, 51)).toBeNull();
    expect(simulateOffshoreGainTHB(400, Number.NaN)).toBeNull();
  });
});

// ─── Edge cases & conservation guards (Task 1.3) ─────────────────────────────

describe('taxJourney edge cases and conservation guards', () => {
  it('clamps taxFreePrincipalTHB >= 0 when gainPercent > 1', () => {
    const r = remit('r_gt1', 's_gt1', 100, '2026-03-10', 35);
    const g = gain(
      {
        sellTradeId: 's_gt1',
        sellDate: '2026-02-01',
        sellRevenueUSD: 100,
        buyCostBasisUSD: -49,
        gainUSD: 149,
        gainPercent: 1.49,
      },
      [r],
    );
    const b = computeRemittanceBreakdown(g, r, 1, 1);
    expect(b.taxableGainUSD).toBe(100);
    expect(b.taxFreePrincipalUSD).toBe(0);
    expect(b.taxFreePrincipalTHB).toBe(0);
    expect(b.assessableIncomeTHB).toBe(3500);
  });

  it('excludes breakeven sales (gainUSD === 0) from loss revenue and remaining loss buckets', () => {
    const breakeven = gain({
      sellTradeId: 's_be',
      sellDate: '2026-03-01',
      sellRevenueUSD: 1000,
      buyCostBasisUSD: 1000,
      gainUSD: 0,
      gainPercent: 0,
    });
    const j = computeTaxYearJourney([breakeven], 2026);
    expect(j.saleYearRevenueUSD).toBe(1000);
    expect(j.saleYearProfitableRevenueUSD).toBe(0);
    expect(j.saleYearLossRevenueUSD).toBe(0);
    expect(j.cohortRemainingGainSalesUSD).toBe(0);
    expect(j.cohortRemainingLossSalesUSD).toBe(0);
    expect(j.poolTotalUSD).toBe(j.fateTotalUSD);
  });

  it('conserves Stage 1/2 USD and avoids false overflow when fees exceed sell notional (sellRevenueUSD < 0)', () => {
    const negRev = gain({
      sellTradeId: 's_neg',
      sellDate: '2026-04-01',
      sellRevenueUSD: -0.5,
      buyCostBasisUSD: 1,
      gainUSD: -1.5,
      gainPercent: 0,
    });
    const j = computeTaxYearJourney([negRev], 2026);
    expect(j.hasUnclampedOverflow).toBe(false);
    expect(j.poolTotalUSD).toBeCloseTo(j.fateTotalUSD, 6);
  });

  it('guards negative and NaN reinvestedUSD via reinvestedUSDOf', () => {
    const badReinvested = gain({
      sellTradeId: 's_bad_re',
      sellDate: '2026-04-01',
      sellRevenueUSD: 500,
      reinvestedUSD: -50,
    });
    const nanReinvested = gain({
      sellTradeId: 's_nan_re',
      sellDate: '2026-04-01',
      sellRevenueUSD: 500,
      reinvestedUSD: Number.NaN,
    });
    const r = remit('r_re', 's_bad_re', 100, '2026-04-02', 35);
    expect(
      computeRemittanceBreakdown({ ...badReinvested, remittances: [r] }, r, 1, 1).reinvestedUSD,
    ).toBe(0);
    const j = computeTaxYearJourney([badReinvested, nanReinvested], 2026);
    expect(j.cohortReinvestedUSD).toBe(0);
    expect(Number.isFinite(j.fateTotalUSD)).toBe(true);
  });

  it('keeps Stage 3 assessableGainTHB consistent even when a remittance has an out-of-range month string', () => {
    const r = remit('r_bad_m', 's_m', 500, '2026-13-01', 35);
    const g = gain(
      {
        sellTradeId: 's_m',
        sellDate: '2026-01-10',
        sellRevenueUSD: 1000,
        buyCostBasisUSD: 980,
        gainUSD: 20,
        gainPercent: 0.02,
      },
      [r],
    );
    const j = computeTaxYearJourney([g], 2026);
    expect(j.assessableGainUSD).toBeCloseTo(10, 6);
    expect(j.assessableGainTHB).toBeCloseTo(350, 6);
    expect(j.totalRemittedTHB).toBeCloseTo(17500, 6);
  });
});
