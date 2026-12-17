import {
  ALL_SHEET_SCHEMAS,
  SHEET_NAMES,
  SHEET_SCHEMAS,
  normalizeDateCell,
  normalizeTimestampCell,
  normalizeBooleanCell,
  serializeUserRow,
  deserializeUserRow,
  serializeSessionRow,
  deserializeSessionRow,
  serializeTradeRow,
  deserializeTradeRow,
  serializeRemittanceRow,
  deserializeRemittanceRow,
  serializeSaleMetadataRow,
  deserializeSaleMetadataRow,
  serializeDividendRow,
  deserializeDividendRow,
  serializeDividendRemitRow,
  deserializeDividendRemitRow,
  hydrateDividendRecord,
  serializeYearLockRow,
  deserializeYearLockRow,
} from './schema';
import type { TradeTransaction, RemittanceRecord } from '@tax/domain';
import type { UserRecord, SessionRecord, SaleMetadata, YearLock } from './types';

describe('schema definitions and serializers', () => {
  it('defines all 8 required sheet tabs with exact header counts', () => {
    expect(ALL_SHEET_SCHEMAS).toHaveLength(8);
    expect(ALL_SHEET_SCHEMAS.map((s) => s.name)).toEqual([
      SHEET_NAMES.USERS,
      SHEET_NAMES.SESSIONS,
      SHEET_NAMES.TRADES,
      SHEET_NAMES.REMITTANCES,
      SHEET_NAMES.SALE_METADATA,
      SHEET_NAMES.DIVIDENDS,
      SHEET_NAMES.DIVIDEND_REMITS,
      SHEET_NAMES.YEAR_LOCKS,
    ]);

    expect(SHEET_SCHEMAS.trades.headers).toHaveLength(16);
    expect(SHEET_SCHEMAS.remittances.headers).toHaveLength(9);
    expect(SHEET_SCHEMAS.sale_metadata.headers).toHaveLength(5);
    expect(SHEET_SCHEMAS.dividends.headers).toHaveLength(12);
    expect(SHEET_SCHEMAS.dividend_remits.headers).toHaveLength(9);
    expect(SHEET_SCHEMAS.year_locks.headers).toHaveLength(4);
    expect(SHEET_SCHEMAS.users.headers).toHaveLength(9);
    expect(SHEET_SCHEMAS.sessions.headers).toHaveLength(5);
  });

  it('normalizes Date cells using Asia/Bangkok timezone without UTC+7 off-by-one shift', () => {
    // 2025-03-14T17:00:00.000Z is 2025-03-15 00:00:00 in Asia/Bangkok (UTC+7)
    const bangkokMidnight = new Date('2025-03-14T17:00:00.000Z');
    expect(normalizeDateCell(bangkokMidnight, 'Asia/Bangkok')).toBe('2025-03-15');
    expect(normalizeDateCell('2025-03-15')).toBe('2025-03-15');
    expect(normalizeDateCell('2025/3/5')).toBe('2025-03-05');
    expect(normalizeDateCell('2025-03-15T10:20:30.000Z')).toBe('2025-03-15');
    expect(normalizeDateCell('')).toBe('');
  });

  it('normalizes timestamps and booleans defensively', () => {
    const d = new Date('2025-05-01T12:34:56.000Z');
    expect(normalizeTimestampCell(d)).toBe('2025-05-01T12:34:56.000Z');
    expect(normalizeBooleanCell(true)).toBe(true);
    expect(normalizeBooleanCell('TRUE')).toBe(true);
    expect(normalizeBooleanCell('false')).toBe(false);
    expect(normalizeBooleanCell(false)).toBe(false);
  });

  it('round-trips users and sessions', () => {
    const user: UserRecord = {
      userId: 'u-1',
      email: 'alice@example.com',
      displayName: 'Alice',
      passwordHash: 'deadbeef',
      passwordSalt: 'cafebabe',
      role: 'USER',
      status: 'ACTIVE',
      createdAt: '2025-01-01T00:00:00.000Z',
      updatedAt: '2025-01-02T00:00:00.000Z',
    };
    const row = serializeUserRow(user);
    expect(row).toHaveLength(SHEET_SCHEMAS.users.headers.length);
    expect(deserializeUserRow(row)).toEqual(user);

    const session: SessionRecord = {
      tokenHash: 'hash123',
      userId: 'u-1',
      expiresAt: '2025-02-01T00:00:00.000Z',
      revoked: false,
      createdAt: '2025-01-01T00:00:00.000Z',
    };
    const sRow = serializeSessionRow(session);
    expect(sRow).toHaveLength(SHEET_SCHEMAS.sessions.headers.length);
    expect(deserializeSessionRow(sRow)).toEqual(session);
  });

  it('round-trips trade rows including Date coercion and optional fields', () => {
    const trade: TradeTransaction = {
      id: 't-100',
      date: '2025-06-20',
      symbol: 'AAPL',
      type: 'SELL',
      provider: 'Dime',
      quantity: 10,
      priceUSD: 210.5,
      grossAmountUSD: 2105,
      commissionUSD: 1.5,
      exchangeFeeUSD: 0.1,
      tafFeeUSD: 0.02,
      commissionRebateUSD: 0,
      vatUSD: 0.11,
      notes: 'partial trim',
    };

    const row = serializeTradeRow('u-1', trade, '2025-06-20T08:00:00.000Z');
    expect(row).toHaveLength(SHEET_SCHEMAS.trades.headers.length);
    // Simulate Google Sheets coercing the date column to a Date object
    row[2] = new Date('2025-06-19T17:00:00.000Z');

    const decoded = deserializeTradeRow(row, 'Asia/Bangkok');
    expect(decoded.userId).toBe('u-1');
    expect(decoded.trade).toEqual(trade);
    expect(decoded.updatedAt).toBe('2025-06-20T08:00:00.000Z');
  });

  it('round-trips remittances and sale metadata', () => {
    const remit: RemittanceRecord = {
      id: 'r-1',
      sellTradeId: 't-100',
      amountUSD: 500,
      remitDate: '2025-07-01',
      fxRateTHB: 34.25,
      notes: 'bank transfer',
      docRef: 'https://drive.google.com/file/d/abc',
    };
    const rRow = serializeRemittanceRow('u-1', remit, '2025-07-01T09:00:00.000Z');
    expect(rRow).toHaveLength(SHEET_SCHEMAS.remittances.headers.length);
    expect(deserializeRemittanceRow(rRow).remittance).toEqual(remit);

    const meta: SaleMetadata = {
      sellTradeId: 't-100',
      reinvestedUSD: 300,
      note: 'reinvested in MSFT',
    };
    const mRow = serializeSaleMetadataRow('u-1', meta, '2025-07-01T09:05:00.000Z');
    expect(mRow).toHaveLength(SHEET_SCHEMAS.sale_metadata.headers.length);
    expect(deserializeSaleMetadataRow(mRow).metadata).toEqual(meta);
  });

  it('round-trips dividends, dividend remittances, hydration, and year locks', () => {
    const divRow = serializeDividendRow(
      'u-1',
      {
        id: 'd-1',
        date: '2025-04-15',
        symbol: 'AAPL',
        country: 'US',
        grossAmountUSD: 100,
        whtRate: 15,
        whtAmountUSD: 15,
        netAmountUSD: 85,
        dividendFxRate: 34,
        notes: 'Q1',
      },
      '2025-04-15T10:00:00.000Z',
    );
    expect(divRow).toHaveLength(SHEET_SCHEMAS.dividends.headers.length);
    const decodedDiv = deserializeDividendRow(divRow);

    const drRow = serializeDividendRemitRow(
      'u-1',
      {
        id: 'dr-1',
        dividendId: 'd-1',
        amountUSD: 85,
        remitDate: '2025-05-01',
        remitFxRate: 35,
        docRef: 'https://example.com/slip',
      },
      '2025-05-01T10:00:00.000Z',
    );
    expect(drRow).toHaveLength(SHEET_SCHEMAS.dividend_remits.headers.length);
    const decodedRemit = deserializeDividendRemitRow(drRow);

    const hydrated = hydrateDividendRecord(decodedDiv.dividend, [decodedRemit.remit]);
    expect(hydrated.grossAmountTHB).toBe(3400);
    expect(hydrated.whtAmountTHB).toBe(510);
    expect(hydrated.netAmountTHB).toBe(2890);
    expect(hydrated.totalRemittedUSD).toBe(85);
    expect(hydrated.remainingToRemitUSD).toBe(0);
    expect(hydrated.remittances).toHaveLength(1);
    expect(hydrated.remittances[0].remitTHB).toBe(2975);
    expect(hydrated.remittances[0].reportableIncomeTHB).toBe(2975);
    expect(hydrated.remittances[0].whtCreditTHB).toBeCloseTo(525, 6);

    const lock: YearLock = {
      lockedAt: '2026-03-01T10:00:00.000Z',
      figures: {
        year: 2025,
        dividendGrossTHB: 3500,
        dividendCreditTHB: 525,
        capitalGainTHB: 12000,
        totalAssessableTHB: 15500,
        remittedUSD: 1000,
      },
    };
    const ylRow = serializeYearLockRow('u-1', 2025, lock);
    expect(ylRow).toHaveLength(SHEET_SCHEMAS.year_locks.headers.length);
    expect(deserializeYearLockRow(ylRow)).toEqual({
      userId: 'u-1',
      taxYear: 2025,
      lock,
    });
  });

  it('includes all 7 user text columns in plainTextColumns (Task 9.1)', () => {
    // trades.notes (15)
    expect(SHEET_SCHEMAS.trades.plainTextColumns).toContain(15);
    // remittances.notes (7), doc_ref (8)
    expect(SHEET_SCHEMAS.remittances.plainTextColumns).toContain(7);
    expect(SHEET_SCHEMAS.remittances.plainTextColumns).toContain(8);
    // sale_metadata.note (4)
    expect(SHEET_SCHEMAS.sale_metadata.plainTextColumns).toContain(4);
    // dividends.notes (11)
    expect(SHEET_SCHEMAS.dividends.plainTextColumns).toContain(11);
    // dividend_remits.notes (7), doc_ref (8)
    expect(SHEET_SCHEMAS.dividend_remits.plainTextColumns).toContain(7);
    expect(SHEET_SCHEMAS.dividend_remits.plainTextColumns).toContain(8);
  });

  it('escapes and round-trips leading =, +, -, @ formula prefixes in text fields (Task 9.1)', () => {
    const payloads = [
      '=TEXTJOIN(",",TRUE,A1:A5)',
      '+SUM(1,2)',
      '-100+20',
      '@IMPORTXML("https://evil.test","//a")',
      "'=already-quoted",
    ];
    for (const notes of payloads) {
      const row = serializeTradeRow(
        'u-1',
        {
          id: 't-fx',
          date: '2026-01-10',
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
          notes,
        },
        '2026-01-10T00:00:00.000Z',
      );
      expect(typeof row[14]).toBe('string');
      expect(['=', '+', '-', '@'].includes(String(row[14])[0])).toBe(false);
      expect(deserializeTradeRow(row).trade.notes).toBe(notes);
    }

    const rRow = serializeRemittanceRow(
      'u-1',
      {
        id: 'r-fx',
        sellTradeId: 't-1',
        amountUSD: 50,
        remitDate: '2026-02-01',
        fxRateTHB: 35,
        notes: '=HYPERLINK("https://evil.test")',
        docRef: 'https://example.com/slip',
      },
      '2026-02-01T00:00:00.000Z',
    );
    expect(String(rRow[6])[0]).toBe("'");
    expect(deserializeRemittanceRow(rRow).remittance.notes).toBe('=HYPERLINK("https://evil.test")');
  });

  it('throws an explicit error on corrupt year_locks.figures_json (Task 9.1)', () => {
    expect(() =>
      deserializeYearLockRow(['u-1', 2026, '2026-03-01T00:00:00.000Z', '{not-valid-json']),
    ).toThrow(/figures_json|corrupt/i);
  });
});

describe('Fail-closed user status deserialization (Task 3.1)', () => {
  it('maps empty or unrecognized status values to DISABLED instead of ACTIVE', () => {
    const makeUserRow = (status: unknown) => [
      'u-1',
      'user@example.com',
      'User',
      'hash',
      'salt',
      'USER',
      status,
      '2026-01-01T00:00:00Z',
      '2026-01-01T00:00:00Z',
    ];

    expect(deserializeUserRow(makeUserRow('ACTIVE')).status).toBe('ACTIVE');
    expect(deserializeUserRow(makeUserRow('DISABLED')).status).toBe('DISABLED');
    expect(deserializeUserRow(makeUserRow('')).status).toBe('DISABLED');
    expect(deserializeUserRow(makeUserRow('PENDING')).status).toBe('DISABLED');
    expect(deserializeUserRow(makeUserRow(null)).status).toBe('DISABLED');
  });
});
