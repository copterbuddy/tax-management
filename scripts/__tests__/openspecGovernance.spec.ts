import * as fs from 'node:fs';
import * as path from 'node:path';

const ROOT = path.resolve(__dirname, '..', '..');

describe('OpenSpec governance & documentation truth (Task 15.1)', () => {
  it('openspec/config.yaml documents the 4-package workspace + GAS architecture and verify gates without stale references', () => {
    const configPath = path.join(ROOT, 'openspec', 'config.yaml');
    const content = fs.readFileSync(configPath, 'utf8');

    // Must document the 4-package workspace
    expect(content).toContain('packages/domain');
    expect(content).toContain('packages/contracts');
    expect(content).toContain('apps/web');
    expect(content).toContain('apps/gas-backend');

    // Must document all verify gates
    expect(content).toContain('npm run format:check');
    expect(content).toContain('npm run lint');
    expect(content).toContain('npm run typecheck');
    expect(content).toContain('npm run check:arch');
    expect(content).toContain('npm run test:coverage');
    expect(content).toContain('npm run build');
    expect(content).toContain('npm run build:gas');
    expect(content).toContain('npm run test:e2e');

    // Must NOT contain stale references
    expect(content).not.toMatch(/graphify-out\//i);
    expect(content).not.toMatch(/CLAUDE\.md/i);
    expect(content).not.toMatch(/\bdocs\//i);
    expect(content).not.toMatch(/no backend/i);
    expect(content).not.toMatch(/npm run build is currently red/i);
  });

  it('openspec/README.md exists and indexes every capability in openspec/specs/ mapped to owning squads matching .github/CODEOWNERS', () => {
    const readmePath = path.join(ROOT, 'openspec', 'README.md');
    expect(fs.existsSync(readmePath)).toBe(true);
    const readme = fs.readFileSync(readmePath, 'utf8');

    const specsDir = path.join(ROOT, 'openspec', 'specs');
    const specDirs = fs
      .readdirSync(specsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();

    expect(specDirs.length).toBeGreaterThan(0);
    for (const cap of specDirs) {
      expect(readme).toContain(cap);
    }

    const codeowners = fs.readFileSync(path.join(ROOT, '.github', 'CODEOWNERS'), 'utf8');
    const owners = Array.from(new Set(codeowners.match(/@[A-Za-z0-9_/-]+/g) ?? []));
    expect(owners.length).toBeGreaterThan(0);
    for (const owner of owners) {
      expect(readme).toContain(owner);
    }
  });

  it('openspec/specs/sell-symbol-dropdown/spec.md and engineering-standards/spec.md contain zero broken docs/, README.md, or .specify/ references', () => {
    const filesToCheck = [
      path.join(ROOT, 'openspec', 'specs', 'sell-symbol-dropdown', 'spec.md'),
      path.join(ROOT, 'openspec', 'specs', 'engineering-standards', 'spec.md'),
    ];

    for (const filePath of filesToCheck) {
      const content = fs.readFileSync(filePath, 'utf8');
      expect(content).not.toMatch(/\bdocs\//i);
      expect(content).not.toMatch(/\.specify\//i);
      expect(content).not.toMatch(/`README\.md`/i);
    }
  });

  it('defines granular package and feature ownership in .github/CODEOWNERS without legacy root src/ in docs', () => {
    const codeowners = fs.readFileSync(path.join(ROOT, '.github', 'CODEOWNERS'), 'utf8');
    const requiredOwnerPaths = [
      '/packages/domain/',
      '/packages/contracts/',
      '/apps/gas-backend/',
      '/apps/web/src/app/',
      '/apps/web/src/shared/',
      '/apps/web/src/features/auth/',
      '/apps/web/src/features/trades/',
      '/apps/web/src/features/remittances/',
      '/apps/web/src/features/dividends/',
      '/apps/web/src/features/filing/',
      '/apps/web/src/features/sync/',
    ];
    for (const p of requiredOwnerPaths) {
      expect(codeowners).toContain(p);
    }
    expect(codeowners).not.toMatch(/^\/src\//m);

    for (const docRel of ['README.md', 'openspec/config.yaml']) {
      const doc = fs.readFileSync(path.join(ROOT, docRel), 'utf8');
      expect(doc).not.toMatch(/`src\/`/);
    }
  });
});
