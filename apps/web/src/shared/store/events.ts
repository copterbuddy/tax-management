import { createAction } from '@reduxjs/toolkit';
import type { ApiErrorShape } from '@tax/contracts';

export interface AuthUnauthorizedPayload extends ApiErrorShape {
  unsavedCount?: number;
}

export const authUnauthorized = createAction<AuthUnauthorizedPayload | undefined>(
  'auth/unauthorized',
);
export const appReset = createAction('app/reset');
