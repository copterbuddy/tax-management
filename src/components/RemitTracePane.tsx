import { useTranslation } from 'react-i18next';
import type { RemittanceTaxBreakdown } from '../engine/taxJourney';
import { formatFxRate, formatUsd } from '../utils/format';

const fmt = (val: number) => val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The four-step FIFO → USD split → THB trace for a single remittance. */
export function RemitTracePane({ breakdown: b }: { breakdown: RemittanceTaxBreakdown }) {
  const { t } = useTranslation();
  return (
    <div className="remit-trace-pane">
      <ol className="remit-trace-steps">
        <li className="remit-trace-step">
          <strong>{t('remittance:traceStep1Title')}</strong>
          {b.matchedLots.length === 0 ? (
            <span>{t('remittance:traceNoLots')}</span>
          ) : (
            b.matchedLots.map(lot => (
              <span key={lot.buyTradeId} className="mono">
                {t('remittance:traceLot', {
                  date: lot.buyDate,
                  qty: lot.matchedQuantity,
                  cost: formatUsd(lot.buyTotalCostUSD),
                })}
              </span>
            ))
          )}
        </li>
        <li className="remit-trace-step">
          <strong>{t('remittance:traceStep2Title')}</strong>
          <span className="mono">
            {t('remittance:traceSale', {
              revenue: formatUsd(b.sellRevenueUSD),
              cost: formatUsd(b.buyCostBasisUSD),
              gain: formatUsd(b.saleGainUSD),
              pct: (b.gainPercent * 100).toFixed(1),
            })}
          </span>
        </li>
        <li className="remit-trace-step">
          <strong>{t('remittance:traceStep3Title')}</strong>
          {b.unapplied ? (
            <span>{t('remittance:unappliedReason')}</span>
          ) : (
            <span className="mono">
              {t('remittance:traceSplit', {
                index: b.trancheIndex,
                count: b.trancheCount,
                amount: formatUsd(b.amountUSD),
                principal: formatUsd(b.taxFreePrincipalUSD),
                gain: formatUsd(b.taxableGainUSD),
              })}
            </span>
          )}
          {b.reinvestedUSD > 0 && (
            <span className="mono">{t('remittance:traceReinvested', { amount: formatUsd(b.reinvestedUSD) })}</span>
          )}
        </li>
        <li className="remit-trace-step">
          <strong>{t('remittance:traceStep4Title')}</strong>
          <span className="mono">
            {t('remittance:traceThb', {
              amount: formatUsd(b.amountUSD),
              fx: formatFxRate(b.fxRateTHB),
              thb: fmt(b.amountTHB),
              assessable: b.unapplied ? '—' : fmt(b.assessableIncomeTHB),
            })}
          </span>
          {b.outcome === 'loss' && <span>{t('remittance:lossNote')}</span>}
        </li>
      </ol>
    </div>
  );
}
