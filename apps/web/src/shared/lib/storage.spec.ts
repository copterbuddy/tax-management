import {
  STORAGE_KEY_REGISTRY,
  readStorageJson,
  writeStorageJson,
  readStorageString,
  writeStorageString,
} from './storage';

describe('shared/lib/storage (Task 10.1)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('registers all domain and preference storage keys', () => {
    expect(STORAGE_KEY_REGISTRY.TRADES).toBe('tax_tracker_trades');
    expect(STORAGE_KEY_REGISTRY.GAINS).toBe('tax_tracker_gains');
    expect(STORAGE_KEY_REGISTRY.DIVIDENDS).toBe('tax_tracker_dividends');
    expect(STORAGE_KEY_REGISTRY.YEAR_LOCKS).toBe('tax_tracker_year_locks');
    expect(STORAGE_KEY_REGISTRY.DENSITY).toBe('tax_tracker_density');
    expect(STORAGE_KEY_REGISTRY.THEME).toBe('tax_tracker_theme');
    expect(STORAGE_KEY_REGISTRY.LANGUAGE).toBe('lang');
  });

  it('safely handles corrupt JSON and storage quota errors without throwing', () => {
    localStorage.setItem(STORAGE_KEY_REGISTRY.TRADES, '{bad-json');
    expect(readStorageJson(STORAGE_KEY_REGISTRY.TRADES, [])).toEqual([]);

    const setSpy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(writeStorageJson(STORAGE_KEY_REGISTRY.TRADES, [{ id: '1' }])).toBe(false);
    expect(writeStorageString(STORAGE_KEY_REGISTRY.THEME, 'dark')).toBe(false);
    setSpy.mockRestore();

    writeStorageString(STORAGE_KEY_REGISTRY.DENSITY, 'compact');
    expect(readStorageString(STORAGE_KEY_REGISTRY.DENSITY)).toBe('compact');
  });
});
