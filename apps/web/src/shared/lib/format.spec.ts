import { formatFxRate, formatGainIndicator, formatPriceUsd, formatThb, formatUsd } from './format';

describe('shared/lib/format (Task 10.1)', () => {
  it('formats USD, THB, FX rates, share prices, and gain indicators consistently', () => {
    expect(formatUsd(1234.5)).toBe('$1,234.50');
    expect(formatUsd(-150)).toBe('-$150.00');
    expect(formatUsd(-0.0001)).toBe('$0.00');
    expect(formatThb(1234.5)).toBe('฿1,234.50');
    expect(formatThb(-50)).toBe('-฿50.00');
    expect(formatFxRate(32.0355)).toBe('32.0355');
    expect(formatPriceUsd(0.0025)).toBe('$0.0025');
    expect(formatGainIndicator(100)).toBe('+฿100.00');
    expect(formatGainIndicator(-100)).toBe('-฿100.00');
    expect(formatGainIndicator(0)).toBe('฿0.00');
  });
});
