import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MONEY_TOLERANCE_USD, VALIDATION } from '@/shared/config/constants';
import {
  simulateOffshoreGainTHB,
  type RemittanceOutcome,
  type TaxYearJourneySummary,
} from '@tax/domain';
import { IconChevronDown } from '@/shared/ui/Icons';
import { TaxSplitBar } from '@/features/remittances';

interface ProceedsJourneyCardProps {
  journey: TaxYearJourneySummary;
}

import { formatAmount as fmt } from '@/shared/lib/format';

/** Collapsed-by-default 3-stage Pool (USD) -> Fate (USD) -> Tax Result (THB & USD) flow. */
export function ProceedsJourneyCard({ journey }: ProceedsJourneyCardProps) {
  const { t } = useTranslation();
  const simInputId = useId();
  const [simFxRaw, setSimFxRaw] = useState('');

  useEffect(() => {
    setSimFxRaw('');
  }, [journey.taxYear]);

  const hasSimInput = simFxRaw.trim() !== '';
  const parsedSimFx = hasSimInput ? Number(simFxRaw) : Number.NaN;
  const simulatedTHB = hasSimInput
    ? simulateOffshoreGainTHB(journey.cohortRemainingPotentialGainUSD, parsedSimFx)
    : null;

  const hasOtherYears = journey.cohortRemittedOtherYearsUSD > MONEY_TOLERANCE_USD;
  const fateDenom = journey.fateTotalUSD > 0 ? journey.fateTotalUSD : 0;

  let splitOutcome: RemittanceOutcome = 'breakeven';
  if (journey.assessableGainTHB > 0) splitOutcome = 'gain';
  else if (journey.excludedLossesUSD > MONEY_TOLERANCE_USD) splitOutcome = 'loss';

  const taxableShareRatio =
    journey.totalRemittedTHB > 0
      ? Math.min(1, journey.assessableGainTHB / journey.totalRemittedTHB)
      : 0;

  return (
    <details className="proceeds-journey">
      <summary className="proceeds-journey-summary">
        <span className="proceeds-journey-summary-left">
          <IconChevronDown size={16} className="chevron-icon" />
          <h3>{t('remittance:journeyTitle', { year: journey.taxYear })}</h3>
        </span>
        <span
          className="journey-mini-bar"
          role="img"
          aria-label={t('remittance:journeyMiniAria', {
            remitted: fmt(journey.yearRemittedUSD),
            reinvested: fmt(journey.cohortReinvestedUSD),
            offshore: fmt(journey.cohortRemainingOffshoreUSD),
          })}
        >
          {fateDenom > 0 && (
            <>
              {journey.yearRemittedUSD > 0 && (
                <span
                  className="journey-mini-seg journey-mini-seg--remitted"
                  style={{ width: `${(journey.yearRemittedUSD / fateDenom) * 100}%` }}
                />
              )}
              {hasOtherYears && (
                <span
                  className="journey-mini-seg journey-mini-seg--other-years"
                  style={{ width: `${(journey.cohortRemittedOtherYearsUSD / fateDenom) * 100}%` }}
                />
              )}
              {journey.cohortReinvestedUSD > 0 && (
                <span
                  className="journey-mini-seg journey-mini-seg--reinvested"
                  style={{ width: `${(journey.cohortReinvestedUSD / fateDenom) * 100}%` }}
                />
              )}
              {journey.cohortRemainingOffshoreUSD > 0 && (
                <span
                  className="journey-mini-seg journey-mini-seg--offshore"
                  style={{ width: `${(journey.cohortRemainingOffshoreUSD / fateDenom) * 100}%` }}
                />
              )}
            </>
          )}
        </span>
        <span className="proceeds-journey-summary-metrics mono">
          <span className="journey-summary-metric">
            <span className="journey-summary-label">
              {t('remittance:journeySummaryAssessable')}
            </span>
            <strong>฿{fmt(journey.assessableGainTHB)}</strong>
          </span>
          <span className="journey-summary-metric">
            <span className="journey-summary-label">{t('remittance:journeySummaryOffshore')}</span>
            <strong>${fmt(journey.cohortRemainingOffshoreUSD)}</strong>
          </span>
        </span>
      </summary>

      <div className="proceeds-journey-body">
        {/* Stage 1: Pool (USD) */}
        <section className="journey-stage" aria-label={t('remittance:journeyStage1Title')}>
          <div className="journey-stage-header">
            <span className="journey-stage-title">{t('remittance:journeyStage1Title')}</span>
            <strong className="mono">${fmt(journey.poolTotalUSD)}</strong>
          </div>
          <div className="journey-lanes">
            <div className="journey-lane">
              <span>{t('remittance:journeyPoolSameYear', { year: journey.taxYear })}</span>
              <span className="mono">${fmt(journey.saleYearRevenueUSD)}</span>
            </div>
            <div className="journey-lane-sub mono">
              <span>
                {t('remittance:journeyPoolProfitLoss', {
                  profit: fmt(journey.saleYearProfitableRevenueUSD),
                  loss: fmt(journey.saleYearLossRevenueUSD),
                })}
              </span>
            </div>
            <div className="journey-lane">
              <span>{t('remittance:journeyPoolPriorYears')}</span>
              <span className="mono">${fmt(journey.fromPriorYearSalesUSD)}</span>
            </div>
          </div>
        </section>

        {/* Stage 2: Fate (USD) */}
        <section className="journey-stage" aria-label={t('remittance:journeyStage2Title')}>
          <div className="journey-stage-header">
            <span className="journey-stage-title">{t('remittance:journeyStage2Title')}</span>
            <strong className="mono">${fmt(journey.fateTotalUSD)}</strong>
          </div>
          <div className="journey-lanes">
            <div className="journey-lane journey-lane-remitted">
              <span>{t('remittance:journeyFateRemitted', { year: journey.taxYear })}</span>
              <span className="mono">${fmt(journey.yearRemittedUSD)}</span>
            </div>
            {journey.yearRemittedUSD > MONEY_TOLERANCE_USD && (
              <div className="journey-lane-sub mono">
                <span>
                  {t('remittance:journeyFateRemitSources', {
                    sameYear: fmt(journey.yearRemittedFromSameYearUSD),
                    priorYears: fmt(journey.yearRemittedFromPriorYearsUSD),
                  })}
                </span>
              </div>
            )}
            {hasOtherYears && (
              <div className="journey-lane journey-lane-other-years">
                <span>{t('remittance:journeyFateOtherYears')}</span>
                <span className="mono">${fmt(journey.cohortRemittedOtherYearsUSD)}</span>
              </div>
            )}
            <div className="journey-lane journey-lane-reinvested">
              <span>{t('remittance:journeyFateReinvested')}</span>
              <span className="mono">${fmt(journey.cohortReinvestedUSD)}</span>
            </div>
            <div className="journey-lane journey-lane-offshore">
              <span>{t('remittance:journeyFateOffshore')}</span>
              <span className="mono">${fmt(journey.cohortRemainingOffshoreUSD)}</span>
            </div>
            <div className="journey-lane-sub mono">
              <span>
                {t('remittance:journeyFateOffshoreSplit', {
                  gainSales: fmt(journey.cohortRemainingGainSalesUSD),
                  lossSales: fmt(journey.cohortRemainingLossSalesUSD),
                })}
              </span>
            </div>
          </div>
          {journey.hasUnclampedOverflow && (
            <p className="journey-lane-sub">{t('remittance:journeyOverflowNote')}</p>
          )}
        </section>

        {/* Stage 3: Tax Result & Potential Gain Exposure */}
        <section className="journey-stage" aria-label={t('remittance:journeyStage3Title')}>
          <div className="journey-stage-header">
            <span className="journey-stage-title">{t('remittance:journeyStage3Title')}</span>
            <strong className="mono">฿{fmt(journey.assessableGainTHB)}</strong>
          </div>

          <TaxSplitBar
            outcome={splitOutcome}
            taxableShareRatio={taxableShareRatio}
            assessableTHB={journey.assessableGainTHB}
            principalTHB={journey.taxFreePrincipalTHB}
          />

          <div className="journey-lanes">
            <div className="journey-lane">
              <span>{t('remittance:journeyTaxPrincipal')}</span>
              <span className="mono">฿{fmt(journey.taxFreePrincipalTHB)}</span>
            </div>
            <div className="journey-lane">
              <span>{t('remittance:journeyTaxAssessable')}</span>
              <span className="mono">฿{fmt(journey.assessableGainTHB)}</span>
            </div>
            {journey.excludedLossesUSD > MONEY_TOLERANCE_USD && (
              <div className="journey-lane">
                <span>{t('remittance:journeyExcludedLosses')}</span>
                <span className="mono">${fmt(journey.excludedLossesUSD)}</span>
              </div>
            )}
            <div className="journey-lane journey-lane-exposure">
              <span>{t('remittance:journeyPotentialGainLabel')}</span>
              <span className="mono">${fmt(journey.cohortRemainingPotentialGainUSD)}</span>
            </div>
          </div>

          <div className="journey-sim-box">
            <label htmlFor={simInputId} className="journey-sim-label">
              {t('remittance:journeySimLabel', {
                min: VALIDATION.FX_RATE_MIN,
                max: VALIDATION.FX_RATE_MAX,
              })}
            </label>
            <input
              id={simInputId}
              type="number"
              inputMode="decimal"
              min={VALIDATION.FX_RATE_MIN}
              max={VALIDATION.FX_RATE_MAX}
              step="any"
              className="journey-fx-input"
              placeholder={t('remittance:journeySimPlaceholder')}
              value={simFxRaw}
              onChange={(e) => setSimFxRaw(e.target.value)}
            />
            {simulatedTHB !== null ? (
              <div className="journey-sim-result">
                <span className="journey-sim-badge">{t('remittance:journeySimBadge')}</span>
                <strong className="mono">฿{fmt(simulatedTHB)}</strong>
              </div>
            ) : hasSimInput ? (
              <span className="journey-sim-hint">
                {t('remittance:journeySimInvalid', {
                  min: VALIDATION.FX_RATE_MIN,
                  max: VALIDATION.FX_RATE_MAX,
                })}
              </span>
            ) : null}
          </div>

          <p className="journey-caveat">{t('remittance:journeyCaveat')}</p>
        </section>
      </div>
    </details>
  );
}
