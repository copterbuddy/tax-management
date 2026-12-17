import type { SessionRecord } from '../types';
import { normalizeBooleanCell, normalizeStringCell, normalizeTimestampCell } from './common';

export function serializeSessionRow(session: SessionRecord): unknown[] {
  return [session.tokenHash, session.userId, session.expiresAt, session.revoked, session.createdAt];
}

export function deserializeSessionRow(row: unknown[]): SessionRecord {
  return {
    tokenHash: normalizeStringCell(row[0]),
    userId: normalizeStringCell(row[1]),
    expiresAt: normalizeTimestampCell(row[2]),
    revoked: normalizeBooleanCell(row[3]),
    createdAt: normalizeTimestampCell(row[4]),
  };
}

// ─── Trades Serializers ──────────────────────────────────────────────────────
