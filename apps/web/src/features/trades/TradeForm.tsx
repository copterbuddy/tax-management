import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { TradeTransaction, TradeType, ProviderType, FifoLot } from '@tax/domain';
import {
  PROVIDER_OPTIONS,
  DATE_LIMITS,
  VALIDATION,
  QTY_EPSILON,
  FLOAT_EPS,
} from '@/shared/config/constants';
import { notionalMismatchUSD } from '@tax/domain';
import { getLocalMinTradeDate, getLocalTodayIsoDate, isValidCalendarDate } from '@/shared/lib/date';
import { useTranslation } from 'react-i18next';
import { BaseDialog } from '@/shared/ui/BaseDialog';
import { TradeTypeToggle } from './TradeTypeToggle';
import { IconChevronDown, IconChevronRight } from '@/shared/ui/Icons';

// ─── Form Schema ───────────────────────────────────────────────────────────

type TradeFormT = (key: string, opts?: Record<string, unknown>) => string;

function createTradeFormSchema(t: TradeFormT, min: string, max: string) {
  const nonNeg = z
    .number({ message: t('trade:formAmountNonNegative') })
    .min(0, t('trade:formAmountNonNegative'));
  return z.object({
    date: z
      .string()
      .refine((v) => isValidCalendarDate(v), { message: t('trade:formDateInvalid') })
      .refine((v) => !isValidCalendarDate(v) || (v >= min && v <= max), {
        message: t('trade:formDateOutOfRange'),
      }),
    symbol: z.string().min(1, t('trade:formSymbolRequired')).max(VALIDATION.SYMBOL_MAX_LENGTH),
    type: z.enum(['BUY', 'SELL']),
    provider: z.enum(PROVIDER_OPTIONS as [string, ...string[]]),
    quantity: z
      .number({ message: t('trade:formQuantityPositive') })
      .positive(t('trade:formQuantityPositive'))
      .max(VALIDATION.QUANTITY_MAX, t('trade:formQuantityPositive')),
    priceUSD: z
      .number({ message: t('trade:formPriceRange') })
      .min(VALIDATION.PRICE_MIN, t('trade:formPriceRange'))
      .max(VALIDATION.PRICE_MAX, t('trade:formPriceRange')),
    /** Optional slip gross amount; undefined means "not recorded", never 0. */
    grossAmountUSD: nonNeg.optional(),
    commissionUSD: nonNeg,
    exchangeFeeUSD: nonNeg,
    tafFeeUSD: nonNeg,
    commissionRebateUSD: nonNeg,
    vatUSD: nonNeg,
    notes: z.string().optional(),
  });
}

type TradeFormData = z.infer<ReturnType<typeof createTradeFormSchema>>;

const EMPTY_NUMERIC = '' as unknown as number;

// ─── Props ─────────────────────────────────────────────────────────────────

interface TradeFormProps {
  trade?: TradeTransaction | null;
  onSubmit: (trade: TradeTransaction) => void;
  onCancel: () => void;
  onValidate?: (trade: TradeTransaction) => string | null;
  /** DIP: Pass remaining lots for real-time provider availability display */
  remainingLots?: FifoLot[];
}

function generateId(): string {
  return `trd_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
}

// ─── Component ─────────────────────────────────────────────────────────────

export function TradeForm({
  trade,
  onSubmit,
  onCancel,
  onValidate,
  remainingLots = [],
}: TradeFormProps) {
  const { t } = useTranslation();
  const [draftId] = useState(() => generateId());
  const submittedRef = useRef(false);

  const today = useMemo(() => getLocalTodayIsoDate(), []);

  const dateConstraints = useMemo(() => {
    const minDate = getLocalMinTradeDate(DATE_LIMITS.MAX_PAST_YEARS);
    if (trade) {
      return { min: trade.date < minDate ? trade.date : minDate, max: today };
    }
    return { min: minDate, max: today };
  }, [trade, today]);

  const tradeFormSchema = useMemo(
    () =>
      createTradeFormSchema(t as unknown as TradeFormT, dateConstraints.min, dateConstraints.max),
    [t, dateConstraints],
  );

  const {
    register,
    handleSubmit,
    control,
    reset,
    watch,
    setValue,
    setError,
    getValues,
    clearErrors,
    formState: { errors },
  } = useForm<TradeFormData>({
    resolver: zodResolver(tradeFormSchema) as never,
    defaultValues: {
      date: trade?.date ?? today,
      symbol: trade?.symbol ?? '',
      type: (trade?.type as 'BUY' | 'SELL') ?? 'BUY',
      provider: (trade?.provider as string) ?? 'Dime',
      quantity: trade ? trade.quantity : EMPTY_NUMERIC,
      priceUSD: trade ? trade.priceUSD : EMPTY_NUMERIC,
      grossAmountUSD: trade?.grossAmountUSD,
      commissionUSD: trade && trade.commissionUSD > 0 ? trade.commissionUSD : EMPTY_NUMERIC,
      exchangeFeeUSD: trade && trade.exchangeFeeUSD > 0 ? trade.exchangeFeeUSD : EMPTY_NUMERIC,
      tafFeeUSD: trade
        ? trade.tafFeeUSD > 0
          ? trade.tafFeeUSD
          : trade.type === 'SELL'
            ? EMPTY_NUMERIC
            : 0
        : 0,
      commissionRebateUSD:
        trade && trade.commissionRebateUSD > 0 ? trade.commissionRebateUSD : EMPTY_NUMERIC,
      vatUSD: trade && trade.vatUSD > 0 ? trade.vatUSD : EMPTY_NUMERIC,
      notes: trade?.notes ?? '',
    },
  });

  // react-hook-form's reset() skips DOM updates for `undefined` values, so the
  // optional slip gross amount has to be cleared on the input itself.
  const grossAmountRef = useRef<HTMLInputElement | null>(null);
  const syncGrossAmountInput = (value?: number) => {
    if (grossAmountRef.current) {
      grossAmountRef.current.value = value === undefined ? '' : String(value);
    }
  };

  // Reset form when trade prop changes (edit vs add)
  useEffect(() => {
    reset({
      date: trade?.date ?? today,
      symbol: trade?.symbol ?? '',
      type: (trade?.type as 'BUY' | 'SELL') ?? 'BUY',
      provider: (trade?.provider as string) ?? 'Dime',
      quantity: trade ? trade.quantity : EMPTY_NUMERIC,
      priceUSD: trade ? trade.priceUSD : EMPTY_NUMERIC,
      grossAmountUSD: trade?.grossAmountUSD,
      commissionUSD: trade && trade.commissionUSD > 0 ? trade.commissionUSD : EMPTY_NUMERIC,
      exchangeFeeUSD: trade && trade.exchangeFeeUSD > 0 ? trade.exchangeFeeUSD : EMPTY_NUMERIC,
      tafFeeUSD: trade
        ? trade.tafFeeUSD > 0
          ? trade.tafFeeUSD
          : trade.type === 'SELL'
            ? EMPTY_NUMERIC
            : 0
        : 0,
      commissionRebateUSD:
        trade && trade.commissionRebateUSD > 0 ? trade.commissionRebateUSD : EMPTY_NUMERIC,
      vatUSD: trade && trade.vatUSD > 0 ? trade.vatUSD : EMPTY_NUMERIC,
      notes: trade?.notes ?? '',
    });
    syncGrossAmountInput(trade?.grossAmountUSD);
  }, [trade, reset, today]);

  // ─── Sellable Options (SELL mode Symbol dropdown) ─────────────────────────

  interface SellableOption {
    symbol: string;
    provider: ProviderType;
    totalRemaining: number;
  }

  const sellableOptions = useMemo<SellableOption[]>(() => {
    const map = new Map<string, SellableOption>();
    for (const lot of remainingLots) {
      const key = `${lot.symbol}|${lot.provider}`;
      const existing = map.get(key);
      if (existing) {
        existing.totalRemaining += lot.remainingQuantity;
      } else {
        map.set(key, {
          symbol: lot.symbol,
          provider: lot.provider,
          totalRemaining: lot.remainingQuantity,
        });
      }
    }
    return Array.from(map.values())
      .filter((o) => o.totalRemaining > 0)
      .sort((a, b) => a.symbol.localeCompare(b.symbol) || a.provider.localeCompare(b.provider));
  }, [remainingLots]);

  const allSellableOptions = useMemo(() => {
    const options = [...sellableOptions];
    if (trade && trade.type === 'SELL') {
      const exists = options.some(
        (o) => o.symbol === trade.symbol && o.provider === trade.provider,
      );
      if (!exists) {
        options.unshift({
          symbol: trade.symbol,
          provider: trade.provider as ProviderType,
          totalRemaining: 0,
        });
      }
    }
    return options;
  }, [sellableOptions, trade]);

  // ─── Watch form values ───────────────────────────────────────────────────

  const watchedType = watch('type');
  const watchedSymbol = watch('symbol');
  const watchedProvider = watch('provider');
  const watchedQuantity = watch('quantity');
  const watchedPriceUSD = watch('priceUSD');
  const watchedGrossAmountUSD = watch('grossAmountUSD');
  const watchedCommissionUSD = watch('commissionUSD');
  const watchedVatUSD = watch('vatUSD');
  const watchedExchangeFeeUSD = watch('exchangeFeeUSD');
  const watchedTafFeeUSD = watch('tafFeeUSD');
  const watchedRebateUSD = watch('commissionRebateUSD');

  const hasInitialSecondaryData = Boolean(
    trade &&
    (trade.grossAmountUSD !== undefined ||
      (trade.commissionUSD ?? 0) > 0 ||
      (trade.vatUSD ?? 0) > 0 ||
      (trade.exchangeFeeUSD ?? 0) > 0 ||
      (trade.tafFeeUSD ?? 0) > 0 ||
      (trade.commissionRebateUSD ?? 0) > 0 ||
      Boolean(trade.notes)),
  );
  const [secondaryOpen, setSecondaryOpen] = useState(hasInitialSecondaryData);

  // ─── Slip gross amount vs quantity × price (warn, never block) ───────────

  const grossMismatch = useMemo(() => {
    if (watchedGrossAmountUSD === undefined || watchedGrossAmountUSD === null) return null;
    const quantity = Number(watchedQuantity);
    const priceUSD = Number(watchedPriceUSD);
    if (!Number.isFinite(quantity) || !Number.isFinite(priceUSD)) return null;
    if (quantity <= 0 || priceUSD <= 0) return null;
    return notionalMismatchUSD({
      quantity,
      priceUSD,
      grossAmountUSD: Number(watchedGrossAmountUSD),
    });
  }, [watchedQuantity, watchedPriceUSD, watchedGrossAmountUSD]);

  const liveSummary = useMemo(() => {
    const qty = Number(watchedQuantity) || 0;
    const price = Number(watchedPriceUSD) || 0;
    const gross =
      watchedGrossAmountUSD !== undefined && Number.isFinite(Number(watchedGrossAmountUSD))
        ? Number(watchedGrossAmountUSD)
        : qty * price;
    const comm = Number(watchedCommissionUSD) || 0;
    const vat = Number(watchedVatUSD) || 0;
    const exch = Number(watchedExchangeFeeUSD) || 0;
    const taf = watchedType === 'SELL' ? Number(watchedTafFeeUSD) || 0 : 0;
    const rebate = Number(watchedRebateUSD) || 0;
    const netFees = comm + vat + exch + taf - rebate;
    const netTotal = watchedType === 'BUY' ? gross + netFees : gross - netFees;
    return { gross, netFees, netTotal };
  }, [
    watchedType,
    watchedQuantity,
    watchedPriceUSD,
    watchedGrossAmountUSD,
    watchedCommissionUSD,
    watchedVatUSD,
    watchedExchangeFeeUSD,
    watchedTafFeeUSD,
    watchedRebateUSD,
  ]);

  const hasSecondaryErrorOrWarning = Boolean(
    errors.grossAmountUSD ||
    errors.commissionUSD ||
    errors.vatUSD ||
    errors.exchangeFeeUSD ||
    errors.tafFeeUSD ||
    errors.commissionRebateUSD ||
    grossMismatch,
  );
  const isSecondaryExpanded = secondaryOpen || hasSecondaryErrorOrWarning;

  // ─── Type change: clear everything except the date ───────────────────────

  const handleTypeChange = (next: TradeType) => {
    if (next === getValues('type')) return;

    clearErrors();
    reset({
      date: getValues('date'),
      symbol: '',
      type: next,
      provider: 'Dime',
      quantity: EMPTY_NUMERIC,
      priceUSD: EMPTY_NUMERIC,
      grossAmountUSD: undefined,
      commissionUSD: EMPTY_NUMERIC,
      exchangeFeeUSD: EMPTY_NUMERIC,
      tafFeeUSD: next === 'SELL' ? EMPTY_NUMERIC : 0,
      commissionRebateUSD: EMPTY_NUMERIC,
      vatUSD: EMPTY_NUMERIC,
      notes: '',
    });
    syncGrossAmountInput(undefined);
  };

  // ─── On Submit ───────────────────────────────────────────────────────────

  const onFormSubmit = (data: TradeFormData) => {
    if (submittedRef.current) return;
    const slipGrossUSD = data.grossAmountUSD;
    const tradeData: TradeTransaction = {
      id: trade?.id || draftId,
      date: data.date,
      symbol: data.symbol.trim().toUpperCase(),
      type: data.type as TradeType,
      provider: data.provider as ProviderType,
      quantity: Number(data.quantity),
      priceUSD: Number(data.priceUSD),
      ...(slipGrossUSD === undefined ? {} : { grossAmountUSD: Number(slipGrossUSD) }),
      commissionUSD: Number(data.commissionUSD),
      exchangeFeeUSD: Number(data.exchangeFeeUSD),
      tafFeeUSD: data.type === 'SELL' ? Number(data.tafFeeUSD) : 0,
      commissionRebateUSD: Number(data.commissionRebateUSD),
      vatUSD: Number(data.vatUSD),
      notes: data.notes?.trim() || undefined,
    };

    // Validate rebate does not exceed total fees (including VAT)
    const totalFees =
      tradeData.commissionUSD + tradeData.exchangeFeeUSD + tradeData.tafFeeUSD + tradeData.vatUSD;
    if (tradeData.commissionRebateUSD > totalFees + FLOAT_EPS) {
      setError('commissionRebateUSD', {
        message: t('trade:rebateExceedsFees', { total: totalFees.toFixed(2) }),
      });
      return;
    }

    // Check real-time availability BEFORE calling onValidate
    if (tradeData.type === 'SELL') {
      const available = getAvailableQty(tradeData.symbol, tradeData.provider);
      if (available !== null && tradeData.quantity > available + QTY_EPSILON) {
        setError('quantity', {
          message: t('trade:insufficientLotsDetail', {
            available,
            symbol: tradeData.symbol,
            provider: tradeData.provider,
          }),
        });
        return;
      }
    }

    // DIP: Delegate business validation via injected callback (all trade types)
    if (onValidate) {
      const validationMessage = onValidate(tradeData);
      if (validationMessage) {
        setError('root', { message: validationMessage });
        return;
      }
    }

    submittedRef.current = true;
    onSubmit(tradeData);
  };

  // ─── Real-time Provider Availability ────────────────────────────────────

  const getAvailableQty = (sym: string, prov: string): number | null => {
    if (!sym) return null;
    const lots = remainingLots.filter((l) => l.symbol === sym.toUpperCase() && l.provider === prov);
    const baseQty = lots.length > 0 ? lots.reduce((sum, l) => sum + l.remainingQuantity, 0) : 0;
    // R4: เมื่อ edit SELL — คืน lots ที่ trade นี้กำลังกินอยู่
    if (
      trade &&
      trade.type === 'SELL' &&
      trade.symbol === sym.toUpperCase() &&
      trade.provider === prov
    ) {
      return baseQty + trade.quantity;
    }
    return baseQty;
  };

  const currentAvailableQty =
    watchedType === 'SELL' ? getAvailableQty(watchedSymbol, watchedProvider) : null;

  const hasQuantityError =
    !!errors.quantity ||
    (watchedType === 'SELL' && currentAvailableQty !== null && currentAvailableQty === 0);

  const grossAmountRegistration = register('grossAmountUSD', {
    setValueAs: (v) => (v === '' || v == null ? undefined : Number(v)),
  });
  const grossAmountInputProps = {
    ...grossAmountRegistration,
    ref: (el: HTMLInputElement | null) => {
      grossAmountRegistration.ref(el);
      grossAmountRef.current = el;
    },
  };

  return (
    <BaseDialog
      open={true}
      onClose={onCancel}
      title={trade ? t('trade:formEditTitle') : t('trade:formAddTitle')}
      size="lg"
    >
      <form onSubmit={handleSubmit(onFormSubmit)} className="trade-form" noValidate>
        <div className="form-group">
          <label id="trade-type-label">{t('trade:formTradeType')}</label>
          <TradeTypeToggle
            value={watchedType}
            onChange={handleTypeChange}
            labelId="trade-type-label"
            disabled={Boolean(trade)}
          />
        </div>
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="trade-date">{t('trade:formDate')}</label>
            <input
              id="trade-date"
              type="date"
              min={dateConstraints.min}
              max={dateConstraints.max}
              {...register('date')}
              className={errors.date ? 'input-error' : ''}
            />
            {errors.date && <span className="error-msg">{errors.date.message}</span>}
          </div>
          <div className="form-group">
            <label htmlFor="trade-symbol">{t('trade:formSymbol')}</label>
            {watchedType === 'SELL' ? (
              <Controller
                name="symbol"
                control={control}
                render={({ field }) => {
                  const selectValue = field.value ? `sell|${field.value}|${watchedProvider}` : '';

                  if (allSellableOptions.length === 0) {
                    return (
                      <>
                        <select
                          id="trade-symbol"
                          disabled
                          className={`select-empty${errors.symbol ? ' input-error' : ''}`}
                        >
                          <option>{t('trade:sellSymbolEmpty')}</option>
                        </select>
                        {errors.symbol && (
                          <span className="error-msg">{errors.symbol.message}</span>
                        )}
                      </>
                    );
                  }

                  return (
                    <>
                      <div className="form-symbol-with-pill">
                        <select
                          id="trade-symbol"
                          value={selectValue}
                          disabled={!!trade}
                          onChange={(e) => {
                            const parts = e.target.value.split('|');
                            const symbol = parts[1];
                            const provider = parts[2];
                            field.onChange(symbol);
                            setValue('provider', provider);
                            clearErrors(['quantity', 'symbol']);
                          }}
                          className={errors.symbol ? 'input-error' : ''}
                        >
                          <option value="" disabled>
                            {t('trade:sellSelectSymbol')}
                          </option>
                          {allSellableOptions.map((opt) => {
                            const optValue = `sell|${opt.symbol}|${opt.provider}`;
                            if (opt.totalRemaining === 0) {
                              return (
                                <option key={optValue} value={optValue}>
                                  {opt.symbol} @ {opt.provider} — 0 {t('trade:sharesAvailable')} (
                                  {t('trade:sharesSoldOut')})
                                </option>
                              );
                            }
                            return (
                              <option key={optValue} value={optValue}>
                                {opt.symbol} @ {opt.provider} — {opt.totalRemaining}{' '}
                                {t('trade:sharesAvailable')}
                              </option>
                            );
                          })}
                        </select>
                        {watchedSymbol && (
                          <span className="provider-inline-pill">{watchedProvider}</span>
                        )}
                      </div>
                      {errors.symbol && <span className="error-msg">{errors.symbol.message}</span>}
                      {!watchedSymbol && (
                        <span className="hint-text">ⓘ {t('trade:sellSelectFirst')}</span>
                      )}
                      {watchedSymbol &&
                        currentAvailableQty !== null &&
                        currentAvailableQty === 0 && (
                          <span className="error-msg">
                            {t('trade:noLotsAvailable', {
                              symbol: watchedSymbol,
                              provider: watchedProvider,
                            })}
                          </span>
                        )}
                      {errors.provider && (
                        <span className="error-msg">{errors.provider.message}</span>
                      )}
                    </>
                  );
                }}
              />
            ) : (
              <>
                <input
                  id="trade-symbol"
                  type="text"
                  placeholder="e.g. AAPL"
                  {...register('symbol')}
                  className={errors.symbol ? 'input-error' : ''}
                />
                {errors.symbol && <span className="error-msg">{errors.symbol.message}</span>}
              </>
            )}
          </div>
        </div>

        {watchedType === 'BUY' && (
          <div className="form-row">
            <div className="form-group">
              <label htmlFor="trade-provider">{t('trade:formProvider')}</label>
              <Controller
                name="provider"
                control={control}
                render={({ field }) => (
                  <select id="trade-provider" {...field}>
                    {PROVIDER_OPTIONS.map((p) => {
                      const label =
                        p === 'Dime'
                          ? t('trade:providerDime')
                          : p === 'Liberator'
                            ? t('trade:providerLiberator')
                            : t('trade:providerFinansiaSyrus');
                      return (
                        <option key={p} value={p}>
                          {label}
                        </option>
                      );
                    })}
                  </select>
                )}
              />
              {errors.provider && <span className="error-msg">{errors.provider.message}</span>}
            </div>
          </div>
        )}

        <div className="form-row">
          <div className="form-group">
            <label htmlFor="trade-quantity">{t('trade:formQuantity')}</label>
            <input
              id="trade-quantity"
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              placeholder="e.g. 10"
              {...register('quantity', {
                setValueAs: (v) => (v === '' || v == null ? undefined : Number(v)),
              })}
              className={errors.quantity ? 'input-error' : ''}
            />
            {errors.quantity && <span className="error-msg">{errors.quantity.message}</span>}
          </div>
          <div className="form-group">
            <label htmlFor="trade-price">{t('trade:formPrice')}</label>
            <input
              id="trade-price"
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              placeholder="e.g. 185.50"
              {...register('priceUSD', {
                setValueAs: (v) => (v === '' || v == null ? undefined : Number(v)),
              })}
              className={errors.priceUSD ? 'input-error' : ''}
            />
            {errors.priceUSD && <span className="error-msg">{errors.priceUSD.message}</span>}
          </div>
        </div>

        <details
          className="form-collapsible"
          open={isSecondaryExpanded}
          onToggle={(e) => setSecondaryOpen((e.currentTarget as HTMLDetailsElement).open)}
        >
          <summary className="form-collapsible-summary">
            <span className="form-collapsible-title">
              {isSecondaryExpanded ? <IconChevronDown size={15} /> : <IconChevronRight size={15} />}
              <span>{t('trade:formSecondarySection')}</span>
            </span>
            {liveSummary.gross <= 0 && (
              <span className="form-collapsible-badge">
                {t('trade:formNetFeesBadge')}: ${liveSummary.netFees.toFixed(2)}
              </span>
            )}
          </summary>

          <div className="form-collapsible-body">
            <div className="form-row">
              <div className="form-group">
                <label htmlFor="trade-gross-amount">{t('trade:formGrossAmount')}</label>
                <input
                  id="trade-gross-amount"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  placeholder="e.g. 6647.13"
                  {...grossAmountInputProps}
                  className={errors.grossAmountUSD ? 'input-error' : ''}
                />
                {errors.grossAmountUSD && (
                  <span className="error-msg">{errors.grossAmountUSD.message}</span>
                )}
                {grossMismatch ? (
                  <span className="warning-msg">
                    {t('trade:formGrossMismatch', {
                      derived: grossMismatch.derived.toFixed(2),
                      gross: grossMismatch.gross.toFixed(2),
                    })}
                  </span>
                ) : (
                  <span className="hint-text">{t('trade:formGrossHint')}</span>
                )}
              </div>
            </div>

            <div className="form-row form-row-fees">
              <div className="form-group">
                <label htmlFor="trade-commission">{t('trade:formFee')}</label>
                <input
                  id="trade-commission"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  placeholder="e.g. 1.50"
                  {...register('commissionUSD', {
                    setValueAs: (v) => (v === '' || v == null ? 0 : Number(v)),
                  })}
                  className={errors.commissionUSD ? 'input-error' : ''}
                />
                {errors.commissionUSD && (
                  <span className="error-msg">{errors.commissionUSD.message}</span>
                )}
              </div>
              <div className="form-group">
                <label htmlFor="trade-vat">{t('trade:formVat')}</label>
                <input
                  id="trade-vat"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  placeholder="e.g. 0.11"
                  {...register('vatUSD', {
                    setValueAs: (v) => (v === '' || v == null ? 0 : Number(v)),
                  })}
                  className={errors.vatUSD ? 'input-error' : ''}
                />
                {errors.vatUSD && <span className="error-msg">{errors.vatUSD.message}</span>}
              </div>
              <div className="form-group">
                <label htmlFor="trade-exchange-fee">{t('trade:formExchangeFee')}</label>
                <input
                  id="trade-exchange-fee"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  placeholder="e.g. 0.25"
                  {...register('exchangeFeeUSD', {
                    setValueAs: (v) => (v === '' || v == null ? 0 : Number(v)),
                  })}
                  className={errors.exchangeFeeUSD ? 'input-error' : ''}
                />
                {errors.exchangeFeeUSD && (
                  <span className="error-msg">{errors.exchangeFeeUSD.message}</span>
                )}
              </div>
              {watchedType === 'SELL' && (
                <div className="form-group">
                  <label htmlFor="trade-taf-fee">{t('trade:formTafFee')}</label>
                  <input
                    id="trade-taf-fee"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    placeholder="e.g. 0.10"
                    {...register('tafFeeUSD', {
                      setValueAs: (v) => (v === '' || v == null ? 0 : Number(v)),
                    })}
                    className={errors.tafFeeUSD ? 'input-error' : ''}
                  />
                  {errors.tafFeeUSD && (
                    <span className="error-msg">{errors.tafFeeUSD.message}</span>
                  )}
                </div>
              )}
            </div>

            <div className="form-row">
              <div className="form-group">
                <label htmlFor="trade-rebate">{t('trade:formRebate')}</label>
                <input
                  id="trade-rebate"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  placeholder="e.g. 0.50"
                  {...register('commissionRebateUSD', {
                    setValueAs: (v) => (v === '' || v == null ? 0 : Number(v)),
                  })}
                  className={errors.commissionRebateUSD ? 'input-error' : ''}
                />
                {errors.commissionRebateUSD && (
                  <span className="error-msg">{errors.commissionRebateUSD.message}</span>
                )}
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="trade-notes">{t('trade:formNotes')}</label>
              <input
                id="trade-notes"
                type="text"
                placeholder={t('trade:formNotesPlaceholder')}
                {...register('notes')}
              />
            </div>
          </div>
        </details>

        {liveSummary.gross > 0 && (
          <div className="trade-live-summary" aria-live="polite">
            <div className="trade-live-summary-item">
              <span className="trade-live-summary-label">{t('trade:formSummaryGross')}</span>
              <span className="trade-live-summary-value">${liveSummary.gross.toFixed(2)}</span>
            </div>
            <div className="trade-live-summary-item">
              <span className="trade-live-summary-label">{t('trade:formSummaryFees')}</span>
              <span className="trade-live-summary-value">${liveSummary.netFees.toFixed(2)}</span>
            </div>
            <div className="trade-live-summary-item is-total">
              <span className="trade-live-summary-label">
                {watchedType === 'BUY'
                  ? t('trade:formSummaryBuyNet')
                  : t('trade:formSummarySellNet')}
              </span>
              <span className="trade-live-summary-value">${liveSummary.netTotal.toFixed(2)}</span>
            </div>
          </div>
        )}

        {errors.root && <div className="validation-error">{errors.root.message}</div>}

        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            {t('trade:formCancel')}
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={!!hasQuantityError}
            title={hasQuantityError ? t('trade:insufficientLots') : undefined}
          >
            {trade ? t('trade:formUpdate') : t('trade:formSubmit')}
          </button>
        </div>
      </form>
    </BaseDialog>
  );
}
