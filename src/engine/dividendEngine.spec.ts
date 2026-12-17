import {
  calculateDividendTHB,
  calculateWhtCredit,
  validateRemittance,
  applyDividendRemittance,
  computeDividendSummary,
  getDividendYears,
} from './dividendEngine';
import { getAvailableSymbols } from '../utils/symbols';
import type { DividendRecord, DividendRemittance, TradeTransaction } from '../types/trade';

// ─── Test Fixtures ────────────────────────────────────────────────────────

export function makeDividend(overrides: Partial<DividendRecord> = {}): DividendRecord {
  const baseRecord: DividendRecord = {
    id: 'div_12345',
    date: '2026-01-15',
    symbol: 'AAPL',
    country: 'US',
    grossAmountUSD: 1000,
    whtRate: 15,
    whtAmountUSD: 150,
    netAmountUSD: 850,
    dividendFxRate: 35,
    grossAmountTHB: 35000,
    whtAmountTHB: 5250,
    netAmountTHB: 29750,
    totalRemittedUSD: 0,
    remainingToRemitUSD: 850,
    remittances: [],
    notes: undefined,
  };

  return {
    ...baseRecord,
    ...overrides,
  } as DividendRecord;
}

export function makeRemittance(overrides: Partial<DividendRemittance> = {}): DividendRemittance {
  const baseRemittance: DividendRemittance = {
    id: 'rem_12345',
    dividendId: 'div_12345',
    amountUSD: 500,
    remitDate: '2026-01-15',
    remitFxRate: 35,
    remitTHB: 17500,
    reportableIncomeTHB: 17500,
    whtCreditTHB: 5250,
    notes: undefined,
  };

  return {
    ...baseRemittance,
    ...overrides,
  } as DividendRemittance;
}

// ─── Engine Tests ──────────────────────────────────────────────────────────

describe('calculateDividendTHB', () => {
  it('computes THB snapshot at dividend-date rate', () => {
    const result = calculateDividendTHB(1000, 15, 35);
    expect(result.grossAmountTHB).toBe(35_000);
    expect(result.whtAmountTHB).toBe(5_250);
    expect(result.netAmountTHB).toBe(29_750);
  });

  it('0% WHT boundary: gross = net, wht = 0', () => {
    const result = calculateDividendTHB(1000, 0, 35);
    expect(result.grossAmountTHB).toBe(35_000);
    expect(result.whtAmountTHB).toBe(0);
    expect(result.netAmountTHB).toBe(35_000);
  });

  it('100% WHT: net = 0', () => {
    const result = calculateDividendTHB(1000, 100, 35);
    expect(result.grossAmountTHB).toBe(35_000);
    expect(result.whtAmountTHB).toBe(35_000);
    expect(result.netAmountTHB).toBeCloseTo(0, 10);
  });
});

describe('calculateWhtCredit', () => {
  // BR3: proportional credit, remittance-date FX, not dividend-date FX
  it('proportional credit for partial remit (USD 500 of net 850 at FX 31 → ฿2,735.29)', () => {
    const credit = calculateWhtCredit(500, 850, 150, 31);
    // (500/850) × 150 × 31 = 2735.294117...
    expect(credit).toBeCloseTo(2735.29, 2);
  });

  it('completing remit (USD 350 of net 850 at FX 32 → ฿1,976.47)', () => {
    const credit = calculateWhtCredit(350, 850, 150, 32);
    // (350/850) × 150 × 32 = 1976.470588...
    expect(credit).toBeCloseTo(1976.47, 2);
  });

  it('full remit equals whole withheld THB', () => {
    const credit = calculateWhtCredit(850, 850, 150, 35);
    // (850/850) × 150 × 35 = 5250
    expect(credit).toBeCloseTo(5250, 2);
  });

  it('0% WHT yields 0 credit', () => {
    expect(calculateWhtCredit(500, 850, 0, 35)).toBe(0);
  });

  it('0 remitted yields 0 credit', () => {
    expect(calculateWhtCredit(0, 850, 150, 35)).toBe(0);
  });

  it('does not exceed whole withheld when remit == net', () => {
    expect(calculateWhtCredit(850, 850, 150, 35)).toBeCloseTo(5250, 2);
  });
});

// BR3: differential-FX invariant — reportable income & WHT credit depend only on remitFxRate
describe('WHT credit differential-FX invariance', () => {
  it('two records differing only in dividendFxRate yield identical summary THB and WHT credit when remitFxRate is equal', () => {
    const recDivFx30 = makeDividend({ id: 'div_fx30', dividendFxRate: 30, remittances: [] });
    const recDivFx35 = makeDividend({ id: 'div_fx35', dividendFxRate: 35, remittances: [] });
    const remitA = makeRemittance({
      id: 'rem_a',
      dividendId: 'div_fx30',
      amountUSD: 500,
      remitFxRate: 31,
      remitTHB: 500 * 31,
      reportableIncomeTHB: 500 * 31,
      whtCreditTHB: calculateWhtCredit(500, 850, 150, 31),
    });
    const remitB = makeRemittance({
      id: 'rem_b',
      dividendId: 'div_fx35',
      amountUSD: 500,
      remitFxRate: 31,
      remitTHB: 500 * 31,
      reportableIncomeTHB: 500 * 31,
      whtCreditTHB: calculateWhtCredit(500, 850, 150, 31),
    });
    const s30 = computeDividendSummary([applyDividendRemittance(recDivFx30, remitA)], 2026);
    const s35 = computeDividendSummary([applyDividendRemittance(recDivFx35, remitB)], 2026);
    expect(s30.totalReportableIncomeTHB).toBeCloseTo(15500, 4);
    expect(s30.totalReportableIncomeTHB).toBe(s35.totalReportableIncomeTHB);
    expect(s30.totalWhtCreditTHB).toBe(s35.totalWhtCreditTHB);
    expect(s30.totalGrossEquivalentTHB).toBe(s35.totalGrossEquivalentTHB);
    expect(s30.totalReportableIncomeTHB).not.toBeCloseTo(500 * 30, 2);
  });

  it('credit changes with remitFxRate but NOT with dividendFxRate', () => {
    const baseCredit = calculateWhtCredit(500, 850, 150, 31);
    // Change only the dividendFxRate conceptually — the function does not accept it,
    // so calling with a different remitFxRate is the only way to change output.
    expect(calculateWhtCredit(500, 850, 150, 32)).toBeCloseTo((500 / 850) * 150 * 32, 2);
    expect(baseCredit).toBeCloseTo((500 / 850) * 150 * 31, 2);
    // The divisor is netAmountUSD in USD terms, unaffected by any FX rate.
  });
});

describe('validateRemittance', () => {
  it('rejects 0 amount', () => {
    const result = validateRemittance(makeDividend(), 0);
    expect(result.valid).toBe(false);
    expect(result.code).toBe('nonPositive');
  });

  it('rejects negative amount', () => {
    const result = validateRemittance(makeDividend(), -100);
    expect(result.valid).toBe(false);
    expect(result.code).toBe('nonPositive');
  });

  it('rejects amount above remainingToRemitUSD with structured remaining balance', () => {
    const result = validateRemittance(makeDividend(), 1000);
    expect(result.valid).toBe(false);
    expect(result.code).toBe('exceedsRemaining');
    expect(result.availableUSD).toBeCloseTo(850, 2);
  });

  it('accepts exact remaining balance', () => {
    const result = validateRemittance(makeDividend(), 850);
    expect(result.valid).toBe(true);
  });
});

describe('applyDividendRemittance', () => {
  it('appends remittance, updates totals, does not mutate input', () => {
    const record = makeDividend();
    const remittance = makeRemittance();

    const updated = applyDividendRemittance(record, remittance);

    expect(updated).not.toBe(record); // new object
    expect(updated.remittances).not.toBe(record.remittances); // new array
    expect(updated.remittances).toHaveLength(1);
    expect(updated.totalRemittedUSD).toBe(500);
    expect(updated.remainingToRemitUSD).toBe(350);
  });

  it('throws on amount above remaining balance', () => {
    const record = makeDividend();
    const overBalance = makeRemittance({ amountUSD: 1000 });

    expect(() => applyDividendRemittance(record, overBalance)).toThrow();
  });

  it('original record is unchanged after application', () => {
    const record = makeDividend();
    const remittance = makeRemittance();

    applyDividendRemittance(record, remittance);

    // Input untouched
    expect(record.remittances).toHaveLength(0);
    expect(record.totalRemittedUSD).toBe(0);
    expect(record.remainingToRemitUSD).toBe(850);
  });
});

describe('Two-step partial remittance flow', () => {
  it('USD 500 then USD 350 of net 850 leaves remaining 0 and credits totalling ฿4,711.76', () => {
    let record = makeDividend({ remainingToRemitUSD: 850 });

    const credit1 = calculateWhtCredit(500, 850, 150, 31); // 2735.29
    const remittance1 = makeRemittance({
      id: 'rem_1',
      amountUSD: 500,
      remitDate: '2026-01-15',
      remitFxRate: 31,
      whtCreditTHB: credit1,
      reportableIncomeTHB: 500 * 31,
      remitTHB: 500 * 31,
    });

    record = applyDividendRemittance(record, remittance1);
    expect(record.remainingToRemitUSD).toBe(350);

    const credit2 = calculateWhtCredit(350, 850, 150, 32); // 1976.47
    const remittance2 = makeRemittance({
      id: 'rem_2',
      amountUSD: 350,
      remitDate: '2026-01-16',
      remitFxRate: 32,
      whtCreditTHB: credit2,
      reportableIncomeTHB: 350 * 32,
      remitTHB: 350 * 32,
    });

    record = applyDividendRemittance(record, remittance2);
    expect(record.remainingToRemitUSD).toBe(0);

    const totalCredit = credit1 + credit2;
    expect(totalCredit).toBeCloseTo(4711.76, 2);
  });
});

describe('computeDividendSummary', () => {
  const buildFullRecord = (overrides: Partial<DividendRecord> = {}): DividendRecord => {
    const record = makeDividend(overrides);
    const remittance = makeRemittance({
      id: 'rem_full',
      amountUSD: record.netAmountUSD,
      remitDate: '2026-01-15',
      remitFxRate: 35,
      whtCreditTHB: calculateWhtCredit(
        record.netAmountUSD,
        record.netAmountUSD,
        record.whtAmountUSD,
        35,
      ),
      reportableIncomeTHB: record.netAmountUSD * 35,
      remitTHB: record.netAmountUSD * 35,
    });
    return {
      ...record,
      remittances: [remittance],
      totalRemittedUSD: record.netAmountUSD,
      remainingToRemitUSD: 0,
    };
  };

  it('single-year full remittance', () => {
    const record = buildFullRecord();
    const summary = computeDividendSummary([record], 2026);

    expect(summary.taxYear).toBe(2026);
    expect(summary.totalRemittedUSD).toBe(850);
    expect(summary.totalWhtCreditTHB).toBeCloseTo(5250, 2);
    expect(summary.recordCount).toBe(1);
    expect(summary.remittedCount).toBe(1);
  });

  it('partial remittance (2026 half only) attributed to 2026', () => {
    const record = makeDividend({
      id: 'div_partial',
      remittances: [
        makeRemittance({
          id: 'rem_h2026',
          amountUSD: 500,
          remitDate: '2026-06-01',
          remitFxRate: 31,
          whtCreditTHB: calculateWhtCredit(500, 850, 150, 31),
          reportableIncomeTHB: 500 * 31,
          remitTHB: 500 * 31,
        }),
      ],
    });

    const summary = computeDividendSummary([record], 2026);
    expect(summary.totalRemittedUSD).toBe(500);
    expect(summary.totalWhtCreditTHB).toBeCloseTo(2735.29, 2);
  });

  it('partial remittance split across 2026/2027 attributed per year', () => {
    const record = makeDividend({ id: 'div_split' });
    const remit2026 = makeRemittance({
      id: 'rem_s2026',
      amountUSD: 500,
      remitDate: '2026-06-01',
      remitFxRate: 31,
      whtCreditTHB: calculateWhtCredit(500, 850, 150, 31),
      reportableIncomeTHB: 500 * 31,
      remitTHB: 500 * 31,
    });
    const remit2027 = makeRemittance({
      id: 'rem_s2027',
      amountUSD: 350,
      remitDate: '2027-06-01',
      remitFxRate: 32,
      whtCreditTHB: calculateWhtCredit(350, 850, 150, 32),
      reportableIncomeTHB: 350 * 32,
      remitTHB: 350 * 32,
    });

    const rec2026 = { ...record, remittances: [remit2026] };
    const rec2027 = { ...record, id: 'div_split_2', remittances: [remit2027] };

    const summary2026 = computeDividendSummary([rec2026], 2026);
    const summary2027 = computeDividendSummary([rec2027], 2027);

    expect(summary2026.recordCount).toBe(1);
    expect(summary2026.totalRemittedUSD).toBe(500);

    expect(summary2027.recordCount).toBe(1);
    expect(summary2027.totalRemittedUSD).toBe(350);
  });

  it('dividend with no remittance in selected year is excluded', () => {
    const record = makeDividend({
      id: 'div_empty',
      remittances: [],
    });

    const summary = computeDividendSummary([record], 2026);

    expect(summary.recordCount).toBe(0);
    expect(summary.totalRemittedUSD).toBe(0);
  });

  it('proportional gross/WHT attribution for split case (2026 = 58.82%)', () => {
    const record = makeDividend({ id: 'div_attr' });
    const remit2026 = makeRemittance({
      id: 'rem_attr_2026',
      amountUSD: 500,
      remitDate: '2026-06-01',
      remitFxRate: 31,
      whtCreditTHB: 0,
      reportableIncomeTHB: 0,
      remitTHB: 0,
    });

    const summary = computeDividendSummary([{ ...record, remittances: [remit2026] }], 2026);

    // 500 / 850 ≈ 58.82%
    const proportion = 500 / 850;
    expect(summary.totalGrossUSD).toBeCloseTo(1000 * proportion, 2);
    expect(summary.totalWhtUSD).toBeCloseTo(150 * proportion, 2);
  });

  // KNOWN ISSUE NOTE: totalUnremittedUSD sums ALL records (not year-scoped),
  // and recordCount/remittedCount count only year-remitted records.
  // These are current behaviours, deliberately not "fixed" in this change.
  it('totalUnremittedUSD sums all records (not year-scoped) — known behaviour', () => {
    const unremitted = makeDividend({
      id: 'div_unrem',
      remittances: [],
      remainingToRemitUSD: 850,
    });
    const remitted = buildFullRecord({ id: 'div_rem' });

    const summary = computeDividendSummary([unremitted, remitted], 2026);

    // 850 from unremitted + 0 from fully-remitted = 850
    expect(summary.totalUnremittedUSD).toBe(850);
    // Only the fully-remitted record has a 2026 remittance → recordCount is 1
    expect(summary.recordCount).toBe(1);
    expect(summary.remittedCount).toBe(1);
  });
});

describe('getAvailableSymbols', () => {
  const makeTrade = (symbol: string, type: 'BUY' | 'SELL' = 'BUY'): TradeTransaction => ({
    id: `t_${symbol}`,
    date: '2026-01-15',
    symbol,
    type,
    provider: 'Dime',
    quantity: 10,
    priceUSD: 150,
    commissionUSD: 1,
    exchangeFeeUSD: 0,
    tafFeeUSD: 0,
    commissionRebateUSD: 0,
    vatUSD: 0,
  });

  it('unique BUY symbols sorted; SELL excluded', () => {
    const trades: TradeTransaction[] = [
      makeTrade('AAPL'),
      makeTrade('GOOGL'),
      makeTrade('AAPL', 'SELL'),
      makeTrade('TSLA'),
    ];

    expect(getAvailableSymbols(trades)).toEqual(['AAPL', 'GOOGL', 'TSLA']);
  });

  it('empty trades → empty array', () => {
    expect(getAvailableSymbols([])).toEqual([]);
  });

  it('ignores duplicate symbols', () => {
    const trades: TradeTransaction[] = [makeTrade('AAPL'), makeTrade('AAPL'), makeTrade('MSFT')];
    expect(getAvailableSymbols(trades)).toEqual(['AAPL', 'MSFT']);
  });
});

describe('getDividendYears', () => {
  it('remittance years descending; dividend-date year for unremitted; unparseable dates skipped', () => {
    const records: DividendRecord[] = [
      {
        id: 'div_1',
        date: '2026-01-15',
        symbol: 'AAPL',
        country: 'US',
        grossAmountUSD: 1000,
        whtRate: 15,
        whtAmountUSD: 150,
        netAmountUSD: 850,
        dividendFxRate: 35,
        grossAmountTHB: 35000,
        whtAmountTHB: 5250,
        netAmountTHB: 29750,
        totalRemittedUSD: 850,
        remainingToRemitUSD: 0,
        remittances: [
          makeRemittance({ id: 'rem_1', remitDate: '2026-01-15' }),
          makeRemittance({ id: 'rem_2', remitDate: '2027-01-15', dividendId: 'div_1' }),
        ],
      },
      {
        id: 'div_2',
        date: '2025-12-01',
        symbol: 'GOOGL',
        country: 'UK',
        grossAmountUSD: 500,
        whtRate: 0,
        whtAmountUSD: 0,
        netAmountUSD: 500,
        dividendFxRate: 33,
        grossAmountTHB: 16500,
        whtAmountTHB: 0,
        netAmountTHB: 16500,
        totalRemittedUSD: 0,
        remainingToRemitUSD: 500,
        remittances: [], // unremitted → use dividend date year (2025)
      },
    ];

    expect(getDividendYears(records)).toEqual([2027, 2026, 2025]);
  });

  it('unremitted record contributes its dividend-date year', () => {
    const record = makeDividend({
      id: 'div_unrem',
      date: '2026-01-15',
      remittances: [],
    });

    expect(getDividendYears([record])).toEqual([2026]);
  });

  it('skips unparseable remittance dates (record with remittances but no valid year yields nothing)', () => {
    const record = makeDividend({
      id: 'div_bad',
      date: '2026-01-15',
      remittances: [makeRemittance({ id: 'rem_bad', remitDate: 'invalid' })],
    });

    // Dividend-date year is only added for records with remittances.length === 0.
    // A record with a remittance whose date is unparseable yields no year at all.
    expect(getDividendYears([record])).toEqual([]);
  });

  it('empty records → empty years', () => {
    expect(getDividendYears([])).toEqual([]);
  });

  it('returns years in descending order', () => {
    const records: DividendRecord[] = [
      makeDividend({ id: 'd1', date: '2026-01-01', remittances: [] }),
      makeDividend({ id: 'd2', date: '2027-01-01', remittances: [] }),
      makeDividend({ id: 'd3', date: '2025-01-01', remittances: [] }),
    ];

    expect(getDividendYears(records)).toEqual([2027, 2026, 2025]);
  });
});

// ─── Test Setup ──────────────────────────────────────────────────────────────

// Clear localStorage between tests (mirrors taxSlice.spec.ts pattern)
beforeEach(() => {
  localStorage.clear();
});
// ─── Rounding tolerance on the remittance balance ──────────────────────────

describe('validateRemittance — cent tolerance', () => {
  // The SPGI shape: 0.49 gross, 15% WHT, 0.4165 net. A 0.22 remittance leaves a
  // repeating decimal that the UI displays as 0.20.
  const partial = makeDividend({
    grossAmountUSD: 0.49,
    whtRate: 15,
    whtAmountUSD: 0.0735,
    netAmountUSD: 0.4165,
    totalRemittedUSD: 0.22,
    remainingToRemitUSD: 0.19649999999999998,
    remittances: [makeRemittance({ id: 'r1', amountUSD: 0.22 })],
  });

  it('accepts the balance the interface displays', () => {
    expect(validateRemittance(partial, 0.2).valid).toBe(true);
    const applied = applyDividendRemittance(partial, makeRemittance({ id: 'r2', amountUSD: 0.2 }));
    expect(applied.remainingToRemitUSD).toBe(0);
  });

  it('accepts the exact remainder', () => {
    expect(validateRemittance(partial, 0.1965).valid).toBe(true);
    const applied = applyDividendRemittance(
      partial,
      makeRemittance({ id: 'r3', amountUSD: 0.1965 }),
    );
    expect(applied.remainingToRemitUSD).toBe(0);
  });

  it('still rejects an amount clearly above the balance, reporting availableUSD', () => {
    const result = validateRemittance(partial, 0.21);
    expect(result.valid).toBe(false);
    expect(result.code).toBe('exceedsRemaining');
    expect(result.availableUSD).toBeCloseTo(0.2, 2);
  });
});

// ─── Gross equivalent in the annual summary ────────────────────────────────

describe('computeDividendSummary — gross equivalent', () => {
  const spgi = makeDividend({
    date: '2026-03-11',
    grossAmountUSD: 0.49,
    whtRate: 15,
    whtAmountUSD: 0.0735,
    netAmountUSD: 0.4165,
    totalRemittedUSD: 0.4165,
    remainingToRemitUSD: 0,
    remittances: [
      makeRemittance({
        id: 'r1',
        amountUSD: 0.4165,
        remitDate: '2026-04-07',
        remitFxRate: 32.53,
        remitTHB: 13.548745,
        reportableIncomeTHB: 13.548745,
        whtCreditTHB: 2.390955,
      }),
    ],
  });

  it('adds the withheld credit back to the reportable income', () => {
    const summary = computeDividendSummary([spgi], 2026);
    expect(summary.totalReportableIncomeTHB).toBeCloseTo(13.548745, 4);
    expect(summary.totalWhtCreditTHB).toBeCloseTo(2.390955, 4);
    expect(summary.totalGrossEquivalentTHB).toBeCloseTo(15.9397, 3);
  });

  it('equals the reportable income when nothing was withheld', () => {
    const noWht = makeDividend({
      grossAmountUSD: 100,
      whtRate: 0,
      whtAmountUSD: 0,
      netAmountUSD: 100,
      totalRemittedUSD: 100,
      remainingToRemitUSD: 0,
      remittances: [
        makeRemittance({
          amountUSD: 100,
          remitDate: '2026-05-01',
          remitFxRate: 32,
          remitTHB: 3200,
          reportableIncomeTHB: 3200,
          whtCreditTHB: 0,
        }),
      ],
    });
    const summary = computeDividendSummary([noWht], 2026);
    expect(summary.totalGrossEquivalentTHB).toBeCloseTo(summary.totalReportableIncomeTHB, 6);
  });

  it('attributes each year only its own remittances', () => {
    const split = makeDividend({
      grossAmountUSD: 0.49,
      whtRate: 15,
      whtAmountUSD: 0.0735,
      netAmountUSD: 0.4165,
      totalRemittedUSD: 0.4165,
      remainingToRemitUSD: 0,
      remittances: [
        makeRemittance({
          id: 'a',
          amountUSD: 0.2,
          remitDate: '2026-04-07',
          remitFxRate: 32.53,
          reportableIncomeTHB: 6.506,
          whtCreditTHB: 1.1479,
        }),
        makeRemittance({
          id: 'b',
          amountUSD: 0.2165,
          remitDate: '2027-01-20',
          remitFxRate: 32.53,
          reportableIncomeTHB: 7.042745,
          whtCreditTHB: 1.243055,
        }),
      ],
    });
    const y2026 = computeDividendSummary([split], 2026);
    const y2027 = computeDividendSummary([split], 2027);
    expect(y2026.totalGrossEquivalentTHB).toBeCloseTo(7.6539, 3);
    expect(y2027.totalGrossEquivalentTHB).toBeCloseTo(8.2858, 3);
    expect(y2026.totalGrossEquivalentTHB + y2027.totalGrossEquivalentTHB).toBeCloseTo(15.9397, 3);
  });
});

// ─── Over-remittance, WHT cap & input guards (Task 2.1) ────────────────────

describe('dividendEngine cumulative validation, WHT credit cap & guards', () => {
  it('rejects $0.005 remittances when dividend is already settled (remainingToRemitUSD === 0)', () => {
    const settled = makeDividend({
      grossAmountUSD: 1000,
      whtRate: 15,
      whtAmountUSD: 150,
      netAmountUSD: 850,
      totalRemittedUSD: 850,
      remainingToRemitUSD: 0,
      remittances: [makeRemittance({ id: 'r1', amountUSD: 850 })],
    });
    expect(validateRemittance(settled, 0.005).valid).toBe(false);

    const spgiSettled = makeDividend({
      grossAmountUSD: 0.49,
      whtRate: 15,
      whtAmountUSD: 0.0735,
      netAmountUSD: 0.4165,
      totalRemittedUSD: 0.42,
      remainingToRemitUSD: 0,
      remittances: [
        makeRemittance({ id: 'r1', amountUSD: 0.22 }),
        makeRemittance({ id: 'r2', amountUSD: 0.2 }),
      ],
    });
    expect(validateRemittance(spgiSettled, 0.005).valid).toBe(false);
  });

  it('caps WHT credit proportion at 100% and prevents >100% credit under cent tolerance', () => {
    // Direct proportion > 1 case: $0.05 gross, 30% WHT ($0.015), $0.035 net, remit $0.04 @ 35
    expect(calculateWhtCredit(0.04, 0.035, 0.015, 35)).toBeCloseTo(0.015 * 35, 6);

    // Cumulative SPGI case: $0.49 gross, $0.0735 WHT, $0.4165 net, remit $0.22 + $0.20 @ 32.53
    let rec = makeDividend({
      id: 'div_spgi',
      grossAmountUSD: 0.49,
      whtRate: 15,
      whtAmountUSD: 0.0735,
      netAmountUSD: 0.4165,
      totalRemittedUSD: 0,
      remainingToRemitUSD: 0.4165,
      remittances: [],
    });
    rec = applyDividendRemittance(
      rec,
      makeRemittance({
        id: 'r1',
        dividendId: 'div_spgi',
        amountUSD: 0.22,
        remitFxRate: 32.53,
        remitTHB: 0.22 * 32.53,
        reportableIncomeTHB: 0.22 * 32.53,
        whtCreditTHB: calculateWhtCredit(0.22, 0.4165, 0.0735, 32.53),
      }),
    );
    rec = applyDividendRemittance(
      rec,
      makeRemittance({
        id: 'r2',
        dividendId: 'div_spgi',
        amountUSD: 0.2,
        remitFxRate: 32.53,
        remitTHB: 0.2 * 32.53,
        reportableIncomeTHB: 0.2 * 32.53,
        whtCreditTHB: calculateWhtCredit(0.2, 0.4165, 0.0735, 32.53),
      }),
    );
    const summary = computeDividendSummary([rec], 2026);
    expect(summary.totalWhtCreditTHB).toBeLessThanOrEqual(0.0735 * 32.53 + 1e-9);
    expect(summary.totalGrossUSD).toBeLessThanOrEqual(0.49 + 1e-9);
    expect(summary.totalWhtUSD).toBeLessThanOrEqual(0.0735 + 1e-9);
  });

  it('rejects NaN / non-finite amounts and mismatched dividendId', () => {
    const rec = makeDividend({ id: 'div_guard', remittances: [] });
    expect(validateRemittance(rec, Number.NaN).valid).toBe(false);
    expect(validateRemittance(rec, Number.POSITIVE_INFINITY).valid).toBe(false);
    expect(calculateWhtCredit(Number.NaN, 850, 150, 35)).toBe(0);
    expect(() =>
      applyDividendRemittance(rec, makeRemittance({ dividendId: 'other_div', amountUSD: 10 })),
    ).toThrow(/match/i);
  });

  it('normalizes symbol casing and whitespace in getAvailableSymbols', () => {
    const syms = getAvailableSymbols([
      {
        id: 'b1',
        date: '2026-01-01',
        symbol: ' aapl ',
        type: 'BUY',
        provider: 'Dime',
        quantity: 1,
        priceUSD: 100,
        commissionUSD: 0,
        exchangeFeeUSD: 0,
        tafFeeUSD: 0,
        commissionRebateUSD: 0,
        vatUSD: 0,
      },
      {
        id: 'b2',
        date: '2026-01-02',
        symbol: 'AAPL',
        type: 'BUY',
        provider: 'Liberator',
        quantity: 1,
        priceUSD: 100,
        commissionUSD: 0,
        exchangeFeeUSD: 0,
        tafFeeUSD: 0,
        commissionRebateUSD: 0,
        vatUSD: 0,
      },
    ]);
    expect(syms).toEqual(['AAPL']);
  });
});

describe('Deterministic remittance ordering for WHT credit capping (Task 4.1)', () => {
  it('sorts record.remittances by (remitDate, id) before applying cumulative WHT credit cap', () => {
    const laterRemit = {
      id: 'dr-2',
      dividendId: 'div-order',
      amountUSD: 0.2,
      remitDate: '2026-04-10',
      remitFxRate: 40,
      remitTHB: 8,
      reportableIncomeTHB: 8,
      whtCreditTHB: 10, // intentionally overstated so cap is exercised
    };
    const earlierRemit = {
      id: 'dr-1',
      dividendId: 'div-order',
      amountUSD: 0.22,
      remitDate: '2026-04-01',
      remitFxRate: 30,
      remitTHB: 6.6,
      reportableIncomeTHB: 6.6,
      whtCreditTHB: 10,
    };

    const base = {
      id: 'div-order',
      date: '2026-03-15',
      symbol: 'SPGI',
      country: 'US' as const,
      grossAmountUSD: 0.49,
      whtRate: 15,
      whtAmountUSD: 0.0735,
      netAmountUSD: 0.4165,
      dividendFxRate: 34,
      grossAmountTHB: 16.66,
      whtAmountTHB: 2.5,
      netAmountTHB: 14.16,
      totalRemittedUSD: 0.42,
      remainingToRemitUSD: 0,
    };

    const ordered = computeDividendSummary(
      [{ ...base, remittances: [earlierRemit, laterRemit] }],
      2026,
    );
    const reversed = computeDividendSummary(
      [{ ...base, remittances: [laterRemit, earlierRemit] }],
      2026,
    );

    expect(reversed.totalWhtCreditTHB).toBeCloseTo(ordered.totalWhtCreditTHB, 8);
    expect(reversed.totalGrossEquivalentTHB).toBeCloseTo(ordered.totalGrossEquivalentTHB, 8);
  });
});
