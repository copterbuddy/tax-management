import fs from 'node:fs';
import path from 'node:path';
import * as contracts from './index';

describe('@tax/contracts single source of truth (Task 7.1)', () => {
  it('has zero third-party runtime dependencies (only @tax/domain workspace dep)', () => {
    const pkgPath = path.resolve(__dirname, '../package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
      dependencies?: Record<string, string>;
    };
    const deps = Object.keys(pkg.dependencies ?? {});
    expect(deps).toEqual(['@tax/domain']);
    expect(deps).not.toContain('zod');
  });

  it('exports RPC_ACTIONS with all 27 canonical actions and wire validators', () => {
    const c = contracts as Record<string, unknown>;
    expect(c.RPC_ACTIONS).toBeDefined();
    expect(Object.values(c.RPC_ACTIONS as Record<string, string>)).toHaveLength(27);
    expect(typeof c.validateTradeDto).toBe('function');
    expect(typeof c.validateRemittanceDto).toBe('function');
    expect(typeof c.validateDividendDto).toBe('function');
    expect(typeof c.validateDividendRemitDto).toBe('function');
    expect(typeof c.validateYearLockDto).toBe('function');
    expect(typeof c.isValidHttpUrl).toBe('function');
  });

  it('enforces wire validator parity edge cases', () => {
    const c = contracts as unknown as {
      validateTradeDto: (raw: unknown) => unknown;
      validateRemittanceDto: (raw: unknown) => unknown;
      validateDividendDto: (raw: unknown) => unknown;
      isValidHttpUrl: (url: string) => boolean;
    };

    expect(() =>
      c.validateTradeDto({
        id: 't1',
        date: '1999-12-31',
        symbol: 'AAPL',
        type: 'BUY',
        provider: 'Dime',
        quantity: 1,
        priceUSD: 100,
        commissionUSD: 0,
        exchangeFeeUSD: 0,
        tafFeeUSD: 0,
        commissionRebateUSD: 0,
        vatUSD: 0,
      }),
    ).toThrow();

    expect(() =>
      c.validateRemittanceDto({
        id: 'r1',
        sellTradeId: 's1',
        amountUSD: 100,
        remitDate: '2026-02-01',
        fxRateTHB: 0,
      }),
    ).toThrow();

    expect(() =>
      c.validateDividendDto({
        id: 'd1',
        date: '2026-02-01',
        symbol: 'AAPL',
        country: 'US',
        grossAmountUSD: 100,
        whtRate: 100,
        whtAmountUSD: 100,
        netAmountUSD: 0,
        dividendFxRate: 35,
      }),
    ).toThrow();

    expect(() =>
      c.validateDividendDto({
        id: 'd1',
        date: '2026-02-01',
        symbol: 'AAPL',
        country: 'US',
        grossAmountUSD: 100,
        whtRate: 15,
        whtAmountUSD: 16, // $1 mismatch
        netAmountUSD: 84,
        dividendFxRate: 35,
      }),
    ).toThrow();

    expect(c.isValidHttpUrl('https://example.com/slip.pdf')).toBe(true);
    expect(c.isValidHttpUrl('javascript:alert(1)')).toBe(false);
    expect(c.isValidHttpUrl('ftp://example.com/file')).toBe(false);
  });

  it('types all 20 ApiClient mutation methods with concrete ApiResponse<T> payloads (never unknown)', () => {
    type AssertNotUnknown<T> = unknown extends T ? ([T] extends [unknown] ? never : true) : true;
    type ExtractData<T> = T extends contracts.ApiResponse<infer D> ? D : never;

    const _checks: [
      AssertNotUnknown<ExtractData<ReturnType<contracts.ApiClient['tradesCreate']>>>,
      AssertNotUnknown<ExtractData<ReturnType<contracts.ApiClient['tradesUpdate']>>>,
      AssertNotUnknown<ExtractData<ReturnType<contracts.ApiClient['tradesDelete']>>>,
      AssertNotUnknown<ExtractData<ReturnType<contracts.ApiClient['tradesImportBulk']>>>,
      AssertNotUnknown<ExtractData<ReturnType<contracts.ApiClient['tradesClearAll']>>>,
      AssertNotUnknown<ExtractData<ReturnType<contracts.ApiClient['remittancesCreate']>>>,
      AssertNotUnknown<ExtractData<ReturnType<contracts.ApiClient['remittancesUpdate']>>>,
      AssertNotUnknown<ExtractData<ReturnType<contracts.ApiClient['remittancesDelete']>>>,
      AssertNotUnknown<ExtractData<ReturnType<contracts.ApiClient['remittancesSetDocRef']>>>,
      AssertNotUnknown<ExtractData<ReturnType<contracts.ApiClient['saleMetaUpsert']>>>,
      AssertNotUnknown<ExtractData<ReturnType<contracts.ApiClient['dividendsCreate']>>>,
      AssertNotUnknown<ExtractData<ReturnType<contracts.ApiClient['dividendsUpdate']>>>,
      AssertNotUnknown<ExtractData<ReturnType<contracts.ApiClient['dividendsDelete']>>>,
      AssertNotUnknown<ExtractData<ReturnType<contracts.ApiClient['dividendsImportBulk']>>>,
      AssertNotUnknown<ExtractData<ReturnType<contracts.ApiClient['dividendsClearAll']>>>,
      AssertNotUnknown<ExtractData<ReturnType<contracts.ApiClient['dividendRemitsCreate']>>>,
      AssertNotUnknown<ExtractData<ReturnType<contracts.ApiClient['dividendRemitsDelete']>>>,
      AssertNotUnknown<ExtractData<ReturnType<contracts.ApiClient['dividendRemitsSetDocRef']>>>,
      AssertNotUnknown<ExtractData<ReturnType<contracts.ApiClient['yearLocksLock']>>>,
      AssertNotUnknown<ExtractData<ReturnType<contracts.ApiClient['yearLocksUnlock']>>>,
    ] = [
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
    ];
    expect(_checks).toHaveLength(20);
  });

  it('splits contracts into domain modules (common, auth, bootstrap, trades, remittances, dividends, filing)', () => {
    const expectedModules = [
      'common.ts',
      'auth.ts',
      'bootstrap.ts',
      'trades.ts',
      'remittances.ts',
      'dividends.ts',
      'filing.ts',
    ];
    for (const file of expectedModules) {
      expect(fs.existsSync(path.resolve(__dirname, file))).toBe(true);
    }
  });
});
