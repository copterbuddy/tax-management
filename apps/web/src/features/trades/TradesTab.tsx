import './trades.css';
// ─── Trades Tab ─────────────────────────────────────────────────────────────
// Main content for the Trades tab in Dashboard.
// Shows the tax-year filter, data freshness, the capital-gain KPI cards,
// the per-provider breakdown row and the trade table.
//
// Presentational: all data and handlers arrive as props from Dashboard.

import { useCallback } from 'react';
import { formatAmount } from '@/shared/lib/format';
import { useTranslation } from 'react-i18next';
import type {
  TradeTransaction,
  RealizedGainResult,
  TaxSummary,
  OutstandingProceedsRow,
  LedgerError,
} from '@tax/domain';
import { formatGainIndicator, formatUsd } from '@/shared/lib/format';
import { computeTaxYearJourney, type TaxYearJourneySummary } from '@tax/domain';
import { KpiCard } from '@/shared/ui/KpiCard';
import { ProceedsJourneyCard } from '@/features/remittances';
import { TradeTable } from './TradeTable';
import {
  IconBuilding,
  IconChevronDown,
  IconGlobe,
  IconLandmark,
  IconTrendingUp,
  IconWallet,
} from '@/shared/ui/Icons';

/** Each refusal code owns exactly one message key — no branching in the JSX. */
const LEDGER_ERROR_KEYS = {
  reinvestedExceedsBalance: 'common:ledgerErrorReinvestedExceedsBalance',
} as const;

interface TradesTabProps {
  trades: TradeTransaction[];
  gains: RealizedGainResult[];
  summary: TaxSummary | undefined;
  selectedYear: number;
  onEdit: (trade: TradeTransaction) => void;
  onDelete: (id: string) => void;
  onAddNew: () => void;
  onRemitGain: (sellTradeId: string) => void;
  onMarkReinvested: (row: OutstandingProceedsRow) => void;
  ledgerError: LedgerError | null;
  onDismissLedgerError: () => void;
  pendingEntityKeys?: string[];
  /** Precomputed by Dashboard; falls back to `computeTaxYearJourney` when omitted. */
  journey?: TaxYearJourneySummary;
  blockedBuyIds?: ReadonlySet<string>;
}

export function TradesTab({
  trades,
  gains,
  summary,
  selectedYear,
  onEdit,
  onDelete,
  onAddNew,
  onRemitGain,
  onMarkReinvested,
  ledgerError,
  onDismissLedgerError,
  pendingEntityKeys = [],
  journey,
  blockedBuyIds,
}: TradesTabProps) {
  const { t } = useTranslation();

  const fmtUSD = useCallback((n: number) => formatAmount(n), []);

  const remitCount = summary?.totalRemittanceCount ?? 0;
  const outstandingRows = summary?.outstandingRows ?? [];
  const resolvedJourney = journey ?? computeTaxYearJourney(gains, selectedYear);

  return (
    <div className="trades-tab">
      {/* KPI Cards */}
      <div className="kpi-grid">
        <KpiCard
          title={t('common:kpiEstTax')}
          value={summary ? formatGainIndicator(summary.taxableGainTHB) : '฿0.00'}
          subValue={summary ? `≈ $${fmtUSD(summary.taxableGainUSD)} USD` : undefined}
          subValue2={
            remitCount > 0
              ? `${t('common:kpiRemitFrom')} ${remitCount} ${remitCount === 1 ? t('common:kpiRemitCountSingular') : t('common:kpiRemitCountPlural')}`
              : undefined
          }
          variant={summary && summary.taxableGainTHB > 0 ? 'highlight' : 'neutral'}
          icon={<IconWallet size={18} />}
          tooltip={t('common:tooltipEstTax')}
        />
        <KpiCard
          title={t('common:kpiRemitted')}
          value={summary ? `$${fmtUSD(summary.totalRemittedUSD)}` : '$0.00'}
          subValue={summary ? `${summary.remittedSellCount} ${t('common:sellsCount')}` : undefined}
          variant="neutral"
          icon={<IconLandmark size={18} />}
          tooltip={t('common:tooltipRemitted')}
        />
        <KpiCard
          title={t('common:kpiNetGain')}
          value={summary ? formatUsd(summary.netGainUSD) : '$0.00'}
          subValue={
            summary?.netGainUSD !== 0 && summary
              ? `${summary.totalBuyCount} ${t('common:buys')} / ${summary.totalSellCount} ${t('common:sells')}`
              : undefined
          }
          variant={
            summary && summary.netGainUSD > 0
              ? 'positive'
              : summary && summary.netGainUSD < 0
                ? 'negative'
                : 'neutral'
          }
          icon={<IconTrendingUp size={18} />}
          tooltip={t('common:tooltipNetGain')}
        />
        <KpiCard
          title={t('common:kpiNotRemitted')}
          value={summary ? `$${fmtUSD(summary.unremittedUSD)}` : '$0.00'}
          subValue={t('common:kpiNotRemittedSub')}
          variant="neutral"
          icon={<IconGlobe size={18} />}
          tooltip={t('common:tooltipNotRemitted')}
        />
      </div>

      {/* Collapsed-by-default 3-stage Proceeds Journey */}
      <ProceedsJourneyCard journey={resolvedJourney} />

      {/* A refused ledger write — inline and dismissible, never a blocking alert */}
      {ledgerError && (
        <div className="ledger-error" role="alert">
          <span>{t(LEDGER_ERROR_KEYS[ledgerError.code])}</span>
          <button type="button" className="btn btn-secondary" onClick={onDismissLedgerError}>
            {t('common:dismiss')}
          </button>
        </div>
      )}

      {/* Outstanding proceeds — the gains behind the "not yet returned" figure */}
      {outstandingRows.length > 0 && (
        <details className="outstanding-proceeds">
          <summary className="outstanding-summary">
            <span className="outstanding-summary-left">
              <IconChevronDown size={16} className="chevron-icon" />
              <h3>{t('common:outstandingTitle', { year: selectedYear })}</h3>
            </span>
            <span className="outstanding-count-badge">
              {outstandingRows.length} · $
              {fmtUSD(outstandingRows.reduce((s, r) => s + r.availableBalanceUSD, 0))}
            </span>
          </summary>
          <p className="outstanding-hint">{t('common:outstandingHint')}</p>
          <ul className="outstanding-list">
            {outstandingRows.map((row) => (
              <li key={row.sellTradeId} className="outstanding-row">
                <span className="outstanding-identity">
                  <strong>{row.symbol}</strong> · {row.provider} · {row.sellDate}
                </span>
                <span className="outstanding-balance">
                  {t('common:outstandingBalanceLabel')}: ${fmtUSD(row.availableBalanceUSD)}
                </span>
                <span className="outstanding-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => onRemitGain(row.sellTradeId)}
                  >
                    {t('common:outstandingRemitAction')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => onMarkReinvested(row)}
                  >
                    {t('common:outstandingMarkReinvestedAction')}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {/* Provider Breakdown — shown only when > 1 brokers have remittances in the selected year */}
      {summary?.providerBreakdown && summary.providerBreakdown.length > 1 && (
        <details className="provider-breakdown">
          <summary className="provider-breakdown-summary">
            <span className="outstanding-summary-left">
              <IconChevronDown size={16} className="chevron-icon" />
              <span>
                {t('common:providerBreakdownTitle', { count: summary.providerBreakdown.length })}
              </span>
            </span>
          </summary>
          <div className="kpi-grid kpi-provider-row">
            {summary.providerBreakdown.map((pb) => {
              const pctText =
                summary.taxableGainTHB > 0
                  ? ` (${((pb.taxableGainTHB / summary.taxableGainTHB) * 100).toFixed(0)}%)`
                  : '';
              return (
                <KpiCard
                  key={pb.provider}
                  title={pb.provider}
                  icon={<IconBuilding size={16} />}
                  value={formatGainIndicator(pb.taxableGainTHB)}
                  subValue={`$${fmtUSD(pb.totalRemittedUSD)} ${t('common:providerRemittedSuffix')}${pctText}`}
                  subValue2={
                    pb.sellCount > 0
                      ? `${pb.sellCount} ${t('common:sellsCount')} · ${t('common:providerGainLabel')}: ${formatUsd(pb.gainInRemittancesUSD, { showPlus: true })}`
                      : t('common:noData')
                  }
                  variant={
                    pb.taxableGainTHB > 0
                      ? 'positive'
                      : pb.taxableGainTHB < 0
                        ? 'negative'
                        : 'neutral'
                  }
                />
              );
            })}
          </div>
        </details>
      )}

      <TradeTable
        trades={trades}
        gains={gains}
        selectedYear={selectedYear}
        onEdit={onEdit}
        onDelete={onDelete}
        onAddNew={onAddNew}
        pendingEntityKeys={pendingEntityKeys}
        blockedBuyIds={blockedBuyIds}
      />
    </div>
  );
}
