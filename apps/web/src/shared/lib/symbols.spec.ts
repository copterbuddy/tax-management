import type { TradeTransaction } from '@tax/domain';
import { getAvailableSymbols } from './symbols';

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

  it('normalizes symbol casing and whitespace', () => {
    expect(getAvailableSymbols([makeTrade(' aapl '), makeTrade('AAPL')])).toEqual(['AAPL']);
  });
});
