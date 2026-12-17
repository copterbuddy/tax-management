import { lockYear, unlockYear } from '../../../../../src/store/filingSlice';
import { approxEqual, type SyncOpHandler } from '../../shared/store/syncTypes';

const yearLockLockHandler: SyncOpHandler<'yearLock.lock'> = {
  kind: 'yearLock.lock',
  owningSlices: ['filing'],
  rollbackKind: 'restoredLock',
  applyToSnapshot: (next, { year, lockedAt, figures }) => {
    next.yearLocks[year] = { lockedAt, figures };
    return { ok: true, next };
  },
  applyLocal: (dispatch, p) => {
    dispatch(lockYear({ year: p.year, figures: p.figures }));
  },
  executeRpc: (client, p) => client.yearLocksLock(p),
  verifyInBootstrap: (p, data) => {
    const lock = data.yearLocks[p.year];
    if (!lock) return false;
    return (
      lock.lockedAt === p.lockedAt &&
      lock.figures.year === p.figures.year &&
      approxEqual(lock.figures.dividendGrossTHB, p.figures.dividendGrossTHB) &&
      approxEqual(lock.figures.dividendCreditTHB, p.figures.dividendCreditTHB) &&
      approxEqual(lock.figures.capitalGainTHB, p.figures.capitalGainTHB) &&
      approxEqual(lock.figures.totalAssessableTHB, p.figures.totalAssessableTHB) &&
      approxEqual(lock.figures.remittedUSD, p.figures.remittedUSD)
    );
  },
  dependsOn: () => false,
};

const yearLockUnlockHandler: SyncOpHandler<'yearLock.unlock'> = {
  kind: 'yearLock.unlock',
  owningSlices: ['filing'],
  rollbackKind: 'restoredLock',
  applyToSnapshot: (next, { year }) => {
    delete next.yearLocks[year];
    return { ok: true, next };
  },
  applyLocal: (dispatch, p) => {
    dispatch(unlockYear(p.year));
  },
  executeRpc: (client, p) => client.yearLocksUnlock(p),
  verifyInBootstrap: (p, data) => !data.yearLocks[p.year],
  dependsOn: () => false,
};

export const filingSyncHandlers = [yearLockLockHandler, yearLockUnlockHandler] as const;
