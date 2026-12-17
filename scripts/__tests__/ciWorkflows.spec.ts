import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../..');

describe('CI/CD workflows and PRD security preflight', () => {
  it('provides pr-verify.yml triggered on pull_request and push to dev/main with full quality gates', () => {
    const prPath = path.join(ROOT, '.github/workflows/pr-verify.yml');
    expect(fs.existsSync(prPath)).toBe(true);
    const prYml = fs.readFileSync(prPath, 'utf8');

    expect(prYml).toMatch(/pull_request:/);
    expect(prYml).toMatch(/push:/);
    expect(prYml).toMatch(/permissions:\s*\n\s*contents:\s*read/);
    expect(prYml).toContain('npm ci');
    expect(prYml).toContain('npm run format:check');
    expect(prYml).toContain('npm run lint');
    expect(prYml).toContain('npm run typecheck');
    expect(prYml).toContain('npm run check:arch');
    expect(prYml).toContain('npm run test:coverage');
    expect(prYml).toContain('npm run build');
    expect(prYml).toContain('npm run test:e2e');
    expect(prYml).toContain('actions/upload-artifact');
    expect(prYml).toContain('playwright-report');
  });

  it('hardens deploy-gas.yml with permissions, environments, pinned clasp, dist/gas output, and wired PASSWORD_RESET_MODE check', () => {
    const deployPath = path.join(ROOT, '.github/workflows/deploy-gas.yml');
    const deployYml = fs.readFileSync(deployPath, 'utf8');

    expect(deployYml).toMatch(/workflow_dispatch:/);
    expect(deployYml).toMatch(/permissions:/);
    expect(deployYml).toMatch(/environment:\s*dev/);
    expect(deployYml).toMatch(/environment:\s*production/);
    expect(deployYml).not.toContain('npx @google/clasp');
    expect(deployYml).toContain('npx clasp');
    expect(deployYml).toMatch(/PASSWORD_RESET_MODE:\s*\$\{\{\s*vars\.PRD_PASSWORD_RESET_MODE/);
    expect(deployYml).toContain('dist/gas');
  });
});
