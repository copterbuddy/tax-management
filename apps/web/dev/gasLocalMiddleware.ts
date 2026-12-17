import type { IncomingMessage, ServerResponse } from 'node:http';
import { AuthService } from '../../gas-backend/src/services/authService';
import { LedgerService } from '../../gas-backend/src/services/ledgerService';
import { createApiRouter } from '../../gas-backend/src/router';
import { NodeCryptoProvider } from '../../gas-backend/src/test-helpers/nodeCryptoProvider';
import {
  InMemoryCacheProvider,
  InMemoryConfigProvider,
  InMemoryLockProvider,
  InMemorySheetStore,
} from '../../gas-backend/src/test-helpers/inMemorySheetStore';

type NextFn = () => void;

export function createGasLocalMiddleware() {
  const store = new InMemorySheetStore();
  const lock = new InMemoryLockProvider();
  const cache = new InMemoryCacheProvider();
  const config = new InMemoryConfigProvider();
  const crypto = new NodeCryptoProvider();

  const auth = new AuthService({ store, lock, cache, crypto, config });
  const ledger = new LedgerService({ store, lock });
  const handleApi = createApiRouter({ auth, ledger });

  return function gasLocalMiddleware(
    req: IncomingMessage,
    res: ServerResponse,
    next: NextFn,
  ): void {
    const pathname = (req.url ?? '').split('?')[0];
    if (req.method !== 'POST' || pathname !== '/__gas_api') {
      next();
      return;
    }

    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer | string) => {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    });
    req.on('end', () => {
      const rawBody = Buffer.concat(chunks).toString('utf8');
      const result = handleApi(rawBody || '{}');
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(result));
    });
  };
}
