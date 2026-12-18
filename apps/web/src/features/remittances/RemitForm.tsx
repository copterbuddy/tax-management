import { useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { RealizedGainResult, RemittanceRecord } from '@tax/domain';
import { validateTradeRemittance as validateRemittance } from '@tax/domain';
import { useTranslation } from 'react-i18next';
import { BaseDialog } from '@/shared/ui/BaseDialog';
import { TaxSplitBar } from '@/features/remittances';
import { computeRemittanceBreakdown } from '@tax/domain';
import { formatUsd } from '@/shared/lib/format';
import { getLocalTodayIsoDate, isValidCalendarDate } from '@/shared/lib/date';
import { isFxOutsideTypicalRange } from '@/shared/validation/schemas';
import { VALIDATION } from '@/shared/config/constants';

// ─── Form Schema ───────────────────────────────────────────────────────────

type RemitFormData = {
  sellTradeId: string;
  amountUSD: number;
  remitDate: string;
  fxRateTHB: number;
  notes?: string;
};

const EMPTY_NUMERIC = '' as unknown as number;

// ─── Props ─────────────────────────────────────────────────────────────────

interface RemitFormProps {
  gains: RealizedGainResult[];
  remittance?: RemittanceRecord | null;
  /** Gain to preselect when the form is opened for a specific outstanding sale. */
  initialSellTradeId?: string;
  /** Returns `false` when the dispatch was refused, so the form can stay open. */
  onSubmit: (remittance: RemittanceRecord) => boolean | void;
  onCancel: () => void;
}

function generateId(): string {
  return `rem_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
}

// ─── Component ─────────────────────────────────────────────────────────────

export function RemitForm({
  gains,
  remittance,
  initialSellTradeId,
  onSubmit,
  onCancel,
}: RemitFormProps) {
  const { t } = useTranslation();
  const isEdit = !!remittance;
  const today = useMemo(() => getLocalTodayIsoDate(), []);
  const [draftId] = useState(() => generateId());
  const submittedRef = useRef(false);

  const gainsRef = useRef(gains);
  gainsRef.current = gains;

  const remitFormSchema = useMemo(
    () =>
      z
        .object({
          sellTradeId: z.string().min(1, t('remittance:remitTradeRequired')),
          amountUSD: z
            .number({ message: t('remittance:remitAmountPositive') })
            .positive(t('remittance:remitAmountPositive')),
          remitDate: z
            .string()
            .refine((v) => isValidCalendarDate(v), { message: t('remittance:remitDateRequired') })
            .refine((v) => v <= today, { message: t('remittance:remitDateFuture') }),
          fxRateTHB: z
            .number({ message: t('remittance:remitFxPositive') })
            .positive(t('remittance:remitFxPositive'))
            .refine((v) => Number.isFinite(v), { message: t('remittance:remitFxPositive') }),
          notes: z.string().optional(),
        })
        .superRefine((data, ctx) => {
          const gain = gainsRef.current.find((g) => g.sellTradeId === data.sellTradeId);
          if (gain && isValidCalendarDate(data.remitDate) && data.remitDate < gain.sellDate) {
            ctx.addIssue({
              code: 'custom',
              path: ['remitDate'],
              message: t('remittance:remitDateBeforeSale', { date: gain.sellDate }),
            });
          }
        }),
    [t, today],
  );

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    setError,
    formState: { errors },
  } = useForm<RemitFormData>({
    resolver: zodResolver(remitFormSchema) as never,
    defaultValues: {
      sellTradeId: remittance?.sellTradeId || initialSellTradeId || '',
      amountUSD: remittance ? remittance.amountUSD : EMPTY_NUMERIC,
      remitDate: remittance?.remitDate || today,
      fxRateTHB: remittance ? remittance.fxRateTHB : EMPTY_NUMERIC,
      notes: remittance?.notes || '',
    },
  });

  const sellTradeId = watch('sellTradeId');
  const amountUSD = watch('amountUSD');
  const fxRateTHB = watch('fxRateTHB');

  const sellTrades = gains.filter((g) => {
    if (g.remainingProceedsUSD > 0) return true;
    // When editing, always include the trade the remittance currently belongs to
    if (isEdit && remittance && g.sellTradeId === remittance.sellTradeId) return true;
    return false;
  });
  const selectedGain = gains.find((g) => g.sellTradeId === sellTradeId);
  // An unapplied record is already excluded from totalRemitted, so only an applied one frees up room.
  const previousAppliedAmount =
    isEdit && remittance && !remittance.unapplied && remittance.sellTradeId === sellTradeId
      ? remittance.amountUSD
      : 0;
  const quickFillAmount = selectedGain
    ? Math.round((selectedGain.remainingProceedsUSD + previousAppliedAmount) * 100) / 100
    : 0;

  const rejectionMessage = (
    code: 'nonPositive' | 'saleMismatch' | 'exceedsProceeds' | undefined,
    availableUSD: number,
  ): string => {
    if (code === 'exceedsProceeds') {
      return `${t('remittance:remitExceeds')}: $${availableUSD.toFixed(2)}`;
    }
    if (code === 'nonPositive') {
      return t('remittance:remitAmountPositive');
    }
    return t('remittance:remitWrongSale');
  };

  const onFormSubmit = (data: RemitFormData) => {
    if (submittedRef.current) return;
    const amount = Number(data.amountUSD);

    // When editing, the old remittance still counts toward totalRemitted,
    // so the effective available = remaining + oldAmount
    const previousAmount = previousAppliedAmount;
    const effectiveRemaining = selectedGain
      ? selectedGain.remainingProceedsUSD + previousAmount
      : 0;

    const remittanceRecord: RemittanceRecord = {
      id: remittance?.id || draftId,
      sellTradeId: data.sellTradeId,
      amountUSD: amount,
      remitDate: data.remitDate,
      fxRateTHB: Number(data.fxRateTHB),
      notes: data.notes?.trim() || undefined,
      ...(remittance?.docRef ? { docRef: remittance.docRef } : {}),
    };

    if (selectedGain) {
      // Validate against a candidate gain that does not double-count the record being edited.
      const candidate: RealizedGainResult = {
        ...selectedGain,
        totalRemittedUSD: selectedGain.totalRemittedUSD - previousAmount,
        remainingProceedsUSD: effectiveRemaining,
      };
      const result = validateRemittance(candidate, remittanceRecord);
      if (!result.valid) {
        setError('amountUSD', {
          message: rejectionMessage(result.code, effectiveRemaining),
        });
        return;
      }
    }

    submittedRef.current = true;
    if (onSubmit(remittanceRecord) === false) {
      submittedRef.current = false;
      setError('root', { message: t('remittance:remitRejected') });
    }
  };

  const numAmount = Number(amountUSD);
  const numFx = Number(fxRateTHB);
  const showPreview = Boolean(
    selectedGain &&
    Number.isFinite(numAmount) &&
    numAmount > 0 &&
    Number.isFinite(numFx) &&
    numFx > 0,
  );
  const remitDateValue = watch('remitDate');
  const previewBreakdown =
    showPreview && selectedGain
      ? computeRemittanceBreakdown(
          selectedGain,
          {
            id: 'preview',
            sellTradeId: selectedGain.sellTradeId,
            amountUSD: numAmount,
            remitDate: remitDateValue,
            fxRateTHB: numFx,
          },
          1,
          1,
        )
      : null;
  const isCrossYear = Boolean(
    selectedGain &&
    /^\d{4}/.test(remitDateValue) &&
    selectedGain.sellDate.slice(0, 4) !== remitDateValue.slice(0, 4),
  );
  const gainPortionUSD = previewBreakdown ? previewBreakdown.taxableGainUSD : 0;
  const estimatedTaxable = previewBreakdown ? previewBreakdown.assessableIncomeTHB : 0;

  return (
    <BaseDialog
      open={true}
      onClose={onCancel}
      title={isEdit ? t('remittance:remitEditTitle') : t('remittance:remitFormTitle')}
      size="md"
    >
      <form onSubmit={handleSubmit(onFormSubmit)} className="trade-form" noValidate>
        <div className="form-group">
          <label htmlFor="remit-trade">{t('remittance:remitFormTrade')}</label>
          <select
            id="remit-trade"
            {...(isEdit
              ? { disabled: true, value: sellTradeId, onChange: () => undefined }
              : register('sellTradeId'))}
          >
            <option value="">{t('remittance:remitFormSelect')}</option>
            {sellTrades.map((g) => (
              <option key={g.sellTradeId} value={g.sellTradeId}>
                {g.symbol} ({g.sellDate}) — {t('remittance:remitFormRemaining')}: $
                {g.remainingProceedsUSD.toFixed(2)} | {t('remittance:remitFormGain')}:{' '}
                {formatUsd(g.gainUSD, { showPlus: true, thousands: false })}
              </option>
            ))}
          </select>
          {errors.sellTradeId && <span className="error-msg">{errors.sellTradeId.message}</span>}
        </div>

        {sellTrades.length === 0 && (
          <p className="empty-hint">{t('remittance:remitFormNoSells')}</p>
        )}

        {selectedGain && (
          <div className="remit-info">
            <span>
              {t('remittance:remitFormGain')}:{' '}
              {formatUsd(selectedGain.gainUSD, { thousands: false })} (
              {(selectedGain.gainPercent * 100).toFixed(1)}%)
            </span>
            <span>
              {t('remittance:remitFormRemaining')}: ${selectedGain.remainingProceedsUSD.toFixed(2)}
            </span>
          </div>
        )}

        {isCrossYear && selectedGain && (
          <p className="remit-note remit-cross-year-note">
            {t('remittance:remitFormCrossYearNote', {
              sellYear: selectedGain.sellDate.slice(0, 4),
              remitYear: remitDateValue.slice(0, 4),
            })}
          </p>
        )}

        <div className="form-row">
          <div className="form-group">
            <label htmlFor="remit-date">{t('remittance:remitFormDate')}</label>
            <input
              id="remit-date"
              type="date"
              max={today}
              {...register('remitDate')}
              className={errors.remitDate ? 'input-error' : ''}
            />
            {errors.remitDate && <span className="error-msg">{errors.remitDate.message}</span>}
          </div>
          <div className="form-group">
            <label htmlFor="remit-amount">{t('remittance:remitFormAmount')}</label>
            <input
              id="remit-amount"
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              placeholder="e.g. 1000"
              {...register('amountUSD', {
                setValueAs: (v) => (v === '' || v == null ? undefined : Number(v)),
              })}
              className={errors.amountUSD ? 'input-error' : ''}
            />
            <span className="hint-text">{t('remittance:remitFormAmountHint')}</span>
            {selectedGain && quickFillAmount > 0 && (
              <button
                type="button"
                className="btn btn-link"
                onClick={() => setValue('amountUSD', quickFillAmount)}
              >
                {t('remittance:remitFormRemitRemaining', { amount: quickFillAmount.toFixed(2) })}
              </button>
            )}
            {errors.amountUSD && <span className="error-msg">{errors.amountUSD.message}</span>}
          </div>
        </div>

        <div className="form-row">
          <div className="form-group">
            <label htmlFor="remit-fx">{t('remittance:remitFormFx')}</label>
            <input
              id="remit-fx"
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              placeholder="e.g. 36.50"
              {...register('fxRateTHB', {
                setValueAs: (v) => (v === '' || v == null ? undefined : Number(v)),
              })}
              className={errors.fxRateTHB ? 'input-error' : ''}
            />
            {errors.fxRateTHB && <span className="error-msg">{errors.fxRateTHB.message}</span>}
            {isFxOutsideTypicalRange(numFx) && (
              <span className="form-warning" role="status">
                {t('common:fxSoftWarning', {
                  fx: numFx,
                  min: VALIDATION.FX_RATE_MIN,
                  max: VALIDATION.FX_RATE_MAX,
                })}
              </span>
            )}
          </div>
        </div>

        <div className="form-group">
          <label htmlFor="remit-notes">{t('remittance:remitFormNotes')}</label>
          <input
            id="remit-notes"
            type="text"
            placeholder={t('remittance:remitFormNotesPlaceholder')}
            {...register('notes')}
          />
        </div>

        {errors.root && <div className="validation-error">{errors.root.message}</div>}

        {showPreview && selectedGain && (
          <div className="remit-preview" aria-label={t('remittance:remitFormPreview')}>
            <div className="trade-live-summary" aria-live="polite">
              <div className="trade-live-summary-item">
                <span className="trade-live-summary-label">
                  {t('remittance:remitFormPreviewRemit')}
                </span>
                <span className="trade-live-summary-value mono">${numAmount.toFixed(2)}</span>
              </div>
              <div className="trade-live-summary-item">
                <span className="trade-live-summary-label">
                  {t('remittance:remitFormPreviewGain', {
                    pct: (selectedGain.gainPercent * 100).toFixed(1),
                  })}
                </span>
                <span className="trade-live-summary-value mono">${gainPortionUSD.toFixed(2)}</span>
              </div>
              <div className="trade-live-summary-item is-total">
                <span className="trade-live-summary-label">{t('remittance:colTaxable')}</span>
                <span className="trade-live-summary-value mono">
                  ฿{estimatedTaxable.toFixed(2)}
                </span>
              </div>
            </div>
            {previewBreakdown && (
              <TaxSplitBar
                outcome={previewBreakdown.outcome}
                taxableShareRatio={previewBreakdown.taxableShareRatio}
                assessableTHB={previewBreakdown.assessableIncomeTHB}
                principalTHB={previewBreakdown.taxFreePrincipalTHB}
              />
            )}
            {previewBreakdown?.outcome === 'loss' && (
              <p className="remit-note remit-loss-note">{t('remittance:remitFormLossNote')}</p>
            )}
            <p className="remit-note">{t('remittance:remitFormPreviewNote')}</p>
          </div>
        )}

        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            {t('remittance:remitFormCancel')}
          </button>
          <button type="submit" className="btn btn-primary">
            {isEdit ? t('remittance:remitEditSubmit') : t('remittance:remitFormSubmit')}
          </button>
        </div>
      </form>
    </BaseDialog>
  );
}
