import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../..');

describe('Repository hygiene and Day-1 governance', () => {
  it('declares clean package.json metadata, engines, and standardized scripts', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
      name: string;
      packageManager?: string;
      engines?: Record<string, string>;
      scripts: Record<string, string>;
      devDependencies?: Record<string, string>;
    };

    expect(pkg.name).toBe('tax-management');
    expect(pkg.engines?.node).toBe('>=22 <23');
    expect(pkg.packageManager).toMatch(/^npm@/);
    expect(pkg.devDependencies?.['jest-fetch-mock']).toBeUndefined();

    for (const scriptName of [
      'verify',
      'typecheck',
      'format',
      'format:check',
      'lint',
      'lint:fix',
      'check:arch',
      'pretest:e2e',
      'dev:gas-local',
    ]) {
      expect(pkg.scripts[scriptName]).toBeTruthy();
    }

    expect(pkg.scripts.lint).toContain('--deny-warnings');
    expect(pkg.scripts.test).not.toContain('--experimental-vm-modules');
    expect(pkg.scripts.test).not.toContain('node_modules/jest/bin/jest.js');
    expect(pkg.scripts['test:coverage']).not.toContain('--experimental-vm-modules');
  });

  it('tracks package-lock.json and ignores dist/gas and gas-deploy/server.js', () => {
    const gitignoreLines = fs
      .readFileSync(path.join(ROOT, '.gitignore'), 'utf8')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'));

    expect(gitignoreLines).not.toContain('package-lock.json');
    expect(gitignoreLines).toContain('dist/gas/');
    expect(gitignoreLines).toContain('gas-deploy/server.js');

    const trackedServerJs = execFileSync('git', ['ls-files', 'gas-deploy/server.js'], {
      cwd: ROOT,
      encoding: 'utf8',
    }).trim();
    expect(trackedServerJs).toBe('');
  });

  it('provides required Day-1 onboarding docs and GitHub governance files', () => {
    const requiredPaths = [
      'README.md',
      'CONTRIBUTING.md',
      'SECURITY.md',
      '.env.example',
      '.editorconfig',
      '.nvmrc',
      '.vscode/extensions.json',
      '.github/CODEOWNERS',
      '.github/PULL_REQUEST_TEMPLATE.md',
      '.github/ISSUE_TEMPLATE/bug_report.yml',
      '.github/ISSUE_TEMPLATE/feature_request.yml',
      '.github/dependabot.yml',
      'lefthook.yml',
    ];

    for (const relPath of requiredPaths) {
      expect(fs.existsSync(path.join(ROOT, relPath))).toBe(true);
    }

    expect(fs.readFileSync(path.join(ROOT, '.nvmrc'), 'utf8').trim()).toBe('22');
  });

  it('removes stale root clutter and unused starter assets', () => {
    expect(fs.existsSync(path.join(ROOT, 'data_test'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, '.hermes/skills'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, 'src/assets/hero.png'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, 'src/assets/vite.svg'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, 'src/assets/react.svg'))).toBe(false);
  });

  it('does not hardcode live DEV/PRD Script or Spreadsheet IDs in deployment docs', () => {
    const gasReadmePath = path.join(ROOT, 'apps/gas-backend/gas/README.md');
    if (!fs.existsSync(gasReadmePath)) {
      return;
    }
    const content = fs.readFileSync(gasReadmePath, 'utf8');
    expect(content).not.toContain('1_rJ8NQFrGDWuqGfWYegD1rzZlod0J-HwRUgKfsAuT0gcw8FxEpg8bVNu');
    expect(content).not.toContain('1jMMOBgnoPOLXYKTAay-Phnshp7l-y1u-SL1L3ig4RUw');
    expect(content).not.toContain('1EWggjN1WGr6s0JEeelG8HDNFnFub62HM4lbOsMa9oY2qxGyx_Uq8JE4N');
    expect(content).not.toContain('12C3xA897SyapFoMVfnqT4nQi90WYBdz0Q9c7PUvtTgQ');
    expect(content).not.toMatch(/Switch to `EMAIL_OTP`/);
  });

  it('uses apps/web/src/ as the sole web source root with root src/ removed', () => {
    expect(fs.existsSync(path.join(ROOT, 'src'))).toBe(false);
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    expect(html).toContain('/apps/web/src/app/main.tsx');
  });
});
