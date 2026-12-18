import {
  COUNTRY_WHT_INFO,
  FLOAT_EPS,
  MONEY_TOLERANCE_USD,
  VALIDATION,
  type CountryCode,
  type DividendRecord,
  type DividendRemittance,
} from '@tax/domain';
import {
  ContractValidationError,
  asObject,
  optionalString,
  requireDateString,
  requireFiniteNumber,
  requireNonEmptyString,
  validateDocRefDto,
  validateFxRateDto,
  type ClearAllResponse,
  type DeleteResponse,
} from './common';

export type RawDividendRecord = Omit<
  DividendRecord,
  | 'grossAmountTHB'
  | 'whtAmountTHB'
  | 'netAmountTHB'
  | 'totalRemittedUSD'
  | 'remainingToRemitUSD'
  | 'remittances'
> & {
  grossAmountTHB?: number;
  whtAmountTHB?: number;
  netAmountTHB?: number;
  totalRemittedUSD?: number;
  remainingToRemitUSD?: number;
  remittances?: DividendRemittance[];
};

export type RawDividendRemittance = Omit<
  DividendRemittance,
  'remitTHB' | 'reportableIncomeTHB' | 'whtCreditTHB'
> & {
  remitTHB?: number;
  reportableIncomeTHB?: number;
  whtCreditTHB?: number;
};

export interface StoredDividendSource {
  id: string;
  date: string;
  symbol: string;
  country: CountryCode;
  grossAmountUSD: number;
  whtRate: number;
  whtAmountUSD: number;
  netAmountUSD: number;
  dividendFxRate: number;
  notes?: string;
}

export interface StoredDividendRemitSource {
  id: string;
  dividendId: string;
  amountUSD: number;
  remitDate: string;
  remitFxRate: number;
  notes?: string;
  docRef?: string;
}

export interface DividendDeletePayload {
  id: string;
}

export interface DividendImportBulkPayload {
  dividends: DividendRecord[];
}

export interface DividendImportBulkResponse {
  count: number;
  dividends: DividendRecord[];
}

export interface DividendRemitDeletePayload {
  id: string;
  dividendId: string;
}

export interface DividendRemitSetDocRefPayload {
  id: string;
  dividendId: string;
  docRef?: string;
}

export interface DividendsActionMap {
  'dividends.create': { req: DividendRecord; res: DividendRecord };
  'dividends.update': { req: DividendRecord; res: DividendRecord };
  'dividends.delete': { req: DividendDeletePayload; res: DeleteResponse };
  'dividends.importBulk': { req: DividendImportBulkPayload; res: DividendImportBulkResponse };
  'dividends.clearAll': { req: Record<string, never>; res: ClearAllResponse };
  'dividendRemits.create': { req: DividendRemittance; res: DividendRemittance };
  'dividendRemits.delete': { req: DividendRemitDeletePayload; res: DeleteResponse };
  'dividendRemits.setDocRef': {
    req: DividendRemitSetDocRefPayload;
    res: DividendRemitSetDocRefPayload;
  };
}

const VALID_COUNTRIES = new Set<string>(Object.keys(COUNTRY_WHT_INFO));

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
