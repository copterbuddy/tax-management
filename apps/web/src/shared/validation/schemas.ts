// ─── Zod Validation Schemas ────────────────────────────────────────────────
// Runtime type validation for localStorage data and form inputs.
// OCP: Add a new field to the schema — TypeScript + Zod both enforce completeness.

import { z } from 'zod';
import { FLOAT_EPS, MONEY_TOLERANCE_USD, VALIDATION } from '@/shared/config/constants';
import { isValidCalendarDate } from '@/shared/lib/date';

// ─── Shared Helpers & Primitives ───────────────────────────────────────────

export const isoCalendarDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format (YYYY-MM-DD)')
  .refine(isValidCalendarDate, 'Invalid calendar date')
  .refine(
    (iso) => Number(iso.slice(0, 4)) >= VALIDATION.EARLIEST_YEAR,
    `Date year must be ${VALIDATION.EARLIEST_YEAR} or later`,
  );

export const normalizedSymbolSchema = z
  .string()
  .trim()
  .transform((s) => s.toUpperCase())
  .pipe(z.string().min(1).max(VALIDATION.SYMBOL_MAX_LENGTH));

export function isFxOutsideTypicalRange(fx: number): boolean {
  return (
    Number.isFinite(fx) && fx > 0 && (fx < VALIDATION.FX_RATE_MIN || fx > VALIDATION.FX_RATE_MAX)
  );
}

export function isRemitDateOnOrAfterParent(remitDate: string, parentDate: string): boolean {
  return remitDate >= parentDate;
}

// ─── Enums ─────────────────────────────────────────────────────────────────

export const providerTypeSchema = z.enum(['Dime', 'Liberator', 'FinansiaSyrus'] as const);

export const tradeTypeSchema = z.enum(['BUY', 'SELL']);

// ─── Trade Transaction ─────────────────────────────────────────────────────

export const tradeTransactionSchema = z
  .object({
    id: z.string().min(1),
    date: isoCalendarDateSchema,
    symbol: normalizedSymbolSchema,
    type: tradeTypeSchema,
    provider: providerTypeSchema,
    quantity: z.number().finite().positive().max(VALIDATION.QUANTITY_MAX),
    priceUSD: z.number().finite().min(VALIDATION.PRICE_MIN).max(VALIDATION.PRICE_MAX),
    grossAmountUSD: z.number().finite().min(0).optional(),
    commissionUSD: z.number().finite().min(0),
    exchangeFeeUSD: z.number().finite().min(0).default(0),
    tafFeeUSD: z.number().finite().min(0).default(0),
    commissionRebateUSD: z.number().finite().min(0).default(0),
    vatUSD: z.number().finite().min(0).default(0),
    notes: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.type === 'BUY' && data.tafFeeUSD > 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['tafFeeUSD'],
        message: 'BUY trades must not have a TAF fee',
      });
    }
    const totalFees = data.commissionUSD + data.exchangeFeeUSD + data.tafFeeUSD + data.vatUSD;
    if (data.commissionRebateUSD > totalFees + FLOAT_EPS) {
      ctx.addIssue({
        code: 'custom',
        path: ['commissionRebateUSD'],
        message: 'Commission rebate cannot exceed total fees',
      });
    }
  });

/** Array of TradeTransaction — used for localStorage validation */
export const tradeArraySchema = z.array(tradeTransactionSchema);

// ─── Remittance Record ─────────────────────────────────────────────────────

/** Evidence links must be valid http/https URLs with a non-empty host. */
export const documentLinkSchema = z
  .string()
  .trim()
  .refine((v) => {
    if (!v || /\s/.test(v)) return false;
    try {
      const parsed = new URL(v);
      return (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname.length > 0
      );
    } catch {
      return false;
    }
  }, 'Only valid http/https links are accepted');

export const remittanceRecordSchema = z.object({
  id: z.string().min(1),
  sellTradeId: z.string().min(1),
  amountUSD: z.number().finite().positive(),
  remitDate: isoCalendarDateSchema,
  fxRateTHB: z.number().finite().positive(),
  notes: z.string().optional(),
  /** Absent means applied, so records saved before this flag load unchanged. */
  unapplied: z.boolean().optional(),
  docRef: documentLinkSchema.optional(),
});

export function createRemittanceSchemaForSale(sellDate: string) {
  return remittanceRecordSchema.refine(
    (data) => isRemitDateOnOrAfterParent(data.remitDate, sellDate),
    {
      path: ['remitDate'],
      message: `Remittance date cannot be earlier than sell date (${sellDate})`,
    },
  );
}

/** Array of RemittanceRecord */
export const remittanceArraySchema = z.array(remittanceRecordSchema);

// ─── Country Code ──────────────────────────────────────────────────────────

export const countryCodeSchema = z.enum(['US', 'UK', 'SG', 'OTHER']);

// ─── Dividend Remittance ───────────────────────────────────────────────────

export const dividendRemittanceSchema = z.object({
  id: z.string().min(1),
  dividendId: z.string().min(1),
  amountUSD: z.number().finite().positive(),
  remitDate: isoCalendarDateSchema,
  remitFxRate: z.number().finite().positive(),
  remitTHB: z.number().finite().min(0),
  reportableIncomeTHB: z.number().finite().min(0),
  whtCreditTHB: z.number().finite().min(0),
  notes: z.string().optional(),
  docRef: documentLinkSchema.optional(),
});

// ─── Dividend Record ───────────────────────────────────────────────────────

export const dividendRecordSchema = z
  .object({
    id: z.string().min(1),
    date: isoCalendarDateSchema,
    symbol: normalizedSymbolSchema,
    country: countryCodeSchema,
    grossAmountUSD: z.number().finite().positive(),
    whtRate: z.number().finite().min(0).lt(100),
    whtAmountUSD: z.number().finite().min(0),
    netAmountUSD: z.number().finite().positive(),
    dividendFxRate: z.number().finite().positive(),
    grossAmountTHB: z.number().finite().min(0),
    whtAmountTHB: z.number().finite().min(0),
    netAmountTHB: z.number().finite().min(0),
    totalRemittedUSD: z.number().finite().min(0),
    remainingToRemitUSD: z.number().finite().min(0),
    remittances: z.array(dividendRemittanceSchema),
    notes: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    const expectedWht = (data.grossAmountUSD * data.whtRate) / 100;
    if (Math.abs(data.whtAmountUSD - expectedWht) > MONEY_TOLERANCE_USD + FLOAT_EPS) {
      ctx.addIssue({
        code: 'custom',
        path: ['whtAmountUSD'],
        message: 'whtAmountUSD does not match grossAmountUSD * whtRate / 100',
      });
    }
    const expectedNet = data.grossAmountUSD - data.whtAmountUSD;
    if (Math.abs(data.netAmountUSD - expectedNet) > MONEY_TOLERANCE_USD + FLOAT_EPS) {
      ctx.addIssue({
        code: 'custom',
        path: ['netAmountUSD'],
        message: 'netAmountUSD does not match grossAmountUSD - whtAmountUSD',
      });
    }
    for (let i = 0; i < data.remittances.length; i++) {
      if (!isRemitDateOnOrAfterParent(data.remittances[i].remitDate, data.date)) {
        ctx.addIssue({
          code: 'custom',
          path: ['remittances', i, 'remitDate'],
          message: 'Dividend remittance date cannot be earlier than dividend date',
        });
      }
    }
  });

export const dividendArraySchema = z.array(dividendRecordSchema);

// ─── Realized Gain (partial — for localStorage validation) ─────────────────

export const fifoMatchDetailSchema = z.object({
  buyTradeId: z.string(),
  buyDate: z.string(),
  buyProvider: providerTypeSchema,
  matchedQuantity: z.number(),
  buyUnitCostUSD: z.number(),
  buyTotalCostUSD: z.number(),
});

export const realizedGainSchema = z.object({
  sellTradeId: z.string(),
  sellDate: z.string(),
  symbol: z.string(),
  provider: providerTypeSchema,
  sellQuantity: z.number(),
  sellRevenueUSD: z.number(),
  buyCostBasisUSD: z.number(),
  gainUSD: z.number(),
  gainPercent: z.number(),
  matchedLots: z.array(fifoMatchDetailSchema),
  totalRemittedUSD: z.number(),
  remainingProceedsUSD: z.number(),
  remittances: z.array(remittanceRecordSchema),
  taxableGainTHB: z.number(),
  reinvestedUSD: z.number().min(0).finite().optional(),
  // Free text the user writes about a sale. No max(): loadGains validates the
  // whole array and falls back to [], so one over-long note would wipe every gain.
  note: z.string().optional(),
});

export const gainsArraySchema = z.array(realizedGainSchema);

export const filingFiguresSchema = z.object({
  year: z.number().int().finite(),
  dividendGrossTHB: z.number().finite(),
  dividendCreditTHB: z.number().finite(),
  capitalGainTHB: z.number().finite(),
  totalAssessableTHB: z.number().finite(),
  remittedUSD: z.number().finite(),
});

export const yearLockSchema = z.object({
  lockedAt: z.string().min(1),
  figures: filingFiguresSchema,
});

// ─── Safe Parsers (returns fallback on failure) ────────────────────────────

/**
 * Safely parse localStorage data with a zod schema.
 * Returns the parsed data on success, or `fallback` on any error.
 */
export function safeParse<T>(schema: z.ZodType<T>, data: unknown, fallback: T): T {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  console.warn('Data validation failed — using fallback:', result.error.issues);
  return fallback;
}

/**
 * Per-record array parser: skips individual corrupted entries while preserving
 * valid sibling records instead of wiping the entire stored collection.
 */
export function safeParseArray<T>(schema: z.ZodType<T>, data: unknown): T[] {
  if (!Array.isArray(data)) {
    console.warn('Expected array data — using empty fallback');
    return [];
  }
  const valid: T[] = [];
  for (let i = 0; i < data.length; i++) {
    const result = schema.safeParse(data[i]);
    if (result.success) {
      valid.push(result.data);
    } else {
      console.warn(`Skipping malformed item at index ${i}:`, result.error.issues);
    }
  }
  return valid;
}
