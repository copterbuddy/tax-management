// ─── Dividend Form ──────────────────────────────────────────────────────────
// Modal form for adding/editing dividend records.
// Uses react-hook-form + zodResolver inside BaseDialog.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslation } from 'react-i18next';
import { COUNTRY_WHT_INFO } from '@/shared/config/constants';
import type { CountryCode, DividendRecord } from '@tax/domain';
import { calculateDividendTHB } from '@tax/domain';
import { BaseDialog } from '@/shared/ui/BaseDialog';
import { formatFxRate } from '@/shared/lib/format';
import { VALIDATION } from '@/shared/config/constants';
import { getLocalTodayIsoDate, isValidCalendarDate } from '@/shared/lib/date';
import { isFxOutsideTypicalRange } from '@/shared/validation/schemas';

interface DividendFormProps {
  open: boolean;
  onClose: () => void;
  onSave: (record: DividendRecord) => void;
  editRecord?: DividendRecord;
  availableSymbols: string[];
}

const EMPTY_NUMERIC = '' as unknown as number;

export function DividendForm({
  open,
  onClose,
  onSave,
  editRecord,
  availableSymbols,
}: DividendFormProps) {
  const { t, i18n } = useTranslation();
  const isEdit = !!editRecord;
  const [draftId, setDraftId] = useState(() => crypto.randomUUID());
  const submittedRef = useRef(false);
  const today = useMemo(() => getLocalTodayIsoDate(), []);

  const schema = useMemo(
    () =>
      z.object({
        date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, { message: t('dividend:formDateRequired') })
          .refine((val) => isValidCalendarDate(val), { message: t('dividend:formDateRequired') })
          .refine((val) => val <= today, { message: t('dividend:formDateFutureError') }),
        symbol: isEdit
          ? z.string().min(1, { message: t('dividend:formSymbolRequired') })
          : z.string().min(1, { message: t('dividend:formSymbolRequired') }),
        country: z.enum(['US', 'UK', 'SG', 'OTHER'] as const),
        whtRate: z
          .number({ message: t('dividend:formWhtRange') })
          .min(0, { message: t('dividend:formWhtRange') })
          .lt(100, { message: t('dividend:formWhtRange') }),
        grossAmountUSD: z
          .number({ message: t('dividend:formGrossRequired') })
          .positive({ message: t('dividend:formGrossRequired') }),
        dividendFxRate: z
          .number({ message: t('dividend:formFxRequired') })
          .positive({ message: t('dividend:formFxRequired') }),
        notes: z.string().optional(),
      }),
    [t, today, isEdit],
  );

  type FormValues = z.infer<typeof schema>;

  const buildDefaults = useMemo(
    () => (): FormValues => ({
      date: editRecord?.date ?? today,
      symbol: editRecord?.symbol ?? '',
      country: editRecord?.country ?? 'US',
      whtRate: editRecord?.whtRate ?? COUNTRY_WHT_INFO.US.defaultWhtRate,
      grossAmountUSD: editRecord ? editRecord.grossAmountUSD : EMPTY_NUMERIC,
      dividendFxRate: editRecord ? editRecord.dividendFxRate : EMPTY_NUMERIC,
      notes: editRecord?.notes ?? '',
    }),
    [editRecord, today],
  );

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: buildDefaults(),
  });

  useEffect(() => {
    if (open) {
      submittedRef.current = false;
      setDraftId(crypto.randomUUID());
      reset(buildDefaults());
    }
  }, [open, editRecord?.id, buildDefaults, reset]);

  const watchedCountry = watch('country') ?? 'US';
  const watchedWhtRate = Number(watch('whtRate')) || 0;
  const watchedGross = Number(watch('grossAmountUSD')) || 0;
  const watchedFx = Number(watch('dividendFxRate')) || 0;

  const isThai = (i18n.language ?? 'th').startsWith('th');
  const countryInfo = COUNTRY_WHT_INFO[watchedCountry];
  const countryNote = isThai ? countryInfo.noteTH : countryInfo.noteEN;

  const whtAmountUSD = watchedGross * (watchedWhtRate / 100);
  const netAmountUSD = watchedGross - whtAmountUSD;
  const snapshots = useMemo(
    () => calculateDividendTHB(watchedGross, watchedWhtRate, watchedFx),
    [watchedGross, watchedWhtRate, watchedFx],
  );

  const countryRegister = register('country');

  const onFormSubmit = (data: FormValues) => {
    if (submittedRef.current) return;
    const whtAmt = Math.round(data.grossAmountUSD * (data.whtRate / 100) * 1e6) / 1e6;
    const netAmt = Math.round((data.grossAmountUSD - whtAmt) * 1e6) / 1e6;
    const thb = calculateDividendTHB(data.grossAmountUSD, data.whtRate, data.dividendFxRate);

    const record: DividendRecord = {
      id: editRecord?.id ?? draftId,
      date: data.date,
      symbol: data.symbol.trim().toUpperCase(),
      country: data.country,
      grossAmountUSD: data.grossAmountUSD,
      whtRate: data.whtRate,
      whtAmountUSD: whtAmt,
      netAmountUSD: netAmt,
      dividendFxRate: data.dividendFxRate,
      grossAmountTHB: thb.grossAmountTHB,
      whtAmountTHB: thb.whtAmountTHB,
      netAmountTHB: thb.netAmountTHB,
      totalRemittedUSD: editRecord?.totalRemittedUSD ?? 0,
      remainingToRemitUSD: Math.max(
        0,
        Math.round((netAmt - (editRecord?.totalRemittedUSD ?? 0)) * 1e6) / 1e6,
      ),
      remittances: editRecord?.remittances ?? [],
      notes: data.notes?.trim() || undefined,
    };

    submittedRef.current = true;
    onSave(record);
    if (!isEdit) {
      reset(buildDefaults());
    }
    onClose();
  };

  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      title={isEdit ? t('dividend:editDividend') : t('dividend:addDividend')}
      size="md"
    >
      <form onSubmit={handleSubmit(onFormSubmit)} className="trade-form" noValidate>
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="div-date">{t('dividend:formDate')}</label>
            <input
              id="div-date"
              type="date"
              max={today}
              className={errors.date ? 'input-error' : ''}
              {...register('date')}
            />
            {errors.date && <span className="error-msg">{errors.date.message}</span>}
          </div>
          <div className="form-group">
            <label htmlFor="div-symbol">{t('dividend:formSymbol')}</label>
            {isEdit ? (
              <input
                id="div-symbol"
                type="text"
                disabled
                className="form-input"
                {...register('symbol')}
              />
            ) : (
              <select
                id="div-symbol"
                className={errors.symbol ? 'input-error' : ''}
                {...register('symbol')}
              >
                <option value="">{t('dividend:formSymbolSelect')}</option>
                {availableSymbols.length === 0 ? (
                  <option value="" disabled>
                    {t('dividend:formNoSymbols')}
                  </option>
                ) : (
                  availableSymbols.map((sym) => (
                    <option key={sym} value={sym}>
                      {sym}
                    </option>
                  ))
                )}
              </select>
            )}
            {errors.symbol && <span className="error-msg">{errors.symbol.message}</span>}
          </div>
        </div>

        <div className="form-row">
          <div className="form-group">
            <label htmlFor="div-country">{t('dividend:formCountry')}</label>
            <select
              id="div-country"
              name={countryRegister.name}
              ref={countryRegister.ref}
              onBlur={countryRegister.onBlur}
              value={watchedCountry}
              onChange={(e) => {
                const next = e.target.value as CountryCode;
                countryRegister.onChange(e);
                setValue('whtRate', COUNTRY_WHT_INFO[next].defaultWhtRate, {
                  shouldValidate: true,
                });
              }}
            >
              {(['US', 'UK', 'SG', 'OTHER'] as CountryCode[]).map((code) => (
                <option key={code} value={code}>
                  {isThai ? COUNTRY_WHT_INFO[code].nameTH : COUNTRY_WHT_INFO[code].nameEN}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="div-wht">{t('dividend:formWhtRate')}</label>
            <input
              id="div-wht"
              type="number"
              inputMode="decimal"
              step="any"
              min={0}
              max={100}
              className={errors.whtRate ? 'input-error' : ''}
              {...register('whtRate', {
                setValueAs: (v) => (v === '' || v == null ? undefined : Number(v)),
              })}
            />
            {errors.whtRate && <span className="error-msg">{errors.whtRate.message}</span>}
            {countryNote && <span className="hint-text">{countryNote}</span>}
          </div>
        </div>

        <div className="form-row">
          <div className="form-group">
            <label htmlFor="div-gross">{t('dividend:formGrossUSD')}</label>
            <input
              id="div-gross"
              type="number"
              inputMode="decimal"
              step="any"
              min={0}
              placeholder="e.g. 1000"
              className={errors.grossAmountUSD ? 'input-error' : ''}
              {...register('grossAmountUSD', {
                setValueAs: (v) => (v === '' || v == null ? undefined : Number(v)),
              })}
            />
            {errors.grossAmountUSD && (
              <span className="error-msg">{errors.grossAmountUSD.message}</span>
            )}
          </div>
          <div className="form-group">
            <label htmlFor="div-fx">{t('dividend:formFxRate')}</label>
            <input
              id="div-fx"
              type="number"
              inputMode="decimal"
              step="any"
              min={0}
              placeholder="e.g. 35.00"
              className={errors.dividendFxRate ? 'input-error' : ''}
              {...register('dividendFxRate', {
                setValueAs: (v) => (v === '' || v == null ? undefined : Number(v)),
              })}
            />
            {errors.dividendFxRate && (
              <span className="error-msg">{errors.dividendFxRate.message}</span>
            )}
            {isFxOutsideTypicalRange(watchedFx) && (
              <span className="form-warning" role="status">
                {t('common:fxSoftWarning', {
                  fx: watchedFx,
                  min: VALIDATION.FX_RATE_MIN,
                  max: VALIDATION.FX_RATE_MAX,
                })}
              </span>
            )}
          </div>
        </div>

        {watchedGross > 0 && watchedFx > 0 && (
          <div className="remit-preview">
            <div className="remit-preview-title">{t('dividend:formPreviewTitle')}</div>
            <div className="remit-preview-line">
              <span>{t('dividend:formPreviewGross')}:</span>
              <span className="mono">
                ${watchedGross.toFixed(2)} × {formatFxRate(watchedFx)} = ฿
                {snapshots.grossAmountTHB.toFixed(2)}
              </span>
            </div>
            <div className="remit-preview-line">
              <span>
                {t('dividend:formPreviewWht')} ({watchedWhtRate.toFixed(1)}%):
              </span>
              <span className="mono">
                -${whtAmountUSD.toFixed(2)} × {formatFxRate(watchedFx)} = -฿
                {snapshots.whtAmountTHB.toFixed(2)}
              </span>
            </div>
            <div className="remit-preview-divider" />
            <div className="remit-preview-line" style={{ fontWeight: 600 }}>
              <span>{t('dividend:formPreviewNet')}:</span>
              <span className="mono">
                ${netAmountUSD.toFixed(2)} × {formatFxRate(watchedFx)} = ฿
                {snapshots.netAmountTHB.toFixed(2)}
              </span>
            </div>
            <div className="remit-preview-info">{t('dividend:formPreviewInfo')}</div>
          </div>
        )}

        <div className="form-group">
          <label htmlFor="div-notes">{t('dividend:formNotes')}</label>
          <input
            id="div-notes"
            type="text"
            placeholder={t('dividend:formNotesPlaceholder')}
            {...register('notes')}
          />
        </div>

        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            {t('dividend:formCancel')}
          </button>
          <button type="submit" className="btn btn-primary">
            {t('dividend:formSave')}
          </button>
        </div>
      </form>
    </BaseDialog>
  );
}
