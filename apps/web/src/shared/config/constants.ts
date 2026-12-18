export {
  MONEY_TOLERANCE_USD,
  QTY_EPSILON,
  FLOAT_EPS,
  PROVIDER_OPTIONS,
  DATE_LIMITS,
  VALIDATION,
  COUNTRY_WHT_INFO,
} from '@tax/domain';

export const STORAGE_KEYS = {
  TRADES: 'tax_tracker_trades',
  GAINS: 'tax_tracker_gains',
  LANGUAGE: 'lang',
  THEME: 'tax_tracker_theme',
} as const;

export const STORAGE_KEYS_YEAR_LOCKS = {
  LOCKS: 'tax_tracker_year_locks',
} as const;

export const STORAGE_KEYS_DIVIDEND = {
  DIVIDENDS: 'tax_tracker_dividends',
} as const;
