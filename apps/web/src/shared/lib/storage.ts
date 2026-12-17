export const STORAGE_KEY_REGISTRY = {
  TRADES: 'tax_tracker_trades',
  GAINS: 'tax_tracker_gains',
  DIVIDENDS: 'tax_tracker_dividends',
  YEAR_LOCKS: 'tax_tracker_year_locks',
  DENSITY: 'tax_tracker_density',
  THEME: 'tax_tracker_theme',
  LANGUAGE: 'lang',
} as const;

export type StorageKey = (typeof STORAGE_KEY_REGISTRY)[keyof typeof STORAGE_KEY_REGISTRY];

export function readStorageString(key: StorageKey, fallback = ''): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

export function writeStorageString(key: StorageKey, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function readStorageJson<T>(key: StorageKey, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeStorageJson<T>(key: StorageKey, value: T): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeStorageKey(key: StorageKey): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage removal errors in restricted environments
  }
}
