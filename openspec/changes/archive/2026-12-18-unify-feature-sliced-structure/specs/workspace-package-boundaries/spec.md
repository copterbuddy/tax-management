# workspace-package-boundaries Delta

## MODIFIED Requirements

### Requirement: Repository is organized as a lean 4-package npm workspace with strict TypeScript references

The repository SHALL use npm workspaces (`packages/domain`, `packages/contracts`, `apps/gas-backend`, `apps/web`) with `apps/web/src/` as the sole web application source root (zero legacy root `src/` directory). `apps/web/tsconfig.json` SHALL typecheck `app/`, `features/`, and `shared/` directly without `exclude` workarounds, and `index.html` SHALL boot from `/apps/web/src/main.tsx`.

#### Scenario: Root TypeScript check validates all workspaces, tests, and config files without dual-root exclusions

- **WHEN** an engineer or CI runs `npm run typecheck`
- **THEN** `apps/web/tsconfig.json` compiles `apps/web/src/{app,features,shared}` directly without excluding `src/app` or `src/features`, and root `src/` does not exist

#### Scenario: GAS bundle builds from workspace packages without cross-root relative imports

- **WHEN** `GAS_SHEET_ID=test-sheet npm run build:gas` executes
- **THEN** Vite bundles `apps/web` from `/apps/web/src/main.tsx` via `vite-plugin-singlefile` and `apps/gas-backend` via IIFE into gitignored `dist/gas/`

### Requirement: Automated dependency boundary rules enforce unidirectional architecture

`dependency-cruiser` (`npm run check:arch`) SHALL enforce unidirectional package and Feature-Sliced Web boundaries (`app -> features/*, shared/*`; `features/<A> -> shared/*` and `features/<B>/index.ts` barrel only; `shared -> @tax/*` only) across 100% of web files with zero legacy `src/` exemptions.

#### Scenario: Forbidden cross-layer or cross-feature import fails architecture check

- **WHEN** any component, slice, or schema inside `apps/web/src/features/<A>` deep-imports internal modules of `features/<B>`, or `shared/` imports from `features/` or `app/`, or any module references deleted root `src/`
- **THEN** `npm run check:arch` exits non-zero identifying the violating dependency edge
