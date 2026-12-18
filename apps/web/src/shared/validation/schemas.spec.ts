/**
 * Validation Schemas — Unit Tests
 * Tests Zod schemas for trade and remittance validation.
 */

import {
  tradeTransactionSchema,
  remittanceRecordSchema,
  dividendRemittanceSchema,
  dividendRecordSchema,
  dividendArraySchema,
  documentLinkSchema,
  createRemittanceSchemaForSale,
  isRemitDateOnOrAfterParent,
  providerTypeSchema,
  realizedGainSchema,
  gainsArraySchema,
  safeParse,
} from './schemas';

describe('tradeTransactionSchema', () => {
  const validTrade = {
    id: 't_1',
    date: '2026-01-15',
    symbol: 'AAPL',
    type: 'BUY' as const,
    provider: 'Dime' as const,
    quantity: 10,
    priceUSD: 150.5,
    commissionUSD: 1.5,
    exchangeFeeUSD: 0.25,
    tafFeeUSD: 0,
    commissionRebateUSD: 0,
    vatUSD: 0,
  };

  it('parses a valid trade', () => {
    const result = tradeTransactionSchema.safeParse(validTrade);
    expect(result.success).toBe(true);
  });

  it('rejects negative price', () => {
    const result = tradeTransactionSchema.safeParse({ ...validTrade, priceUSD: -10 });
    expect(result.success).toBe(false);
  });

  it('rejects zero quantity', () => {
    const result = tradeTransactionSchema.safeParse({ ...validTrade, quantity: 0 });
    expect(result.success).toBe(false);
  });

  it('rejects negative quantity', () => {
    const result = tradeTransactionSchema.safeParse({ ...validTrade, quantity: -5 });
    expect(result.success).toBe(false);
  });

  it('rejects empty symbol', () => {
    const result = tradeTransactionSchema.safeParse({ ...validTrade, symbol: '' });
    expect(result.success).toBe(false);
  });

  it('rejects invalid date format', () => {
    const result = tradeTransactionSchema.safeParse({ ...validTrade, date: '01-15-2026' });
    expect(result.success).toBe(false);
  });

  it('rejects invalid provider', () => {
    const result = tradeTransactionSchema.safeParse({ ...validTrade, provider: 'Binance' as any });
    expect(result.success).toBe(false);
  });

  it('accepts optional notes', () => {
    const result = tradeTransactionSchema.safeParse({ ...validTrade, notes: 'My first trade' });
    expect(result.success).toBe(true);
  });

  it('rejects symbol longer than 10 chars', () => {
    const result = tradeTransactionSchema.safeParse({ ...validTrade, symbol: 'VERYLONGSYMBOL' });
    expect(result.success).toBe(false);
  });

  it('rejects quantity over 1,000,000', () => {
    const result = tradeTransactionSchema.safeParse({ ...validTrade, quantity: 1_000_001 });
    expect(result.success).toBe(false);
  });

  it('rejects commission over max price', () => {
    const result = tradeTransactionSchema.safeParse({ ...validTrade, priceUSD: 1_000_001 });
    expect(result.success).toBe(false);
  });

  it('rejects negative exchangeFeeUSD', () => {
    const result = tradeTransactionSchema.safeParse({ ...validTrade, exchangeFeeUSD: -1 });
    expect(result.success).toBe(false);
  });

  it('rejects negative tafFeeUSD', () => {
    const result = tradeTransactionSchema.safeParse({ ...validTrade, tafFeeUSD: -0.5 });
    expect(result.success).toBe(false);
  });

  it('accepts valid exchangeFeeUSD and tafFeeUSD on SELL trades', () => {
    const result = tradeTransactionSchema.safeParse({
      ...validTrade,
      type: 'SELL',
      exchangeFeeUSD: 0.5,
      tafFeeUSD: 0.15,
    });
    expect(result.success).toBe(true);
  });

  it('rejects non-zero tafFeeUSD on BUY trades', () => {
    const result = tradeTransactionSchema.safeParse({
      ...validTrade,
      type: 'BUY',
      tafFeeUSD: 0.15,
    });
    expect(result.success).toBe(false);
  });

  it('defaults missing exchangeFeeUSD to 0', () => {
    const { exchangeFeeUSD: _exchangeFeeUSD, ...tradeWithoutExchange } = validTrade;
    const result = tradeTransactionSchema.safeParse(tradeWithoutExchange);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.exchangeFeeUSD).toBe(0);
    }
  });

  it('defaults missing tafFeeUSD to 0', () => {
    const { tafFeeUSD: _tafFeeUSD, ...tradeWithoutTaf } = validTrade;
    const result = tradeTransactionSchema.safeParse(tradeWithoutTaf);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.tafFeeUSD).toBe(0);
    }
  });

  it('rejects negative commissionRebateUSD', () => {
    const result = tradeTransactionSchema.safeParse({ ...validTrade, commissionRebateUSD: -0.5 });
    expect(result.success).toBe(false);
  });

  it('accepts valid commissionRebateUSD up to total fees and rejects excess', () => {
    expect(
      tradeTransactionSchema.safeParse({ ...validTrade, commissionRebateUSD: 1 }).success,
    ).toBe(true);
    expect(
      tradeTransactionSchema.safeParse({ ...validTrade, commissionRebateUSD: 5 }).success,
    ).toBe(false);
  });

  it('defaults missing commissionRebateUSD to 0', () => {
    const { commissionRebateUSD: _commissionRebateUSD, ...tradeWithoutRebate } = validTrade;
    const result = tradeTransactionSchema.safeParse(tradeWithoutRebate);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.commissionRebateUSD).toBe(0);
    }
  });

  it('rejects negative vatUSD', () => {
    const result = tradeTransactionSchema.safeParse({ ...validTrade, vatUSD: -0.5 });
    expect(result.success).toBe(false);
  });

  it('accepts valid vatUSD', () => {
    const result = tradeTransactionSchema.safeParse({ ...validTrade, vatUSD: 0.07 });
    expect(result.success).toBe(true);
  });

  it('defaults missing vatUSD to 0', () => {
    const { vatUSD: _vatUSD, ...tradeWithoutVat } = validTrade;
    const result = tradeTransactionSchema.safeParse(tradeWithoutVat);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.vatUSD).toBe(0);
    }
  });

  it('rejects impossible calendar dates and whitespace symbols while normalizing padded symbols', () => {
    expect(tradeTransactionSchema.safeParse({ ...validTrade, date: '2026-02-31' }).success).toBe(
      false,
    );
    expect(tradeTransactionSchema.safeParse({ ...validTrade, date: '2026-13-01' }).success).toBe(
      false,
    );
    expect(tradeTransactionSchema.safeParse({ ...validTrade, symbol: '   ' }).success).toBe(false);
    const trimmed = tradeTransactionSchema.safeParse({ ...validTrade, symbol: ' aapl ' });
    expect(trimmed.success && trimmed.data.symbol).toBe('AAPL');
  });

  it('parses a trade with no grossAmountUSD as absent, not zero', () => {
    const result = tradeTransactionSchema.safeParse(validTrade);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.grossAmountUSD).toBeUndefined();
    }
  });

  it('treats grossAmountUSD of 0 as a present value', () => {
    const result = tradeTransactionSchema.safeParse({ ...validTrade, grossAmountUSD: 0 });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.grossAmountUSD).toBe(0);
    }
  });

  it('keeps grossAmountUSD through a parse → serialize → parse round trip', () => {
    const parsed = tradeTransactionSchema.parse({ ...validTrade, grossAmountUSD: 6647.13 });
    const reloaded = tradeTransactionSchema.parse(JSON.parse(JSON.stringify(parsed)));
    expect(reloaded.grossAmountUSD).toBe(6647.13);
  });
});

describe('remittanceRecordSchema', () => {
  const validRemit = {
    id: 'r_1',
    sellTradeId: 's_1',
    amountUSD: 500,
    remitDate: '2026-02-01',
    fxRateTHB: 35.5,
  };

  it('parses a valid remittance', () => {
    const result = remittanceRecordSchema.safeParse(validRemit);
    expect(result.success).toBe(true);
  });

  it('rejects zero amount', () => {
    const result = remittanceRecordSchema.safeParse({ ...validRemit, amountUSD: 0 });
    expect(result.success).toBe(false);
  });

  it('rejects negative amount', () => {
    const result = remittanceRecordSchema.safeParse({ ...validRemit, amountUSD: -100 });
    expect(result.success).toBe(false);
  });

  it('accepts any finite positive FX rate including outside 20-50 (Decision 2.1)', () => {
    expect(remittanceRecordSchema.safeParse({ ...validRemit, fxRateTHB: 15 }).success).toBe(true);
    expect(remittanceRecordSchema.safeParse({ ...validRemit, fxRateTHB: 60 }).success).toBe(true);
  });

  it('rejects zero, negative, non-finite FX rates, and invalid calendar dates', () => {
    expect(remittanceRecordSchema.safeParse({ ...validRemit, fxRateTHB: 0 }).success).toBe(false);
    expect(remittanceRecordSchema.safeParse({ ...validRemit, fxRateTHB: -5 }).success).toBe(false);
    expect(remittanceRecordSchema.safeParse({ ...validRemit, fxRateTHB: Number.NaN }).success).toBe(
      false,
    );
    expect(
      remittanceRecordSchema.safeParse({ ...validRemit, fxRateTHB: Number.POSITIVE_INFINITY })
        .success,
    ).toBe(false);
    expect(
      remittanceRecordSchema.safeParse({ ...validRemit, remitDate: '2026-02-31' }).success,
    ).toBe(false);
  });

  it('accepts optional notes', () => {
    const result = remittanceRecordSchema.safeParse({ ...validRemit, notes: 'Wire transfer' });
    expect(result.success).toBe(true);
  });
});

describe('providerTypeSchema', () => {
  it('accepts Dime', () => {
    expect(providerTypeSchema.safeParse('Dime').success).toBe(true);
  });

  it('accepts Liberator', () => {
    expect(providerTypeSchema.safeParse('Liberator').success).toBe(true);
  });

  it('accepts FinansiaSyrus', () => {
    expect(providerTypeSchema.safeParse('FinansiaSyrus').success).toBe(true);
  });

  it('rejects unknown provider', () => {
    expect(providerTypeSchema.safeParse('Unknown').success).toBe(false);
  });
});

describe('safeParse', () => {
  it('returns data on success', () => {
    const result = safeParse(
      tradeTransactionSchema,
      {
        id: 't1',
        date: '2026-01-01',
        symbol: 'AAPL',
        type: 'BUY',
        provider: 'Dime',
        quantity: 10,
        priceUSD: 150,
        commissionUSD: 1,
        exchangeFeeUSD: 0,
        tafFeeUSD: 0,
        commissionRebateUSD: 0,
        vatUSD: 0,
      },
      null as any,
    );
    expect(result.id).toBe('t1');
  });

  it('returns fallback on failure', () => {
    const fallback = { id: 'fallback' } as any;
    const result = safeParse(tradeTransactionSchema, { broken: true }, fallback);
    expect(result.id).toBe('fallback');
  });
});

describe('realizedGainSchema', () => {
  it('parses a valid gain result', () => {
    const gain = {
      sellTradeId: 's1',
      sellDate: '2026-01-10',
      symbol: 'AAPL',
      provider: 'Dime' as const,
      sellQuantity: 10,
      sellRevenueUSD: 1998,
      buyCostBasisUSD: 1501,
      gainUSD: 497,
      gainPercent: 0.249,
      matchedLots: [],
      totalRemittedUSD: 0,
      remainingProceedsUSD: 1998,
      remittances: [],
      taxableGainTHB: 0,
    };
    expect(realizedGainSchema.safeParse(gain).success).toBe(true);
  });

  it('accepts remittance in gain', () => {
    const gain = {
      sellTradeId: 's1',
      sellDate: '2026-01-10',
      symbol: 'AAPL',
      provider: 'Dime' as const,
      sellQuantity: 10,
      sellRevenueUSD: 1998,
      buyCostBasisUSD: 1501,
      gainUSD: 497,
      gainPercent: 0.249,
      matchedLots: [],
      totalRemittedUSD: 1000,
      remainingProceedsUSD: 998,
      remittances: [
        { id: 'r1', sellTradeId: 's1', amountUSD: 1000, remitDate: '2026-02-01', fxRateTHB: 36 },
      ],
      taxableGainTHB: 9000,
    };
    expect(realizedGainSchema.safeParse(gain).success).toBe(true);
  });

  const baseGain = {
    sellTradeId: 's1',
    sellDate: '2026-01-10',
    symbol: 'AAPL',
    provider: 'Dime' as const,
    sellQuantity: 10,
    sellRevenueUSD: 1998,
    buyCostBasisUSD: 1501,
    gainUSD: 497,
    gainPercent: 0.249,
    matchedLots: [],
    totalRemittedUSD: 0,
    remainingProceedsUSD: 1998,
    remittances: [],
    taxableGainTHB: 0,
  };

  it('keeps a gain without reinvestedUSD exactly as stored', () => {
    const parsed = realizedGainSchema.safeParse(baseGain);
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.reinvestedUSD).toBeUndefined();
  });

  it('keeps a recorded reinvestedUSD', () => {
    const parsed = realizedGainSchema.safeParse({
      ...baseGain,
      reinvestedUSD: 146.43,
      remainingProceedsUSD: 1851.57,
    });
    expect(parsed.success && parsed.data.reinvestedUSD).toBeCloseTo(146.43, 2);
  });

  it('rejects a negative reinvestedUSD', () => {
    expect(realizedGainSchema.safeParse({ ...baseGain, reinvestedUSD: -1 }).success).toBe(false);
  });
});

// ─── unapplied remittance flag ──────────────────────────────────────────────

describe('remittanceRecordSchema unapplied flag', () => {
  const applied = {
    id: 'r1',
    sellTradeId: 's1',
    amountUSD: 1000,
    remitDate: '2026-02-01',
    fxRateTHB: 36,
  };

  it('keeps a record saved without the flag exactly as stored', () => {
    const parsed = remittanceRecordSchema.safeParse(applied);

    expect(parsed.success && parsed.data.unapplied).toBeUndefined();
  });

  it('round-trips unapplied: true through gainsArraySchema', () => {
    const parsed = gainsArraySchema.parse([
      {
        sellTradeId: 's1',
        sellDate: '2026-01-10',
        symbol: 'AAPL',
        provider: 'Dime',
        sellQuantity: 10,
        sellRevenueUSD: 1998,
        buyCostBasisUSD: 1501,
        gainUSD: 497,
        gainPercent: 0.249,
        matchedLots: [],
        totalRemittedUSD: 0,
        remainingProceedsUSD: 1998,
        remittances: [{ ...applied, unapplied: true }],
        taxableGainTHB: 0,
      },
    ]);

    expect(parsed[0].remittances[0].unapplied).toBe(true);
  });

  it('rejects a non-boolean flag', () => {
    expect(remittanceRecordSchema.safeParse({ ...applied, unapplied: 'yes' }).success).toBe(false);
  });
});

// ─── gain note ─────────────────────────────────────────────────────────────

describe('realizedGainSchema note', () => {
  const base = {
    sellTradeId: 's1',
    sellDate: '2026-02-13',
    symbol: 'ALLW',
    provider: 'Dime',
    sellQuantity: 7,
    sellRevenueUSD: 204.75,
    buyCostBasisUSD: 199.64,
    gainUSD: 5.11,
    gainPercent: 0.025,
    matchedLots: [],
    totalRemittedUSD: 0,
    remainingProceedsUSD: 204.75,
    remittances: [],
    taxableGainTHB: 0,
  };

  it('keeps a gain without a note exactly as stored', () => {
    const parsed = realizedGainSchema.safeParse(base);
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.note).toBeUndefined();
  });

  it('round-trips a Thai note unchanged', () => {
    const note = 'เงิน 204.75 ถูกใช้ซื้อ SPGI 202.40 ในวันเดียวกัน';
    const parsed = realizedGainSchema.safeParse({ ...base, note });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.note).toBe(note);
    const again = realizedGainSchema.safeParse(parsed.success ? parsed.data : {});
    expect(again.success && again.data.note).toBe(note);
  });
});

// ─── remittance document link ───────────────────────────────────────────────

describe('remittance document links', () => {
  const remittance = {
    id: 'r1',
    sellTradeId: 's1',
    amountUSD: 500,
    remitDate: '2026-03-09',
    fxRateTHB: 32,
  };

  it('keeps an https link', () => {
    const parsed = remittanceRecordSchema.safeParse({
      ...remittance,
      docRef: 'https://example.com/slip.pdf',
    });
    expect(parsed.success && parsed.data.docRef).toBe('https://example.com/slip.pdf');
  });

  it('refuses a non-web link', () => {
    expect(
      remittanceRecordSchema.safeParse({ ...remittance, docRef: 'javascript:alert(1)' }).success,
    ).toBe(false);
    expect(
      remittanceRecordSchema.safeParse({ ...remittance, docRef: '/home/me/slip.pdf' }).success,
    ).toBe(false);
  });

  it('leaves an absent link absent', () => {
    const parsed = remittanceRecordSchema.safeParse(remittance);
    expect(parsed.success && parsed.data.docRef).toBeUndefined();
  });

  it('applies the same rule to dividend remittances', () => {
    const dividend = {
      id: 'dr1',
      dividendId: 'd1',
      amountUSD: 0.4165,
      remitDate: '2026-04-07',
      remitFxRate: 32.53,
      remitTHB: 13.55,
      reportableIncomeTHB: 13.55,
      whtCreditTHB: 2.39,
    };
    expect(
      dividendRemittanceSchema.safeParse({ ...dividend, docRef: 'https://example.com/1099.pdf' })
        .success,
    ).toBe(true);
    expect(dividendRemittanceSchema.safeParse({ ...dividend, docRef: 'ftp://x/y' }).success).toBe(
      false,
    );
  });
});

describe('dividendRecordSchema & dividendArraySchema (Task 6.1)', () => {
  const validDividend = {
    id: 'div_1',
    date: '2026-03-01',
    symbol: 'AAPL',
    country: 'US' as const,
    grossAmountUSD: 100,
    whtRate: 15,
    whtAmountUSD: 15,
    netAmountUSD: 85,
    dividendFxRate: 35,
    grossAmountTHB: 3500,
    whtAmountTHB: 525,
    netAmountTHB: 2975,
    totalRemittedUSD: 0,
    remainingToRemitUSD: 85,
    remittances: [],
  };

  it('rejects whtRate: 100, whtRate: 105, and netAmountUSD <= 0 (Decision 2.2)', () => {
    expect(
      dividendRecordSchema.safeParse({
        ...validDividend,
        whtRate: 100,
        whtAmountUSD: 100,
        netAmountUSD: 0,
      }).success,
    ).toBe(false);
    expect(dividendRecordSchema.safeParse({ ...validDividend, whtRate: 100 }).success).toBe(false);
    expect(dividendRecordSchema.safeParse({ ...validDividend, whtRate: 105 }).success).toBe(false);
    expect(dividendRecordSchema.safeParse({ ...validDividend, netAmountUSD: 0 }).success).toBe(
      false,
    );
  });

  it('accepts whtRate boundaries 0 and 99.99 and finite positive FX outside 20-50 (Decision 2.1 & 2.2)', () => {
    expect(
      dividendRecordSchema.safeParse({
        ...validDividend,
        whtRate: 0,
        whtAmountUSD: 0,
        netAmountUSD: 100,
      }).success,
    ).toBe(true);
    expect(
      dividendRecordSchema.safeParse({
        ...validDividend,
        whtRate: 99.99,
        whtAmountUSD: 99.99,
        netAmountUSD: 0.01,
      }).success,
    ).toBe(true);
    expect(dividendRecordSchema.safeParse({ ...validDividend, dividendFxRate: 15 }).success).toBe(
      true,
    );
    expect(dividendRecordSchema.safeParse({ ...validDividend, dividendFxRate: 60 }).success).toBe(
      true,
    );
  });

  it('rejects negative remainingToRemitUSD, impossible calendar dates, and whitespace symbol', () => {
    expect(
      dividendRecordSchema.safeParse({ ...validDividend, remainingToRemitUSD: -0.01 }).success,
    ).toBe(false);
    expect(dividendRecordSchema.safeParse({ ...validDividend, date: '2026-02-31' }).success).toBe(
      false,
    );
    expect(dividendRecordSchema.safeParse({ ...validDividend, symbol: '   ' }).success).toBe(false);
  });

  it('rejects embedded dividend remittances dated earlier than dividend.date and validates dividendArraySchema', () => {
    const withEarlyRemit = {
      ...validDividend,
      remittances: [
        {
          id: 'dr1',
          dividendId: 'div_1',
          amountUSD: 50,
          remitDate: '2026-02-15',
          remitFxRate: 35,
          remitTHB: 1750,
          reportableIncomeTHB: 1750,
          whtCreditTHB: 308.82,
        },
      ],
    };
    expect(dividendRecordSchema.safeParse(withEarlyRemit).success).toBe(false);
    expect(dividendArraySchema.safeParse([validDividend]).success).toBe(true);
  });
});

describe('documentLinkSchema & remitDate >= parentDate helpers (Task 6.1)', () => {
  it('rejects empty host URLs like "https://" and malformed URLs with whitespace', () => {
    expect(documentLinkSchema.safeParse('https://').success).toBe(false);
    expect(documentLinkSchema.safeParse('http://foo bar').success).toBe(false);
    expect(documentLinkSchema.safeParse('javascript:alert(1)').success).toBe(false);
    expect(documentLinkSchema.safeParse('/local/path').success).toBe(false);
    const trimmed = documentLinkSchema.safeParse(' https://example.com/slip.pdf ');
    expect(trimmed.success && trimmed.data).toBe('https://example.com/slip.pdf');
  });

  it('validates remitDate >= parentDate in helper and createRemittanceSchemaForSale', () => {
    expect(isRemitDateOnOrAfterParent('2026-02-01', '2026-02-01')).toBe(true);
    expect(isRemitDateOnOrAfterParent('2026-01-31', '2026-02-01')).toBe(false);

    const schema = createRemittanceSchemaForSale('2026-02-01');
    expect(
      schema.safeParse({
        id: 'r1',
        sellTradeId: 's1',
        amountUSD: 100,
        remitDate: '2026-01-31',
        fxRateTHB: 35,
      }).success,
    ).toBe(false);
    expect(
      schema.safeParse({
        id: 'r1',
        sellTradeId: 's1',
        amountUSD: 100,
        remitDate: '2026-02-01',
        fxRateTHB: 35,
      }).success,
    ).toBe(true);
  });
});

describe('Year bounds and dividend WHT/net arithmetic parity (Task 4.1)', () => {
  it('rejects dates before VALIDATION.EARLIEST_YEAR (2000)', () => {
    expect(
      tradeTransactionSchema.safeParse({
        id: 't-old',
        date: '1999-12-31',
        symbol: 'AAPL',
        type: 'BUY',
        provider: 'Dime',
        quantity: 1,
        priceUSD: 100,
        commissionUSD: 0,
      }).success,
    ).toBe(false);
  });

  it('rejects dividend records with mismatched whtAmountUSD or netAmountUSD while accepting valid rounded values', () => {
    const valid = dividendRecordSchema.safeParse({
      id: 'd-ok',
      date: '2026-03-01',
      symbol: 'AAPL',
      country: 'US',
      grossAmountUSD: 100,
      whtRate: 15,
      whtAmountUSD: 15,
      netAmountUSD: 85,
      dividendFxRate: 35,
      grossAmountTHB: 3500,
      whtAmountTHB: 525,
      netAmountTHB: 2975,
      totalRemittedUSD: 0,
      remainingToRemitUSD: 85,
      remittances: [],
    });
    expect(valid.success).toBe(true);

    const badWht = dividendRecordSchema.safeParse({
      id: 'd-bad-wht',
      date: '2026-03-01',
      symbol: 'AAPL',
      country: 'US',
      grossAmountUSD: 100,
      whtRate: 15,
      whtAmountUSD: 50,
      netAmountUSD: 85,
      dividendFxRate: 35,
      grossAmountTHB: 3500,
      whtAmountTHB: 1750,
      netAmountTHB: 2975,
      totalRemittedUSD: 0,
      remainingToRemitUSD: 85,
      remittances: [],
    });
    expect(badWht.success).toBe(false);

    const badNet = dividendRecordSchema.safeParse({
      id: 'd-bad-net',
      date: '2026-03-01',
      symbol: 'AAPL',
      country: 'US',
      grossAmountUSD: 100,
      whtRate: 15,
      whtAmountUSD: 15,
      netAmountUSD: 99,
      dividendFxRate: 35,
      grossAmountTHB: 3500,
      whtAmountTHB: 525,
      netAmountTHB: 3465,
      totalRemittedUSD: 0,
      remainingToRemitUSD: 99,
      remittances: [],
    });
    expect(badNet.success).toBe(false);
  });
});
