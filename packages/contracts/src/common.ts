import { VALIDATION } from '@tax/domain';

export type ApiErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'VALIDATION_ERROR'
  | 'CONFLICT'
  | 'NOT_FOUND'
  | 'LOCK_TIMEOUT'
  | 'INTERNAL_ERROR';

export interface ApiErrorShape {
  code: ApiErrorCode;
  message: string;
  details?: Record<string, unknown>;
}

export class ContractValidationError extends Error {
  readonly code: ApiErrorCode = 'VALIDATION_ERROR';
  readonly details?: Record<string, unknown>;

  constructor(message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'ContractValidationError';
    this.details = details;
  }
}

export interface ApiRequest<TPayload = unknown> {
  action: string;
  token?: string | null;
  payload?: TPayload;
}

export type ApiResponse<TData = unknown> =
  { ok: true; data: TData } | { ok: false; error: ApiErrorShape };

export function isApiOk<TData>(res: ApiResponse<TData>): res is { ok: true; data: TData } {
  return res.ok === true;
}

export function isApiError<TData>(
  res: ApiResponse<TData>,
): res is { ok: false; error: ApiErrorShape } {
  return res.ok === false;
}

export interface DeleteResponse {
  id: string;
  deleted: true;
}

export interface ClearAllResponse {
  cleared: true;
}

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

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
