import type { Page } from '@playwright/test';

export const SEED_TRADES = [
  {
    id: 't-buy-1',
    date: '2026-01-10',
    symbol: 'AAPL',
    type: 'BUY',
    provider: 'Dime',
    quantity: 10,
    priceUSD: 100,
    grossAmountUSD: 1000,
    commissionUSD: 2.5,
    vatUSD: 0.18,
    exchangeFeeUSD: 0.05,
    tafFeeUSD: 0,
    commissionRebateUSD: 0,
    notes: 'Core AAPL position',
  },
  {
    id: 't-sell-1',
    date: '2026-02-15',
    symbol: 'AAPL',
    type: 'SELL',
    provider: 'Dime',
    quantity: 5,
    priceUSD: 140,
    grossAmountUSD: 700,
    commissionUSD: 2.1,
    vatUSD: 0.15,
    exchangeFeeUSD: 0.04,
    tafFeeUSD: 0.02,
    commissionRebateUSD: 0.2,
    notes: 'Partial profit take',
  },
];

export const SEED_GAINS = [
  {
    sellTradeId: 't-sell-1',
    sellDate: '2026-02-15',
    symbol: 'AAPL',
    provider: 'Dime',
    sellQuantity: 5,
    sellRevenueUSD: 697.89,
    buyCostBasisUSD: 501.365,
    gainUSD: 196.525,
    gainPercent: 0.2816,
    matchedLots: [
      {
        buyTradeId: 't-buy-1',
        buyDate: '2026-01-10',
        buyProvider: 'Dime',
        matchedQuantity: 5,
        buyUnitCostUSD: 100.273,
        buyTotalCostUSD: 501.365,
      },
    ],
    totalRemittedUSD: 500,
    remainingProceedsUSD: 197.89,
    remittances: [
      {
        id: 'remit-1',
        sellTradeId: 't-sell-1',
        amountUSD: 300,
        remitDate: '2026-03-01',
        fxRateTHB: 34.5,
        notes: 'Wire to SCB',
      },
      {
        id: 'remit-2',
        sellTradeId: 't-sell-1',
        amountUSD: 200,
        remitDate: '2026-05-10',
        fxRateTHB: 34.5,
        notes: 'Wire to KBank',
      },
    ],
    taxableGainTHB: 4857.6,
  },
];

export const SEED_DIVIDENDS = [
  {
    id: 'd-remitted',
    date: '2026-02-20',
    symbol: 'AAPL',
    country: 'US',
    grossAmountUSD: 120,
    whtRate: 15,
    whtAmountUSD: 18,
    netAmountUSD: 102,
    dividendFxRate: 34.2,
    grossAmountTHB: 4104,
    whtAmountTHB: 615.6,
    netAmountTHB: 3488.4,
    totalRemittedUSD: 102,
    remainingToRemitUSD: 0,
    remittances: [
      {
        id: 'dr-1',
        dividendId: 'd-remitted',
        amountUSD: 102,
        remitDate: '2026-03-15',
        remitFxRate: 34.4,
        remitTHB: 3508.8,
        reportableIncomeTHB: 3508.8,
        whtCreditTHB: 619.2,
      },
    ],
  },
  {
    id: 'd-unremitted',
    date: '2026-06-01',
    symbol: 'NVDA',
    country: 'US',
    grossAmountUSD: 25,
    whtRate: 15,
    whtAmountUSD: 3.75,
    netAmountUSD: 21.25,
    dividendFxRate: 34.8,
    grossAmountTHB: 870,
    whtAmountTHB: 130.5,
    netAmountTHB: 739.5,
    totalRemittedUSD: 0,
    remainingToRemitUSD: 21.25,
    remittances: [],
  },
];

export async function seedAppStorage(page: Page, lang: 'th' | 'en' = 'th'): Promise<void> {
  await page.addInitScript(
    ({ trades, gains, dividends, language }) => {
      window.localStorage.setItem('tax_tracker_trades', JSON.stringify(trades));
      window.localStorage.setItem('tax_tracker_gains', JSON.stringify(gains));
      window.localStorage.setItem('tax_tracker_dividends', JSON.stringify(dividends));
      window.localStorage.setItem('lang', language);
    },
    {
      trades: SEED_TRADES,
      gains: SEED_GAINS,
      dividends: SEED_DIVIDENDS,
      language: lang,
    },
  );
}
