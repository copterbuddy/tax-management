/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Circular dependencies are forbidden across all workspace packages and apps.',
      from: {
        pathNot: ['node_modules'],
      },
      to: {
        circular: true,
      },
    },
    {
      name: 'domain-zero-external-deps',
      severity: 'error',
      comment:
        '@tax/domain must have zero external runtime dependencies and zero React/Redux/DOM/i18next/Zod imports.',
      from: {
        path: '^packages/domain/src',
        pathNot: '\\.spec\\.ts$',
      },
      to: {
        pathNot: ['^packages/domain/src'],
      },
    },
    {
      name: 'contracts-only-domain',
      severity: 'error',
      comment:
        '@tax/contracts may only depend on itself and @tax/domain (zero runtime npm dependencies).',
      from: {
        path: '^packages/contracts/src',
        pathNot: '\\.spec\\.ts$',
      },
      to: {
        pathNot: ['^packages/contracts/src', '^packages/domain'],
      },
    },
    {
      name: 'no-legacy-root-src-from-backend',
      severity: 'error',
      comment:
        'GAS backend must not import from legacy root src/ directly; use @tax/domain and @tax/contracts.',
      from: {
        path: '^(apps/)?gas-backend/src',
      },
      to: {
        path: '^src/',
      },
    },
    {
      name: 'no-web-importing-backend',
      severity: 'error',
      comment: 'apps/web/src must not import from apps/gas-backend.',
      from: {
        path: '^apps/web/src',
        pathNot: 'gasContract\\.spec\\.ts$',
      },
      to: {
        path: '^apps/gas-backend',
      },
    },
    {
      name: 'no-backend-importing-web',
      severity: 'error',
      comment: 'apps/gas-backend must not import from apps/web.',
      from: {
        path: '^apps/gas-backend',
      },
      to: {
        path: '^apps/web',
      },
    },
    {
      name: 'shared-cannot-import-features-or-app',
      severity: 'error',
      comment: 'apps/web/src/shared must remain independent of features/ and app/.',
      from: {
        path: '^apps/web/src/shared',
      },
      to: {
        path: '^apps/web/src/(features|app)/',
      },
    },
    {
      name: 'feature-cross-import-via-barrel-only',
      severity: 'error',
      comment: 'Features may only import other features via their public index.ts barrel.',
      from: {
        path: '^apps/web/src/features/([^/]+)/',
      },
      to: {
        path: '^apps/web/src/features/(?!$1/)[^/]+/(?!index\\.ts$)',
      },
    },
  ],
  options: {
    doNotFollow: {
      path: ['node_modules', 'dist', 'coverage'],
    },
    tsPreCompilationDeps: true,
    tsConfig: {
      fileName: 'tsconfig.json',
    },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default'],
    },
  },
};
