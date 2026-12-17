import { type UserRecord, type UserRole, type UserStatus } from '../types';
import {
  escapeFormulaCell,
  normalizeStringCell,
  normalizeTextCell,
  normalizeTimestampCell,
} from './common';

export function serializeUserRow(user: UserRecord): unknown[] {
  return [
    user.userId,
    user.email,
    escapeFormulaCell(user.displayName),
    user.passwordHash,
    user.passwordSalt,
    user.role,
    user.status,
    user.createdAt,
    user.updatedAt,
  ];
}

export function deserializeUserRow(row: unknown[]): UserRecord {
  const roleRaw = normalizeStringCell(row[5]).toUpperCase();
  const statusRaw = normalizeStringCell(row[6]).toUpperCase();
  return {
    userId: normalizeStringCell(row[0]),
    email: normalizeStringCell(row[1]).trim().toLowerCase(),
    displayName: normalizeTextCell(row[2]),
    passwordHash: normalizeStringCell(row[3]),
    passwordSalt: normalizeStringCell(row[4]),
    role: (roleRaw === 'ADMIN' ? 'ADMIN' : 'USER') as UserRole,
    status: (statusRaw === 'ACTIVE' ? 'ACTIVE' : 'DISABLED') as UserStatus,
    createdAt: normalizeTimestampCell(row[7]),
    updatedAt: normalizeTimestampCell(row[8]),
  };
}

// ─── Sessions Serializers ────────────────────────────────────────────────────
