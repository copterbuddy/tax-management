import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const css = fs.readFileSync(path.join(ROOT, 'src', 'index.css'), 'utf8');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

describe('Phase 1 stylesheet and HTML hygiene', () => {
  it('defines top-level .mono with JetBrains Mono and tabular-nums', () => {
    expect(css).toMatch(/^\.mono\s*\{[^}]*--font-mono[^}]*tabular-nums/m);
  });

  it('uses overflow: clip on .trade-table-section so sticky thead th works', () => {
    const match = css.match(/\.trade-table-section\s*\{([^}]*)\}/);
    expect(match).not.toBeNull();
    expect(match![1]).toContain('overflow: clip');
    expect(match![1]).not.toContain('overflow: hidden');
  });

  it('does not reference undefined var(--color-text)', () => {
    expect(css).not.toMatch(/var\(--color-text\)/);
  });

  it('defines styles for .form-error-banner, .btn-sm, .btn-link, .empty-state-title, .empty-state-desc, and .remit-breakdown', () => {
    expect(css).toMatch(/\.form-error-banner\b/);
    expect(css).toMatch(/\.btn-sm\b/);
    expect(css).toMatch(/\.btn-link\b/);
    expect(css).toMatch(/\.empty-state-title\b/);
    expect(css).toMatch(/\.empty-state-desc\b/);
    expect(css).toMatch(/\.remit-breakdown\b/);
  });

  it('prevents .kpi-card hover elevation and .kpi-value word-break mid-number splits', () => {
    const hoverRule = css.match(/\.kpi-card:hover\s*\{([^}]*)\}/);
    if (hoverRule) {
      expect(hoverRule[1]).not.toContain('translateY');
    }
    const valueRule = css.match(/\.kpi-value\s*\{([^}]*)\}/);
    expect(valueRule).not.toBeNull();
    expect(valueRule![1]).toContain('clamp(');
    expect(valueRule![1]).toContain('white-space: nowrap');
    expect(valueRule![1]).not.toContain('word-break: break-all');
  });

  it('disables Thai letter-spacing distortion and enables viewport-fit=cover', () => {
    expect(css).toMatch(/:lang\(th\)[^}]*letter-spacing:\s*0/);
    expect(html).toMatch(/name="viewport"[^>]*viewport-fit=cover/);
  });
});

describe('Phase 6 responsive tiers, touch ergonomics & GAS iframe contract', () => {
  it('preserves GAS HtmlService nested iframe scroll contract on html and body', () => {
    expect(css).toMatch(/html\s*\{[^}]*height:\s*100%[^}]*overflow:\s*hidden/);
    expect(css).toMatch(/body\s*\{[^}]*height:\s*100%[^}]*overflow-y:\s*auto[^}]*overflow-x:\s*hidden/);
  });

  it('flattens .trade-table-section on <= 639px mobile screens', () => {
    expect(css).toMatch(/@media\s*\(max-width:\s*639px\)[\s\S]*\.trade-table-section\s*\{[^}]*border:\s*none[^}]*box-shadow:\s*none/);
  });

  it('enforces >= 44px touch targets for compact interactive controls under @media (max-width: 767px), (pointer: coarse)', () => {
    expect(css).toMatch(
      /@media\s*\(max-width:\s*767px\),\s*\(pointer:\s*coarse\)[\s\S]*\.btn-icon[\s\S]*\.btn-close[\s\S]*\.toast-close[\s\S]*\.tab-btn[\s\S]*\.header-menu-btn[\s\S]*min-height:\s*44px/,
    );
  });

  it('extends [data-density="compact"] across cards, toolbars, provider breakdown, dialogs, and form groups', () => {
    expect(css).toMatch(/\[data-density="compact"\]\s+\.trade-card\b/);
    expect(css).toMatch(/\[data-density="compact"\]\s+\.trade-table-controls\b/);
    expect(css).toMatch(/\[data-density="compact"\]\s+\.provider-breakdown\b/);
    expect(css).toMatch(/\[data-density="compact"\]\s+\.dialog-body\b/);
    expect(css).toMatch(/\[data-density="compact"\]\s+\.form-group\b/);
  });

  it('defines viewport-clamped tooltip alignment classes', () => {
    expect(css).toMatch(/\.tooltip-align-start\b/);
    expect(css).toMatch(/\.tooltip-align-end\b/);
    expect(css).toMatch(/\.tooltip-align-center\b/);
  });
});

describe('TradeTable remittance progress removal', () => {
  it('removes unused remittance progress bar and optional-remitted CSS selectors while preserving .col-tablet-hide', () => {
    expect(css).not.toMatch(/\.remit-progress-wrap\b/);
    expect(css).not.toMatch(/\.remit-progress\b/);
    expect(css).not.toMatch(/\.remit-bar\b/);
    expect(css).not.toMatch(/\.remit-text\b/);
    expect(css).not.toMatch(/\.col-optional\b/);
    expect(css).not.toMatch(/\.col-remitted\b/);
    expect(css).toMatch(/\.col-tablet-hide\b/);
  });
});
