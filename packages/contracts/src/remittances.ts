import type { RemittanceRecord } from '@tax/domain';
import {
  ContractValidationError,
  asObject,
  optionalString,
  requireDateString,
  requireFiniteNumber,
  requireNonEmptyString,
  validateDocRefDto,
  validateFxRateDto,
  type DeleteResponse,
} from './common';

export interface RemittanceDeletePayload {
  id: string;
  sellTradeId: string;
}

export interface RemittanceSetDocRefPayload {
  id: string;
  sellTradeId: string;
  docRef?: string;
}

export interface RemittancesActionMap {
  'remittances.create': { req: RemittanceRecord; res: RemittanceRecord };
  'remittances.update': { req: RemittanceRecord; res: RemittanceRecord };
  'remittances.delete': { req: RemittanceDeletePayload; res: DeleteResponse };
  'remittances.setDocRef': { req: RemittanceSetDocRefPayload; res: RemittanceSetDocRefPayload };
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
