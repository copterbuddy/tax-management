export interface FormatUsdOptions {
  showPlus?: boolean;
  thousands?: boolean;
  minimumFractionDigits?: number;
  maximumFractionDigits?: number;
}

export function formatUsd(value: number, options: FormatUsdOptions = {}): string {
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

  const isZero = /^0(?:\.0+)?$/.test(absNumStr.replace(/,/g, ''));
  if (isZero) return `$${absNumStr}`;

  if (value < 0) return `-$${absNumStr}`;
  if (showPlus) return `+$${absNumStr}`;
  return `$${absNumStr}`;
}

export function formatThb(value: number, options: { showPlus?: boolean } = {}): string {
  if (!Number.isFinite(value)) return '฿0.00';
  const absNumStr = Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const isZero = /^0(?:\.0+)?$/.test(absNumStr.replace(/,/g, ''));
  if (isZero) return `฿${absNumStr}`;
  if (value < 0) return `-฿${absNumStr}`;
  if (options.showPlus) return `+฿${absNumStr}`;
  return `฿${absNumStr}`;
}

export function formatFxRate(fx: number): string {
  if (!Number.isFinite(fx)) return '0.00';
  return fx.toLocaleString('en-US', {
    useGrouping: false,
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

export function formatPriceUsd(priceUSD: number, options: { thousands?: boolean } = {}): string {
  return formatUsd(priceUSD, {
    thousands: options.thousands ?? true,
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  });
}

export function formatAmount(value: number): string {
  if (!Number.isFinite(value)) return '0.00';
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatGainIndicator(gainTHB: number): string {
  if (gainTHB > 0) return formatThb(gainTHB, { showPlus: true });
  if (gainTHB < 0) return formatThb(gainTHB);
  return '฿0.00';
}
