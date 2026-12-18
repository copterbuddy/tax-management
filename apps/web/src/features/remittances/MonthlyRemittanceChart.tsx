import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TaxYearJourneySummary } from '@tax/domain';
import { IconChevronDown } from '@/shared/ui/Icons';

interface MonthlyRemittanceChartProps {
  journey: TaxYearJourneySummary;
  selectedMonth: number | null;
  onSelectMonth: (month: number | null) => void;
}

const MONTH_KEYS = [
  'remittance:month1',
  'remittance:month2',
  'remittance:month3',
  'remittance:month4',
  'remittance:month5',
  'remittance:month6',
  'remittance:month7',
  'remittance:month8',
  'remittance:month9',
  'remittance:month10',
  'remittance:month11',
  'remittance:month12',
] as const;

const SVG_W = 600;
const SVG_H = 180;
const PAD_X = 12;
const PAD_TOP = 14;
const BAR_BOTTOM = 166;
const CHART_H = BAR_BOTTOM - PAD_TOP;
const COL_W = (SVG_W - PAD_X * 2) / 12;

import { formatAmount as fmt } from '@/shared/lib/format';

/** Collapsed-by-default 12-month bar + YTD cumulative line chart (shown only when activeMonthCount >= 2). */
export function MonthlyRemittanceChart({
  journey,
  selectedMonth,
  onSelectMonth,
}: MonthlyRemittanceChartProps) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'assessable' | 'split'>('assessable');
  const [inspectedMonth, setInspectedMonth] = useState<number | null>(selectedMonth);

  useEffect(() => {
    setInspectedMonth(selectedMonth);
  }, [selectedMonth]);

  if (!journey.showMonthlyChart) {
    return null;
  }

  const maxBar = Math.max(
    1,
    ...journey.months.map((m) => (mode === 'assessable' ? m.assessableTHB : m.remittedTHB)),
  );
  const maxCum = Math.max(
    1,
    ...journey.months.map((m) =>
      mode === 'assessable' ? m.cumulativeAssessableTHB : m.cumulativeRemittedTHB,
    ),
  );

  const linePoints = journey.months
    .map((m, idx) => {
      const cx = PAD_X + idx * COL_W + COL_W / 2;
      const cumVal = mode === 'assessable' ? m.cumulativeAssessableTHB : m.cumulativeRemittedTHB;
      const cy = BAR_BOTTOM - (cumVal / maxCum) * CHART_H;
      return `${cx.toFixed(1)},${cy.toFixed(1)}`;
    })
    .join(' ');

  const handleMonthClick = (month: number) => {
    const next = selectedMonth === month ? null : month;
    setInspectedMonth(next);
    onSelectMonth(next);
  };

  const activePoint =
    inspectedMonth !== null
      ? (journey.months.find((m) => m.month === inspectedMonth) ?? null)
      : null;

  return (
    <details className="monthly-remit-chart">
      <summary className="monthly-chart-summary">
        <span className="monthly-chart-summary-left">
          <IconChevronDown size={16} className="chevron-icon" />
          <h3>{t('remittance:monthlyChartTitle', { year: journey.taxYear })}</h3>
        </span>
        <span className="monthly-chart-summary-meta mono">
          {t('remittance:monthlyChartSummaryMeta', {
            months: journey.activeMonthCount,
            assessable: fmt(journey.assessableGainTHB),
          })}
        </span>
      </summary>

      <div className="monthly-chart-body">
        <div className="monthly-chart-controls">
          <div
            className="monthly-chart-mode-toggle"
            role="group"
            aria-label={t('remittance:monthlyModeLabel')}
          >
            <button
              type="button"
              className="btn btn-sm monthly-chart-mode-btn"
              aria-pressed={mode === 'assessable'}
              onClick={() => setMode('assessable')}
            >
              {t('remittance:monthlyModeAssessable')}
            </button>
            <button
              type="button"
              className="btn btn-sm monthly-chart-mode-btn"
              aria-pressed={mode === 'split'}
              onClick={() => setMode('split')}
            >
              {t('remittance:monthlyModeSplit')}
            </button>
          </div>
          <div className="monthly-chart-legend">
            {mode === 'split' && (
              <span className="monthly-legend-item">
                <span className="monthly-swatch monthly-swatch--principal" />
                {t('remittance:monthlyLegendPrincipal')}
              </span>
            )}
            <span className="monthly-legend-item">
              <span className="monthly-swatch monthly-swatch--assessable" />
              {t('remittance:monthlyLegendAssessable')}
            </span>
            <span className="monthly-legend-item">
              <span className="monthly-swatch monthly-swatch--line" />
              {t('remittance:monthlyLegendCumulative')}
            </span>
          </div>
        </div>

        <svg className="monthly-chart-svg" viewBox={`0 0 ${SVG_W} ${SVG_H}`} aria-hidden="true">
          <line
            className="monthly-chart-gridline"
            x1={PAD_X}
            y1={PAD_TOP}
            x2={SVG_W - PAD_X}
            y2={PAD_TOP}
          />
          <line
            className="monthly-chart-gridline"
            x1={PAD_X}
            y1={PAD_TOP + CHART_H / 2}
            x2={SVG_W - PAD_X}
            y2={PAD_TOP + CHART_H / 2}
          />
          <line
            className="monthly-chart-gridline"
            x1={PAD_X}
            y1={BAR_BOTTOM}
            x2={SVG_W - PAD_X}
            y2={BAR_BOTTOM}
          />

          {journey.months.map((m, idx) => {
            const cx = PAD_X + idx * COL_W + COL_W / 2;
            const barW = 24;
            const barX = cx - barW / 2;
            const barTotal = mode === 'assessable' ? m.assessableTHB : m.remittedTHB;
            const totalH = barTotal > 0 ? Math.max(4, (barTotal / maxBar) * CHART_H) : 0;

            const gainH =
              mode === 'assessable'
                ? totalH
                : m.assessableTHB > 0 && m.remittedTHB > 0
                  ? Math.max(4, Math.min(totalH, (m.assessableTHB / m.remittedTHB) * totalH))
                  : 0;
            const principalH = mode === 'split' ? Math.max(0, totalH - gainH) : 0;

            return (
              <g
                key={m.month}
                className={`monthly-chart-bar-group${selectedMonth === m.month ? ' is-selected' : ''}`}
              >
                {principalH > 0 && (
                  <rect
                    className="monthly-chart-bar-principal"
                    x={barX}
                    y={BAR_BOTTOM - principalH}
                    width={barW}
                    height={principalH}
                    rx={2}
                  />
                )}
                {gainH > 0 && (
                  <rect
                    className="monthly-chart-bar-assessable"
                    x={barX}
                    y={BAR_BOTTOM - principalH - gainH}
                    width={barW}
                    height={gainH}
                    rx={2}
                  />
                )}
              </g>
            );
          })}

          <polyline className="monthly-chart-cumulative-line" fill="none" points={linePoints} />

          {journey.months.map((m, idx) => {
            if (m.remitCount === 0) return null;
            const cx = PAD_X + idx * COL_W + COL_W / 2;
            const cumVal =
              mode === 'assessable' ? m.cumulativeAssessableTHB : m.cumulativeRemittedTHB;
            const cy = BAR_BOTTOM - (cumVal / maxCum) * CHART_H;
            return (
              <circle
                key={m.month}
                className="monthly-chart-cumulative-dot"
                cx={cx}
                cy={cy}
                r={3.5}
              />
            );
          })}
        </svg>

        <div className="monthly-chart-months">
          {journey.months.map((m) => (
            <button
              key={m.month}
              type="button"
              className={`monthly-chart-month-btn${selectedMonth === m.month ? ' is-selected' : ''}`}
              data-month={m.month}
              disabled={m.remitCount === 0}
              aria-pressed={selectedMonth === m.month}
              onClick={() => handleMonthClick(m.month)}
            >
              <span>{t(MONTH_KEYS[m.month - 1])}</span>
              {m.hasCrossYearSale && (
                <span className="monthly-dot monthly-dot--cross" aria-hidden="true" />
              )}
              {m.hasLossRemittance && (
                <span className="monthly-dot monthly-dot--loss" aria-hidden="true" />
              )}
            </button>
          ))}
        </div>

        {activePoint && (
          <div className="monthly-chart-inspector mono" aria-live="polite">
            <strong>
              {t(MONTH_KEYS[activePoint.month - 1])} {journey.taxYear}
            </strong>
            <span>{t('remittance:monthlyInspectorCount', { count: activePoint.remitCount })}</span>
            <span>
              {t('remittance:monthlyInspectorRemitted', {
                usd: fmt(activePoint.remittedUSD),
                thb: fmt(activePoint.remittedTHB),
              })}
            </span>
            <span>
              {t('remittance:monthlyInspectorAssessable', {
                thb: fmt(activePoint.assessableTHB),
                ytd: fmt(activePoint.cumulativeAssessableTHB),
              })}
            </span>
          </div>
        )}

        {journey.unappliedCount > 0 && (
          <p className="monthly-chart-unapplied-note">
            {t('remittance:monthlyUnappliedNote', {
              count: journey.unappliedCount,
              amount: fmt(journey.unappliedAmountUSD),
            })}
          </p>
        )}
      </div>
    </details>
  );
}
