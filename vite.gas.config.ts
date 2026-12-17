import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const GAS_GLOBAL_FOOTER = [
  '',
  '// ─── Top-level Google Apps Script Entry Functions ───────────────────────────',
  'function doGet() {',
  '  return __GasBackend.doGet();',
  '}',
  '',
  'function api(req) {',
  '  return __GasBackend.api(req);',
  '}',
  '',
  'function setupSheets() {',
  '  return __GasBackend.setupSheets();',
  '}',
  '',
].join('\n');

function gasDeploySyncPlugin(): Plugin {
  return {
    name: 'gas-deploy-sync-and-verify',
    closeBundle() {
      const rootDir = process.cwd();
      const distHtml = path.resolve(rootDir, 'dist/index.html');
      const appsscriptSrc = path.resolve(rootDir, 'apps/gas-backend/gas/appsscript.json');
      const deployDir = path.resolve(rootDir, 'dist/gas');
      const deployHtml = path.resolve(deployDir, 'index.html');
      const deployAppsscript = path.resolve(deployDir, 'appsscript.json');
      const serverJs = path.resolve(deployDir, 'server.js');

      if (fs.existsSync(distHtml)) {
        fs.copyFileSync(distHtml, deployHtml);
      }
      if (fs.existsSync(appsscriptSrc)) {
        fs.copyFileSync(appsscriptSrc, deployAppsscript);
      }

      if (!fs.existsSync(serverJs)) {
        throw new Error(`Expected GAS backend bundle at ${serverJs}`);
      }

      const content = fs.readFileSync(serverJs, 'utf8');
      const requiredGlobals = ['function doGet()', 'function api(req)', 'function setupSheets()'];
      for (const sig of requiredGlobals) {
        if (!content.includes(sig)) {
          throw new Error(
            `GAS bundle verification failed: missing top-level "${sig}" in ${serverJs}`,
          );
        }
      }
      if (content.includes('InMemorySheetStore')) {
        throw new Error(
          `GAS bundle verification failed: test-helper InMemorySheetStore leaked into ${serverJs}`,
        );
      }
    },
  };
}

const gasSheetId = (process.env.GAS_SHEET_ID ?? '').trim();
if (process.env.CI === 'true' && !gasSheetId) {
  throw new Error('GAS_SHEET_ID environment variable is required when CI=true.');
}

export default defineConfig({
  publicDir: false,
  define: {
    __GAS_SHEET_ID__: JSON.stringify(gasSheetId),
  },
  build: {
    outDir: 'dist/gas',
    emptyOutDir: false,
    minify: false,
    target: 'es2020',
    lib: {
      entry: path.resolve(process.cwd(), 'apps/gas-backend/src/index.ts'),
      name: '__GasBackend',
      formats: ['iife'],
      fileName: () => 'server.js',
    },
    rollupOptions: {
      output: {
        footer: GAS_GLOBAL_FOOTER,
      },
    },
  },
  plugins: [gasDeploySyncPlugin()],
});
