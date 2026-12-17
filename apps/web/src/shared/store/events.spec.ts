import { appReset, authUnauthorized } from './events';

describe('shared/store/events (Task 10.1)', () => {
  it('exposes shared authUnauthorized and appReset action creators', () => {
    expect(authUnauthorized.type).toBe('auth/unauthorized');
    expect(appReset.type).toBe('app/reset');
    expect(authUnauthorized({ code: 'UNAUTHORIZED', message: 'Expired' }).payload).toEqual({
      code: 'UNAUTHORIZED',
      message: 'Expired',
    });
  });
});
