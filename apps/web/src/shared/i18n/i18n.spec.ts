import fs from 'node:fs';
import path from 'node:path';

const LOCALES_ROOT = path.resolve(__dirname, 'locales');
const THAI_CHAR_REGEX = /[\u0E01-\u0E3A\u0E40-\u0E7F]/;

describe('shared/i18n namespaces & locale parity (Task 10.1)', () => {
  it('includes filing and sync namespaces and 100% key-set equality between en and th', () => {
    const thFiles = fs.readdirSync(path.join(LOCALES_ROOT, 'th')).sort();
    const enFiles = fs.readdirSync(path.join(LOCALES_ROOT, 'en')).sort();
    expect(thFiles).toEqual(enFiles);
    expect(enFiles).toEqual(
      expect.arrayContaining([
        'auth.json',
        'common.json',
        'dividend.json',
        'filing.json',
        'remittance.json',
        'sync.json',
        'trade.json',
      ]),
    );

    for (const file of enFiles) {
      const enJson = JSON.parse(
        fs.readFileSync(path.join(LOCALES_ROOT, 'en', file), 'utf8'),
      ) as Record<string, string>;
      const thJson = JSON.parse(
        fs.readFileSync(path.join(LOCALES_ROOT, 'th', file), 'utf8'),
      ) as Record<string, string>;
      expect(Object.keys(enJson).sort()).toEqual(Object.keys(thJson).sort());
      for (const [k, v] of Object.entries(enJson)) {
        if (k !== 'thaiLabel') {
          expect(v).not.toMatch(THAI_CHAR_REGEX);
        }
        expect(typeof v).toBe('string');
        expect(v.trim().length).toBeGreaterThan(0);
        expect(thJson[k].trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('declares strict CustomTypeOptions in shared/i18n/i18next.d.ts', () => {
    const dts = fs.readFileSync(path.resolve(__dirname, 'i18next.d.ts'), 'utf8');
    expect(dts).toContain('CustomTypeOptions');
  });
});
