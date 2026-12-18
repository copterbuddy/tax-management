import './remittances.css';
import { Fragment, useEffect, useState } from 'react';
import type { ProviderType, RealizedGainResult, RemittanceRecord } from '@tax/domain';
import { PROVIDER_OPTIONS } from '@/shared/config/constants';
import { useTranslation } from 'react-i18next';
import { formatAmount, formatFxRate } from '@/shared/lib/format';
import { DocRefDialog } from '@/features/remittances';
import {
  computeTaxYearJourney,
  computeYearRemittanceBreakdowns,
  type RemittanceTaxBreakdown,
  type TaxYearJourneySummary,
} from '@tax/domain';
import { MonthlyRemittanceChart } from '@/features/remittances';
import { TaxSplitBar } from '@/features/remittances';
import { RemitTracePane } from '@/features/remittances';
import {
  IconChevronDown,
  IconChevronRight,
  IconLandmark,
  IconPaperclip,
  IconPencil,
  IconSearch,
  IconTrash,
} from '@/shared/ui/Icons';

interface RemittanceLogProps {
  gains: RealizedGainResult[];
  selectedYear: number;
  onRecordRemit: () => void;
  onEditRemittance: (remittance: RemittanceRecord) => void;
  onDeleteRemittance: (remittance: RemittanceRecord) => void;
  onSetDocRef: (sellTradeId: string, remittanceId: string, docRef?: string) => void;
  pendingEntityKeys?: string[];
  /** Precomputed by the Dashboard; recomputed from `gains` when omitted. */
  breakdowns?: RemittanceTaxBreakdown[];
  /** Precomputed by the Dashboard; recomputed from `gains` when omitted. */
  journey?: TaxYearJourneySummary;
}

type RemitSortField = 'date' | 'symbol' | 'amountTHB' | 'taxableTHB';

export function RemittanceLog({
  gains,
  selectedYear,
  onRecordRemit,
  onEditRemittance,
  onDeleteRemittance,
  onSetDocRef,
  pendingEntityKeys = [],
  breakdowns,
  journey,
}: RemittanceLogProps) {
  const { t } = useTranslation();
  const [searchQuery, setSearchQuery] = useState('');
  const [providerFilter, setProviderFilter] = useState<ProviderType | 'All'>('All');
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const [sortField, setSortField] = useState<RemitSortField>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [expandedTrace, setExpandedTrace] = useState<Set<string>>(new Set());
  const [docTarget, setDocTarget] = useState<{
    sellTradeId: string;
    remittanceId: string;
    label: string;
    value?: string;
  } | null>(null);

  useEffect(() => {
    setSearchQuery('');
    setProviderFilter('All');
    setSelectedMonth(null);
    setExpandedTrace(new Set());
  }, [selectedYear]);

  const handleSort = (field: RemitSortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  // Each remittance with its clamped tax split (losses never go below ฿0.00, §40(4)(g)).
  const yearRemittances = (breakdowns ?? computeYearRemittanceBreakdowns(gains, selectedYear)).map(
    (b) => ({
      ...b,
      id: b.remittanceId,
      taxableTHB: b.assessableIncomeTHB,
    }),
  );
  const resolvedJourney = journey ?? computeTaxYearJourney(gains, selectedYear);

  const toggleTrace = (id: string) =>
    setExpandedTrace((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredRemittances = yearRemittances.filter((r) => {
    if (selectedMonth !== null && Number(r.remitDate.slice(5, 7)) !== selectedMonth) return false;
    if (providerFilter !== 'All' && r.provider !== providerFilter) return false;
    if (normalizedQuery) {
      const symbolMatch = r.symbol.toLowerCase().includes(normalizedQuery);
      const notesMatch = (r.notes ?? '').toLowerCase().includes(normalizedQuery);
      if (!symbolMatch && !notesMatch) return false;
    }
    return true;
  });

  const sortedRemittances = [...filteredRemittances].sort((a, b) => {
    let cmp: number;
    if (sortField === 'date') {
      cmp = a.remitDate.localeCompare(b.remitDate);
    } else if (sortField === 'symbol') {
      cmp = a.symbol.localeCompare(b.symbol);
    } else if (sortField === 'amountTHB') {
      cmp = a.amountTHB - b.amountTHB;
    } else {
      cmp = (a.unapplied ? 0 : a.taxableTHB) - (b.unapplied ? 0 : b.taxableTHB);
    }
    if (cmp === 0) {
      cmp = a.remitDate.localeCompare(b.remitDate);
    }
    return sortDir === 'asc' ? cmp : -cmp;
  });

  // Flagged records stay listed so they can be corrected, but they never count toward a total —
  // the engine excludes them too, so the footer and summary card banner must agree with the tax-year figures.
  const countedRemittances = sortedRemittances.filter((r) => r.unapplied !== true);

  const totalRemitted = countedRemittances.reduce((s, r) => s + r.amountUSD, 0);
  const totalRemittedTHB = countedRemittances.reduce((s, r) => s + r.amountTHB, 0);
  const totalTaxable = countedRemittances.reduce((s, r) => s + r.taxableTHB, 0);
  const isFiltered =
    providerFilter !== 'All' || normalizedQuery.length > 0 || selectedMonth !== null;

  const toRemitRecord = (r: (typeof sortedRemittances)[number]): RemittanceRecord => ({
    id: r.id,
    sellTradeId: r.sellTradeId,
    amountUSD: r.amountUSD,
    remitDate: r.remitDate,
    fxRateTHB: r.fxRateTHB,
    notes: r.notes,
    ...(r.docRef ? { docRef: r.docRef } : {}),
    unapplied: r.unapplied || undefined,
  });

  const clearFilters = () => {
    setSearchQuery('');
    setProviderFilter('All');
    setSelectedMonth(null);
  };

  const fmtTHB = (val: number) => formatAmount(val);

  const renderSortIndicator = (field: RemitSortField) =>
    sortField === field ? (sortDir === 'asc' ? ' ▲' : ' ▼') : '';

  const ariaSortFor = (field: RemitSortField): 'ascending' | 'descending' | 'none' =>
    sortField === field ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none';

  return (
    <div className="trades-tab">
      <div className="trade-table-section">
        <div className="trade-table-header">
          <div className="trade-table-title">
            <h2>
              {t('remittance:remittanceLog')} — {selectedYear}
            </h2>
            <span className="trade-count">
              {yearRemittances.length} {t('remittance:remittanceCount')}
              {isFiltered && ` · ${filteredRemittances.length}`}
            </span>
          </div>
          <div className="trade-table-controls">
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
            <select
              className="filter-select provider-filter"
              value={providerFilter}
              onChange={(e) => setProviderFilter(e.target.value as ProviderType | 'All')}
              aria-label={t('remittance:filterProviderLabel')}
            >
              <option value="All">{t('trade:allProviders')}</option>
              {PROVIDER_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <button type="button" className="btn btn-primary" onClick={onRecordRemit}>
              {t('remittance:recordRemit')}
            </button>
          </div>
        </div>

        <MonthlyRemittanceChart
          journey={resolvedJourney}
          selectedMonth={selectedMonth}
          onSelectMonth={setSelectedMonth}
        />

        {selectedMonth !== null && (
          <div className="month-filter-bar">
            <span className="month-filter-chip">
              {t('remittance:monthlyActiveFilter', { month: selectedMonth, year: selectedYear })}
            </span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>
              {t('common:clearFilters')}
            </button>
          </div>
        )}

        {yearRemittances.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon-badge">
              <IconLandmark size={26} />
            </div>
            <p>
              {t('remittance:noRemittances')} {selectedYear}
            </p>
            <p className="empty-hint">{t('remittance:noRemittancesHint')}</p>
            <button type="button" className="btn btn-primary" onClick={onRecordRemit}>
              {t('remittance:recordRemit')}
            </button>
          </div>
        ) : sortedRemittances.length === 0 ? (
          <div className="empty-state">
            <p>{t('remittance:noMatchingRemittances')}</p>
            {isFiltered && selectedMonth === null && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>
                {t('common:clearFilters')}
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="table-wrapper">
              <table className="trade-table remit-log-table">
                <thead>
                  <tr>
                    <th
                      className={`sortable${sortField === 'date' ? ' is-sorted' : ''}`}
                      aria-sort={ariaSortFor('date')}
                      onClick={() => handleSort('date')}
                    >
                      {t('remittance:colRemitDate')}
                      {renderSortIndicator('date')}
                    </th>
                    <th
                      className={`sortable${sortField === 'symbol' ? ' is-sorted' : ''}`}
                      aria-sort={ariaSortFor('symbol')}
                      onClick={() => handleSort('symbol')}
                    >
                      {t('remittance:colSymbol')}
                      {renderSortIndicator('symbol')}
                    </th>
                    <th className="num">{t('remittance:colAmount')}</th>
                    <th
                      className={`num sortable${sortField === 'amountTHB' ? ' is-sorted' : ''}`}
                      aria-sort={ariaSortFor('amountTHB')}
                      onClick={() => handleSort('amountTHB')}
                    >
                      {t('remittance:colAmountTHB')}
                      {renderSortIndicator('amountTHB')}
                    </th>
                    <th className="num col-tablet-hide">{t('remittance:colGainPercent')}</th>
                    <th
                      className={`num sortable${sortField === 'taxableTHB' ? ' is-sorted' : ''}`}
                      aria-sort={ariaSortFor('taxableTHB')}
                      onClick={() => handleSort('taxableTHB')}
                    >
                      {t('remittance:colTaxable')}
                      {renderSortIndicator('taxableTHB')}
                    </th>
                    <th>{t('remittance:colTaxSplit')}</th>
                    <th>{t('remittance:colNotes')}</th>
                    <th style={{ textAlign: 'center' }}>{t('remittance:colActions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedRemittances.map((r) => {
                    const isPending = pendingEntityKeys.includes(`remit:${r.id}`);
                    const showSoldYearChip =
                      Number(r.sellDate.slice(0, 4)) < Number(r.remitDate.slice(0, 4));
                    return (
                      <Fragment key={r.id}>
                        <tr className={r.unapplied ? 'remittance-row-unapplied' : undefined}>
                          <td>
                            {r.remitDate}
                            {showSoldYearChip && (
                              <span
                                className="sold-year-chip"
                                title={t('remittance:soldYearChipTitle')}
                              >
                                {t('remittance:soldYearChip', { year: r.sellDate.slice(0, 4) })}
                              </span>
                            )}
                            {r.unapplied && (
                              <span
                                className="unapplied-badge"
                                title={t('remittance:unappliedReason')}
                              >
                                {t('remittance:unappliedMarker')}
                              </span>
                            )}
                          </td>
                          <td>
                            <div className="cell-stack">
                              <span className="symbol-badge">{r.symbol}</span>
                              <span className="cell-sub">{r.provider}</span>
                            </div>
                          </td>
                          <td className="num">
                            ${r.amountUSD.toFixed(2)}
                            {r.unapplied && (
                              <div className="unapplied-reason">
                                {t('remittance:unappliedReason')}
                              </div>
                            )}
                          </td>
                          <td className="num">
                            <div className="cell-stack cell-stack-right">
                              <span>฿{fmtTHB(r.amountTHB)}</span>
                              <span className="cell-sub">@ {formatFxRate(r.fxRateTHB)}</span>
                            </div>
                          </td>
                          <td className="num col-tablet-hide">
                            {(r.gainPercent * 100).toFixed(1)}%
                          </td>
                          <td className="num gain-cell">
                            {r.unapplied ? (
                              <span className="gain-indicator">—</span>
                            ) : (
                              <span
                                className={`gain-indicator${r.outcome === 'gain' ? ' gain-positive' : ''}`}
                              >
                                ฿{fmtTHB(r.taxableTHB)}
                              </span>
                            )}
                          </td>
                          <td className="remit-split-cell">
                            <TaxSplitBar
                              outcome={r.outcome}
                              taxableShareRatio={r.taxableShareRatio}
                              assessableTHB={r.assessableIncomeTHB}
                              principalTHB={r.taxFreePrincipalTHB}
                            />
                          </td>
                          <td>{r.notes || '-'}</td>
                          <td className="actions-cell">
                            <div className="action-buttons">
                              {isPending && (
                                <span className="row-sync-pill">{t('common:rowSyncing')}</span>
                              )}
                              <button
                                type="button"
                                className="btn-icon remit-trace-toggle"
                                aria-expanded={expandedTrace.has(r.id)}
                                onClick={() => toggleTrace(r.id)}
                                title={
                                  expandedTrace.has(r.id)
                                    ? t('remittance:traceHide')
                                    : t('remittance:traceShow')
                                }
                                aria-label={
                                  expandedTrace.has(r.id)
                                    ? t('remittance:traceHide')
                                    : t('remittance:traceShow')
                                }
                              >
                                {expandedTrace.has(r.id) ? (
                                  <IconChevronDown size={15} />
                                ) : (
                                  <IconChevronRight size={15} />
                                )}
                              </button>
                              <button
                                type="button"
                                className={`btn-icon doc-link${r.docRef ? ' has-doc' : ''}`}
                                disabled={isPending}
                                onClick={() =>
                                  setDocTarget({
                                    sellTradeId: r.sellTradeId,
                                    remittanceId: r.id,
                                    label: `${r.symbol} · ${r.remitDate}`,
                                    value: r.docRef,
                                  })
                                }
                                title={
                                  r.docRef ? t('remittance:docAttached') : t('remittance:docAttach')
                                }
                                aria-label={
                                  r.docRef ? t('remittance:docAttached') : t('remittance:docAttach')
                                }
                              >
                                <IconPaperclip size={15} />
                              </button>
                              <button
                                type="button"
                                className="btn-icon btn-edit"
                                disabled={isPending}
                                onClick={() => onEditRemittance(toRemitRecord(r))}
                                title={t('remittance:editRemit')}
                                aria-label={t('remittance:editRemit')}
                              >
                                <IconPencil size={15} />
                              </button>
                              <button
                                type="button"
                                className="btn-icon btn-delete"
                                disabled={isPending}
                                onClick={() => onDeleteRemittance(toRemitRecord(r))}
                                title={t('remittance:deleteRemit')}
                                aria-label={t('remittance:deleteRemit')}
                              >
                                <IconTrash size={15} />
                              </button>
                            </div>
                          </td>
                        </tr>
                        {expandedTrace.has(r.id) && (
                          <tr className="remit-trace-row">
                            <td colSpan={9}>
                              <RemitTracePane breakdown={r} />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="summary-row">
                    <td colSpan={2}>
                      <strong>
                        {t('common:total')} ({countedRemittances.length}{' '}
                        {t('remittance:remittanceCount')})
                      </strong>
                    </td>
                    <td className="num">
                      <strong>${totalRemitted.toFixed(2)}</strong>
                    </td>
                    <td className="num">
                      <strong>฿{fmtTHB(totalRemittedTHB)}</strong>
                    </td>
                    <td className="col-tablet-hide"></td>
                    <td className="num gain-cell">
                      <span className="gain-indicator gain-positive">
                        <strong>฿{fmtTHB(totalTaxable)}</strong>
                      </span>
                    </td>
                    <td></td>
                    <td></td>
                    <td></td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Paired Mobile Card View */}
            <div className="trade-cards">
              <div className="remit-cards-summary">
                <div className="remit-cards-summary-title">
                  {t('common:total')} ({countedRemittances.length} {t('remittance:remittanceCount')}
                  )
                </div>
                <div className="remit-cards-summary-metrics mono">
                  <span>${totalRemitted.toFixed(2)}</span>
                  <span>฿{fmtTHB(totalRemittedTHB)}</span>
                  <span className="gain-positive">฿{fmtTHB(totalTaxable)}</span>
                </div>
              </div>

              {sortedRemittances.map((r) => {
                const isPending = pendingEntityKeys.includes(`remit:${r.id}`);
                const showSoldYearChip =
                  Number(r.sellDate.slice(0, 4)) < Number(r.remitDate.slice(0, 4));
                return (
                  <div
                    key={r.id}
                    className={`trade-card${r.unapplied ? ' remittance-row-unapplied' : ''}${isPending ? ' row-pending-sync' : ''}`}
                  >
                    <div className="trade-card-header">
                      <span className="symbol-badge">
                        {r.symbol}
                        {r.unapplied && (
                          <span className="unapplied-badge" title={t('remittance:unappliedReason')}>
                            {t('remittance:unappliedMarker')}
                          </span>
                        )}
                        {isPending && (
                          <span className="row-sync-pill" title={t('common:rowSyncingTooltip')}>
                            {t('common:rowSyncing')}
                          </span>
                        )}
                      </span>
                      <span className="trade-card-provider">{r.provider}</span>
                      <div className="action-buttons">
                        <button
                          type="button"
                          className={`btn-icon doc-link${r.docRef ? ' has-doc' : ''}`}
                          disabled={isPending}
                          onClick={() =>
                            setDocTarget({
                              sellTradeId: r.sellTradeId,
                              remittanceId: r.id,
                              label: `${r.symbol} · ${r.remitDate}`,
                              value: r.docRef,
                            })
                          }
                          title={r.docRef ? t('remittance:docAttached') : t('remittance:docAttach')}
                          aria-label={
                            r.docRef ? t('remittance:docAttached') : t('remittance:docAttach')
                          }
                        >
                          <IconPaperclip size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon btn-edit"
                          disabled={isPending}
                          onClick={() => onEditRemittance(toRemitRecord(r))}
                          title={t('remittance:editRemit')}
                          aria-label={t('remittance:editRemit')}
                        >
                          <IconPencil size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon btn-delete"
                          disabled={isPending}
                          onClick={() => onDeleteRemittance(toRemitRecord(r))}
                          title={t('remittance:deleteRemit')}
                          aria-label={t('remittance:deleteRemit')}
                        >
                          <IconTrash size={15} />
                        </button>
                      </div>
                    </div>
                    <div className="trade-card-body">
                      <div className="trade-card-row">
                        <span className="card-label">{t('remittance:colRemitDate')}</span>
                        <span className="card-value">
                          {r.remitDate}
                          {showSoldYearChip && (
                            <span
                              className="sold-year-chip"
                              title={t('remittance:soldYearChipTitle')}
                            >
                              {t('remittance:soldYearChip', { year: r.sellDate.slice(0, 4) })}
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="trade-card-row">
                        <span className="card-label">{t('remittance:colAmount')}</span>
                        <span className="card-value mono">${r.amountUSD.toFixed(2)}</span>
                      </div>
                      <div className="trade-card-row">
                        <span className="card-label">{t('remittance:colAmountTHB')}</span>
                        <span className="card-value mono">
                          ฿{fmtTHB(r.amountTHB)} (@ {formatFxRate(r.fxRateTHB)})
                        </span>
                      </div>
                      <div className="trade-card-row">
                        <span className="card-label">{t('remittance:colGainPercent')}</span>
                        <span className="card-value mono">{(r.gainPercent * 100).toFixed(1)}%</span>
                      </div>
                      <div className="trade-card-row">
                        <span className="card-label">{t('remittance:colTaxable')}</span>
                        <span
                          className={`card-value mono${r.outcome === 'gain' ? ' gain-positive' : ''}`}
                        >
                          {r.unapplied ? '—' : `฿${fmtTHB(r.taxableTHB)}`}
                        </span>
                      </div>
                      <div className="trade-card-row remit-card-split">
                        <TaxSplitBar
                          outcome={r.outcome}
                          taxableShareRatio={r.taxableShareRatio}
                          assessableTHB={r.assessableIncomeTHB}
                          principalTHB={r.taxFreePrincipalTHB}
                        />
                      </div>
                      <button
                        type="button"
                        className="btn btn-link remit-trace-toggle"
                        aria-expanded={expandedTrace.has(r.id)}
                        onClick={() => toggleTrace(r.id)}
                      >
                        {expandedTrace.has(r.id)
                          ? t('remittance:traceHide')
                          : t('remittance:traceShow')}
                      </button>
                      {expandedTrace.has(r.id) && <RemitTracePane breakdown={r} />}
                      {r.notes && (
                        <div className="trade-card-row">
                          <span className="card-label">{t('remittance:colNotes')}</span>
                          <span className="card-value">{r.notes}</span>
                        </div>
                      )}
                      {r.unapplied && (
                        <div className="unapplied-reason">{t('remittance:unappliedReason')}</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {docTarget && (
        <DocRefDialog
          subject={docTarget.label}
          value={docTarget.value}
          onSave={(docRef) => {
            onSetDocRef(docTarget.sellTradeId, docTarget.remittanceId, docRef ?? undefined);
            setDocTarget(null);
          }}
          onClose={() => setDocTarget(null)}
        />
      )}
    </div>
  );
}
