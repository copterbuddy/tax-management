import fs from 'node:fs';
import path from 'node:path';

const SRC_ROOT = path.resolve(__dirname, '..');
const LOCALES_ROOT = path.resolve(__dirname, 'locales');
const LANGS = ['th', 'en'] as const;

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
});
