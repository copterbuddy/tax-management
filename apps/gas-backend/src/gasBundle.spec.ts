import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../../..');
const BACKEND_SRC = path.resolve(__dirname);

describe('apps/gas-backend bounded-context layout & dist/gas bundle (Task 8.1)', () => {
  it('organizes domain-scoped services under services/', () => {
    const services = [
      'services/tradesService.ts',
      'services/remittanceService.ts',
      'services/dividendService.ts',
      'services/filingLockService.ts',
      'services/bootstrapService.ts',
      'services/authService.ts',
    ];
    for (const rel of services) {
      expect(fs.existsSync(path.join(BACKEND_SRC, rel))).toBe(true);
    }
  });

  it('organizes per-entity sheet mappers under sheets/', () => {
    const mappers = [
      'sheets/usersMapper.ts',
      'sheets/sessionsMapper.ts',
      'sheets/tradesMapper.ts',
      'sheets/remittancesMapper.ts',
      'sheets/saleMetaMapper.ts',
      'sheets/dividendsMapper.ts',
      'sheets/dividendRemitsMapper.ts',
      'sheets/yearLocksMapper.ts',
    ];
    for (const rel of mappers) {
      expect(fs.existsSync(path.join(BACKEND_SRC, rel))).toBe(true);
    }
  });

  it('isolates test-helpers/ from production runtime and removes obsolete root gas-deploy/', () => {
    expect(fs.existsSync(path.join(BACKEND_SRC, 'test-helpers/inMemorySheetStore.ts'))).toBe(true);
    expect(fs.existsSync(path.join(BACKEND_SRC, 'test-helpers/nodeCryptoProvider.ts'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'apps/gas-backend/gas/appsscript.json'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'scripts/init-clasp.mjs'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'gas-deploy'))).toBe(false);
  });

  it('emits dist/gas/{server.js,index.html,appsscript.json} with top-level GAS entrypoints and zero InMemorySheetStore', () => {
    const distGas = path.join(ROOT, 'dist/gas');
    expect(fs.existsSync(path.join(distGas, 'server.js'))).toBe(true);
    expect(fs.existsSync(path.join(distGas, 'index.html'))).toBe(true);
    expect(fs.existsSync(path.join(distGas, 'appsscript.json'))).toBe(true);

    const serverJs = fs.readFileSync(path.join(distGas, 'server.js'), 'utf8');
    expect(serverJs).toContain('function doGet()');
    expect(serverJs).toContain('function api(req)');
    expect(serverJs).toContain('function setupSheets()');
    expect(serverJs).not.toContain('InMemorySheetStore');
    expect(serverJs).not.toContain('NodeCryptoProvider');
  });
});
