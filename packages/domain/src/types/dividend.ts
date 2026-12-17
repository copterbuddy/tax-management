export type CountryCode = 'US' | 'UK' | 'SG' | 'OTHER';

export interface CountryWhtInfo {
  code: CountryCode;
  nameTH: string;
  nameEN: string;
  defaultWhtRate: number;
  hasDTATreaty: boolean;
  noteTH?: string;
  noteEN?: string;
}

/** Core persisted input fields for a foreign dividend event. */
export interface DividendInput {
  id: string;
  date: string; // Dividend pay date (YYYY-MM-DD)
  symbol: string; // Must exist in BUY trades
  country: CountryCode;
  grossAmountUSD: number; // Total dividend before WHT
  whtRate: number; // Percentage (user can override country default)
  whtAmountUSD: number; // Auto: grossUSD × whtRate / 100
  netAmountUSD: number; // Auto: grossUSD - whtUSD
  dividendFxRate: number;
  notes?: string;
}

export interface DividendRemittance {
  id: string;
  dividendId: string;
  amountUSD: number;
  remitDate: string; // YYYY-MM-DD
  remitFxRate: number; // THB per 1 USD on remittance date
  remitTHB: number; // amountUSD × remitFxRate
  reportableIncomeTHB: number; // same as remitTHB — for PND 90
  whtCreditTHB: number; // (amountUSD/netUSD) × whtUSD × remitFxRate
  notes?: string;
  /** Link to the supporting document (WHT certificate, bank slip) — http(s) only. */
  docRef?: string;
}

/** Computed dividend view including THB snapshot and remittance tracking. */
export interface DividendView extends DividendInput {
  // THB snapshot — reference only, based on dividend receipt date FX
  grossAmountTHB: number; // grossUSD × dividendFx
  whtAmountTHB: number; // whtUSD × dividendFx
  netAmountTHB: number; // netUSD × dividendFx

  // Remittance tracking
  totalRemittedUSD: number; // Sum of all remittances
  remainingToRemitUSD: number; // netUSD - totalRemittedUSD
  remittances: DividendRemittance[];
}

export type DividendRecord = DividendView;

export interface DividendSummary {
  taxYear: number; // Remittance year
  totalGrossUSD: number;
  totalWhtUSD: number;
  totalNetUSD: number;
  totalRemittedUSD: number;
  totalReportableIncomeTHB: number;
  totalWhtCreditTHB: number;
  /** Reportable income plus WHT credit — the gross dividend the remitted slice represents. */
  totalGrossEquivalentTHB: number;
  totalUnremittedUSD: number;
  recordCount: number;
  remittedCount: number;
}
