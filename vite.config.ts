import { fileURLToPath, URL } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

const rawEnv = (process.env.VITE_APP_ENV ?? '').trim().toUpperCase();
const appEnv = rawEnv === 'DEV' || rawEnv === 'PRD' || rawEnv === 'LOCAL' ? rawEnv : 'LOCAL';
const deployedAt = (process.env.VITE_DEPLOYED_AT ?? '').trim() || new Date().toISOString();

function gasLocalBridgePlugin(): Plugin {
  return {
    name: 'gas-local-rpc-bridge',
    async configureServer(server) {
      if (process.env.VITE_GAS_LOCAL !== 'true') return;
      const mwPath = './apps/web/dev/gasLocalMiddleware.ts';
      const mod = (await import(/* @vite-ignore */ mwPath)) as {
        createGasLocalMiddleware: () => (req: unknown, res: unknown, next: () => void) => void;
      };
      server.middlewares.use(mod.createGasLocalMiddleware() as never);
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  build: {
    emptyOutDir: false,
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./apps/web/src', import.meta.url)),
    },
  },
  define: {
    __APP_ENV__: JSON.stringify(appEnv),
    __DEPLOYED_AT__: JSON.stringify(deployedAt),
  },
  plugins: [react(), viteSingleFile(), gasLocalBridgePlugin()],
});
