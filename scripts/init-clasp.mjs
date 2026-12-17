#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const scriptId = process.argv[2] || process.env.GAS_SCRIPT_ID || '';

if (!scriptId) {
  console.error('Usage: node scripts/init-clasp.mjs <GAS_SCRIPT_ID> (or set GAS_SCRIPT_ID env)');
  process.exit(1);
}

const claspConfig = {
  scriptId,
  rootDir: path.join(rootDir, 'dist/gas'),
};

const targetPath = path.join(rootDir, '.clasp.json');
fs.writeFileSync(targetPath, `${JSON.stringify(claspConfig, null, 2)}\n`, 'utf8');
console.log(`Wrote ${targetPath} pointing rootDir to ${claspConfig.rootDir}`);
