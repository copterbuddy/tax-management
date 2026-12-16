// ─── Filing summary ───────────────────────────────────────────────────────
// Year-end view: the figures a Thai return asks for, what blocks filing, and
// the CSV handed to an accountant. Pure functions — no React, no i18n.

import type { DividendRecord, DividendSummary, RealizedGainResult, TaxSummary } from '../types/trade';

export interface FilingFigures {
  year: number;
  /** Gross dividend income of the remitted slice — the amount to declare. */
  dividendGrossTHB: number;
  /** Withholding credit claimable against that income. */
  dividendCreditTHB: number;
  /** Capital-gain assessable income from the year's remittances. */
  capitalGainTHB: number;
  /** Dividend gross + capital gain. */
  totalAssessableTHB: number;
  remittedUSD: number;
}

export type FilingIssueCode = 'noData' | 'unapplied';

export interface FilingIssue {
  code: FilingIssueCode;
  count: number;
}

export function buildFilingFigures(
  year: number,
  gainSummary: TaxSummary | undefined,
  dividendSummary: DividendSummary | undefined,
): FilingFigures {
  if (gainSummary?.taxYear !== undefined && gainSummary.taxYear !== year) {
    throw new Error(`gainSummary taxYear (${gainSummary.taxYear}) does not match filing year ${year}`);
  }
  if (dividendSummary?.taxYear !== undefined && dividendSummary.taxYear !== year) {
    throw new Error(`dividendSummary taxYear (${dividendSummary.taxYear}) does not match filing year ${year}`);
  }

  const dividendGrossTHB = dividendSummary?.totalGrossEquivalentTHB ?? 0;
  const capitalGainTHB = gainSummary?.taxableGainTHB ?? 0;

  return {
    year,
    dividendGrossTHB,
    dividendCreditTHB: dividendSummary?.totalWhtCreditTHB ?? 0,
    capitalGainTHB,
    totalAssessableTHB: dividendGrossTHB + capitalGainTHB,
    remittedUSD: (gainSummary?.totalRemittedUSD ?? 0) + (dividendSummary?.totalRemittedUSD ?? 0),
  };
}

/** What would stop the user filing the selected year, as codes for the view to translate. */
export function findFilingIssues(
  gains: RealizedGainResult[],
  year: number,
  dividends: DividendRecord[] = [],
): FilingIssue[] {
  const key = String(year);
  const capGainRemits = gains.flatMap(g => g.remittances.filter(r => r.remitDate.startsWith(key)));
  const divRemits = dividends.flatMap(d => d.remittances.filter(r => r.remitDate.startsWith(key)));
  const issues: FilingIssue[] = [];

  if (capGainRemits.length === 0 && divRemits.length === 0) issues.push({ code: 'noData', count: 0 });

  const unapplied = capGainRemits.filter(r => r.unapplied === true).length;
  if (unapplied > 0) issues.push({ code: 'unapplied', count: unapplied });

  return issues;
}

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


export type FilingField = 'dividendGross' | 'dividendCredit' | 'capitalGain' | 'totalAssessable';

const FIELD_OF: Record<FilingField, keyof FilingFigures> = {
  dividendGross: 'dividendGrossTHB',
  dividendCredit: 'dividendCreditTHB',
  capitalGain: 'capitalGainTHB',
  totalAssessable: 'totalAssessableTHB',
};

/**
 * Fields whose value moved by more than a cent between two figure sets — the
 * question a filed return cares about. Sub-cent float noise is not a change.
 */
export function changedFilingFields(current: FilingFigures, filed: FilingFigures): FilingField[] {
  return (Object.keys(FIELD_OF) as FilingField[]).filter(field => {
    const key = FIELD_OF[field];
    const cur = current[key] as number;
    const prev = filed[key] as number;
    if (!Number.isFinite(cur) || !Number.isFinite(prev)) return true;
    return Math.abs(cur - prev) > 0.005;
  });
}
