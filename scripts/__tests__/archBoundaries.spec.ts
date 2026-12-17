import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../..');

function readJson(relPath: string): Record<string, unknown> {
  const fullPath = path.join(ROOT, relPath);
  return JSON.parse(fs.readFileSync(fullPath, 'utf8')) as Record<string, unknown>;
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
});
