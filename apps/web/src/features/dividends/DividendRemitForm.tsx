// ─── Dividend Remittance Form ───────────────────────────────────────────────
// Modal for recording a dividend remittance into Thailand.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslation } from 'react-i18next';
import type { DividendRecord, DividendRemittance } from '@tax/domain';
import {
  calculateWhtCredit,
  validateDividendRemittance as validateRemittance,
  type DividendValidationErrorCode as ValidationErrorCode,
} from '@tax/domain';
import { BaseDialog } from '@/shared/ui/BaseDialog';
import { formatFxRate } from '@/shared/lib/format';
import { VALIDATION } from '@/shared/config/constants';
import { getLocalTodayIsoDate, isValidCalendarDate } from '@/shared/lib/date';
import { isFxOutsideTypicalRange } from '@/shared/validation/schemas';

interface DividendRemitFormProps {
  open: boolean;
  onClose: () => void;
  /** Returns `false` when the dispatch was refused, so the form can stay open. */
  onRemit: (remittance: DividendRemittance) => boolean | void;
  dividend: DividendRecord;
}

const EMPTY_NUMERIC = '' as unknown as number;

export function DividendRemitForm({ open, onClose, onRemit, dividend }: DividendRemitFormProps) {
  const { t } = useTranslation();
  const [draftId, setDraftId] = useState(() => crypto.randomUUID());
  const submittedRef = useRef(false);
  const [rootError, setRootError] = useState('');
  const today = useMemo(() => getLocalTodayIsoDate(), []);

  const schema = useMemo(
    () =>
      z.object({
        remitDate: z
          .string()
          .min(1, { message: t('dividend:remitDateRequired') })
          .refine((val) => isValidCalendarDate(val), { message: t('dividend:remitDateRequired') })
          .refine((val) => val <= today, { message: t('dividend:remitDateFutureError') })
          .refine((val) => val >= dividend.date, {
            message: t('dividend:remitDateBeforeDividend', { date: dividend.date }),
          }),
        remitFxRate: z
          .number({ message: t('dividend:remitFxRequired') })
          .positive({ message: t('dividend:remitFxRequired') }),
        amountUSD: z
          .number({ message: t('dividend:remitInvalidAmount') })
          .positive({ message: t('remittance:remitAmountPositive') }),
        notes: z.string().optional(),
      }),
    [t, today, dividend.date],
  );

  type FormValues = z.infer<typeof schema>;

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      remitDate: today,
      remitFxRate: EMPTY_NUMERIC,
      amountUSD: EMPTY_NUMERIC,
      notes: '',
    },
  });

  useEffect(() => {
    if (open) {
      submittedRef.current = false;
      setRootError('');
      setDraftId(crypto.randomUUID());
      reset({
        remitDate: today,
        remitFxRate: EMPTY_NUMERIC,
        amountUSD: EMPTY_NUMERIC,
        notes: '',
      });
    }
  }, [open, dividend.id, today, reset]);

  const watchedAmount = Number(watch('amountUSD')) || 0;
  const watchedFxRate = Number(watch('remitFxRate')) || 0;
  const watchedDate = watch('remitDate') ?? '';

  // ─── Computed ────────────────────────────────────────────────────────

  const remainingNetUSD = Math.max(0, dividend.netAmountUSD - dividend.totalRemittedUSD);

  const whtCreditTHB = useMemo(
    () =>
      calculateWhtCredit(
        watchedAmount,
        dividend.netAmountUSD,
        dividend.whtAmountUSD,
        watchedFxRate,
        remainingNetUSD,
      ),
    [watchedAmount, dividend.netAmountUSD, dividend.whtAmountUSD, watchedFxRate, remainingNetUSD],
  );

  const remitTHB = watchedAmount * watchedFxRate;
  const reportableIncomeTHB = remitTHB + whtCreditTHB; // PND 90 gross assessable income (Net received + WHT credit)

  // ─── Handlers ────────────────────────────────────────────────────────

  const handleRemitAll = () => {
    setValue('amountUSD', Math.round(dividend.remainingToRemitUSD * 1e6) / 1e6, {
      shouldValidate: true,
      shouldDirty: true,
    });
  };

  const rejectionMessage = (code: ValidationErrorCode | undefined): string => {
    if (code === 'exceedsRemaining') {
      return `${t('remittance:remitExceeds')}: $${dividend.remainingToRemitUSD.toFixed(2)}`;
    }
    if (code === 'nonPositive') {
      return t('remittance:remitAmountPositive');
    }
    return t('dividend:remitInvalidAmount');
  };

  const onFormSubmit = (data: FormValues) => {
    if (submittedRef.current) return;
    setRootError('');

    const result = validateRemittance(dividend, data.amountUSD);
    if (!result.valid) {
      setRootError(rejectionMessage(result.code));
      return;
    }

    const thb = data.amountUSD * data.remitFxRate;
    const credit = calculateWhtCredit(
      data.amountUSD,
      dividend.netAmountUSD,
      dividend.whtAmountUSD,
      data.remitFxRate,
      remainingNetUSD,
    );

    const remittance: DividendRemittance = {
      id: draftId,
      dividendId: dividend.id,
      amountUSD: data.amountUSD,
      remitDate: data.remitDate,
      remitFxRate: data.remitFxRate,
      remitTHB: thb,
      reportableIncomeTHB: thb,
      whtCreditTHB: credit,
      notes: data.notes || undefined,
    };

    submittedRef.current = true;
    if (onRemit(remittance) === false) {
      submittedRef.current = false;
      setRootError(t('remittance:remitRejected'));
      return;
    }

    reset({
      remitDate: today,
      remitFxRate: EMPTY_NUMERIC,
      amountUSD: EMPTY_NUMERIC,
      notes: '',
    });
    onClose();
  };

  const isSubmitDisabled = !(
    watchedAmount > 0 &&
    Number.isFinite(watchedAmount) &&
    watchedFxRate > 0 &&
    Number.isFinite(watchedFxRate) &&
    Boolean(watchedDate)
  );

  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      size="sm"
      title={t('dividend:remitDialogTitle')}
      subtitle={`(${dividend.symbol} — $${dividend.remainingToRemitUSD.toFixed(2)} ${t('dividend:remitRemaining')})`}
    >
      <form onSubmit={handleSubmit(onFormSubmit)} className="trade-form" noValidate>
        {rootError && (
          <div className="form-error-banner" role="alert">
            {rootError}
          </div>
        )}

        {/* Row 1: Remit Date + FX Rate */}
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="dremit-date">{t('dividend:remitDate')}</label>
            <input
              id="dremit-date"
              type="date"
              max={today}
              {...register('remitDate')}
              className={`form-input${errors.remitDate ? ' input-error' : ''}`}
            />
            {errors.remitDate && <span className="error-msg">{errors.remitDate.message}</span>}
          </div>
          <div className="form-group">
            <label htmlFor="dremit-fx">{t('dividend:remitFxRate')}</label>
            <input
              id="dremit-fx"
              type="number"
              inputMode="decimal"
              step="any"
              min={0}
              {...register('remitFxRate', {
                setValueAs: (v) => (v === '' || v == null ? undefined : Number(v)),
              })}
              className={`form-input${errors.remitFxRate ? ' input-error' : ''}`}
              placeholder="e.g. 35.00"
            />
            {errors.remitFxRate && <span className="error-msg">{errors.remitFxRate.message}</span>}
            {isFxOutsideTypicalRange(watchedFxRate) && (
              <span className="form-warning" role="status">
                {t('common:fxSoftWarning', {
                  fx: watchedFxRate,
                  min: VALIDATION.FX_RATE_MIN,
                  max: VALIDATION.FX_RATE_MAX,
                })}
              </span>
            )}
          </div>
        </div>

        {/* Row 2: Amount */}
        <div className="form-group">
          <label htmlFor="dremit-amount">{t('dividend:remitAmount')}</label>
          <div className="form-input-with-action">
            <input
              id="dremit-amount"
              type="number"
              inputMode="decimal"
              step="any"
              min={0}
              {...register('amountUSD', {
                setValueAs: (v) => (v === '' || v == null ? undefined : Number(v)),
              })}
              className={`form-input${errors.amountUSD ? ' input-error' : ''}`}
              placeholder="0.00"
              style={{ flex: 1 }}
            />
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={handleRemitAll}
              title={t('dividend:remitRemitAll')}
            >
              {t('dividend:remitRemitAll')}
            </button>
          </div>
          {errors.amountUSD && <span className="error-msg">{errors.amountUSD.message}</span>}
          <small style={{ color: 'var(--color-text-tertiary)', fontSize: 'var(--text-xs)' }}>
            {t('dividend:remitMax')}: ${dividend.remainingToRemitUSD.toFixed(2)}
          </small>
        </div>

        {/* Preview */}
        {watchedAmount > 0 && watchedFxRate > 0 && (
          <div className="remit-preview">
            <div className="remit-preview-title">{t('dividend:remitPreviewTitle')}</div>
            <div className="remit-preview-line">
              <span>{t('dividend:remitPreviewReceived')}:</span>
              <span className="mono">
                ${watchedAmount.toFixed(2)} × {formatFxRate(watchedFxRate)} = ฿{remitTHB.toFixed(2)}
              </span>
            </div>
            <div className="remit-preview-divider" />
            <div className="remit-preview-line" style={{ fontWeight: 600 }}>
              <span>{t('dividend:remitPreviewReportable')}:</span>
              <span className="mono">฿{reportableIncomeTHB.toFixed(2)}</span>
            </div>
            <div className="remit-preview-line">
              <span>{t('dividend:remitPreviewWhtCredit')}:</span>
              <span className="mono">฿{whtCreditTHB.toFixed(2)}</span>
            </div>
            <div className="remit-preview-info">{t('dividend:remitPreviewInfo')}</div>
          </div>
        )}

        {/* Notes */}
        <div className="form-group">
          <label htmlFor="dremit-notes">{t('dividend:formNotes')}</label>
          <input
            id="dremit-notes"
            type="text"
            {...register('notes')}
            className="form-input"
            placeholder={t('dividend:formNotesPlaceholder')}
          />
        </div>

        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            {t('dividend:formCancel')}
          </button>
          <button type="submit" className="btn btn-primary" disabled={isSubmitDisabled}>
            {t('dividend:remitSubmit')}
          </button>
        </div>
      </form>
    </BaseDialog>
  );
}
