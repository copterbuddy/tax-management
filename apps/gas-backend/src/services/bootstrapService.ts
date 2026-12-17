import type { DividendRecord, DividendRemittance } from '@tax/domain';
import {
  hydrateDividendRecord,
  type StoredDividendRemitSource,
  type StoredDividendSource,
} from '../schema';
import { type AuthContext, type BootstrapData, type YearLock } from '../types';
import { LedgerContext } from './ledgerContext';

export class BootstrapService extends LedgerContext {
  // ─── Bootstrap ─────────────────────────────────────────────────────────────

  bootstrapLoadAll(ctx: AuthContext): BootstrapData {
    return this.lock.withLock(() => this.loadBootstrapUnlocked(ctx));
  }

  private loadBootstrapUnlocked(ctx: AuthContext): BootstrapData {
    const trades = this.readAllTrades()
      .filter((r) => r.userId === ctx.userId)
      .map((r) => r.trade);

    const remittances = this.readAllRemittances()
      .filter((r) => r.userId === ctx.userId)
      .map((r) => r.remittance);

    const saleMetadata = this.readAllSaleMetadata()
      .filter((r) => r.userId === ctx.userId)
      .map((r) => r.metadata);

    const userDividendRows = this.readAllDividends().filter((r) => r.userId === ctx.userId);
    const userDivRemitRows = this.readAllDividendRemits().filter((r) => r.userId === ctx.userId);

    const divById = new Map<string, StoredDividendSource>();
    const remitsByDivId = new Map<string, StoredDividendRemitSource[]>();
    for (const d of userDividendRows) {
      divById.set(d.dividend.id, d.dividend);
      remitsByDivId.set(d.dividend.id, []);
    }
    for (const r of userDivRemitRows) {
      const list = remitsByDivId.get(r.remit.dividendId);
      if (list) list.push(r.remit);
    }

    const dividends: DividendRecord[] = userDividendRows.map((d) =>
      hydrateDividendRecord(d.dividend, remitsByDivId.get(d.dividend.id) ?? []),
    );

    const dividendRemits: DividendRemittance[] = dividends.flatMap((d) => d.remittances);

    const yearLocks: Record<number, YearLock> = {};
    for (const row of this.readAllYearLocks()) {
      if (row.userId === ctx.userId) {
        yearLocks[row.taxYear] = row.lock;
      }
    }

    return {
      trades,
      remittances,
      saleMetadata,
      dividends,
      dividendRemits,
      yearLocks,
    };
  }

  // ─── Trades CRUD & Import-Safe Bulk ────────────────────────────────────────
}
