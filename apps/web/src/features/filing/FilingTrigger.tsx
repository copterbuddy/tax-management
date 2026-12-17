import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  buildFilingFigures,
  changedFilingFields,
  computeDividendSummary,
  findFilingIssues,
} from '@tax/domain';
import { useAppDispatch, useAppSelector } from '../../../../../src/store/hooks';
import { makeEntityKey, selectPendingEntityKeys } from '../../../../../src/store/syncSlice';
import { enqueueOptimisticOp } from '../../shared/store/syncRuntime';
import { buildFilingCsv } from '../../../../../src/utils/filingCsv';
import { FilingSummarySheet } from '../../../../../src/components/FilingSummarySheet';
import { IconReceipt } from '../../../../../src/components/Icons';

export interface FilingTriggerProps {
  taxYear: number;
}

export function FilingTrigger({ taxYear }: FilingTriggerProps) {
  const dispatch = useAppDispatch();
  const { t } = useTranslation();
  const { gains, taxSummaries } = useAppSelector((state) => state.trade);
  const dividendRecords = useAppSelector((state) => state.dividend.records);
  const yearLock = useAppSelector((state) => state.filing.locks[taxYear]);
  const pendingEntityKeys = useAppSelector(selectPendingEntityKeys);

  const [showFiling, setShowFiling] = useState(false);

  const summary = taxSummaries[taxYear];
  const dividendSummary = useMemo(() => {
    if (dividendRecords.length === 0) return null;
    return computeDividendSummary(dividendRecords, taxYear);
  }, [dividendRecords, taxYear]);

  const filingFigures = useMemo(
    () => buildFilingFigures(taxYear, summary, dividendSummary ?? undefined),
    [taxYear, summary, dividendSummary],
  );
  const filingIssues = useMemo(
    () => findFilingIssues(gains, taxYear, dividendRecords),
    [gains, taxYear, dividendRecords],
  );
  const changedFields = useMemo(
    () => (yearLock ? changedFilingFields(filingFigures, yearLock.figures) : []),
    [yearLock, filingFigures],
  );

  const filingStatus: 'drift' | 'warn' | 'locked' | 'ready' =
    yearLock && changedFields.length > 0
      ? 'drift'
      : filingIssues.length > 0
        ? 'warn'
        : yearLock
          ? 'locked'
          : 'ready';
  const filingStatusTitle =
    filingStatus === 'drift'
      ? t('common:filingStatusDrift')
      : filingStatus === 'warn'
        ? t('common:filingStatusAttention')
        : filingStatus === 'locked'
          ? t('common:filingStatusLocked')
          : t('common:filingStatusReady');

  const handleExportFiling = useCallback(() => {
    const csv = buildFilingCsv(filingFigures, {
      year: t('common:filingCsvYear'),
      item: t('common:filingCsvItem'),
      amount: t('common:filingCsvAmount'),
      dividendGross: t('common:filingDividendGross'),
      dividendCredit: t('common:filingDividendCredit'),
      capitalGain: t('common:filingCapitalGain'),
      total: t('common:filingTotal'),
    });
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `tax-filing-${taxYear}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }, [filingFigures, taxYear, t]);

  return (
    <>
      <button
        type="button"
        className="btn btn-secondary filing-summary-btn"
        onClick={() => setShowFiling(true)}
        title={filingStatusTitle}
      >
        <IconReceipt size={16} />
        <span className="filing-label-full">{t('common:filingSummary', { year: taxYear })}</span>
        <span className="filing-label-short">
          {t('common:filingSummaryShort', { year: taxYear })}
        </span>
        <span className={`filing-status-dot filing-status-${filingStatus}`} aria-hidden="true" />
      </button>

      {showFiling && (
        <FilingSummarySheet
          figures={filingFigures}
          issues={filingIssues}
          locked={yearLock}
          pendingEntityKeys={pendingEntityKeys}
          onLock={() => {
            void dispatch(
              enqueueOptimisticOp({
                kind: 'yearLock.lock',
                entityKey: makeEntityKey('yearLock', String(taxYear)),
                entityId: String(taxYear),
                label: String(taxYear),
                payload: {
                  year: taxYear,
                  lockedAt: new Date().toISOString(),
                  figures: filingFigures,
                },
              }),
            );
          }}
          onUnlock={() => {
            void dispatch(
              enqueueOptimisticOp({
                kind: 'yearLock.unlock',
                entityKey: makeEntityKey('yearLock', String(taxYear)),
                entityId: String(taxYear),
                label: String(taxYear),
                payload: { year: taxYear },
              }),
            );
          }}
          onExport={handleExportFiling}
          onClose={() => setShowFiling(false)}
        />
      )}
    </>
  );
}
