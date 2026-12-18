import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../../../../..');
const STYLES_DIR = path.join(ROOT, 'apps/web/src/shared/styles');

describe('shared/styles @layer architecture & CSS Module extraction (Task 4.1)', () => {
  it('organizes global styles into tokens.css, base.css, and density.css without components.css monolith', () => {
    const indexCss = fs.readFileSync(path.join(STYLES_DIR, 'index.css'), 'utf8');
    expect(indexCss).toMatch(/@layer\s+tokens\s*,\s*base\s*,\s*components\s*,\s*utilities\s*;/);
    expect(indexCss).not.toContain('components.css');

    for (const file of ['tokens.css', 'base.css', 'density.css']) {
      expect(fs.existsSync(path.join(STYLES_DIR, file))).toBe(true);
    }
    expect(fs.existsSync(path.join(STYLES_DIR, 'components.css'))).toBe(false);

    const tokensCss = fs.readFileSync(path.join(STYLES_DIR, 'tokens.css'), 'utf8');
    expect(tokensCss).toContain('--chart-principal');
    expect(tokensCss).toContain("[data-theme='dark']");

    const baseCss = fs.readFileSync(path.join(STYLES_DIR, 'base.css'), 'utf8');
    expect(baseCss).toContain('prefers-reduced-motion');
    expect(baseCss).toMatch(/:lang\(th\)/);
  });

  it('removes App.css and dead selectors (.year-filter, .density-toggle, .header-account)', () => {
    expect(fs.existsSync(path.join(ROOT, 'src/App.css'))).toBe(false);

    const allCssFiles = [
      path.join(STYLES_DIR, 'tokens.css'),
      path.join(STYLES_DIR, 'base.css'),
      path.join(STYLES_DIR, 'density.css'),
    ];
    for (const file of allCssFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toMatch(/\.year-filter\b/);
      expect(content).not.toMatch(/\.density-toggle\b/);
      expect(content).not.toMatch(/\.header-account\b/);
    }
  });
});
