import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const ROOT = path.resolve(__dirname, '../..');

function readJson(relPath: string): Record<string, unknown> {
  const fullPath = path.join(ROOT, relPath);
  const raw = fs.readFileSync(fullPath, 'utf8');
  return ts.parseConfigFileTextToJson(fullPath, raw).config as Record<string, unknown>;
}

describe('Enterprise workspace & TypeScript 6.0 strict architecture (Task 5.1)', () => {
  it('configures npm workspaces for packages/* and apps/* in root package.json', () => {
    const pkg = readJson('package.json');
    expect(pkg.workspaces).toEqual(['packages/*', 'apps/*']);
    const scripts = pkg.scripts as Record<string, string>;
    expect(scripts['check:arch']).toContain('depcruise');
    expect(scripts['typecheck']).toContain('tsconfig.test.json');
  });

  it('scaffolds all 4 workspace packages with unidirectional dependencies', () => {
    const domainPkg = readJson('packages/domain/package.json');
    const contractsPkg = readJson('packages/contracts/package.json');
    const backendPkg = readJson('apps/gas-backend/package.json');
    const webPkg = readJson('apps/web/package.json');

    expect(domainPkg.name).toBe('@tax/domain');
    expect(domainPkg.dependencies ?? {}).toEqual({});

    expect(contractsPkg.name).toBe('@tax/contracts');
    expect(Object.keys((contractsPkg.dependencies as Record<string, string>) ?? {})).toEqual([
      '@tax/domain',
    ]);

    expect(backendPkg.name).toBe('@tax/gas-backend');
    expect(Object.keys((backendPkg.dependencies as Record<string, string>) ?? {}).sort()).toEqual([
      '@tax/contracts',
      '@tax/domain',
    ]);

    expect(webPkg.name).toBe('@tax/web');
    const webDeps = (webPkg.dependencies as Record<string, string>) ?? {};
    expect(webDeps['@tax/domain']).toBeDefined();
    expect(webDeps['@tax/contracts']).toBeDefined();
  });

  it('enforces explicit "strict": true and composite project references across every tsconfig', () => {
    const rootTsconfig = readJson('tsconfig.json');
    const refs = (rootTsconfig.references as Array<{ path: string }>) ?? [];
    const refPaths = refs.map((r) => r.path);

    expect(refPaths).toEqual(
      expect.arrayContaining([
        './packages/domain',
        './packages/contracts',
        './apps/gas-backend',
        './apps/web',
        './tsconfig.test.json',
      ]),
    );

    const tsconfigs = [
      'packages/domain/tsconfig.json',
      'packages/contracts/tsconfig.json',
      'apps/gas-backend/tsconfig.json',
      'apps/web/tsconfig.json',
      'tsconfig.test.json',
    ];

    for (const rel of tsconfigs) {
      const cfg = readJson(rel);
      const compilerOptions = (cfg.compilerOptions as Record<string, unknown>) ?? {};
      expect(compilerOptions.strict).toBe(true);
    }
  });

  it('composes apps/gas-backend/src/router.ts from domain route modules under routes/', () => {
    const routeFiles = [
      'authRoutes.ts',
      'tradesRoutes.ts',
      'remittanceRoutes.ts',
      'dividendRoutes.ts',
      'filingRoutes.ts',
    ];
    for (const file of routeFiles) {
      expect(fs.existsSync(path.join(ROOT, 'apps/gas-backend/src/routes', file))).toBe(true);
    }
    const routerSrc = fs.readFileSync(path.join(ROOT, 'apps/gas-backend/src/router.ts'), 'utf8');
    expect(routerSrc).toContain('./routes/');
  });

  it('hosts cross-cutting shared infrastructure and UI primitives under apps/web/src/shared/', () => {
    const sharedFiles = [
      'apps/web/src/shared/api/apiClient.ts',
      'apps/web/src/shared/api/apiTypes.ts',
      'apps/web/src/shared/api/tokenStorage.ts',
      'apps/web/src/shared/config/constants.ts',
      'apps/web/src/shared/context/ThemeContext.tsx',
      'apps/web/src/shared/context/themeContextObject.ts',
      'apps/web/src/shared/hooks/useActiveTab.ts',
      'apps/web/src/shared/hooks/useDensity.ts',
      'apps/web/src/shared/hooks/useTheme.ts',
      'apps/web/src/shared/lib/filingCsv.ts',
      'apps/web/src/shared/lib/symbols.ts',
      'apps/web/src/shared/ui/BaseDialog.tsx',
      'apps/web/src/shared/ui/ConfirmDialog.tsx',
      'apps/web/src/shared/ui/KpiCard.tsx',
      'apps/web/src/shared/ui/Toast.tsx',
      'apps/web/src/shared/ui/Tooltip.tsx',
      'apps/web/src/shared/ui/ErrorBoundary.tsx',
      'apps/web/src/shared/ui/TabNav.tsx',
      'apps/web/src/shared/ui/DeployBadge.tsx',
      'apps/web/src/shared/ui/Icons.tsx',
    ];
    for (const rel of sharedFiles) {
      expect(fs.existsSync(path.join(ROOT, rel))).toBe(true);
    }
  });

  it('co-locates vertical feature components, Redux slices, and schemas under apps/web/src/features/*', () => {
    const featureFiles = [
      'apps/web/src/features/auth/authSlice.ts',
      'apps/web/src/features/auth/AuthGate.tsx',
      'apps/web/src/features/auth/AuthScreen.tsx',
      'apps/web/src/features/auth/ChangePasswordDialog.tsx',
      'apps/web/src/features/auth/index.ts',
      'apps/web/src/features/filing/filingSlice.ts',
      'apps/web/src/features/filing/FilingSummarySheet.tsx',
      'apps/web/src/features/filing/index.ts',
      'apps/web/src/features/dividends/dividendSlice.ts',
      'apps/web/src/features/dividends/DividendTab.tsx',
      'apps/web/src/features/dividends/DividendForm.tsx',
      'apps/web/src/features/dividends/DividendRemitForm.tsx',
      'apps/web/src/features/dividends/index.ts',
      'apps/web/src/features/remittances/RemittanceLog.tsx',
      'apps/web/src/features/remittances/RemitForm.tsx',
      'apps/web/src/features/remittances/ProceedsJourneyCard.tsx',
      'apps/web/src/features/remittances/MonthlyRemittanceChart.tsx',
      'apps/web/src/features/remittances/TaxSplitBar.tsx',
      'apps/web/src/features/remittances/RemitTracePane.tsx',
      'apps/web/src/features/remittances/MarkReinvestedDialog.tsx',
      'apps/web/src/features/remittances/DocRefDialog.tsx',
      'apps/web/src/features/remittances/index.ts',
      'apps/web/src/features/trades/tradeSlice.ts',
      'apps/web/src/features/trades/TradesTab.tsx',
      'apps/web/src/features/trades/TradeForm.tsx',
      'apps/web/src/features/trades/TradeTable.tsx',
      'apps/web/src/features/trades/TradeTypeToggle.tsx',
      'apps/web/src/features/trades/index.ts',
      'apps/web/src/features/sync/syncSlice.ts',
      'apps/web/src/features/sync/SyncErrorDialog.tsx',
      'apps/web/src/features/sync/SyncStatusBadge.tsx',
      'apps/web/src/features/sync/index.ts',
    ];
    for (const rel of featureFiles) {
      expect(fs.existsSync(path.join(ROOT, rel))).toBe(true);
    }
  });

  it('resolves @/* solely to apps/web/src/* without legacy src/ exclusions', () => {
    const webTs = readJson('apps/web/tsconfig.json');
    const webExclude = (webTs.exclude as string[]) ?? [];
    expect(webExclude).not.toContain('src/app');
    expect(webExclude).not.toContain('src/features');

    const appTs = readJson('tsconfig.app.json');
    const appPaths = (appTs.compilerOptions as { paths?: Record<string, string[]> }).paths ?? {};
    expect(appPaths['@/*']).toEqual(['./apps/web/src/*']);

    const testTs = readJson('tsconfig.test.json');
    const testPaths = (testTs.compilerOptions as { paths?: Record<string, string[]> }).paths ?? {};
    expect(testPaths['@/*']).toEqual(['./apps/web/src/*']);
  });
});
