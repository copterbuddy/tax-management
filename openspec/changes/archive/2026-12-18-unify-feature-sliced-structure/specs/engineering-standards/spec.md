# engineering-standards Delta

## MODIFIED Requirements

### Requirement: Redux state and localStorage I/O stay separated from presentational components

`apps/web/src/` SHALL organize all web code into `app/`, `shared/`, and self-contained vertical feature slices `features/{auth,sync,trades,dividends,remittances,filing}/`. Each feature slice SHALL co-locate its own UI components, Redux slice, Zod schemas, hooks, CSS Modules, and unit/integration specs, exposing only a public `index.ts` barrel. Cross-cutting UI primitives (`BaseDialog`, `ConfirmDialog`, `DataTable`, `KpiCard`, `Toast`, `Tooltip`, `ErrorBoundary`, `TabNav`, `DeployBadge`, `Icons`) and infrastructure (`apiClient`, `tokenStorage`, `persistenceMiddleware`, `events`) SHALL live in `apps/web/src/shared/`.

#### Scenario: Squad modifies a vertical feature without touching shared or sibling feature files

- **WHEN** an engineer updates a form, table, Zod schema, Redux reducer, or test in `apps/web/src/features/dividends/`
- **THEN** all owning components, slice logic, validation schemas, styles, and specs reside inside `apps/web/src/features/dividends/` without editing root `src/` or sibling feature internals

### Requirement: Responsive tables pair desktop and mobile layouts cleanly

`apps/web/src/shared/styles/` SHALL contain only `@layer` order, design tokens (`tokens.css`), base reset (`base.css`), and density rules (`density.css`), while component and feature styles live in co-located `*.module.css` files without a global `components.css` monolith.

#### Scenario: Feature and UI primitive styles are scoped via co-located CSS Modules

- **WHEN** `apps/web/src/shared/styles/` is inspected
- **THEN** no monolithic `components.css` file exists, and feature/component styles are scoped in co-located `*.module.css` files preserving desktop table and mobile card responsive parity
