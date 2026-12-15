import { useTranslation } from 'react-i18next';
import type { RemittanceOutcome } from '../engine/taxJourney';

interface TaxSplitBarProps {
  outcome: RemittanceOutcome;
  /** Assessable share of the remitted amount, in [0, 1]. */
  taxableShareRatio: number;
  assessableTHB: number;
  principalTHB: number;
}

const fmtTHB = (val: number) =>
  val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Horizontal bar: tax-free principal vs the assessable-income slice of one remittance. */
export function TaxSplitBar({ outcome, taxableShareRatio, assessableTHB, principalTHB }: TaxSplitBarProps) {
  const { t } = useTranslation();
  const ratio = Math.min(1, Math.max(0, taxableShareRatio));
  const principal = fmtTHB(principalTHB);
  const assessable = fmtTHB(assessableTHB);

  let ariaLabel: string;
  if (outcome === 'unapplied') ariaLabel = t('remittance:taxSplitAriaUnapplied');
  else if (outcome === 'loss') ariaLabel = t('remittance:taxSplitAriaLoss', { principal });
  else if (outcome === 'breakeven') ariaLabel = t('remittance:taxSplitAriaBreakeven', { principal });
  else ariaLabel = t('remittance:taxSplitAria', { principal, assessable });

  const showGain = outcome === 'gain' && ratio > 0;

  return (
    <div className="tax-split" role="img" aria-label={ariaLabel}>
      <div className={`tax-split-track tax-split-track--${outcome}`}>
        {showGain && (
          <>
            <span className="tax-split-principal" style={{ width: `${(1 - ratio) * 100}%` }} />
            <span className="tax-split-gain" style={{ width: `${ratio * 100}%` }} />
          </>
        )}
      </div>
      <div className="tax-split-labels mono" aria-hidden="true">
        {outcome === 'unapplied' ? (
          <span>—</span>
        ) : (
          <>
            <span>{showGain ? `${(ratio * 100).toFixed(1)}%` : '0.0%'}</span>
            <span className={showGain ? 'tax-split-label-gain' : undefined}>฿{assessable}</span>
          </>
        )}
      </div>
    </div>
  );
}
