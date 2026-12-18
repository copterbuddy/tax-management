import * as nodeCrypto from 'crypto';
import { AuthService } from '../../../../../apps/gas-backend/src/services/authService';
import { NodeCryptoProvider } from '../../../../../apps/gas-backend/src/test-helpers/nodeCryptoProvider';
import { LedgerService } from '../../../../../apps/gas-backend/src/services/ledgerService';
import { createApiRouter } from '../../../../../apps/gas-backend/src/router';
import {
  InMemoryCacheProvider,
  InMemoryConfigProvider,
  InMemoryLockProvider,
  InMemorySheetStore,
} from '../../../../../apps/gas-backend/src/test-helpers/inMemorySheetStore';
import { GasApiClient } from './apiClient';
import { isApiError, isApiOk, type ApiRequest } from './apiTypes';
import { clearStoredToken, setStoredToken } from './tokenStorage';
import {
  dividendRecordSchema,
  remittanceRecordSchema,
  tradeTransactionSchema,
} from '@/shared/validation/schemas';
import type { DividendRecord, RemittanceRecord, TradeTransaction } from '@tax/domain';

function wireGasContract() {
  const store = new InMemorySheetStore();
  const lock = new InMemoryLockProvider();
  const cache = new InMemoryCacheProvider();
  const crypto = new NodeCryptoProvider(nodeCrypto);
  const config = new InMemoryConfigProvider({ PASSWORD_RESET_MODE: 'DISABLED' });
  const auth = new AuthService({
    store,
    lock,
    cache,
    crypto,
    config,
    pbkdf2Iterations: 100,
  });
  const ledger = new LedgerService({ store, lock });
  const router = createApiRouter({ auth, ledger });

  let successHandler: (res: unknown) => void = () => {};
  let failureHandler: (err: unknown) => void = () => {};

  const runner = {
    withSuccessHandler(fn: (res: unknown) => void) {
      successHandler = fn;
      return runner;
    },
    withFailureHandler(fn: (err: unknown) => void) {
      failureHandler = fn;
      return runner;
    },
    api(req: ApiRequest) {
      try {
        successHandler(router(req));
      } catch (err) {
        failureHandler(err);
      }
    },
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (window as any).google = { script: { run: runner } };
  const client = new GasApiClient(5_000);
  return { client, store };
}

describe('Frontend GasApiClient <-> GAS createApiRouter contract parity (Task 12.1)', () => {
  afterEach(() => {
    clearStoredToken();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (window as any).google;
  });

  it('executes real Zod payloads end-to-end across trades, remittances, dividends, and saleMeta', async () => {
    const { client, store } = wireGasContract();
    const signup = await client.authSignup({
      email: 'contract@example.com',
      password: 'Password123!',
      displayName: 'Contract User',
    });
    expect(isApiOk(signup)).toBe(true);
    if (!isApiOk(signup)) return;
    setStoredToken(signup.data.token);

    // 1. Trade validation & FIFO / remittance delete guards (Decision 3)
    const buy: TradeTransaction = {
      id: 'c_buy_1',
      date: '2026-01-10',
      symbol: 'aapl',
      type: 'BUY',
      provider: 'Dime',
      quantity: 10,
      priceUSD: 150,
      commissionUSD: 2,
      exchangeFeeUSD: 0.1,
      tafFeeUSD: 0,
      commissionRebateUSD: 0.5,
      vatUSD: 0.14,
    };
    expect(tradeTransactionSchema.safeParse(buy).success).toBe(true);
    expect(isApiOk(await client.tradesCreate(buy))).toBe(true);

    // BUY with tafFeeUSD > 0 rejected by BOTH Zod & GAS
    const badBuyTaf = { ...buy, id: 'c_buy_bad_taf', tafFeeUSD: 0.1 };
    expect(tradeTransactionSchema.safeParse(badBuyTaf).success).toBe(false);
    expect(isApiError(await client.tradesCreate(badBuyTaf))).toBe(true);

    // Rebate > totalFees rejected by BOTH Zod & GAS
    const badRebate = { ...buy, id: 'c_buy_bad_reb', commissionRebateUSD: 10 };
    expect(tradeTransactionSchema.safeParse(badRebate).success).toBe(false);
    expect(isApiError(await client.tradesCreate(badRebate))).toBe(true);

    const sell: TradeTransaction = {
      id: 'c_sell_1',
      date: '2026-02-15',
      symbol: 'AAPL',
      type: 'SELL',
      provider: 'Dime',
      quantity: 10,
      priceUSD: 200,
      commissionUSD: 2,
      exchangeFeeUSD: 0.1,
      tafFeeUSD: 0.05,
      commissionRebateUSD: 0,
      vatUSD: 0.14,
    };
    expect(tradeTransactionSchema.safeParse(sell).success).toBe(true);
    expect(isApiOk(await client.tradesCreate(sell))).toBe(true);

    // Deleting BUY with matching SELL fails FIFO guard on GAS
    const buyDelRes = await client.tradesDelete({ id: buy.id });
    expect(isApiError(buyDelRes) && buyDelRes.error.code === 'CONFLICT').toBe(true);

    // 2. Remittances: soft-warning FX rates (12 and 65) accepted by both Zod & GAS; 0 rejected
    const remitSoftLow: RemittanceRecord = {
      id: 'c_rem_1',
      sellTradeId: sell.id,
      amountUSD: 500,
      remitDate: '2026-03-01',
      fxRateTHB: 12,
      docRef: 'https://example.com/slip-1.pdf',
    };
    expect(remittanceRecordSchema.safeParse(remitSoftLow).success).toBe(true);
    expect(isApiOk(await client.remittancesCreate(remitSoftLow))).toBe(true);

    const remitZeroFx = { ...remitSoftLow, id: 'c_rem_0', fxRateTHB: 0 };
    expect(remittanceRecordSchema.safeParse(remitZeroFx).success).toBe(false);
    expect(isApiError(await client.remittancesCreate(remitZeroFx))).toBe(true);

    // Update remittance without docRef -> GAS preserves stored docRef; FX 65 accepted
    const remitUpdatePayload: RemittanceRecord = {
      id: 'c_rem_1',
      sellTradeId: sell.id,
      amountUSD: 600,
      remitDate: '2026-03-02',
      fxRateTHB: 65,
    };
    const remUpdRes = await client.remittancesUpdate(remitUpdatePayload);
    expect(isApiOk(remUpdRes)).toBe(true);
    if (isApiOk(remUpdRes)) {
      expect((remUpdRes.data as RemittanceRecord).docRef).toBe('https://example.com/slip-1.pdf');
    }

    // Deleting SELL with remittance blocked
    const sellDelBlocked = await client.tradesDelete({ id: sell.id });
    expect(isApiError(sellDelBlocked) && sellDelBlocked.error.code === 'CONFLICT').toBe(true);

    // 3. saleMeta.upsert set & clear leaves zero ghost rows in sheet
    expect(
      isApiOk(
        await client.saleMetaUpsert({ sellTradeId: sell.id, reinvestedUSD: 200, note: 'reinvest' }),
      ),
    ).toBe(true);
    expect(store.readAllRows('sale_metadata')).toHaveLength(1);
    expect(
      isApiOk(await client.saleMetaUpsert({ sellTradeId: sell.id, reinvestedUSD: 0, note: '' })),
    ).toBe(true);
    expect(store.readAllRows('sale_metadata')).toHaveLength(0);

    // 4. Dividend whtRate boundaries (0 & 99.9 accepted; 100 rejected by both Zod & GAS) & importBulk docRef
    const divValid: DividendRecord = {
      id: 'c_div_1',
      date: '2026-03-10',
      symbol: 'msft',
      country: 'US',
      grossAmountUSD: 100,
      whtRate: 99.9,
      whtAmountUSD: 99.9,
      netAmountUSD: 0.1,
      dividendFxRate: 62,
      grossAmountTHB: 6200,
      whtAmountTHB: 6193.8,
      netAmountTHB: 6.2,
      totalRemittedUSD: 0.1,
      remainingToRemitUSD: 0,
      remittances: [
        {
          id: 'c_dr_1',
          dividendId: 'c_div_1',
          amountUSD: 0.1,
          remitDate: '2026-03-15',
          remitFxRate: 18,
          remitTHB: 1.8,
          reportableIncomeTHB: 1.8,
          whtCreditTHB: 1798.2,
          docRef: 'https://example.com/div-slip.pdf',
        },
      ],
    };
    expect(dividendRecordSchema.safeParse(divValid).success).toBe(true);
    expect(isApiOk(await client.dividendsCreate(divValid))).toBe(true);

    const divBad100 = {
      ...divValid,
      id: 'c_div_100',
      whtRate: 100,
      whtAmountUSD: 100,
      netAmountUSD: 0,
      remittances: [],
    };
    expect(dividendRecordSchema.safeParse(divBad100).success).toBe(false);
    expect(isApiError(await client.dividendsCreate(divBad100))).toBe(true);

    // importBulk updates remittance without docRef -> stored docRef preserved
    const bulkRes = await client.dividendsImportBulk({
      dividends: [
        {
          ...divValid,
          remittances: [{ ...divValid.remittances[0], docRef: undefined }],
        },
      ],
    });
    expect(isApiOk(bulkRes)).toBe(true);

    const boot = await client.bootstrapLoadAll();
    expect(isApiOk(boot)).toBe(true);
    if (isApiOk(boot)) {
      expect(boot.data.trades.find((t) => t.id === buy.id)?.symbol).toBe('AAPL');
      expect(boot.data.remittances[0].docRef).toBe('https://example.com/slip-1.pdf');
      expect(boot.data.dividendRemits[0].docRef).toBe('https://example.com/div-slip.pdf');
      expect(boot.data.saleMetadata).toEqual([]);
    }
  });
});
