import type { TradeTransaction } from '@tax/domain';

/**
 * Return unique stock symbols from BUY transactions.
 * Used for the Symbol dropdown in the dividend form.
 */
export function getAvailableSymbols(trades: TradeTransaction[]): string[] {
  const symbols = new Set<string>();
  for (const trade of trades) {
    if (trade.type === 'BUY') {
      const normalized = trade.symbol.trim().toUpperCase();
      if (normalized) symbols.add(normalized);
    }
  }
  return Array.from(symbols).sort();
}
