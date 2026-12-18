import {
  FLOAT_EPS,
  PROVIDER_OPTIONS,
  VALIDATION,
  type ProviderType,
  type TradeTransaction,
  type TradeType,
} from '@tax/domain';
import {
  ContractValidationError,
  asObject,
  optionalNonNegativeNumber,
  optionalString,
  requireDateString,
  requireFiniteNumber,
  requireNonEmptyString,
  type ClearAllResponse,
  type DeleteResponse,
} from './common';

export interface SaleMetadata {
  sellTradeId: string;
  reinvestedUSD?: number;
  note?: string;
}

export interface TradeDeletePayload {
  id: string;
}

export interface TradeImportBulkPayload {
  trades: TradeTransaction[];
}

export interface TradeImportBulkResponse {
  count: number;
  trades: TradeTransaction[];
  preservedRemittances: number;
  removedRemittances: number;
}

export interface SaleMetaUpsertPayload {
  sellTradeId: string;
  reinvestedUSD?: number;
  note?: string;
}

export interface TradesActionMap {
  'trades.create': { req: TradeTransaction; res: TradeTransaction };
  'trades.update': { req: TradeTransaction; res: TradeTransaction };
  'trades.delete': { req: TradeDeletePayload; res: DeleteResponse };
  'trades.importBulk': { req: TradeImportBulkPayload; res: TradeImportBulkResponse };
  'trades.clearAll': { req: Record<string, never>; res: ClearAllResponse };
  'saleMeta.upsert': { req: SaleMetaUpsertPayload; res: SaleMetadata };
}

const VALID_PROVIDERS = new Set<string>(PROVIDER_OPTIONS);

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
