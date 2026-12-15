## ADDED Requirements

### Requirement: Tax visualization components use zero-dependency semantic tokens, accessible patterns, compact density, and zero mobile overflow

`TaxSplitBar`, `ProceedsJourneyCard`, and `MonthlyRemittanceChart` SHALL render with pure HTML/CSS and fixed-`viewBox` inline SVG geometry (without external charting libraries or `ResizeObserver`), define `--chart-*` CSS custom properties in both `:root` (light) and `[data-theme="dark"]` (dark) with AA contrast, pair color with fill patterns (`min-width: 4px` sliver for small positive gains, diagonal stripes for losses, dashed hollow track for `unapplied`) and external HTML labels (never clipping Thai diacritics inside SVG `<text>`), scale spacing cleanly under `[data-density="compact"]`, honor `@media (prefers-reduced-motion: reduce)`, enforce `>= 44px` touch hit targets for interactive chart month buttons and trace expand toggles on touch viewports, avoid hover-only tooltips, and maintain zero horizontal overflow (`scrollWidth <= innerWidth`) across `1280x800`, `768x1024`, and `390x844` viewports.

#### Scenario: Stylesheet defines light/dark chart tokens, compact density rules, and pattern treatments

- **WHEN** `src/index.css` is inspected
- **THEN** `:root` and `[data-theme="dark"]` define `--chart-*` semantic tokens
- **AND** `[data-density="compact"]` covers `.proceeds-journey`, `.monthly-remit-chart`, and `.remit-trace-pane`
- **AND** `.tax-split-track--loss` and `.tax-split-track--unapplied` apply non-color pattern styling while `.tax-split-gain` enforces `min-width: 4px`
