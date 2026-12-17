import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { STORAGE_KEY_REGISTRY, readStorageString, writeStorageString } from '../lib/storage';

import thCommon from './locales/th/common.json';
import thTrade from './locales/th/trade.json';
import thRemittance from './locales/th/remittance.json';
import thDividend from './locales/th/dividend.json';
import thAuth from './locales/th/auth.json';
import thFiling from './locales/th/filing.json';
import thSync from './locales/th/sync.json';
import enCommon from './locales/en/common.json';
import enTrade from './locales/en/trade.json';
import enRemittance from './locales/en/remittance.json';
import enDividend from './locales/en/dividend.json';
import enAuth from './locales/en/auth.json';
import enFiling from './locales/en/filing.json';
import enSync from './locales/en/sync.json';

export type SupportedLang = 'th' | 'en';
export const FALLBACK_LANG: SupportedLang = 'th';

const resources = {
  th: {
    common: thCommon,
    trade: thTrade,
    remittance: thRemittance,
    dividend: thDividend,
    auth: thAuth,
    filing: thFiling,
    sync: thSync,
  },
  en: {
    common: enCommon,
    trade: enTrade,
    remittance: enRemittance,
    dividend: enDividend,
    auth: enAuth,
    filing: enFiling,
    sync: enSync,
  },
} as const;

function detectLanguage(): SupportedLang {
  const stored = readStorageString(STORAGE_KEY_REGISTRY.LANGUAGE);
  if (stored === 'th' || stored === 'en') return stored;
  return FALLBACK_LANG;
}

const initialLang = detectLanguage();

void i18next.use(initReactI18next).init({
  resources,
  lng: initialLang,
  fallbackLng: FALLBACK_LANG,
  ns: ['common', 'trade', 'remittance', 'dividend', 'auth', 'filing', 'sync'],
  defaultNS: 'common',
  interpolation: {
    escapeValue: false,
  },
  returnNull: false,
});

if (typeof document !== 'undefined') {
  document.documentElement.lang = i18next.language || initialLang;
}

i18next.on('languageChanged', (lng) => {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lng;
  }
});

export function persistLanguage(lang: SupportedLang): void {
  writeStorageString(STORAGE_KEY_REGISTRY.LANGUAGE, lang);
}

export function formatApiError(
  error: { code?: string; message?: string } | null | undefined,
  t: (key: string) => string,
): string {
  switch (error?.code) {
    case 'UNAUTHORIZED':
      return t('auth:errorUnauthorized');
    case 'LOCK_TIMEOUT':
      return t('auth:errorLockTimeout');
    case 'CONFLICT':
      return t('auth:errorConflict');
    case 'VALIDATION_ERROR':
      return error.message || t('auth:errorValidation');
    case 'INTERNAL_ERROR':
      return t('auth:errorInternal');
    default:
      return error?.message || t('auth:errorUnknown');
  }
}

export default i18next;
