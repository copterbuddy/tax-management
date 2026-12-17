import fs from 'node:fs';
import path from 'node:path';
import i18next from './index';

const SRC_ROOT = path.resolve(__dirname, '..');
const LOCALES_ROOT = path.resolve(__dirname, 'locales');
const LANGS = ['th', 'en'] as const;
const DECORATIVE_EMOJIS =
  /[\u{1F4CA}\u{2795}\u{270F}\u{1F4B0}\u{1F3E6}\u{1F4A1}\u{1F4BE}\u{1F9FE}\u{1F441}\u{26A0}\u{2705}\u{25B6}\u{25BC}\u{274C}]/u;

type LocaleMap = Record<string, Record<string, string>>;

function loadLocales(): Record<(typeof LANGS)[number], LocaleMap> {
  const result = { th: {}, en: {} } as Record<(typeof LANGS)[number], LocaleMap>;
  for (const lang of LANGS) {
    const dir = path.join(LOCALES_ROOT, lang);
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith('.json')) continue;
      const ns = file.replace(/\.json$/, '');
      result[lang][ns] = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    }
  }
  return result;
}

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkSourceFiles(fullPath, out);
    } else if (
      /\.(ts|tsx)$/.test(entry.name) &&
      !entry.name.endsWith('.spec.ts') &&
      !entry.name.endsWith('.spec.tsx')
    ) {
      out.push(fullPath);
    }
  }
  return out;
}

describe('i18n key integrity', () => {
  it('resolves every static t("<ns>:<key>") call in src/ to a non-empty string in both th and en locales', () => {
    const locales = loadLocales();
    const files = walkSourceFiles(SRC_ROOT);
    const missing: string[] = [];

    for (const file of files) {
      const rel = path.relative(SRC_ROOT, file);
      const lines = fs.readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, idx) => {
        const re = /\bt\(\s*['"]([a-zA-Z0-9_-]+):([a-zA-Z0-9_.-]+)['"]/g;
        let match: RegExpExecArray | null;
        while ((match = re.exec(line)) !== null) {
          const [, ns, key] = match;
          for (const lang of LANGS) {
            const value = locales[lang][ns]?.[key];
            if (typeof value !== 'string' || value.trim().length === 0) {
              missing.push(`src/${rel}:${idx + 1} [${lang}] ${ns}:${key}`);
            }
          }
        }
      });
    }

    expect(missing).toEqual([]);
  });

  it('contains no decorative UI emojis across th and en locale bundles', () => {
    const locales = loadLocales();
    const violations: string[] = [];

    for (const lang of LANGS) {
      for (const [ns, entries] of Object.entries(locales[lang])) {
        for (const [key, value] of Object.entries(entries)) {
          if (DECORATIVE_EMOJIS.test(value)) {
            violations.push(`${lang}/${ns}.json:${key}`);
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('keeps Thai dividend copy localized and prevents Thai text in en/remittance.json', () => {
    const locales = loadLocales();
    const thDiv = locales.th.dividend;
    expect(thDiv.colSymbol).not.toBe('Symbol');
    expect(thDiv.colGrossUSD).not.toBe('Gross (USD)');
    expect(thDiv.colNetUSD).not.toBe('Net (USD)');
    expect(thDiv.formPreviewGross).not.toBe('Gross Dividend');
    expect(thDiv.formPreviewNet).not.toBe('Net Received');
    expect(thDiv.remitPreviewReceived).not.toBe('Actual THB Received');

    const enRemitThaiLeaks = Object.entries(locales.en.remittance)
      .filter(([, value]) => /[\u0E01-\u0E3A\u0E40-\u0E5B]/.test(value))
      .map(([key]) => key);
    expect(enRemitThaiLeaks).toEqual([]);
  });

  it('synchronizes document.documentElement.lang on init and language switches', async () => {
    expect(document.documentElement.lang).toBe(i18next.language);
    await i18next.changeLanguage('en');
    expect(document.documentElement.lang).toBe('en');
    await i18next.changeLanguage('th');
    expect(document.documentElement.lang).toBe('th');
  });
});
