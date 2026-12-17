import fs from 'node:fs';
import path from 'node:path';
import * as domain from './index';

const DOMAIN_SRC = path.resolve(__dirname);

function collectTsFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsFiles(full));
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')) {
      files.push(full);
    }
  }
  return files;
}

describe('@tax/domain architecture & purity (Task 6.1)', () => {
  it('has zero React, Redux, DOM, i18next, Zod, or CSV imports in production source', () => {
    const files = collectTsFiles(DOMAIN_SRC);
    expect(files.length).toBeGreaterThan(4);

    const forbiddenImports =
      /\bfrom\s+['"](react|react-dom|@reduxjs\/toolkit|react-redux|i18next|react-i18next|zod)['"]|\bdocument\.|\bwindow\b|\blocalStorage\b/;
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toMatch(forbiddenImports);
    }
  });

  it('provides bounded-context type modules and separates DividendInput from DividendView', () => {
    const expectedTypeModules = [
      'types/trade.ts',
      'types/dividend.ts',
      'types/filing.ts',
      'types/taxJourney.ts',
      'types/index.ts',
    ];
    for (const rel of expectedTypeModules) {
      expect(fs.existsSync(path.join(DOMAIN_SRC, rel))).toBe(true);
    }

    const dividendTypes = fs.readFileSync(path.join(DOMAIN_SRC, 'types/dividend.ts'), 'utf8');
    expect(dividendTypes).toMatch(/export interface DividendInput\b/);
    expect(dividendTypes).toMatch(/export interface DividendView\b/);
  });

  it('does not export presentation, CSV, or UI dropdown helpers from @tax/domain', () => {
    const exportedKeys = Object.keys(domain);
    expect(exportedKeys).not.toContain('formatGainIndicator');
    expect(exportedKeys).not.toContain('buildFilingCsv');
    expect(exportedKeys).not.toContain('getAvailableSymbols');
    expect(exportedKeys).not.toContain('showMonthlyChart');
    expect(exportedKeys).toContain('computeAllRealizedGains');
    expect(exportedKeys).toContain('calculateDividendTHB');
    expect(exportedKeys).toContain('buildFilingFigures');
    expect(exportedKeys).toContain('computeTaxYearJourney');
  });

  it('returns structured error codes without hardcoded Thai or English prose in dividend validation', () => {
    const domainRecord = {
      id: 'd1',
      date: '2026-01-15',
      symbol: 'AAPL',
      country: 'US' as const,
      grossAmountUSD: 100,
      whtRate: 15,
      whtAmountUSD: 15,
      netAmountUSD: 85,
      dividendFxRate: 35,
      grossAmountTHB: 3500,
      whtAmountTHB: 525,
      netAmountTHB: 2975,
      totalRemittedUSD: 0,
      remainingToRemitUSD: 85,
      remittances: [],
    };
    const domainAny = domain as unknown as Record<
      string,
      (...args: unknown[]) => Record<string, unknown>
    >;
    const resNonPos = domainAny.validateDividendRemittance(domainRecord, 0);
    expect(resNonPos.valid).toBe(false);
    expect(resNonPos.code).toBe('nonPositive');
    expect(resNonPos.message).toBeUndefined();

    const resExceeds = domainAny.validateDividendRemittance(domainRecord, 200);
    expect(resExceeds.valid).toBe(false);
    expect(resExceeds.code).toBe('exceedsRemaining');
    expect(resExceeds.message).toBeUndefined();
  });
});
