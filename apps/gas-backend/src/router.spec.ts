import * as nodeCrypto from 'crypto';
import { createApiRouter } from './router';
import {
  InMemoryCacheProvider,
  InMemoryConfigProvider,
  InMemoryLockProvider,
  InMemorySheetStore,
} from './test-helpers/inMemorySheetStore';
import { NodeCryptoProvider } from './test-helpers/nodeCryptoProvider';
import { AuthService } from './authService';
import { LedgerService } from './ledgerService';

describe('API Router unexpected error logging and redaction (Task 3.1)', () => {
  it('logs redacted error details via console.error when an unexpected exception occurs', () => {
    const store = new InMemorySheetStore();
    const lock = new InMemoryLockProvider();
    const cache = new InMemoryCacheProvider();
    const crypto = new NodeCryptoProvider(nodeCrypto);
    const config = new InMemoryConfigProvider({ PASSWORD_RESET_MODE: 'DISABLED' });
    const auth = new AuthService({
      store,
      lock,
      cache,
      crypto,
      config,
      pbkdf2Iterations: 5,
    });
    const ledger = new LedgerService({ store, lock });
    const api = createApiRouter({ auth, ledger });

    jest.spyOn(auth, 'signup').mockImplementation(() => {
      throw new Error('Spreadsheet 12345 crashed unexpectedly');
    });
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const res = api({
        action: 'auth.signup',
        token: 'secret-token-value',
        payload: { email: 'a@b.com', password: 'Password123!' },
      });

      expect(res).toEqual({
        ok: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected internal error occurred',
        },
      });
      expect(errorSpy).toHaveBeenCalledTimes(1);
      const logged = JSON.stringify(errorSpy.mock.calls[0]);
      expect(logged).toContain('auth.signup');
      expect(logged).not.toContain('secret-token-value');
      expect(logged).not.toContain('Password123!');
    } finally {
      errorSpy.mockRestore();
    }
  });
});
