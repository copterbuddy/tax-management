// ─── Server-Side Authentication & Row-Level Ownership Guards ─────────────────
// Every protected action MUST call requireAuth to derive ctx.userId from the
// verified session token and NEVER trust any client-supplied userId.

import type { AuthService } from './authService';
import { ApiError, type AuthContext } from './types';

export function requireAuth(
  authService: AuthService,
  token: string | null | undefined,
): AuthContext {
  return authService.resolveSession(token);
}

export function assertOwnership(
  ownerUserId: string,
  ctx: AuthContext,
  resourceLabel = 'record',
): void {
  if (!ownerUserId || ownerUserId !== ctx.userId) {
    throw new ApiError('FORBIDDEN', `You do not have permission to access this ${resourceLabel}`);
  }
}
