import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../../../../..');
const STYLES_DIR = path.join(ROOT, 'apps/web/src/shared/styles');
const tokensCss = fs.readFileSync(path.join(STYLES_DIR, 'tokens.css'), 'utf8');
const baseCss = fs.readFileSync(path.join(STYLES_DIR, 'base.css'), 'utf8');
const densityCss = fs.readFileSync(path.join(STYLES_DIR, 'density.css'), 'utf8');
const componentsCss = [
  fs.readFileSync(path.join(ROOT, 'apps/web/src/app/AppShell.css'), 'utf8'),
  fs.readFileSync(path.join(ROOT, 'apps/web/src/shared/ui/SharedPrimitives.css'), 'utf8'),
  fs.readFileSync(path.join(ROOT, 'apps/web/src/features/trades/trades.css'), 'utf8'),
].join('\n');
const allCss = [tokensCss, baseCss, componentsCss, densityCss].join('\n');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

describe('Stylesheet tokens, responsive tiers, and HTML hygiene', () => {
  it('does not reference undefined var(--color-text)', () => {
    expect(allCss).not.toMatch(/var\(--color-text\)/);
  });

  it('disables Thai letter-spacing distortion and enables viewport-fit=cover', () => {
    expect(baseCss).toMatch(/:lang\(th\)[^}]*letter-spacing:\s*0/);
    expect(html).toMatch(/name="viewport"[^>]*viewport-fit=cover/);
  });

  it('preserves GAS HtmlService nested iframe scroll contract on html and body', () => {
    expect(baseCss).toContain('overflow: hidden');
    expect(baseCss).toContain('overflow-y: auto');
    expect(baseCss).toContain('overflow-x: hidden');
  });

  it('defines --chart-* tokens in :root and [data-theme="dark"]', () => {
    expect(tokensCss).toContain('--chart-principal');
    expect(tokensCss).toContain('--chart-line');
    expect(tokensCss).toContain("[data-theme='dark']");
  });

  it('extends [data-density="compact"] in density.css', () => {
    expect(densityCss).toContain("[data-density='compact'] .trade-card");
    expect(densityCss).toContain("[data-density='compact'] .trade-table-controls");
    expect(densityCss).toContain("[data-density='compact'] .provider-breakdown");
    expect(densityCss).toContain("[data-density='compact'] .dialog-body");
    expect(densityCss).toContain("[data-density='compact'] .form-group");
  });

  it('removes unused remittance progress bar selectors while preserving .col-tablet-hide', () => {
    expect(allCss).not.toMatch(/\.remit-progress-wrap\b/);
    expect(allCss).not.toMatch(/\.remit-progress\b/);
    expect(allCss).not.toMatch(/\.remit-bar\b/);
    expect(allCss).not.toMatch(/\.remit-text\b/);
    expect(allCss).not.toMatch(/\.col-optional\b/);
    expect(allCss).not.toMatch(/\.col-remitted\b/);
    expect(componentsCss).toMatch(/\.col-tablet-hide\b/);
  });
});
