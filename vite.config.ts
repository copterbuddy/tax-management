import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

const rawEnv = (process.env.VITE_APP_ENV ?? '').trim().toUpperCase();
const appEnv = rawEnv === 'DEV' || rawEnv === 'PRD' || rawEnv === 'LOCAL' ? rawEnv : 'LOCAL';
const deployedAt = (process.env.VITE_DEPLOYED_AT ?? '').trim() || new Date().toISOString();

// https://vite.dev/config/
export default defineConfig({
  define: {
    __APP_ENV__: JSON.stringify(appEnv),
    __DEPLOYED_AT__: JSON.stringify(deployedAt),
  },
  plugins: [react(), viteSingleFile()],
});
