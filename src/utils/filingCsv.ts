import type { FilingFigures } from '@tax/domain';

export interface FilingCsvLabels {
  year: string;
  item: string;
  amount: string;
  dividendGross: string;
  dividendCredit: string;
  capitalGain: string;
  total: string;
}

const cell = (value: string | number): string => `"${String(value).replace(/"/g, '""')}"`;
const roundCents = (n: number): number => Math.round(n * 100) / 100;

/**
 * CSV with a UTF-8 BOM: without it Excel reads Thai labels as mojibake, which is
 * the one thing this export must not do.
 */
export function buildFilingCsv(figures: FilingFigures, labels: FilingCsvLabels): string {
  const dividendGross = roundCents(figures.dividendGrossTHB);
  const capitalGain = roundCents(figures.capitalGainTHB);
  const total = roundCents(dividendGross + capitalGain);
  const dividendCredit = roundCents(figures.dividendCreditTHB);

  const rows: Array<[string, string]> = [
    [labels.item, labels.amount],
    [labels.dividendGross, dividendGross.toFixed(2)],
    [labels.capitalGain, capitalGain.toFixed(2)],
    [labels.total, total.toFixed(2)],
    [labels.dividendCredit, dividendCredit.toFixed(2)],
  ];

  const lines = [
    `${cell(labels.year)},${cell(figures.year)}`,
    ...rows.map(([label, amount]) => `${cell(label)},${cell(amount)}`),
  ];

  return '\uFEFF' + lines.join('\n');
}
