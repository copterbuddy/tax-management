import {
  COUNTRY_WHT_INFO,
  FLOAT_EPS,
  MONEY_TOLERANCE_USD,
  PROVIDER_OPTIONS,
  VALIDATION,
  type CountryCode,
  type FilingFigures,
  type ProviderType,
  type RemittanceRecord,
  type TradeTransaction,
  type TradeType,
} from '@tax/domain';
import {
  ContractValidationError,
  type StoredDividendRemitSource,
  type StoredDividendSource,
} from './dto';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const VALID_PROVIDERS = new Set<string>(PROVIDER_OPTIONS);
const VALID_COUNTRIES = new Set<string>(Object.keys(COUNTRY_WHT_INFO));

export function isValidHttpUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  return /^https?:\/\/[a-zA-Z0-9.-]+(?::\d{1,5})?(?:[/?#]\S*)?$/.test(trimmed);
}

export function asObject(value: unknown, label = 'payload'): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ContractValidationError(`${label} must be an object`);
  }
  return value as Record<string, unknown>;
}

export function requireNonEmptyString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ContractValidationError(`${field} is required`, { field });
  }
  return value.trim();
}

export function optionalString(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') {
    throw new ContractValidationError(`${field} must be a string`, { field });
  }
  return value;
}

export function requireDateString(value: unknown, field: string): string {
  const s = requireNonEmptyString(value, field);
  if (!DATE_REGEX.test(s)) {
    throw new ContractValidationError(`${field} must be in YYYY-MM-DD format`, { field });
  }
  const [yStr, mStr, dStr] = s.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    year < VALIDATION.EARLIEST_YEAR ||
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    throw new ContractValidationError(`${field} is not a valid calendar date`, { field });
  }
  return s;
}

export function requireFiniteNumber(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new ContractValidationError(`${field} must be a finite number`, { field });
  }
  return value;
}

export function optionalNonNegativeNumber(value: unknown, field: string): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const n = requireFiniteNumber(value, field);
  if (n < 0) {
    throw new ContractValidationError(`${field} must be >= 0`, { field });
  }
  return n;
}

export function validateDocRefDto(value: unknown, field = 'docRef'): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') {
    throw new ContractValidationError(`${field} must be a string`, { field });
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) return undefined;
  if (!isValidHttpUrl(trimmed)) {
    throw new ContractValidationError(`${field} must be a valid http:// or https:// URL`, {
      field,
    });
  }
  return trimmed;
}

export function validateFxRateDto(value: unknown, field: string): number {
  const fx = requireFiniteNumber(value, field);
  if (fx <= 0) {
    throw new ContractValidationError(`${field} must be greater than 0`, { field });
  }
  return fx;
}

export function validateTradeDto(raw: unknown): TradeTransaction {
  const body = asObject(raw, 'trade');
  const id = requireNonEmptyString(body.id, 'id');
  const date = requireDateString(body.date, 'date');
  const symbol = requireNonEmptyString(body.symbol, 'symbol').toUpperCase();
  if (symbol.length > VALIDATION.SYMBOL_MAX_LENGTH) {
    throw new ContractValidationError(
      `symbol must be at most ${VALIDATION.SYMBOL_MAX_LENGTH} characters`,
      { field: 'symbol' },
    );
  }

  const type = requireNonEmptyString(body.type, 'type');
  if (type !== 'BUY' && type !== 'SELL') {
    throw new ContractValidationError('type must be BUY or SELL', { field: 'type' });
  }

  const provider = requireNonEmptyString(body.provider, 'provider');
  if (!VALID_PROVIDERS.has(provider)) {
    throw new ContractValidationError(`Unsupported provider: ${provider}`, { field: 'provider' });
  }

  const quantity = requireFiniteNumber(body.quantity, 'quantity');
  if (quantity <= 0 || quantity > VALIDATION.QUANTITY_MAX) {
    throw new ContractValidationError(`quantity must be > 0 and <= ${VALIDATION.QUANTITY_MAX}`, {
      field: 'quantity',
    });
  }

  const priceUSD = requireFiniteNumber(body.priceUSD, 'priceUSD');
  if (priceUSD < VALIDATION.PRICE_MIN || priceUSD > VALIDATION.PRICE_MAX) {
    throw new ContractValidationError(
      `priceUSD must be between ${VALIDATION.PRICE_MIN} and ${VALIDATION.PRICE_MAX}`,
      { field: 'priceUSD' },
    );
  }

  const grossAmountUSD = optionalNonNegativeNumber(body.grossAmountUSD, 'grossAmountUSD');
  const commissionUSD = requireFiniteNumber(body.commissionUSD, 'commissionUSD');
  if (commissionUSD < 0) {
    throw new ContractValidationError('commissionUSD must be >= 0', { field: 'commissionUSD' });
  }

  const exchangeFeeUSD = optionalNonNegativeNumber(body.exchangeFeeUSD, 'exchangeFeeUSD') ?? 0;
  const tafFeeUSD = optionalNonNegativeNumber(body.tafFeeUSD, 'tafFeeUSD') ?? 0;
  const commissionRebateUSD =
    optionalNonNegativeNumber(body.commissionRebateUSD, 'commissionRebateUSD') ?? 0;
  const vatUSD = optionalNonNegativeNumber(body.vatUSD, 'vatUSD') ?? 0;
  if (type === 'BUY' && tafFeeUSD > 0) {
    throw new ContractValidationError('BUY trades must not have a TAF fee', { field: 'tafFeeUSD' });
  }
  const totalFees = commissionUSD + exchangeFeeUSD + tafFeeUSD + vatUSD;
  if (commissionRebateUSD > totalFees + FLOAT_EPS) {
    throw new ContractValidationError('commissionRebateUSD cannot exceed total fees', {
      field: 'commissionRebateUSD',
    });
  }
  const notes = optionalString(body.notes, 'notes');

  const trade: TradeTransaction = {
    id,
    date,
    symbol,
    type: type as TradeType,
    provider: provider as ProviderType,
    quantity,
    priceUSD,
    commissionUSD,
    exchangeFeeUSD,
    tafFeeUSD,
    commissionRebateUSD,
    vatUSD,
  };
  if (grossAmountUSD !== undefined) trade.grossAmountUSD = grossAmountUSD;
  if (notes !== undefined) trade.notes = notes;
  return trade;
}

export function validateRemittanceDto(raw: unknown): RemittanceRecord {
  const body = asObject(raw, 'remittance');
  const id = requireNonEmptyString(body.id, 'id');
  const sellTradeId = requireNonEmptyString(body.sellTradeId, 'sellTradeId');
  const amountUSD = requireFiniteNumber(body.amountUSD, 'amountUSD');
  if (amountUSD <= 0) {
    throw new ContractValidationError('amountUSD must be > 0', { field: 'amountUSD' });
  }
  const remitDate = requireDateString(body.remitDate, 'remitDate');
  const fxRateTHB = validateFxRateDto(body.fxRateTHB, 'fxRateTHB');
  const notes = optionalString(body.notes, 'notes');
  const docRef = validateDocRefDto(body.docRef, 'docRef');

  const remittance: RemittanceRecord = {
    id,
    sellTradeId,
    amountUSD,
    remitDate,
    fxRateTHB,
  };
  if (notes !== undefined) remittance.notes = notes;
  if (docRef !== undefined) remittance.docRef = docRef;
  return remittance;
}

export function validateDividendRemitDto(raw: unknown): StoredDividendRemitSource {
  const body = asObject(raw, 'dividendRemit');
  const id = requireNonEmptyString(body.id, 'id');
  const dividendId = requireNonEmptyString(body.dividendId, 'dividendId');
  const amountUSD = requireFiniteNumber(body.amountUSD, 'amountUSD');
  if (amountUSD <= 0) {
    throw new ContractValidationError('amountUSD must be > 0', { field: 'amountUSD' });
  }
  const remitDate = requireDateString(body.remitDate, 'remitDate');
  const remitFxRate = validateFxRateDto(body.remitFxRate, 'remitFxRate');
  const notes = optionalString(body.notes, 'notes');
  const docRef = validateDocRefDto(body.docRef, 'docRef');

  const remit: StoredDividendRemitSource = {
    id,
    dividendId,
    amountUSD,
    remitDate,
    remitFxRate,
  };
  if (notes !== undefined) remit.notes = notes;
  if (docRef !== undefined) remit.docRef = docRef;
  return remit;
}

export function validateDividendDto(raw: unknown): {
  dividend: StoredDividendSource;
  remittances: StoredDividendRemitSource[];
} {
  const body = asObject(raw, 'dividend');
  const id = requireNonEmptyString(body.id, 'id');
  const date = requireDateString(body.date, 'date');
  const symbol = requireNonEmptyString(body.symbol, 'symbol').toUpperCase();
  if (symbol.length > VALIDATION.SYMBOL_MAX_LENGTH) {
    throw new ContractValidationError(
      `symbol must be at most ${VALIDATION.SYMBOL_MAX_LENGTH} characters`,
      { field: 'symbol' },
    );
  }

  const country = requireNonEmptyString(body.country, 'country');
  if (!VALID_COUNTRIES.has(country)) {
    throw new ContractValidationError(`Unsupported country: ${country}`, { field: 'country' });
  }

  const grossAmountUSD = requireFiniteNumber(body.grossAmountUSD, 'grossAmountUSD');
  if (grossAmountUSD <= 0) {
    throw new ContractValidationError('grossAmountUSD must be > 0', { field: 'grossAmountUSD' });
  }

  const whtRate = requireFiniteNumber(body.whtRate, 'whtRate');
  if (whtRate < 0 || whtRate >= 100) {
    throw new ContractValidationError('whtRate must be >= 0 and < 100', { field: 'whtRate' });
  }

  const whtAmountUSD =
    body.whtAmountUSD === undefined
      ? grossAmountUSD * (whtRate / 100)
      : requireFiniteNumber(body.whtAmountUSD, 'whtAmountUSD');
  if (whtAmountUSD < 0) {
    throw new ContractValidationError('whtAmountUSD must be >= 0', { field: 'whtAmountUSD' });
  }

  const netAmountUSD =
    body.netAmountUSD === undefined
      ? grossAmountUSD - whtAmountUSD
      : requireFiniteNumber(body.netAmountUSD, 'netAmountUSD');
  if (netAmountUSD <= 0) {
    throw new ContractValidationError('netAmountUSD must be > 0', { field: 'netAmountUSD' });
  }
  const expectedWht = (grossAmountUSD * whtRate) / 100;
  if (Math.abs(whtAmountUSD - expectedWht) > MONEY_TOLERANCE_USD + FLOAT_EPS) {
    throw new ContractValidationError(
      'whtAmountUSD does not match grossAmountUSD * whtRate / 100',
      { field: 'whtAmountUSD' },
    );
  }
  const expectedNet = grossAmountUSD - whtAmountUSD;
  if (Math.abs(netAmountUSD - expectedNet) > MONEY_TOLERANCE_USD + FLOAT_EPS) {
    throw new ContractValidationError('netAmountUSD does not match grossAmountUSD - whtAmountUSD', {
      field: 'netAmountUSD',
    });
  }

  const dividendFxRate = validateFxRateDto(body.dividendFxRate, 'dividendFxRate');
  const notes = optionalString(body.notes, 'notes');

  const dividend: StoredDividendSource = {
    id,
    date,
    symbol,
    country: country as CountryCode,
    grossAmountUSD,
    whtRate,
    whtAmountUSD,
    netAmountUSD,
    dividendFxRate,
  };
  if (notes !== undefined) dividend.notes = notes;

  const remittances: StoredDividendRemitSource[] = [];
  if (body.remittances !== undefined) {
    if (!Array.isArray(body.remittances)) {
      throw new ContractValidationError('remittances must be an array', { field: 'remittances' });
    }
    let nestedTotal = 0;
    const seenRemitIds = new Set<string>();
    for (const item of body.remittances) {
      const remit = validateDividendRemitDto(item);
      if (remit.remitDate < date) {
        throw new ContractValidationError(
          `remitDate (${remit.remitDate}) cannot be earlier than dividend date (${date})`,
          { field: 'remitDate' },
        );
      }
      if (seenRemitIds.has(remit.id)) {
        throw new ContractValidationError(`Duplicate remittance id "${remit.id}"`, {
          field: 'remittances',
        });
      }
      seenRemitIds.add(remit.id);
      nestedTotal += remit.amountUSD;
      remittances.push({ ...remit, dividendId: id });
    }
    if (nestedTotal > netAmountUSD + MONEY_TOLERANCE_USD + FLOAT_EPS) {
      throw new ContractValidationError('Total dividend remittances exceed net dividend amount', {
        field: 'remittances',
      });
    }
  }

  return { dividend, remittances };
}

export function validateFilingFiguresDto(raw: unknown, expectedYear: number): FilingFigures {
  const body = asObject(raw, 'figures');
  const year =
    body.year === undefined ? expectedYear : requireFiniteNumber(body.year, 'figures.year');
  if (year !== expectedYear) {
    throw new ContractValidationError(
      `figures.year (${year}) must match locked year (${expectedYear})`,
      { field: 'figures.year' },
    );
  }
  return {
    year,
    dividendGrossTHB: requireFiniteNumber(body.dividendGrossTHB, 'figures.dividendGrossTHB'),
    dividendCreditTHB: requireFiniteNumber(body.dividendCreditTHB, 'figures.dividendCreditTHB'),
    capitalGainTHB: requireFiniteNumber(body.capitalGainTHB, 'figures.capitalGainTHB'),
    totalAssessableTHB: requireFiniteNumber(body.totalAssessableTHB, 'figures.totalAssessableTHB'),
    remittedUSD: requireFiniteNumber(body.remittedUSD, 'figures.remittedUSD'),
  };
}

export function validateYearLockDto(raw: unknown): {
  year: number;
  lockedAt?: string;
  figures: FilingFigures;
} {
  const body = asObject(raw, 'yearLock');
  const year = requireFiniteNumber(body.year, 'year');
  if (!Number.isInteger(year) || year < VALIDATION.EARLIEST_YEAR || year > 2100) {
    throw new ContractValidationError(
      `year must be an integer between ${VALIDATION.EARLIEST_YEAR} and 2100`,
      { field: 'year' },
    );
  }
  const lockedAt = optionalString(body.lockedAt, 'lockedAt');
  const figures = validateFilingFiguresDto(body.figures, year);
  return { year, ...(lockedAt !== undefined ? { lockedAt } : {}), figures };
}
