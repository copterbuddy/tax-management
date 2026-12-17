import type {
  DividendRecord,
  DividendSummary,
  FilingField,
  FilingFigures,
  FilingIssue,
  RealizedGainResult,
  TaxSummary,
} from '../types';

export function buildFilingFigures(
  year: number,
  gainSummary: TaxSummary | undefined,
  dividendSummary: DividendSummary | undefined,
): FilingFigures {
  if (gainSummary?.taxYear !== undefined && gainSummary.taxYear !== year) {
    throw new Error(
      `gainSummary taxYear (${gainSummary.taxYear}) does not match filing year ${year}`,
    );
  }
  if (dividendSummary?.taxYear !== undefined && dividendSummary.taxYear !== year) {
    throw new Error(
      `dividendSummary taxYear (${dividendSummary.taxYear}) does not match filing year ${year}`,
    );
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
  const capGainRemits = gains.flatMap((g) =>
    g.remittances.filter((r) => r.remitDate.startsWith(key)),
  );
  const divRemits = dividends.flatMap((d) =>
    d.remittances.filter((r) => r.remitDate.startsWith(key)),
  );
  const issues: FilingIssue[] = [];

  if (capGainRemits.length === 0 && divRemits.length === 0)
    issues.push({ code: 'noData', count: 0 });

  const unapplied = capGainRemits.filter((r) => r.unapplied === true).length;
  if (unapplied > 0) issues.push({ code: 'unapplied', count: unapplied });

  return issues;
}

const FIELD_OF: Record<FilingField, keyof FilingFigures> = {
  dividendGross: 'dividendGrossTHB',
  dividendCredit: 'dividendCreditTHB',
  capitalGain: 'capitalGainTHB',
  totalAssessable: 'totalAssessableTHB',
};

/**
 * Fields whose value moved by more than a cent between two figure sets.
 */
export function changedFilingFields(current: FilingFigures, filed: FilingFigures): FilingField[] {
  return (Object.keys(FIELD_OF) as FilingField[]).filter((field) => {
    const key = FIELD_OF[field];
    const cur = current[key];
    const prev = filed[key];
    if (!Number.isFinite(cur) || !Number.isFinite(prev)) return true;
    return Math.abs(cur - prev) > 0.005;
  });
}
