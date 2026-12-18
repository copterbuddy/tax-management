import './dividends.css';
// ─── Dividend Tab ───────────────────────────────────────────────────────────
// Main content for the Dividend tab in Dashboard.
// Shows KPI cards, toolbar filters, 8-column responsive dividend table, and paired mobile cards.

import { formatAmount } from '@/shared/lib/format';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatFxRate } from '@/shared/lib/format';
import type { DividendRecord } from '@tax/domain';
import { MONEY_TOLERANCE_USD } from '@/shared/config/constants';
import { KpiCard } from '@/shared/ui/KpiCard';
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog';
import { DocRefDialog } from '@/features/remittances';
import {
  IconChevronDown,
  IconChevronRight,
  IconClock,
  IconCoins,
  IconPaperclip,
  IconPencil,
  IconReceipt,
  IconSearch,
  IconTrash,
  IconWallet,
} from '@/shared/ui/Icons';

interface DividendTabProps {
  dividends: DividendRecord[];
  displayYear: number;
  summary: {
    totalGrossUSD: number;
    totalWhtUSD: number;
    totalRemittedUSD: number;
    totalReportableIncomeTHB: number;
    totalWhtCreditTHB: number;
    totalGrossEquivalentTHB: number;
    totalUnremittedUSD: number;
    recordCount: number;
    remittedCount: number;
  } | null;
  onAdd: () => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onRemit: (id: string) => void;
  onDeleteRemittance: (dividendId: string, remittanceId: string) => void;
  onSetRemittanceDocRef: (dividendId: string, remittanceId: string, docRef?: string) => void;
  pendingEntityKeys?: string[];
}

type DivSortField = 'date' | 'symbol' | 'netUSD' | 'reportableTHB';

export function DividendTab({
  dividends,
  displayYear,
  summary,
  onAdd,
  onEdit,
  onDelete,
  onRemit,
  onDeleteRemittance,
  onSetRemittanceDocRef,
  pendingEntityKeys = [],
}: DividendTabProps) {
  const { t } = useTranslation();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'REMITTED' | 'PARTIAL' | 'UNREMITTED'>(
    'ALL',
  );
  const [sortField, setSortField] = useState<DivSortField>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [deleteRemitConfirm, setDeleteRemitConfirm] = useState<{
    dividendId: string;
    remittanceId: string;
  } | null>(null);
  const [docTarget, setDocTarget] = useState<{
    dividendId: string;
    remittanceId: string;
    label: string;
    value?: string;
  } | null>(null);

  useEffect(() => {
    setSearchQuery('');
    setStatusFilter('ALL');
    setExpandedId(null);
  }, [displayYear]);

  const handleSort = (field: DivSortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  // ─── Filter by year ─────────────────────────────────────────────────

  const filteredDividends = useMemo(() => {
    return dividends.filter((record) => {
      // Show if has remittances in this year, or if unremitted/partially remitted from current or prior years
      const hasRemitThisYear = record.remittances.some((r) =>
        r.remitDate.startsWith(String(displayYear)),
      );
      const hasRemaining =
        record.remainingToRemitUSD > MONEY_TOLERANCE_USD &&
        Number(record.date.slice(0, 4)) <= displayYear;
      const isUnremittedInYear =
        record.remittances.length === 0 && record.date.startsWith(String(displayYear));
      return hasRemitThisYear || hasRemaining || isUnremittedInYear;
    });
  }, [dividends, displayYear]);

  const unremittedCount = useMemo(
    () => dividends.filter((record) => record.remainingToRemitUSD > MONEY_TOLERANCE_USD).length,
    [dividends],
  );

  const getYearRemittances = (record: DividendRecord) =>
    record.remittances.filter((r) => r.remitDate.startsWith(String(displayYear)));

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleDividends = useMemo(() => {
    const filtered = filteredDividends.filter((record) => {
      if (statusFilter === 'REMITTED' && record.remainingToRemitUSD > 0) return false;
      if (
        statusFilter === 'PARTIAL' &&
        !(record.totalRemittedUSD > 0 && record.remainingToRemitUSD > 0)
      )
        return false;
      if (statusFilter === 'UNREMITTED' && record.totalRemittedUSD > 0) return false;
      if (normalizedQuery) {
        const symMatch = record.symbol.toLowerCase().includes(normalizedQuery);
        const notesMatch = (record.notes ?? '').toLowerCase().includes(normalizedQuery);
        if (!symMatch && !notesMatch) return false;
      }
      return true;
    });

    const yearStr = String(displayYear);
    const reportableTotalFor = (rec: DividendRecord) =>
      rec.remittances
        .filter((r) => r.remitDate.startsWith(yearStr))
        .reduce((s, r) => s + r.reportableIncomeTHB + r.whtCreditTHB, 0);

    return [...filtered].sort((a, b) => {
      let cmp: number;
      if (sortField === 'date') {
        cmp = a.date.localeCompare(b.date);
      } else if (sortField === 'symbol') {
        cmp = a.symbol.localeCompare(b.symbol);
      } else if (sortField === 'netUSD') {
        cmp = a.netAmountUSD - b.netAmountUSD;
      } else {
        cmp = reportableTotalFor(a) - reportableTotalFor(b);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [filteredDividends, statusFilter, normalizedQuery, sortField, sortDir, displayYear]);
  const isFiltered = statusFilter !== 'ALL' || normalizedQuery.length > 0;

  // ─── Empty state ────────────────────────────────────────────────────

  if (dividends.length === 0) {
    return (
      <div className="trades-tab">
        <div className="trade-table-section">
          <div className="trade-table-header">
            <div className="trade-table-title">
              <h2>{t('dividend:tabDividends')}</h2>
            </div>
            <button type="button" className="btn btn-primary" onClick={onAdd}>
              {t('dividend:addDividend')}
            </button>
          </div>
          <div className="empty-state">
            <div className="empty-icon-badge">
              <IconCoins size={26} />
            </div>
            <div className="empty-state-title">{t('dividend:noDividends')}</div>
            <div className="empty-state-desc">{t('dividend:noDividendsHint')}</div>
            <button type="button" className="btn btn-primary" onClick={onAdd}>
              {t('dividend:addDividend')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (filteredDividends.length === 0) {
    return (
      <div className="trades-tab">
        <div className="trade-table-section">
          <div className="trade-table-header">
            <div className="trade-table-title">
              <h2>{t('dividend:tabDividends')}</h2>
            </div>
            <button type="button" className="btn btn-primary" onClick={onAdd}>
              {t('dividend:addDividend')}
            </button>
          </div>
          <div className="empty-state">
            <div className="empty-icon-badge">
              <IconSearch size={26} />
            </div>
            <div className="empty-state-title">
              {t('dividend:noDividendsYear')} {displayYear}
            </div>
            <div className="empty-state-desc">{t('dividend:noDividendsYearHint')}</div>
          </div>
        </div>
      </div>
    );
  }

  // ─── Status helpers ─────────────────────────────────────────────────

  const getStatusBadge = (record: DividendRecord) => {
    if (record.remainingToRemitUSD <= 0) {
      return <span className="badge badge-success">{t('dividend:statusRemitted')}</span>;
    }
    if (record.totalRemittedUSD > 0) {
      return <span className="badge badge-warning">{t('dividend:statusPartial')}</span>;
    }
    return <span className="badge badge-neutral">{t('dividend:statusNotRemitted')}</span>;
  };

  const countryFlag = (country: DividendRecord['country']) =>
    country === 'US' ? '🇺🇸' : country === 'UK' ? '🇬🇧' : country === 'SG' ? '🇸🇬' : '🌏';

  const isDividendPending = (dividendId: string) =>
    pendingEntityKeys.includes(`dividend:${dividendId}`);

  const isRemitPending = (dividendId: string, remitId: string) =>
    isDividendPending(dividendId) || pendingEntityKeys.includes(`dividendRemit:${remitId}`);

  // ─── Number formatter ───────────────────────────────────────────────

  const fmtUSD = (n: number) => formatAmount(n);

  const fmtTHB = (n: number) => formatAmount(n);

  const renderSortIndicator = (field: DivSortField) =>
    sortField === field ? (sortDir === 'asc' ? ' ▲' : ' ▼') : '';

  const ariaSortFor = (field: DivSortField): 'ascending' | 'descending' | 'none' =>
    sortField === field ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none';

  // ─── Render remittance history (expanded) ───────────────────────────

  const renderRemittanceHistory = (record: DividendRecord) => {
    if (expandedId !== record.id || record.remittances.length === 0) return null;

    return (
      <tr className="remittance-history-row">
        <td colSpan={8}>
          <div className="remittance-history-pane">
            <div className="remittance-history-title">
              {t('dividend:remitHistory')} ({record.remittances.length}{' '}
              {t('dividend:remitRecorded')})
            </div>
            <table className="remittance-history-table">
              <thead>
                <tr>
                  <th>{t('dividend:remitColDate')}</th>
                  <th style={{ textAlign: 'right' }}>{t('dividend:remitColAmount')}</th>
                  <th style={{ textAlign: 'right' }}>{t('dividend:remitColFx')}</th>
                  <th style={{ textAlign: 'right' }}>{t('dividend:remitColReportable')}</th>
                  <th style={{ textAlign: 'right' }}>{t('dividend:remitColCredit')}</th>
                  <th style={{ textAlign: 'center' }}></th>
                </tr>
              </thead>
              <tbody>
                {record.remittances.map((remit) => {
                  const remitPending = isRemitPending(record.id, remit.id);
                  const remitYear = remit.remitDate.slice(0, 4);
                  const isOtherYear = remitYear !== String(displayYear);
                  const grossTHB = remit.reportableIncomeTHB + remit.whtCreditTHB;
                  return (
                    <tr key={remit.id}>
                      <td>
                        <span>{remit.remitDate}</span>
                        {isOtherYear && (
                          <span className="badge badge-neutral" style={{ marginLeft: '0.4rem' }}>
                            [{remitYear}]
                          </span>
                        )}
                      </td>
                      <td className="mono" style={{ textAlign: 'right' }}>
                        ${fmtUSD(remit.amountUSD)}
                      </td>
                      <td className="mono" style={{ textAlign: 'right' }}>
                        {formatFxRate(remit.remitFxRate)}
                      </td>
                      <td
                        className="mono"
                        style={{ textAlign: 'right', color: 'var(--color-primary)' }}
                      >
                        <div>฿{fmtTHB(grossTHB)}</div>
                        {remit.whtCreditTHB > 0 && (
                          <small
                            style={{
                              color: 'var(--color-text-tertiary)',
                              display: 'block',
                              fontSize: 'var(--text-xs)',
                            }}
                          >
                            {t('dividend:remitPreviewReceived')}: ฿
                            {fmtTHB(remit.reportableIncomeTHB)}
                          </small>
                        )}
                      </td>
                      <td
                        className="mono"
                        style={{ textAlign: 'right', color: 'var(--color-success)' }}
                      >
                        ฿{fmtTHB(remit.whtCreditTHB)}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <button
                          type="button"
                          className={`btn-icon doc-link${remit.docRef ? ' has-doc' : ''}`}
                          disabled={remitPending}
                          onClick={() =>
                            setDocTarget({
                              dividendId: record.id,
                              remittanceId: remit.id,
                              label: `${record.symbol} · ${remit.remitDate}`,
                              value: remit.docRef,
                            })
                          }
                          title={
                            remit.docRef ? t('remittance:docAttached') : t('remittance:docAttach')
                          }
                          aria-label={
                            remit.docRef ? t('remittance:docAttached') : t('remittance:docAttach')
                          }
                        >
                          <IconPaperclip size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          disabled={remitPending}
                          onClick={() =>
                            setDeleteRemitConfirm({ dividendId: record.id, remittanceId: remit.id })
                          }
                          title={t('common:delete')}
                          aria-label={t('common:delete')}
                        >
                          <IconTrash size={15} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </td>
      </tr>
    );
  };

  return (
    <div className="trades-tab">
      {/* KPI Row — 4 consolidated PND 90 cards */}
      <div className="kpi-grid">
        <KpiCard
          title={t('dividend:kpiReportable')}
          value={`฿${summary ? fmtTHB(summary.totalGrossEquivalentTHB) : '0.00'}`}
          subValue={
            summary
              ? `${t('dividend:kpiReceivedLabel')}: ฿${fmtTHB(summary.totalReportableIncomeTHB)}`
              : undefined
          }
          variant={summary && summary.totalGrossEquivalentTHB > 0 ? 'highlight' : 'neutral'}
          icon={<IconWallet size={18} />}
          tooltip={t('dividend:kpiTooltipReportable')}
        />
        <KpiCard
          title={t('dividend:kpiWhtCredit')}
          value={`฿${summary ? fmtTHB(summary.totalWhtCreditTHB) : '0.00'}`}
          subValue={
            summary ? `${t('dividend:kpiWhtTotal')}: -$${fmtUSD(summary.totalWhtUSD)}` : undefined
          }
          icon={<IconReceipt size={18} />}
          tooltip={t('dividend:kpiTooltipWhtCredit')}
        />
        <KpiCard
          title={t('dividend:kpiGrossDiv')}
          value={`$${summary ? fmtUSD(summary.totalGrossUSD) : '0.00'}`}
          subValue={
            summary
              ? `${t('dividend:kpiRemitted')}: $${fmtUSD(summary.totalRemittedUSD)} (${summary.remittedCount})`
              : undefined
          }
          icon={<IconCoins size={18} />}
          tooltip={t('dividend:kpiTooltipGrossDiv')}
        />
        <KpiCard
          title={t('dividend:kpiUnremitted')}
          value={`$${summary ? fmtUSD(summary.totalUnremittedUSD) : '0.00'}`}
          subValue={summary ? `${unremittedCount} ${t('dividend:recordsCount')}` : undefined}
          variant={summary && summary.totalUnremittedUSD > 0 ? 'warning' : 'neutral'}
          icon={<IconClock size={18} />}
          tooltip={t('dividend:kpiTooltipUnremitted')}
        />
      </div>

      {/* Table + Paired Mobile Cards */}
      <div className="trade-table-section">
        <div className="trade-table-header">
          <div className="trade-table-title">
            <h2>
              {t('dividend:tabDividends')} — {displayYear}
            </h2>
            <span className="trade-count">
              {filteredDividends.length}
              {isFiltered && ` · ${visibleDividends.length}`}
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
              className="filter-select"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'ALL' | 'REMITTED' | 'PARTIAL' | 'UNREMITTED')
              }
              aria-label={t('dividend:filterStatusLabel')}
            >
              <option value="ALL">{t('trade:filterAll')}</option>
              <option value="REMITTED">{t('dividend:statusRemitted')}</option>
              <option value="PARTIAL">{t('dividend:statusPartial')}</option>
              <option value="UNREMITTED">{t('dividend:statusNotRemitted')}</option>
            </select>
            <button type="button" className="btn btn-primary" onClick={onAdd}>
              {t('dividend:addDividend')}
            </button>
          </div>
        </div>
        {visibleDividends.length === 0 ? (
          <div className="empty-state">
            <p>{t('dividend:noMatchingDividends')}</p>
            {isFiltered && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('ALL');
                }}
              >
                {t('common:clearFilters')}
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="table-wrapper">
              <table className="trade-table">
                <thead>
                  <tr>
                    <th
                      className={`sortable${sortField === 'date' ? ' is-sorted' : ''}`}
                      aria-sort={ariaSortFor('date')}
                      onClick={() => handleSort('date')}
                    >
                      {t('dividend:colDate')}
                      {renderSortIndicator('date')}
                    </th>
                    <th
                      className={`sortable${sortField === 'symbol' ? ' is-sorted' : ''}`}
                      aria-sort={ariaSortFor('symbol')}
                      onClick={() => handleSort('symbol')}
                    >
                      {t('dividend:colSymbol')}
                      {renderSortIndicator('symbol')}
                    </th>
                    <th
                      className={`num sortable${sortField === 'netUSD' ? ' is-sorted' : ''}`}
                      aria-sort={ariaSortFor('netUSD')}
                      onClick={() => handleSort('netUSD')}
                    >
                      {t('dividend:colNetGrossUSD')}
                      {renderSortIndicator('netUSD')}
                    </th>
                    <th className="num">{t('dividend:colWhtUSD')}</th>
                    <th className="num">{t('dividend:colRemitStatus')}</th>
                    <th
                      className={`num sortable${sortField === 'reportableTHB' ? ' is-sorted' : ''}`}
                      aria-sort={ariaSortFor('reportableTHB')}
                      onClick={() => handleSort('reportableTHB')}
                    >
                      {t('dividend:colReportable')}
                      {renderSortIndicator('reportableTHB')}
                    </th>
                    <th className="num col-tablet-hide">{t('dividend:colWhtCredit')}</th>
                    <th style={{ textAlign: 'center' }}>{t('common:actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleDividends.map((record) => {
                    const hasRemittances = record.remittances.length > 0;
                    const yearRemits = getYearRemittances(record);
                    const isPending = isDividendPending(record.id);
                    const isExpanded = expandedId === record.id;
                    const editDisabled = isPending || hasRemittances;
                    const editTitle = isPending
                      ? t('common:rowSyncingTooltip')
                      : hasRemittances
                        ? t('dividend:hasRemittance')
                        : t('common:edit');
                    const deleteTitle = isPending
                      ? t('common:rowSyncingTooltip')
                      : hasRemittances
                        ? t('dividend:hasRemittance')
                        : t('common:delete');

                    return (
                      <Fragment key={record.id}>
                        <tr
                          className={`trade-row${hasRemittances ? ' trade-row-clickable' : ''}${isPending ? ' row-pending-sync' : ''}`}
                          onClick={
                            hasRemittances
                              ? () => setExpandedId(isExpanded ? null : record.id)
                              : undefined
                          }
                        >
                          <td>
                            <div className="cell-with-expand">
                              {hasRemittances && (
                                <button
                                  type="button"
                                  className="row-expand-btn"
                                  aria-expanded={isExpanded}
                                  aria-label={t('common:expandDetails')}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setExpandedId(isExpanded ? null : record.id);
                                  }}
                                >
                                  {isExpanded ? (
                                    <IconChevronDown size={14} />
                                  ) : (
                                    <IconChevronRight size={14} />
                                  )}
                                </button>
                              )}
                              <span>{record.date}</span>
                            </div>
                          </td>
                          <td>
                            <div className="cell-stack">
                              <span className="symbol-text">{record.symbol}</span>
                              <span className="cell-sub">
                                {countryFlag(record.country)} {record.country}
                              </span>
                            </div>
                          </td>
                          <td className="num">
                            <div className="cell-stack cell-stack-right">
                              <span className="mono">${fmtUSD(record.netAmountUSD)}</span>
                              <span className="cell-sub mono">
                                ${fmtUSD(record.grossAmountUSD)}
                              </span>
                            </div>
                          </td>
                          <td className="mono col-wht" style={{ textAlign: 'right' }}>
                            <div className="cell-stack cell-stack-right">
                              <span>${fmtUSD(record.whtAmountUSD)}</span>
                              <span className="cell-sub">{record.whtRate}%</span>
                            </div>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            {getStatusBadge(record)}
                            <div className="cell-sub mono">
                              ${fmtUSD(record.totalRemittedUSD)} / $
                              {fmtUSD(record.remainingToRemitUSD)}
                            </div>
                          </td>
                          <td
                            className="mono"
                            style={{ textAlign: 'right', color: 'var(--color-primary)' }}
                          >
                            <div>
                              ฿
                              {fmtTHB(
                                yearRemits.reduce(
                                  (s, r) => s + r.reportableIncomeTHB + r.whtCreditTHB,
                                  0,
                                ),
                              )}
                            </div>
                            {yearRemits.some((r) => r.whtCreditTHB > 0) && (
                              <small
                                style={{
                                  color: 'var(--color-text-tertiary)',
                                  display: 'block',
                                  fontSize: 'var(--text-xs)',
                                }}
                              >
                                {t('dividend:remitPreviewReceived')}: ฿
                                {fmtTHB(yearRemits.reduce((s, r) => s + r.reportableIncomeTHB, 0))}
                              </small>
                            )}
                          </td>
                          <td
                            className="mono col-tablet-hide"
                            style={{ textAlign: 'right', color: 'var(--color-success)' }}
                          >
                            ฿{fmtTHB(yearRemits.reduce((s, r) => s + r.whtCreditTHB, 0))}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <div className="action-buttons">
                              {isPending && (
                                <span className="row-sync-pill">{t('common:rowSyncing')}</span>
                              )}
                              {record.remainingToRemitUSD > 0 && (
                                <button
                                  type="button"
                                  className="btn-icon btn-remit"
                                  disabled={isPending}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onRemit(record.id);
                                  }}
                                  title={t('dividend:remitBtn')}
                                  aria-label={t('dividend:remitBtn')}
                                >
                                  <IconWallet size={15} />
                                </button>
                              )}
                              <button
                                type="button"
                                className="btn-icon btn-edit"
                                disabled={editDisabled}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (!hasRemittances) onEdit(record.id);
                                }}
                                title={editTitle}
                                aria-label={t('common:edit')}
                              >
                                <IconPencil size={15} />
                              </button>
                              <button
                                type="button"
                                className="btn-icon btn-delete"
                                disabled={editDisabled}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (!hasRemittances) onDelete(record.id);
                                }}
                                title={deleteTitle}
                                aria-label={t('common:delete')}
                              >
                                <IconTrash size={15} />
                              </button>
                            </div>
                          </td>
                        </tr>
                        {renderRemittanceHistory(record)}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="trade-cards">
              {visibleDividends.map((record) => {
                const isPending = isDividendPending(record.id);
                const hasRemittances = record.remittances.length > 0;
                const editDisabled = isPending || hasRemittances;
                const editTitle = isPending
                  ? t('common:rowSyncingTooltip')
                  : hasRemittances
                    ? t('dividend:hasRemittance')
                    : t('common:edit');
                const deleteTitle = isPending
                  ? t('common:rowSyncingTooltip')
                  : hasRemittances
                    ? t('dividend:hasRemittance')
                    : t('common:delete');
                const yearRemits = getYearRemittances(record);
                const isExpanded = expandedId === record.id;
                return (
                  <div
                    key={record.id}
                    className={`trade-card${isPending ? ' row-pending-sync' : ''}`}
                  >
                    <div className="trade-card-header">
                      <span>
                        {countryFlag(record.country)} <strong>{record.symbol}</strong>{' '}
                        {getStatusBadge(record)}
                        {isPending && (
                          <span className="row-sync-pill">{t('common:rowSyncing')}</span>
                        )}
                      </span>
                      <div className="action-buttons">
                        {record.remainingToRemitUSD > 0 && (
                          <button
                            type="button"
                            className="btn-icon btn-remit"
                            disabled={isPending}
                            onClick={() => onRemit(record.id)}
                            title={t('dividend:remitBtn')}
                            aria-label={t('dividend:remitBtn')}
                          >
                            <IconWallet size={15} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn-icon btn-edit"
                          disabled={editDisabled}
                          onClick={() => {
                            if (!hasRemittances) onEdit(record.id);
                          }}
                          title={editTitle}
                          aria-label={t('common:edit')}
                        >
                          <IconPencil size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon btn-delete"
                          disabled={editDisabled}
                          onClick={() => {
                            if (!hasRemittances) onDelete(record.id);
                          }}
                          title={deleteTitle}
                          aria-label={t('common:delete')}
                        >
                          <IconTrash size={15} />
                        </button>
                      </div>
                    </div>
                    <div className="trade-card-body">
                      <div className="trade-card-row">
                        <span>{t('dividend:colDate')}:</span>
                        <span>{record.date}</span>
                      </div>
                      <div className="trade-card-row">
                        <span>{t('dividend:colGrossUSD')}:</span>
                        <span className="mono">${fmtUSD(record.grossAmountUSD)}</span>
                      </div>
                      <div className="trade-card-row">
                        <span>{t('dividend:colWhtUSD')}:</span>
                        <span className="mono">
                          ${fmtUSD(record.whtAmountUSD)} ({record.whtRate}%)
                        </span>
                      </div>
                      <div className="trade-card-row">
                        <span>{t('dividend:colNetUSD')}:</span>
                        <span className="mono">${fmtUSD(record.netAmountUSD)}</span>
                      </div>
                      <div className="trade-card-row">
                        <span>{t('dividend:colRemitted')}:</span>
                        <span className="mono">${fmtUSD(record.totalRemittedUSD)}</span>
                      </div>
                      <div className="trade-card-row">
                        <span>{t('dividend:colReportable')}:</span>
                        <span
                          className="mono"
                          style={{ color: 'var(--color-primary)', textAlign: 'right' }}
                        >
                          <div>
                            ฿
                            {fmtTHB(
                              yearRemits.reduce(
                                (s, r) => s + r.reportableIncomeTHB + r.whtCreditTHB,
                                0,
                              ),
                            )}
                          </div>
                          {yearRemits.some((r) => r.whtCreditTHB > 0) && (
                            <small
                              style={{
                                color: 'var(--color-text-tertiary)',
                                display: 'block',
                                fontSize: 'var(--text-xs)',
                              }}
                            >
                              {t('dividend:remitPreviewReceived')}: ฿
                              {fmtTHB(yearRemits.reduce((s, r) => s + r.reportableIncomeTHB, 0))}
                            </small>
                          )}
                        </span>
                      </div>
                      <div className="trade-card-row">
                        <span>{t('dividend:colWhtCredit')}:</span>
                        <span className="mono" style={{ color: 'var(--color-success)' }}>
                          ฿{fmtTHB(yearRemits.reduce((s, r) => s + r.whtCreditTHB, 0))}
                        </span>
                      </div>
                      {hasRemittances && (
                        <>
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost mobile-expand-btn"
                            aria-expanded={isExpanded}
                            onClick={() => setExpandedId(isExpanded ? null : record.id)}
                            style={{ marginTop: '8px', width: '100%' }}
                          >
                            {isExpanded ? (
                              <IconChevronDown size={14} />
                            ) : (
                              <IconChevronRight size={14} />
                            )}
                            <span>
                              {t('dividend:remitHistory')} ({record.remittances.length})
                            </span>
                          </button>
                          {isExpanded && (
                            <div className="mobile-remittance-history">
                              {record.remittances.map((remit) => {
                                const remitPending = isRemitPending(record.id, remit.id);
                                const remitYear = remit.remitDate.slice(0, 4);
                                const isOtherYear = remitYear !== String(displayYear);
                                const grossTHB = remit.reportableIncomeTHB + remit.whtCreditTHB;
                                return (
                                  <div key={remit.id} className="mobile-remittance-item">
                                    <div className="mobile-remittance-item-header">
                                      <span className="mono">
                                        {remit.remitDate}
                                        {isOtherYear && (
                                          <span
                                            className="badge badge-neutral"
                                            style={{ marginLeft: '0.4rem' }}
                                          >
                                            [{remitYear}]
                                          </span>
                                        )}
                                      </span>
                                      <div className="action-buttons">
                                        <button
                                          type="button"
                                          className={`btn-icon doc-link${remit.docRef ? ' has-doc' : ''}`}
                                          disabled={remitPending}
                                          onClick={() =>
                                            setDocTarget({
                                              dividendId: record.id,
                                              remittanceId: remit.id,
                                              label: `${record.symbol} · ${remit.remitDate}`,
                                              value: remit.docRef,
                                            })
                                          }
                                          title={
                                            remit.docRef
                                              ? t('remittance:docAttached')
                                              : t('remittance:docAttach')
                                          }
                                          aria-label={
                                            remit.docRef
                                              ? t('remittance:docAttached')
                                              : t('remittance:docAttach')
                                          }
                                        >
                                          <IconPaperclip size={15} />
                                        </button>
                                        <button
                                          type="button"
                                          className="btn btn-sm btn-ghost"
                                          disabled={remitPending}
                                          onClick={() =>
                                            setDeleteRemitConfirm({
                                              dividendId: record.id,
                                              remittanceId: remit.id,
                                            })
                                          }
                                          title={t('common:delete')}
                                          aria-label={t('common:delete')}
                                        >
                                          <IconTrash size={15} />
                                        </button>
                                      </div>
                                    </div>
                                    <div className="trade-card-row">
                                      <span>{t('dividend:remitColAmount')}:</span>
                                      <span className="mono">
                                        ${fmtUSD(remit.amountUSD)} (@{' '}
                                        {formatFxRate(remit.remitFxRate)})
                                      </span>
                                    </div>
                                    <div className="trade-card-row">
                                      <span>{t('dividend:remitColReportable')}:</span>
                                      <span
                                        className="mono"
                                        style={{
                                          color: 'var(--color-primary)',
                                          textAlign: 'right',
                                        }}
                                      >
                                        <div>฿{fmtTHB(grossTHB)}</div>
                                        {remit.whtCreditTHB > 0 && (
                                          <small
                                            style={{
                                              color: 'var(--color-text-tertiary)',
                                              display: 'block',
                                              fontSize: 'var(--text-xs)',
                                            }}
                                          >
                                            {t('dividend:remitPreviewReceived')}: ฿
                                            {fmtTHB(remit.reportableIncomeTHB)}
                                          </small>
                                        )}
                                      </span>
                                    </div>
                                    <div className="trade-card-row">
                                      <span>{t('dividend:remitColCredit')}:</span>
                                      <span
                                        className="mono"
                                        style={{ color: 'var(--color-success)' }}
                                      >
                                        ฿{fmtTHB(remit.whtCreditTHB)}
                                      </span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* DocRef Dialog */}
      {docTarget && (
        <DocRefDialog
          subject={docTarget.label}
          value={docTarget.value}
          onSave={(docRef) => {
            onSetRemittanceDocRef(
              docTarget.dividendId,
              docTarget.remittanceId,
              docRef ?? undefined,
            );
            setDocTarget(null);
          }}
          onClose={() => setDocTarget(null)}
        />
      )}

      {/* Delete Remittance Confirm */}
      {deleteRemitConfirm && (
        <ConfirmDialog
          message={t('dividend:deleteRemitConfirm')}
          confirmLabel={t('common:delete')}
          cancelLabel={t('common:cancel')}
          onConfirm={() => {
            onDeleteRemittance(deleteRemitConfirm.dividendId, deleteRemitConfirm.remittanceId);
            setDeleteRemitConfirm(null);
          }}
          onCancel={() => setDeleteRemitConfirm(null)}
          danger
        />
      )}
    </div>
  );
}
