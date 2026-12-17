import type { CountryCode, CountryWhtInfo, ProviderType } from '../types';

// Half a cent. Money is compared on the cent grid everywhere: a figure shown to
// the user rounded to cents must be enterable, and float noise must not reject it.
export const MONEY_TOLERANCE_USD = 0.005;

// Sub-nanoshare tolerance to absorb IEEE 754 drift in fractional share FIFO sums.
export const QTY_EPSILON = 1e-9;

// 1-ULP safety margin for IEEE 754 binary float addition/subtraction boundaries.
export const FLOAT_EPS = 1e-9;

export const PROVIDER_OPTIONS: ProviderType[] = ['Dime', 'Liberator', 'FinansiaSyrus'];

export const DATE_LIMITS = {
  /** New trades limited to this many years in the past */
  MAX_PAST_YEARS: 5,
} as const;

export const VALIDATION = {
  SYMBOL_MAX_LENGTH: 10,
  QUANTITY_MAX: 1_000_000,
  PRICE_MIN: 0.0001,
  PRICE_MAX: 1_000_000,
  FX_RATE_MIN: 20,
  FX_RATE_MAX: 50,
  EARLIEST_YEAR: 2000,
} as const;

export const COUNTRY_WHT_INFO: Record<CountryCode, CountryWhtInfo> = {
  US: {
    code: 'US',
    nameTH: 'สหรัฐอเมริกา',
    nameEN: 'United States',
    defaultWhtRate: 15,
    hasDTATreaty: true,
    noteTH: 'US-Thai Tax Treaty Art.10: 15% สำหรับบุคคลธรรมดาที่มี W-8BEN (ไม่มี W-8BEN = 30%)',
    noteEN: 'US-Thai Tax Treaty Art.10: 15% for individuals with W-8BEN (30% without)',
  },
  UK: {
    code: 'UK',
    nameTH: 'สหราชอาณาจักร',
    nameEN: 'United Kingdom',
    defaultWhtRate: 0,
    hasDTATreaty: true,
    noteTH: 'UK ไม่หัก WHT เงินปันผล — เสียภาษีตาม Thai PIT เท่านั้น',
    noteEN: 'UK does not withhold tax on dividends — taxed under Thai PIT only',
  },
  SG: {
    code: 'SG',
    nameTH: 'สิงคโปร์',
    nameEN: 'Singapore',
    defaultWhtRate: 0,
    hasDTATreaty: true,
    noteTH: 'สิงคโปร์ไม่มี WHT เงินปันผล — เสียภาษีตาม Thai PIT เท่านั้น',
    noteEN: 'Singapore has no dividend WHT — taxed under Thai PIT only',
  },
  OTHER: {
    code: 'OTHER',
    nameTH: 'อื่น ๆ',
    nameEN: 'Other',
    defaultWhtRate: 0,
    hasDTATreaty: false,
    noteTH: 'กรุณาตรวจสอบอัตรา WHT กับประเทศต้นทาง — อาจไม่มี DTA กับไทย',
    noteEN: 'Please verify WHT rate — may not have DTA with Thailand',
  },
};
