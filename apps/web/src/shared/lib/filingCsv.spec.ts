import { buildFilingFigures, type DividendSummary, type TaxSummary } from '@tax/domain';
import { buildFilingCsv } from './filingCsv';

const gainSummary = {
  year: 2026,
  totalGainUSD: 322.3,
  taxableGainTHB: 10958.25,
  totalRemittedUSD: 100,
  excludedLossesUSD: 0,
  totalCommissionUSD: 1,
  remittanceCount: 1,
} as unknown as TaxSummary;

const dividendSummary = {
  year: 2026,
  totalGrossUSD: 0.49,
  totalWhtUSD: 0.07,
  totalNetUSD: 0.42,
  totalGrossEquivalentTHB: 15.94,
  totalReportableIncomeTHB: 13.55,
  totalWhtCreditTHB: 2.39,
  totalDividends: 1,
  remittedCount: 1,
} as unknown as DividendSummary;

const labels = {
  year: 'ปีภาษี',
  item: 'รายการ',
  amount: 'จำนวน (บาท)',
  dividendGross: 'เงินปันผล (ยอดเต็ม)',
  dividendCredit: 'เครดิตภาษีหัก ณ ที่จ่าย',
  capitalGain: 'กำไรจากเงินลงทุนที่โอนเข้า',
  total: 'รวมเงินได้ที่ต้องยื่น',
};

describe('buildFilingCsv', () => {
  const figures = buildFilingFigures(2026, gainSummary, dividendSummary);

  it('starts with a BOM so spreadsheet software reads Thai', () => {
    expect(buildFilingCsv(figures, labels).charCodeAt(0)).toBe(0xfeff);
  });

  it('carries the year and orders assessable items + total before separated dividendCredit', () => {
    const csv = buildFilingCsv(figures, labels);
    const lines = csv.replace(/^\uFEFF/, '').split('\n');
    expect(lines[0]).toContain('2026');
    expect(lines).toHaveLength(6);
    expect(lines[1]).toBe('"รายการ","จำนวน (บาท)"');
    expect(lines[2]).toContain(labels.dividendGross);
    expect(lines[3]).toContain(labels.capitalGain);
    expect(lines[4]).toContain(labels.total);
    expect(lines[4]).toContain('10974.19');
    expect(lines[5]).toContain(labels.dividendCredit);
    expect(lines[5]).toContain('2.39');
  });

  it('reconciles cent-rounded component rows with the exported total row', () => {
    const roundingFigs = {
      year: 2026,
      dividendGrossTHB: 15.934,
      dividendCreditTHB: 2.39,
      capitalGainTHB: 10958.254,
      totalAssessableTHB: 10974.188,
      remittedUSD: 100,
    };
    const csv = buildFilingCsv(roundingFigs, labels);
    const lines = csv.replace(/^\uFEFF/, '').split('\n');
    expect(lines[2]).toContain('15.93');
    expect(lines[3]).toContain('10958.25');
    expect(lines[4]).toContain('10974.18');
    expect(lines[4]).not.toContain('10974.19');
  });

  it('quotes labels that contain a comma', () => {
    const csv = buildFilingCsv(figures, { ...labels, total: 'รวม, ทั้งหมด' });
    expect(csv).toContain('"รวม, ทั้งหมด"');
  });
});
