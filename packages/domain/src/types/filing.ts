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

export type FilingField = 'dividendGross' | 'dividendCredit' | 'capitalGain' | 'totalAssessable';
