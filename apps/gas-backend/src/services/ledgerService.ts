import type {
  DividendRecord,
  DividendRemittance,
  RemittanceRecord,
  TradeTransaction,
} from '@tax/domain';
import type {
  AuthContext,
  BootstrapData,
  ClearAllResponse,
  DeleteResponse,
  DividendImportBulkResponse,
  SaleMetadata,
  TradeImportBulkResponse,
  YearLockResponse,
  YearUnlockResponse,
} from '../types';
import type { LedgerServiceDeps } from './ledgerContext';
import { BootstrapService } from './bootstrapService';
import { TradesService } from './tradesService';
import { RemittanceService } from './remittanceService';
import { DividendService } from './dividendService';
import { FilingLockService } from './filingLockService';

export type { LedgerServiceDeps };

export class LedgerService {
  private readonly bootstrap: BootstrapService;
  private readonly trades: TradesService;
  private readonly remittances: RemittanceService;
  private readonly dividends: DividendService;
  private readonly filingLocks: FilingLockService;

  constructor(deps: LedgerServiceDeps) {
    this.bootstrap = new BootstrapService(deps);
    this.trades = new TradesService(deps);
    this.remittances = new RemittanceService(deps);
    this.dividends = new DividendService(deps);
    this.filingLocks = new FilingLockService(deps);
  }

  bootstrapLoadAll(ctx: AuthContext): BootstrapData {
    return this.bootstrap.bootstrapLoadAll(ctx);
  }
  createTrade(ctx: AuthContext, payload: unknown): TradeTransaction {
    return this.trades.createTrade(ctx, payload);
  }
  updateTrade(ctx: AuthContext, payload: unknown): TradeTransaction {
    return this.trades.updateTrade(ctx, payload);
  }
  deleteTrade(ctx: AuthContext, payload: unknown): DeleteResponse {
    return this.trades.deleteTrade(ctx, payload);
  }
  importBulkTrades(ctx: AuthContext, payload: unknown): TradeImportBulkResponse {
    return this.trades.importBulkTrades(ctx, payload);
  }
  clearAllTrades(ctx: AuthContext): ClearAllResponse {
    return this.trades.clearAllTrades(ctx);
  }
  createRemittance(ctx: AuthContext, payload: unknown): RemittanceRecord {
    return this.remittances.createRemittance(ctx, payload);
  }
  updateRemittance(ctx: AuthContext, payload: unknown): RemittanceRecord {
    return this.remittances.updateRemittance(ctx, payload);
  }
  deleteRemittance(ctx: AuthContext, payload: unknown): DeleteResponse {
    return this.remittances.deleteRemittance(ctx, payload);
  }
  setRemittanceDocRef(
    ctx: AuthContext,
    payload: unknown,
  ): { id: string; sellTradeId: string; docRef?: string } {
    return this.remittances.setRemittanceDocRef(ctx, payload);
  }
  upsertSaleMeta(ctx: AuthContext, payload: unknown): SaleMetadata {
    return this.remittances.upsertSaleMeta(ctx, payload);
  }
  createDividend(ctx: AuthContext, payload: unknown): DividendRecord {
    return this.dividends.createDividend(ctx, payload);
  }
  updateDividend(ctx: AuthContext, payload: unknown): DividendRecord {
    return this.dividends.updateDividend(ctx, payload);
  }
  deleteDividend(ctx: AuthContext, payload: unknown): DeleteResponse {
    return this.dividends.deleteDividend(ctx, payload);
  }
  importBulkDividends(ctx: AuthContext, payload: unknown): DividendImportBulkResponse {
    return this.dividends.importBulkDividends(ctx, payload);
  }
  clearAllDividends(ctx: AuthContext): ClearAllResponse {
    return this.dividends.clearAllDividends(ctx);
  }
  createDividendRemit(ctx: AuthContext, payload: unknown): DividendRemittance {
    return this.dividends.createDividendRemit(ctx, payload);
  }
  deleteDividendRemit(ctx: AuthContext, payload: unknown): DeleteResponse {
    return this.dividends.deleteDividendRemit(ctx, payload);
  }
  setDividendRemitDocRef(
    ctx: AuthContext,
    payload: unknown,
  ): { id: string; dividendId: string; docRef?: string } {
    return this.dividends.setDividendRemitDocRef(ctx, payload);
  }
  lockYear(ctx: AuthContext, payload: unknown): YearLockResponse {
    return this.filingLocks.lockYear(ctx, payload);
  }
  unlockYear(ctx: AuthContext, payload: unknown): YearUnlockResponse {
    return this.filingLocks.unlockYear(ctx, payload);
  }
}
