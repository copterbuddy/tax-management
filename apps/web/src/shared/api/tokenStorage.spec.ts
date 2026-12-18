import {
  SESSION_TOKEN_KEY,
  clearStoredToken,
  getStoredToken,
  setStoredToken,
} from './tokenStorage';

describe('tokenStorage', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearStoredToken();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('stores, reads, and clears session token via localStorage', () => {
    expect(getStoredToken()).toBeNull();
    setStoredToken('tok_123');
    expect(localStorage.getItem(SESSION_TOKEN_KEY)).toBe('tok_123');
    expect(getStoredToken()).toBe('tok_123');

    clearStoredToken();
    expect(getStoredToken()).toBeNull();
    expect(localStorage.getItem(SESSION_TOKEN_KEY)).toBeNull();
  });

  it('falls back to sessionStorage and in-memory when web storage throws', () => {
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });

    setStoredToken('mem_tok');
    expect(getStoredToken()).toBe('mem_tok');
    clearStoredToken();
    expect(getStoredToken()).toBeNull();
  });
});
