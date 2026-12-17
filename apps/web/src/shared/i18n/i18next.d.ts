import type enAuth from './locales/en/auth.json';
import type enCommon from './locales/en/common.json';
import type enDividend from './locales/en/dividend.json';
import type enFiling from './locales/en/filing.json';
import type enRemittance from './locales/en/remittance.json';
import type enSync from './locales/en/sync.json';
import type enTrade from './locales/en/trade.json';

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: ['common', 'trade', 'remittance', 'dividend', 'auth', 'filing', 'sync'];
    resources: {
      common: typeof enCommon;
      trade: typeof enTrade;
      remittance: typeof enRemittance;
      dividend: typeof enDividend;
      auth: typeof enAuth;
      filing: typeof enFiling;
      sync: typeof enSync;
    };
  }
}
