// ─── i18next Setup ─────────────────────────────────────────────────────────
// Proper multi-language support with namespace-split JSON resources.
// OCP: Add a new language → add locale JSON files + update SupportedLang type.
//      Add a new namespace → create JSON files + update namespaces array.

import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { STORAGE_KEYS } from '@/shared/config/constants';

// Namespace JSON imports
import thCommon from './locales/th/common.json';
import thTrade from './locales/th/trade.json';
import thRemittance from './locales/th/remittance.json';
import thDividend from './locales/th/dividend.json';
import thAuth from './locales/th/auth.json';
import enCommon from './locales/en/common.json';
import enTrade from './locales/en/trade.json';
import enRemittance from './locales/en/remittance.json';
import enDividend from './locales/en/dividend.json';
import enAuth from './locales/en/auth.json';

// ─── Types ─────────────────────────────────────────────────────────────────

export type SupportedLang = 'th' | 'en';
export const FALLBACK_LANG: SupportedLang = 'th';

// ─── Resources ─────────────────────────────────────────────────────────────

const resources = {
  th: {
    common: thCommon,
    trade: thTrade,
    remittance: thRemittance,
    dividend: thDividend,
    auth: thAuth,
  },
  en: {
    common: enCommon,
    trade: enTrade,
    remittance: enRemittance,
    dividend: enDividend,
    auth: enAuth,
  },
} as const;

// ─── Language Detection ────────────────────────────────────────────────────

function detectLanguage(): SupportedLang {
  try {
    const stored = localStorage.getItem(STORAGE_KEYS.LANGUAGE);
    if (stored === 'th' || stored === 'en') return stored;
  } catch {
    // localStorage unavailable
  }
  return FALLBACK_LANG;
}

// ─── Init ──────────────────────────────────────────────────────────────────

const initialLang = detectLanguage();

i18next.use(initReactI18next).init({
  resources,
  lng: initialLang,
  fallbackLng: FALLBACK_LANG,
  ns: ['common', 'trade', 'remittance', 'dividend', 'auth'],
  defaultNS: 'common',
  interpolation: {
    escapeValue: false, // React already escapes
  },
  returnNull: false, // Return key name instead of null on missing key
});

if (typeof document !== 'undefined') {
  document.documentElement.lang = i18next.language || initialLang;
}

i18next.on('languageChanged', (lng) => {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lng;
  }
});

// ─── Language Persistence ──────────────────────────────────────────────────

export function persistLanguage(lang: SupportedLang): void {
  try {
    localStorage.setItem(STORAGE_KEYS.LANGUAGE, lang);
  } catch {
    // Silently fail — app still works
  }
}

export function formatApiError(
  error: { code?: string; message?: string } | null | undefined,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  t: (key: any) => string,
): string {
  switch (error?.code) {
    case 'UNAUTHORIZED':
      return t('auth:errorUnauthorized');
    case 'CONFLICT':
      return t('auth:errorConflict');
    case 'NOT_FOUND':
      return t('auth:errorNotFound');
    case 'FORBIDDEN':
      return t('auth:errorForbidden');
    case 'LOCK_TIMEOUT':
      return t('auth:errorLockTimeout');
    case 'VALIDATION_ERROR':
      return t('auth:errorValidation');
    default:
      return t('auth:errorGeneric');
  }
}

export default i18next;
