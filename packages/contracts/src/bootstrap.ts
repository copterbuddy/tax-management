import type { RemittanceRecord, TradeTransaction } from '@tax/domain';
import type { RawDividendRecord, RawDividendRemittance } from './dividends';
import type { YearLockRecord } from './filing';
import type { SaleMetadata } from './trades';

export interface BootstrapData {
  trades: TradeTransaction[];
  remittances: RemittanceRecord[];
  saleMetadata: SaleMetadata[];
  dividends: RawDividendRecord[];
  dividendRemits: RawDividendRemittance[];
  yearLocks: Record<number, YearLockRecord>;
}

export interface BootstrapActionMap {
  'bootstrap.loadAll': { req: Record<string, never>; res: BootstrapData };
}
