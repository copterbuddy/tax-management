import { Fragment, useState, useEffect, useMemo } from 'react';
import type { TradeTransaction, RealizedGainResult, ProviderType, TradeType } from '@tax/domain';
import { calculateBuyCostUSD, calculateSellRevenueUSD, isNotionalFromFallback } from '@tax/domain';
import { PROVIDER_OPTIONS } from '@/shared/config/constants';
import { useTranslation } from 'react-i18next';
import { formatGainIndicator, formatPriceUsd, formatUsd } from '@/shared/lib/format';
import {
  IconBarChart,
  IconChevronDown,
  IconChevronRight,
  IconPencil,
  IconSearch,
  IconTrash,
} from '@/shared/ui/Icons';

interface TradeTableProps {
  trades: TradeTransaction[];
  gains: RealizedGainResult[];
  selectedYear: number;
  onEdit: (trade: TradeTransaction) => void;
  onDelete: (id: string) => void;
  onAddNew: () => void;
  pendingEntityKeys?: string[];
  blockedBuyIds?: ReadonlySet<string>;
}

type SortField = 'date' | 'symbol' | 'total' | 'gain';
type TypeFilter = 'ALL' | TradeType;

function totalFeesUSD(trade: TradeTransaction): number {
  return (
    (trade.commissionUSD ?? 0) +
    (trade.exchangeFeeUSD ?? 0) +
    (trade.tafFeeUSD ?? 0) +
    (trade.vatUSD ?? 0) -
    (trade.commissionRebateUSD ?? 0)
  );
}

function tradeTotalUSD(trade: TradeTransaction): number {
  return trade.type === 'BUY' ? calculateBuyCostUSD(trade) : calculateSellRevenueUSD(trade);
}

function computeYearAssessableTHB(gain: RealizedGainResult, yearStr: string): number {
  if (gain.gainPercent <= 0) return 0;
  return gain.remittances
    .filter((r) => r.unapplied !== true && r.remitDate.startsWith(yearStr))
    .reduce(
      (sum, r) =>
        sum + Math.min(r.amountUSD, Math.max(0, r.amountUSD * gain.gainPercent)) * r.fxRateTHB,
      0,
    );
}

export function TradeTable({
  trades,
  gains,
  selectedYear,
  onEdit,
  onDelete,
  onAddNew,
  pendingEntityKeys = [],
  blockedBuyIds,
}: TradeTableProps) {
  const { t } = useTranslation();
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [providerFilter, setProviderFilter] = useState<ProviderType | 'All'>('All');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Reset filters and expansion when year changes
  useEffect(() => {
    setProviderFilter('All');
    setTypeFilter('ALL');
    setSearchQuery('');
    setExpandedId(null);
  }, [selectedYear]);

  const yearStr = String(selectedYear);
  const gainMap = new Map<string, RealizedGainResult>();
  for (const g of gains) {
    gainMap.set(g.sellTradeId, g);
  }

  const yearTrades = trades.filter((tc) => {
    if (tc.date.startsWith(yearStr)) return true;
    if (tc.type === 'SELL') {
      const gain = gainMap.get(tc.id);
      return Boolean(
        gain?.remittances.some((r) => r.unapplied !== true && r.remitDate.startsWith(yearStr)),
      );
    }
    return false;
  });
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredTrades = yearTrades.filter((tc) => {
    if (providerFilter !== 'All' && tc.provider !== providerFilter) return false;
    if (typeFilter !== 'ALL' && tc.type !== typeFilter) return false;
    if (normalizedQuery) {
      const symbolMatch = tc.symbol.toLowerCase().includes(normalizedQuery);
      const notesMatch = (tc.notes ?? '').toLowerCase().includes(normalizedQuery);
      if (!symbolMatch && !notesMatch) return false;
    }
    return true;
  });

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const sortedTrades = [...filteredTrades].sort((a, b) => {
    let cmp: number;
    if (sortField === 'date') {
      cmp = a.date.localeCompare(b.date);
    } else if (sortField === 'symbol') {
      cmp = a.symbol.localeCompare(b.symbol);
    } else if (sortField === 'total') {
      cmp = tradeTotalUSD(a) - tradeTotalUSD(b);
    } else {
      const gainA = gainMap.get(a.id)?.gainUSD;
      const gainB = gainMap.get(b.id)?.gainUSD;
      const hasA = gainA !== undefined;
      const hasB = gainB !== undefined;
      if (hasA !== hasB) return hasA ? -1 : 1;
      cmp = (gainA ?? 0) - (gainB ?? 0);
    }
    return sortDir === 'asc' ? cmp : -cmp;
  });

  const blockedDeleteReasonById = useMemo(() => {
    const reasons = new Map<string, string>();
    for (const g of gains) {
      if (g.remittances.length > 0) {
        reasons.set(g.sellTradeId, t('trade:remitBeforeDelete'));
      }
    }
    if (blockedBuyIds) {
      for (const id of blockedBuyIds) {
        reasons.set(id, t('trade:fifoLotsDeleteConflict'));
      }
    } else {
      for (const g of gains) {
        for (const lot of g.matchedLots) {
          reasons.set(lot.buyTradeId, t('trade:fifoLotsDeleteConflict'));
        }
      }
    }
    return reasons;
  }, [gains, blockedBuyIds, t]);

  const isFiltered = providerFilter !== 'All' || typeFilter !== 'ALL' || normalizedQuery.length > 0;

  const clearFilters = () => {
    setProviderFilter('All');
    setTypeFilter('ALL');
    setSearchQuery('');
  };

  const translateTradeType = (type: string) =>
    type === 'BUY' ? t('trade:tradeTypeBuy') : t('trade:tradeTypeSell');

  const renderDetailRow = (trade: TradeTransaction, fees: number, fallbackNote?: string) => {
    if (expandedId !== trade.id) return null;
    const derivedGross = trade.quantity * trade.priceUSD;

    return (
      <tr className="trade-detail-row">
        <td colSpan={8}>
          <div className="trade-detail-pane">
            <div className="trade-detail-grid">
              <div className="trade-detail-item">
                <span className="trade-detail-label">
                  {trade.grossAmountUSD !== undefined
                    ? t('trade:detailGrossSlip')
                    : t('trade:detailGrossDerived')}
                </span>
                <span className={`trade-detail-value ${fallbackNote ? 'value-fallback' : ''}`}>
                  ${(trade.grossAmountUSD ?? derivedGross).toFixed(2)}
                </span>
              </div>
              <div className="trade-detail-item">
                <span className="trade-detail-label">{t('trade:formFee')}</span>
                <span className="trade-detail-value">${(trade.commissionUSD ?? 0).toFixed(2)}</span>
              </div>
              <div className="trade-detail-item">
                <span className="trade-detail-label">{t('trade:formVat')}</span>
                <span className="trade-detail-value">${(trade.vatUSD ?? 0).toFixed(2)}</span>
              </div>
              <div className="trade-detail-item">
                <span className="trade-detail-label">{t('trade:formExchangeFee')}</span>
                <span className="trade-detail-value">
                  ${(trade.exchangeFeeUSD ?? 0).toFixed(2)}
                </span>
              </div>
              {(trade.type === 'SELL' || (trade.tafFeeUSD ?? 0) > 0) && (
                <div className="trade-detail-item">
                  <span className="trade-detail-label">{t('trade:formTafFee')}</span>
                  <span className="trade-detail-value">${(trade.tafFeeUSD ?? 0).toFixed(2)}</span>
                </div>
              )}
              {(trade.commissionRebateUSD ?? 0) > 0 && (
                <div className="trade-detail-item">
                  <span className="trade-detail-label">{t('trade:formRebate')}</span>
                  <span className="trade-detail-value">
                    -${(trade.commissionRebateUSD ?? 0).toFixed(2)}
                  </span>
                </div>
              )}
              <div className="trade-detail-item">
                <span className="trade-detail-label">{t('trade:colTotalFees')}</span>
                <span className="trade-detail-value">${fees.toFixed(2)}</span>
              </div>
            </div>
            {(trade.notes || fallbackNote) && (
              <div className="trade-detail-notes">
                {trade.notes && (
                  <div>
                    <strong>{t('trade:detailNotes')}:</strong> {trade.notes}
                  </div>
                )}
                {fallbackNote && <div className="value-fallback">{fallbackNote}</div>}
              </div>
            )}
          </div>
        </td>
      </tr>
    );
  };

  return (
    <div className="trade-table-section">
      <div className="trade-table-header">
        <div className="trade-table-title">
          <h2>
            {t('trade:tradeHistory')} — {selectedYear}
          </h2>
          <span className="trade-count">
            {yearTrades.length} {t('trade:trades')}
            {isFiltered && ` · ${filteredTrades.length}`}
          </span>
        </div>
        <div className="trade-table-controls">
          {/* Quick Search */}
          <div className="table-search">
            <IconSearch size={14} className="table-search-icon" />
            <input
              type="search"
              className="table-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('trade:searchPlaceholder')}
              aria-label={t('trade:searchPlaceholder')}
            />
          </div>

          {/* Type Filter Pills */}
          <div className="type-filter-group" role="group" aria-label={t('trade:colType')}>
            {(['ALL', 'BUY', 'SELL'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                className={`type-filter-btn${typeFilter === kind ? ' active' : ''}`}
                aria-pressed={typeFilter === kind}
                onClick={() => setTypeFilter(kind)}
              >
                {kind === 'ALL'
                  ? t('trade:filterAll')
                  : kind === 'BUY'
                    ? t('trade:tradeTypeBuy')
                    : t('trade:tradeTypeSell')}
              </button>
            ))}
          </div>

          {/* Provider Filter */}
          <select
            value={providerFilter}
            onChange={(e) => setProviderFilter(e.target.value as ProviderType | 'All')}
            className="filter-select provider-filter"
            aria-label={t('remittance:filterProviderLabel')}
          >
            <option value="All">{t('trade:allProviders')}</option>
            {PROVIDER_OPTIONS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <button type="button" className="btn btn-primary" onClick={onAddNew}>
            {t('trade:addTrade')}
          </button>
        </div>
      </div>

      {yearTrades.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon-badge">
            <IconBarChart size={26} />
          </div>
          <p>
            {t('trade:noTrades')} {selectedYear}
          </p>
          <p className="empty-hint">{t('trade:noTradesHint')}</p>
          <button type="button" className="btn btn-primary" onClick={onAddNew}>
            {t('trade:addFirstTrade')}
          </button>
        </div>
      ) : sortedTrades.length === 0 ? (
        <div className="empty-state">
          <p>{t('trade:noMatchingTrades')}</p>
          {isFiltered && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>
              {t('common:clearFilters')}
            </button>
          )}
        </div>
      ) : (
        <div className="table-wrapper">
          <table className="trade-table">
            <thead>
              <tr>
                <th
                  className={`sortable${sortField === 'date' ? ' is-sorted' : ''}`}
                  aria-sort={
                    sortField === 'date' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'
                  }
                  onClick={() => handleSort('date')}
                >
                  {t('trade:colDate')} {sortField === 'date' ? (sortDir === 'asc' ? '▲' : '▼') : ''}
                </th>
                <th
                  className={`sortable${sortField === 'symbol' ? ' is-sorted' : ''}`}
                  aria-sort={
                    sortField === 'symbol'
                      ? sortDir === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                  onClick={() => handleSort('symbol')}
                >
                  {t('trade:colSymbol')}{' '}
                  {sortField === 'symbol' ? (sortDir === 'asc' ? '▲' : '▼') : ''}
                </th>
                <th>{t('trade:colType')}</th>
                <th className="num">{t('trade:colQty')}</th>
                <th
                  className={`num sortable${sortField === 'total' ? ' is-sorted' : ''}`}
                  aria-sort={
                    sortField === 'total'
                      ? sortDir === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                  onClick={() => handleSort('total')}
                >
                  {t('trade:colTotal')}{' '}
                  {sortField === 'total' ? (sortDir === 'asc' ? '▲' : '▼') : ''}
                </th>
                <th
                  className={`num sortable${sortField === 'gain' ? ' is-sorted' : ''}`}
                  aria-sort={
                    sortField === 'gain' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'
                  }
                  onClick={() => handleSort('gain')}
                >
                  {t('trade:colGain')} {sortField === 'gain' ? (sortDir === 'asc' ? '▲' : '▼') : ''}
                </th>
                <th className="num">{t('trade:colTaxable')}</th>
                <th style={{ textAlign: 'center' }}>{t('common:actions')}</th>
              </tr>
            </thead>
            <tbody>
              {sortedTrades.map((trade) => {
                const fees = totalFeesUSD(trade);
                const totalUSD = tradeTotalUSD(trade);
                const fallbackNote = isNotionalFromFallback(trade)
                  ? t('trade:totalFallbackNote', {
                      quantity: trade.quantity,
                      price: formatPriceUsd(trade.priceUSD, { thousands: false }),
                    })
                  : undefined;

                const gain = trade.type === 'SELL' ? gainMap.get(trade.id) : null;
                const yearAssessableTHB = gain ? computeYearAssessableTHB(gain, yearStr) : 0;
                const isExpanded = expandedId === trade.id;

                const isPending = pendingEntityKeys.includes(`trade:${trade.id}`);

                return (
                  <Fragment key={trade.id}>
                    <tr
                      className={`trade-row-clickable ${trade.type === 'SELL' ? 'row-sell' : 'row-buy'}${isPending ? ' row-pending-sync' : ''}`}
                      onClick={() => setExpandedId(isExpanded ? null : trade.id)}
                    >
                      <td>
                        <div className="cell-with-expand">
                          <button
                            type="button"
                            className="row-expand-btn"
                            aria-expanded={isExpanded}
                            aria-label={t('common:expandDetails')}
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedId(isExpanded ? null : trade.id);
                            }}
                          >
                            {isExpanded ? (
                              <IconChevronDown size={14} />
                            ) : (
                              <IconChevronRight size={14} />
                            )}
                          </button>
                          <span>{trade.date}</span>
                        </div>
                      </td>
                      <td>
                        <div className="cell-stack">
                          <span className="symbol-badge">
                            {trade.symbol}
                            {isPending && (
                              <span className="row-sync-pill" title={t('common:rowSyncingTooltip')}>
                                {t('common:rowSyncing')}
                              </span>
                            )}
                          </span>
                          <span className="cell-sub">{trade.provider}</span>
                        </div>
                      </td>
                      <td>
                        <span className={`trade-type-badge ${trade.type.toLowerCase()}`}>
                          {translateTradeType(trade.type)}
                        </span>
                      </td>
                      <td className="num">
                        <div className="cell-stack cell-stack-right">
                          <span>{trade.quantity}</span>
                          <span className="cell-sub">
                            @ {formatPriceUsd(trade.priceUSD, { thousands: false })}
                          </span>
                        </div>
                      </td>
                      <td className="num col-total">
                        <span
                          className={fallbackNote ? 'value-fallback' : undefined}
                          title={fallbackNote}
                        >
                          ${totalUSD.toFixed(2)}
                        </span>
                      </td>
                      <td className="num gain-cell">
                        {gain ? (
                          <span
                            className={`gain-indicator ${gain.gainUSD >= 0 ? 'gain-positive' : 'gain-negative'}`}
                          >
                            {formatUsd(gain.gainUSD, { showPlus: true, thousands: false })}
                          </span>
                        ) : (
                          <span className="gain-na">-</span>
                        )}
                      </td>
                      <td className="num gain-cell">
                        {gain && yearAssessableTHB > 0 ? (
                          <span className="gain-indicator gain-positive">
                            {formatGainIndicator(yearAssessableTHB)}
                          </span>
                        ) : gain && gain.gainUSD < 0 ? (
                          <span className="taxable-no" title={t('trade:taxableNo')}>
                            {t('trade:loss')}
                          </span>
                        ) : gain ? (
                          <span className="gain-na">{formatGainIndicator(0)}</span>
                        ) : (
                          <span className="gain-na">-</span>
                        )}
                      </td>
                      <td className="actions-cell">
                        <div className="action-buttons">
                          <button
                            type="button"
                            className="btn-icon btn-edit"
                            onClick={(e) => {
                              e.stopPropagation();
                              onEdit(trade);
                            }}
                            disabled={isPending}
                            title={isPending ? t('common:rowSyncingTooltip') : t('common:edit')}
                            aria-label={t('common:edit')}
                          >
                            <IconPencil size={15} />
                          </button>
                          <button
                            type="button"
                            className="btn-icon btn-delete"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDelete(trade.id);
                            }}
                            disabled={isPending}
                            title={
                              isPending
                                ? t('common:rowSyncingTooltip')
                                : (blockedDeleteReasonById.get(trade.id) ?? t('common:delete'))
                            }
                            aria-label={t('common:delete')}
                          >
                            <IconTrash size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                    {renderDetailRow(trade, fees, fallbackNote)}
                  </Fragment>
                );
              })}
            </tbody>
          </table>

          {/* Mobile Card View */}
          <div className="trade-cards">
            {sortedTrades.map((trade) => {
              const fees = totalFeesUSD(trade);
              const totalUSD = tradeTotalUSD(trade);
              const fallbackNote = isNotionalFromFallback(trade)
                ? t('trade:totalFallbackNote', {
                    quantity: trade.quantity,
                    price: formatPriceUsd(trade.priceUSD, { thousands: false }),
                  })
                : undefined;

              const gain = trade.type === 'SELL' ? gainMap.get(trade.id) : null;
              const yearAssessableTHB = gain ? computeYearAssessableTHB(gain, yearStr) : 0;
              const isPending = pendingEntityKeys.includes(`trade:${trade.id}`);

              return (
                <div
                  key={trade.id}
                  className={`trade-card ${trade.type === 'SELL' ? 'card-sell' : 'card-buy'}${isPending ? ' row-pending-sync' : ''}`}
                >
                  <div className="trade-card-header">
                    <span className="symbol-badge">
                      {trade.symbol}
                      {isPending && (
                        <span className="row-sync-pill" title={t('common:rowSyncingTooltip')}>
                          {t('common:rowSyncing')}
                        </span>
                      )}
                    </span>
                    <span className={`trade-type-badge ${trade.type.toLowerCase()}`}>
                      {translateTradeType(trade.type)}
                    </span>
                    <span className="trade-card-provider">{trade.provider}</span>
                    <div className="trade-card-actions">
                      <button
                        type="button"
                        className="btn-icon btn-edit"
                        onClick={() => onEdit(trade)}
                        disabled={isPending}
                        title={isPending ? t('common:rowSyncingTooltip') : t('common:edit')}
                        aria-label={t('common:edit')}
                      >
                        <IconPencil size={15} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon btn-delete"
                        onClick={() => onDelete(trade.id)}
                        disabled={isPending}
                        title={
                          isPending
                            ? t('common:rowSyncingTooltip')
                            : (blockedDeleteReasonById.get(trade.id) ?? t('common:delete'))
                        }
                        aria-label={t('common:delete')}
                      >
                        <IconTrash size={15} />
                      </button>
                    </div>
                  </div>
                  <div className="trade-card-body">
                    <div className="trade-card-row">
                      <span className="card-label">{t('trade:colDate')}</span>
                      <span className="card-value">{trade.date}</span>
                    </div>
                    <div className="trade-card-row">
                      <span className="card-label">{t('trade:colQty')}</span>
                      <span className="card-value">
                        {trade.quantity} × {formatPriceUsd(trade.priceUSD, { thousands: false })}
                      </span>
                    </div>
                    <div className="trade-card-row">
                      <span className="card-label">{t('trade:colTotal')}</span>
                      <span
                        className={`card-value ${fallbackNote ? 'value-fallback' : ''}`}
                        title={fallbackNote}
                      >
                        ${totalUSD.toFixed(2)}
                      </span>
                    </div>
                    {gain && (
                      <>
                        <div className="trade-card-row">
                          <span className="card-label">{t('trade:gainLabel')}</span>
                          <span
                            className={`card-value ${gain.gainUSD >= 0 ? 'gain-positive' : 'gain-negative'}`}
                          >
                            {formatUsd(gain.gainUSD, { showPlus: true, thousands: false })}
                          </span>
                        </div>
                        <div className="trade-card-row">
                          <span className="card-label">{t('trade:taxableLabel')}</span>
                          <span
                            className={`card-value ${yearAssessableTHB > 0 ? 'gain-positive' : gain.gainUSD < 0 ? 'gain-negative' : ''}`}
                          >
                            {yearAssessableTHB > 0
                              ? formatGainIndicator(yearAssessableTHB)
                              : gain.gainUSD < 0
                                ? t('trade:loss')
                                : formatGainIndicator(0)}
                          </span>
                        </div>
                      </>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost mobile-expand-btn"
                      aria-expanded={expandedId === trade.id}
                      onClick={() => setExpandedId(expandedId === trade.id ? null : trade.id)}
                      style={{ marginTop: '8px', width: '100%' }}
                    >
                      {expandedId === trade.id ? '▼ ' : '▶ '}
                      {t('trade:mobileDetails')}
                    </button>
                    {expandedId === trade.id && (
                      <div className="mobile-trade-detail">
                        <div className="trade-card-row">
                          <span className="card-label">
                            {trade.grossAmountUSD !== undefined
                              ? t('trade:detailGrossSlip')
                              : t('trade:detailGrossDerived')}
                          </span>
                          <span className={`card-value ${fallbackNote ? 'value-fallback' : ''}`}>
                            ${(trade.grossAmountUSD ?? trade.quantity * trade.priceUSD).toFixed(2)}
                          </span>
                        </div>
                        <div className="trade-card-row">
                          <span className="card-label">{t('trade:formFee')}</span>
                          <span className="card-value">
                            ${(trade.commissionUSD ?? 0).toFixed(2)}
                          </span>
                        </div>
                        <div className="trade-card-row">
                          <span className="card-label">{t('trade:formVat')}</span>
                          <span className="card-value">${(trade.vatUSD ?? 0).toFixed(2)}</span>
                        </div>
                        <div className="trade-card-row">
                          <span className="card-label">{t('trade:formExchangeFee')}</span>
                          <span className="card-value">
                            ${(trade.exchangeFeeUSD ?? 0).toFixed(2)}
                          </span>
                        </div>
                        {(trade.type === 'SELL' || (trade.tafFeeUSD ?? 0) > 0) && (
                          <div className="trade-card-row">
                            <span className="card-label">{t('trade:formTafFee')}</span>
                            <span className="card-value">${(trade.tafFeeUSD ?? 0).toFixed(2)}</span>
                          </div>
                        )}
                        {(trade.commissionRebateUSD ?? 0) > 0 && (
                          <div className="trade-card-row">
                            <span className="card-label">{t('trade:formRebate')}</span>
                            <span className="card-value">
                              -${(trade.commissionRebateUSD ?? 0).toFixed(2)}
                            </span>
                          </div>
                        )}
                        <div className="trade-card-row">
                          <span className="card-label">{t('trade:colTotalFees')}</span>
                          <span className="card-value">${fees.toFixed(2)}</span>
                        </div>
                        {(trade.notes || fallbackNote) && (
                          <div className="trade-detail-notes">
                            {trade.notes && (
                              <div>
                                <strong>{t('trade:detailNotes')}:</strong> {trade.notes}
                              </div>
                            )}
                            {fallbackNote && <div className="value-fallback">{fallbackNote}</div>}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
