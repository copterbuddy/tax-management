/**
 * Shared currency, stock price, and FX rate formatters.
 * Ensures negative USD values render as `-$150.00` (never `$-150.00`),
 * FX rates preserve up to 4 decimals without 2-decimal truncation, and
 * sub-cent share prices preserve up to 6 decimals.
 */

export interface FormatUsdOptions {
  showPlus?: boolean;
  thousands?: boolean;
  minimumFractionDigits?: number;
  maximumFractionDigits?: number;
}

export function formatUsd(
  value: number,
  options: FormatUsdOptions = {},
): string {
  const {
    showPlus = false,
    thousands = true,
    minimumFractionDigits = 2,
    maximumFractionDigits = 2,
  } = options;

  if (!Number.isFinite(value)) return '$0.00';

  const absNumStr = Math.abs(value).toLocaleString('en-US', {
    useGrouping: thousands,
    minimumFractionDigits,
    maximumFractionDigits,
  });

  // Treat values that round to zero (including -0 or -0.0001) as unsigned $0.00
  const isZero = /^0(?:\.0+)?$/.test(absNumStr.replace(/,/g, ''));
  if (isZero) return `$${absNumStr}`;

  if (value < 0) return `-$${absNumStr}`;
  if (showPlus) return `+$${absNumStr}`;
  return `$${absNumStr}`;
}

/**
 * Formats an FX rate (THB/USD) preserving up to 4 fractional digits
 * (e.g. `35` -> `"35.00"`, `32.0355` -> `"32.0355"`).
 */
export function formatFxRate(fx: number): string {
  if (!Number.isFinite(fx)) return '0.00';
  return fx.toLocaleString('en-US', {
    useGrouping: false,
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

/**
 * Formats a per-share price in USD, preserving sub-cent precision
 * (e.g. `185.5` -> `"$185.50"`, `0.0025` -> `"$0.0025"`).
 */
export function formatPriceUsd(
  priceUSD: number,
  options: { thousands?: boolean } = {},
): string {
  return formatUsd(priceUSD, {
    thousands: options.thousands ?? true,
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  });
}
