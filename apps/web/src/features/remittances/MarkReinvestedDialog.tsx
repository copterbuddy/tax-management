// ─── Mark Reinvested Dialog ─────────────────────────────────────────────────
// Records how much of a sale's proceeds were spent on another offshore
// purchase instead of being returned to Thailand. Prefilled with the gain's
// outstanding balance and editable down, never up.

import { useMemo, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslation } from 'react-i18next';
import type { OutstandingProceedsRow } from '@tax/domain';
import { BaseDialog } from '@/shared/ui/BaseDialog';

/** What the dialog hands back: the amount always travels with the sale it belongs to. */
export interface ReinvestedAmountInput {
  sellTradeId: string;
  amountUSD: number;
}

interface MarkReinvestedDialogProps {
  row: OutstandingProceedsRow;
  onSubmit: (input: ReinvestedAmountInput) => void;
  onCancel: () => void;
}

function toCents(n: number): number {
  return Math.round(n * 100) / 100;
}

export function MarkReinvestedDialog({ row, onSubmit, onCancel }: MarkReinvestedDialogProps) {
  const { t } = useTranslation();
  const balance = toCents(row.availableBalanceUSD);
  const submittedRef = useRef(false);

  // The limit is compared on the cent grid, against the same rounded balance
  // the dialog displays and prefills — a raw float such as 0.30000000000000004
  // must never refuse the value it just offered the user.
  const schema = useMemo(
    () =>
      z.object({
        amountUSD: z
          .number({ message: t('remittance:markReinvestedInvalid') })
          .min(0, { message: t('remittance:markReinvestedInvalid') })
          .refine((amount) => toCents(amount) <= balance, {
            message: t('remittance:markReinvestedExceeds', { balance: balance.toFixed(2) }),
          }),
      }),
    [balance, t],
  );

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<{ amountUSD: number }>({
    resolver: zodResolver(schema),
    defaultValues: { amountUSD: balance },
  });

  const onFormSubmit = (data: { amountUSD: number }) => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    const entered = Number(data.amountUSD);
    const existing =
      Number.isFinite(row.reinvestedUSD) && row.reinvestedUSD > 0 ? row.reinvestedUSD : 0;
    const nextTotal = entered === 0 ? 0 : Math.round((existing + entered) * 1e6) / 1e6;
    onSubmit({ sellTradeId: row.sellTradeId, amountUSD: nextTotal });
  };

  return (
    <BaseDialog
      open={true}
      onClose={onCancel}
      size="sm"
      title={
        <>
          {t('remittance:markReinvestedTitle')}
          <span
            className="mono"
            style={{
              fontSize: 'var(--text-sm)',
              color: 'var(--color-text-secondary)',
              marginLeft: '8px',
            }}
          >
            ({row.symbol} · {row.sellDate})
          </span>
        </>
      }
    >
      <form noValidate onSubmit={handleSubmit(onFormSubmit)} className="trade-form">
        <div className="form-group">
          <p className="remit-note">{t('remittance:markReinvestedHelp')}</p>
        </div>

        <div className="form-group">
          <label htmlFor="mark-reinvested-amount">{t('remittance:markReinvestedAmount')}</label>
          <input
            id="mark-reinvested-amount"
            type="number"
            inputMode="decimal"
            step="any"
            min={0}
            {...register('amountUSD', {
              setValueAs: (v) => (v === '' || v == null ? undefined : Number(v)),
            })}
            className={errors.amountUSD ? 'input-error' : ''}
          />
          <span className="hint-text">
            {t('remittance:markReinvestedAmountHint', { balance: balance.toFixed(2) })}
          </span>
          {errors.amountUSD && <span className="error-msg">{errors.amountUSD.message}</span>}
        </div>

        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            {t('common:cancel')}
          </button>
          <button type="submit" className="btn btn-primary">
            {t('remittance:markReinvestedSubmit')}
          </button>
        </div>
      </form>
    </BaseDialog>
  );
}
