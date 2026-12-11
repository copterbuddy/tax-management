// ─── Dividend Tab ───────────────────────────────────────────────────────────
// Main content for the Dividend tab in Dashboard.
// Shows KPI cards, year filter, dividend table with expandable remittance history.

import { Fragment, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { DividendRecord } from '../types/trade';
import { KpiCard } from './KpiCard';
import { ConfirmDialog } from './ConfirmDialog';
import { DocRefDialog } from './DocRefDialog';
import {
  IconCheckCircle,
  IconChevronDown,
  IconChevronRight,
  IconClock,
  IconCoins,
  IconPaperclip,
  IconPencil,
  IconPercent,
  IconReceipt,
  IconSearch,
  IconTrash,
  IconWallet,
} from './Icons';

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
  onYearChange: (year: number) => void;
  availableYears: number[];
  onDeleteRemittance: (dividendId: string, remittanceId: string) => void;
  onSetRemittanceDocRef: (dividendId: string, remittanceId: string, docRef?: string) => void;
  pendingEntityKeys?: string[];
}

export function DividendTab({
  dividends,
  displayYear,
  summary,
  onAdd,
  onEdit,
  onDelete,
  onRemit,
  onYearChange,
  availableYears,
  onDeleteRemittance,
  onSetRemittanceDocRef,
  pendingEntityKeys = [],
}: DividendTabProps) {
  const { t } = useTranslation();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'REMITTED' | 'PARTIAL' | 'UNREMITTED'>('ALL');
  const [deleteRemitConfirm, setDeleteRemitConfirm] = useState<{ dividendId: string; remittanceId: string } | null>(null);
  const [docTarget, setDocTarget] = useState<{ dividendId: string; remittanceId: string; label: string; value?: string } | null>(null);

  useEffect(() => {
    setSearchQuery('');
    setStatusFilter('ALL');
    setExpandedId(null);
  }, [displayYear]);

  // ─── Filter by year ─────────────────────────────────────────────────

  const filteredDividends = useMemo(() => {
    return dividends.filter(record => {
      // Show if has remittances in this year, or if unremitted
      const hasRemitThisYear = record.remittances.some(r =>
        r.remitDate.startsWith(String(displayYear)),
      );
      // Show unremitted dividends from any year based on dividend date
      const isUnremitted = record.remittances.length === 0 &&
        record.date.startsWith(String(displayYear));
      return hasRemitThisYear || isUnremitted;
    });
  }, [dividends, displayYear]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleDividends = useMemo(() => {
    return filteredDividends.filter(record => {
      if (statusFilter === 'REMITTED' && record.remainingToRemitUSD > 0) return false;
      if (statusFilter === 'PARTIAL' && !(record.totalRemittedUSD > 0 && record.remainingToRemitUSD > 0)) return false;
      if (statusFilter === 'UNREMITTED' && record.totalRemittedUSD > 0) return false;
      if (normalizedQuery) {
        const symMatch = record.symbol.toLowerCase().includes(normalizedQuery);
        const notesMatch = (record.notes ?? '').toLowerCase().includes(normalizedQuery);
        if (!symMatch && !notesMatch) return false;
      }
      return true;
    });
  }, [filteredDividends, statusFilter, normalizedQuery]);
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
            <button className="btn btn-primary" onClick={onAdd}>
              {t('dividend:addDividend')}
            </button>
          </div>
          <div className="empty-state">
            <div className="empty-icon-badge"><IconCoins size={26} /></div>
            <div className="empty-state-title">{t('dividend:noDividends')}</div>
            <div className="empty-state-desc">{t('dividend:noDividendsHint')}</div>
            <button className="btn btn-primary" onClick={onAdd}>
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
        <div className="year-filter">
          <label htmlFor="dividend-year-select">{t('dividend:divYear')}:</label>
          <select
            id="dividend-year-select"
            value={displayYear}
            onChange={e => onYearChange(Number(e.target.value))}
          >
            {availableYears.map(y => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </div>
        <div className="trade-table-section">
          <div className="trade-table-header">
            <div className="trade-table-title">
              <h2>{t('dividend:tabDividends')}</h2>
            </div>
            <button className="btn btn-primary" onClick={onAdd}>
              {t('dividend:addDividend')}
            </button>
          </div>
          <div className="empty-state">
            <div className="empty-icon-badge"><IconSearch size={26} /></div>
            <div className="empty-state-title">{t('dividend:noDividendsYear')} {displayYear}</div>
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

  const isDividendPending = (dividendId: string) =>
    pendingEntityKeys.includes(`dividend:${dividendId}`);

  const isRemitPending = (dividendId: string, remitId: string) =>
    isDividendPending(dividendId) || pendingEntityKeys.includes(`dividendRemit:${remitId}`);

  const getYearRemittances = (record: DividendRecord) =>
    record.remittances.filter(r => r.remitDate.startsWith(String(displayYear)));

  // ─── Number formatter ───────────────────────────────────────────────

  const fmtUSD = (n: number) =>
    n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const fmtTHB = (n: number) =>
    n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // ─── Render remittance history (expanded) ───────────────────────────

  const renderRemittanceHistory = (record: DividendRecord) => {
    if (expandedId !== record.id || record.remittances.length === 0) return null;

    return (
      <tr className="remittance-history-row">
        <td colSpan={11}>
          <div className="remittance-history-pane">
            <div className="remittance-history-title">
              📋 {t('dividend:remitHistory')} ({record.remittances.length} {t('dividend:remitRecorded')})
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
                {record.remittances.map(remit => {
                  const remitPending = isRemitPending(record.id, remit.id);
                  return (
                    <tr key={remit.id}>
                      <td>{remit.remitDate}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>${fmtUSD(remit.amountUSD)}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>{remit.remitFxRate.toFixed(2)}</td>
                      <td className="mono" style={{ textAlign: 'right', color: 'var(--color-primary)' }}>฿{fmtTHB(remit.reportableIncomeTHB)}</td>
                      <td className="mono" style={{ textAlign: 'right', color: 'var(--color-success)' }}>฿{fmtTHB(remit.whtCreditTHB)}</td>
                      <td style={{ textAlign: 'center' }}>
                        <button
                          className={`btn-icon doc-link${remit.docRef ? ' has-doc' : ''}`}
                          disabled={remitPending}
                          onClick={() => setDocTarget({
                            dividendId: record.id,
                            remittanceId: remit.id,
                            label: `${record.symbol} · ${remit.remitDate}`,
                            value: remit.docRef,
                          })}
                          title={remit.docRef ? t('remittance:docAttached') : t('remittance:docAttach')}
                          aria-label={remit.docRef ? t('remittance:docAttached') : t('remittance:docAttach')}
                        >
                          <IconPaperclip size={15} />
                        </button>
                        <button
                          className="btn btn-sm btn-ghost"
                          disabled={remitPending}
                          onClick={() => setDeleteRemitConfirm({ dividendId: record.id, remittanceId: remit.id })}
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
      {/* Year Filter — same position as the trades tab */}
      <div className="year-filter">
        <label htmlFor="dividend-year-select">{t('dividend:divYear')}:</label>
        <select
          id="dividend-year-select"
          value={displayYear}
          onChange={e => onYearChange(Number(e.target.value))}
        >
          {availableYears.map(year => (
            <option key={year} value={year}>{year}</option>
          ))}
        </select>
      </div>

      {/* KPI Row — 6 cards in balanced 3×2 desktop grid */}
      <div className="kpi-grid kpi-grid-3">
        <KpiCard
          title={t('dividend:kpiGrossDiv')}
          value={`$${summary ? fmtUSD(summary.totalGrossUSD) : '0.00'}`}
          subValue={summary ? `${summary.recordCount} ${t('dividend:remitRecorded')}` : undefined}
          icon={<IconCoins size={18} />}
          tooltip={t('dividend:kpiTooltipGrossDiv')}
        />
        <KpiCard
          title={t('dividend:kpiWhtTotal')}
          value={`-$${summary ? fmtUSD(summary.totalWhtUSD) : '0.00'}`}
          variant={summary && summary.totalWhtUSD > 0 ? 'negative' : 'neutral'}
          icon={<IconPercent size={18} />}
          tooltip={t('dividend:kpiTooltipWht')}
        />
        <KpiCard
          title={t('dividend:kpiRemitted')}
          value={`$${summary ? fmtUSD(summary.totalRemittedUSD) : '0.00'}`}
          subValue={summary ? `${summary.remittedCount} ${t('dividend:remitRecorded')}` : undefined}
          variant={summary && summary.totalRemittedUSD > 0 ? 'positive' : 'neutral'}
          icon={<IconCheckCircle size={18} />}
          tooltip={t('dividend:kpiTooltipRemitted')}
        />
        <KpiCard
          title={t('dividend:kpiReportable')}
          value={`฿${summary ? fmtTHB(summary.totalGrossEquivalentTHB) : '0.00'}`}
          subValue={summary ? `${t('dividend:kpiReceivedLabel')}: ฿${fmtTHB(summary.totalReportableIncomeTHB)}` : undefined}
          variant={summary && summary.totalGrossEquivalentTHB > 0 ? 'highlight' : 'neutral'}
          icon={<IconWallet size={18} />}
          tooltip={t('dividend:kpiTooltipReportable')}
        />
        <KpiCard
          title={t('dividend:kpiWhtCredit')}
          value={`฿${summary ? fmtTHB(summary.totalWhtCreditTHB) : '0.00'}`}
          icon={<IconReceipt size={18} />}
          tooltip={t('dividend:kpiTooltipWhtCredit')}
        />
        <KpiCard
          title={t('dividend:kpiUnremitted')}
          value={`$${summary ? fmtUSD(summary.totalUnremittedUSD) : '0.00'}`}
          variant={summary && summary.totalUnremittedUSD > 0 ? 'warning' : 'neutral'}
          icon={<IconClock size={18} />}
          tooltip={t('dividend:kpiTooltipUnremitted')}
        />
      </div>

      {/* Table — same card/header pattern as the trades tab */}
      <div className="trade-table-section">
        <div className="trade-table-header">
          <div className="trade-table-title">
            <h2>{t('dividend:tabDividends')} — {displayYear}</h2>
            <span className="trade-count">
              ({filteredDividends.length}{isFiltered ? ` · ${visibleDividends.length}` : ''})
            </span>
          </div>
          <div className="trade-table-controls">
            <div className="table-search">
              <IconSearch size={14} className="table-search-icon" />
              <input
                type="search"
                className="table-search-input"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder={t('trade:searchPlaceholder')}
                aria-label={t('trade:searchPlaceholder')}
              />
            </div>
            <div className="type-filter-group" role="group" aria-label={t('dividend:tabDividends')}>
              {([
                { id: 'ALL', label: t('trade:filterAll') },
                { id: 'REMITTED', label: t('dividend:statusRemitted') },
                { id: 'PARTIAL', label: t('dividend:statusPartial') },
                { id: 'UNREMITTED', label: t('dividend:statusNotRemitted') },
              ] as const).map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  className={`type-filter-btn${statusFilter === opt.id ? ' active' : ''}`}
                  aria-pressed={statusFilter === opt.id}
                  onClick={() => setStatusFilter(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button className="btn btn-primary" onClick={onAdd}>
              {t('dividend:addDividend')}
            </button>
          </div>
        </div>
        {visibleDividends.length === 0 ? (
          <div className="empty-state">
            <p>{t('trade:noMatchingTrades')}</p>
          </div>
        ) : (
        <div className="table-wrapper">
        <table className="trade-table">
          <thead>
            <tr>
              <th style={{ width: '110px' }}>{t('dividend:colDate')}</th>
              <th style={{ width: '80px' }}>{t('dividend:colSymbol')}</th>
              <th style={{ width: '80px' }}>{t('dividend:colCountry')}</th>
              <th style={{ textAlign: 'right', width: '100px' }}>{t('dividend:colGrossUSD')}</th>
              <th style={{ textAlign: 'right', width: '105px' }}>{t('dividend:colWhtUSD')}</th>
              <th style={{ textAlign: 'right', width: '100px' }}>{t('dividend:colNetUSD')}</th>
              <th style={{ textAlign: 'right', width: '100px' }}>{t('dividend:colRemitted')}</th>
              <th style={{ textAlign: 'right', width: '100px' }}>{t('dividend:colRemaining')}</th>
              <th style={{ textAlign: 'right', width: '120px' }}>{t('dividend:colReportable')}</th>
              <th style={{ textAlign: 'right', width: '120px' }} className="col-optional">{t('dividend:colWhtCredit')}</th>
              <th style={{ textAlign: 'center', width: '100px' }}>{t('common:actions')}</th>
            </tr>
          </thead>
          <tbody>
            {visibleDividends.map(record => {
              const hasRemittances = record.remittances.length > 0;
              const yearRemits = getYearRemittances(record);
              const isPending = isDividendPending(record.id);
              return (
                <Fragment key={record.id}>
                  <tr
                    className={`trade-row${hasRemittances ? ' trade-row-clickable' : ''}`}
                    onClick={hasRemittances ? () => setExpandedId(expandedId === record.id ? null : record.id) : undefined}
                  >
                    <td>{record.date}</td>
                    <td><span className="symbol-text">{record.symbol}</span></td>
                    <td>
                      {record.country === 'US' ? '🇺🇸' : record.country === 'UK' ? '🇬🇧' : record.country === 'SG' ? '🇸🇬' : '🌏'}
                      {' '}{record.country}
                    </td>
                    <td className="mono" style={{ textAlign: 'right' }}>${fmtUSD(record.grossAmountUSD)}</td>
                    <td className="mono col-wht" style={{ textAlign: 'right' }}>
                      <div className="cell-stack cell-stack-right">
                        <span>${fmtUSD(record.whtAmountUSD)}</span>
                        <span className="cell-sub">{record.whtRate}%</span>
                      </div>
                    </td>
                    <td className="mono" style={{ textAlign: 'right' }}>${fmtUSD(record.netAmountUSD)}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>${fmtUSD(record.totalRemittedUSD)}</td>
                    <td style={{ textAlign: 'right' }}>
                      {getStatusBadge(record)}
                      <div className="mono" style={{ fontSize: 'var(--text-xs)' }}>
                        ${fmtUSD(record.remainingToRemitUSD)}
                      </div>
                    </td>
                    <td className="mono" style={{ textAlign: 'right', color: 'var(--color-primary)' }}>
                      ฿{fmtTHB(yearRemits.reduce((s, r) => s + r.reportableIncomeTHB, 0))}
                    </td>
                    <td className="mono col-optional" style={{ textAlign: 'right', color: 'var(--color-success)' }}>
                      ฿{fmtTHB(yearRemits.reduce((s, r) => s + r.whtCreditTHB, 0))}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <div className="action-buttons">
                        {isPending && (
                          <span className="row-sync-pill">{t('common:rowSyncing')}</span>
                        )}
                        {record.remainingToRemitUSD > 0 && (
                          <button
                            className="btn-icon btn-remit"
                            disabled={isPending}
                            onClick={e => { e.stopPropagation(); onRemit(record.id); }}
                            title={t('dividend:remitBtn')}
                            aria-label={t('dividend:remitBtn')}
                          >
                            <IconWallet size={15} />
                          </button>
                        )}
                        {!hasRemittances && (
                          <>
                            <button
                              className="btn-icon btn-edit"
                              disabled={isPending}
                              onClick={e => { e.stopPropagation(); onEdit(record.id); }}
                              title={t('common:edit')}
                              aria-label={t('common:edit')}
                            >
                              <IconPencil size={15} />
                            </button>
                            <button
                              className="btn-icon btn-delete"
                              disabled={isPending}
                              onClick={e => { e.stopPropagation(); onDelete(record.id); }}
                              title={t('common:delete')}
                              aria-label={t('common:delete')}
                            >
                              <IconTrash size={15} />
                            </button>
                          </>
                        )}
                        {hasRemittances && (
                          <span className="dividend-expand-indicator">
                            {expandedId === record.id ? (
                              <IconChevronDown size={15} />
                            ) : (
                              <IconChevronRight size={15} />
                            )}
                          </span>
                        )}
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
        )}
      </div>

      {/* Mobile Cards */}
      <div className="trade-cards">
        {visibleDividends.map(record => {
          const isPending = isDividendPending(record.id);
          const yearRemits = getYearRemittances(record);
          const isExpanded = expandedId === record.id;
          return (
            <div key={record.id} className={`trade-card${isPending ? ' row-pending-sync' : ''}`}>
              <div className="trade-card-header">
                <span>
                  {record.country === 'US' ? '🇺🇸' : record.country === 'UK' ? '🇬🇧' : record.country === 'SG' ? '🇸🇬' : '🌏'}
                  {' '}<strong>{record.symbol}</strong> {getStatusBadge(record)}
                  {isPending && (
                    <span className="row-sync-pill">{t('common:rowSyncing')}</span>
                  )}
                </span>
                <div className="action-buttons">
                  {record.remainingToRemitUSD > 0 && (
                    <button
                      className="btn-icon btn-remit"
                      disabled={isPending}
                      onClick={() => onRemit(record.id)}
                      aria-label={t('dividend:remitBtn')}
                    >
                      <IconWallet size={15} />
                    </button>
                  )}
                  {record.remittances.length === 0 && (
                    <>
                      <button
                        className="btn-icon btn-edit"
                        disabled={isPending}
                        onClick={() => onEdit(record.id)}
                        aria-label={t('common:edit')}
                      >
                        <IconPencil size={15} />
                      </button>
                      <button
                        className="btn-icon btn-delete"
                        disabled={isPending}
                        onClick={() => onDelete(record.id)}
                        aria-label={t('common:delete')}
                      >
                        <IconTrash size={15} />
                      </button>
                    </>
                  )}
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
                  <span>{t('dividend:colWhtPct')}:</span>
                  <span>{record.whtRate}%</span>
                </div>
                <div className="trade-card-row">
                  <span>{t('dividend:colWhtUSD')}:</span>
                  <span className="mono">${fmtUSD(record.whtAmountUSD)}</span>
                </div>
                <div className="trade-card-row">
                  <span>{t('dividend:colNetUSD')}:</span>
                  <span className="mono">${fmtUSD(record.netAmountUSD)}</span>
                </div>
                <div className="trade-card-divider" />
                <div className="trade-card-row">
                  <span>{t('dividend:colRemitted')}:</span>
                  <span className="mono">${fmtUSD(record.totalRemittedUSD)}</span>
                </div>
                <div className="trade-card-row">
                  <span>{t('dividend:colReportable')}:</span>
                  <span className="mono" style={{ color: 'var(--color-primary)' }}>
                    ฿{fmtTHB(yearRemits.reduce((s, r) => s + r.reportableIncomeTHB, 0))}
                  </span>
                </div>
                <div className="trade-card-row">
                  <span>{t('dividend:colWhtCredit')}:</span>
                  <span className="mono" style={{ color: 'var(--color-success)' }}>
                    ฿{fmtTHB(yearRemits.reduce((s, r) => s + r.whtCreditTHB, 0))}
                  </span>
                </div>
                {record.remittances.length > 0 && (
                  <>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost mobile-expand-btn"
                      aria-expanded={isExpanded}
                      onClick={() => setExpandedId(isExpanded ? null : record.id)}
                      style={{ marginTop: '8px', width: '100%' }}
                    >
                      {isExpanded ? '▼ ' : '▶ '}
                      {t('dividend:remitHistory')} ({record.remittances.length})
                    </button>
                    {isExpanded && (
                      <div className="mobile-remittance-history">
                        {record.remittances.map(remit => {
                          const remitPending = isRemitPending(record.id, remit.id);
                          return (
                            <div key={remit.id} className="mobile-remittance-item">
                              <div className="mobile-remittance-item-header">
                                <span className="mono">{remit.remitDate}</span>
                                <div className="action-buttons">
                                  <button
                                    type="button"
                                    className={`btn-icon doc-link${remit.docRef ? ' has-doc' : ''}`}
                                    disabled={remitPending}
                                    onClick={() => setDocTarget({
                                      dividendId: record.id,
                                      remittanceId: remit.id,
                                      label: `${record.symbol} · ${remit.remitDate}`,
                                      value: remit.docRef,
                                    })}
                                    title={remit.docRef ? t('remittance:docAttached') : t('remittance:docAttach')}
                                    aria-label={remit.docRef ? t('remittance:docAttached') : t('remittance:docAttach')}
                                  >
                                    <IconPaperclip size={15} />
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-ghost"
                                    disabled={remitPending}
                                    onClick={() => setDeleteRemitConfirm({ dividendId: record.id, remittanceId: remit.id })}
                                    title={t('common:delete')}
                                    aria-label={t('common:delete')}
                                  >
                                    <IconTrash size={15} />
                                  </button>
                                </div>
                              </div>
                              <div className="trade-card-row">
                                <span>{t('dividend:remitColAmount')}:</span>
                                <span className="mono">${fmtUSD(remit.amountUSD)} (@ {remit.remitFxRate.toFixed(2)})</span>
                              </div>
                              <div className="trade-card-row">
                                <span>{t('dividend:remitColReportable')}:</span>
                                <span className="mono" style={{ color: 'var(--color-primary)' }}>฿{fmtTHB(remit.reportableIncomeTHB)}</span>
                              </div>
                              <div className="trade-card-row">
                                <span>{t('dividend:remitColCredit')}:</span>
                                <span className="mono" style={{ color: 'var(--color-success)' }}>฿{fmtTHB(remit.whtCreditTHB)}</span>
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

      {/* Delete Confirm */}
      {docTarget && (
        <DocRefDialog
          subject={docTarget.label}
          value={docTarget.value}
          onSave={docRef => {
            onSetRemittanceDocRef(docTarget.dividendId, docTarget.remittanceId, docRef ?? undefined);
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