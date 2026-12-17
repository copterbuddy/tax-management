import { useState, type ReactNode } from 'react';
import styles from './DataTable.module.css';

export type SortDirection = 'asc' | 'desc';

export interface DataTableColumn<T> {
  key: string;
  header: ReactNode;
  sortKey?: string;
  align?: 'left' | 'right' | 'center';
  className?: string;
  renderCell: (row: T) => ReactNode;
}

export interface DataTableProps<T> {
  rows: readonly T[];
  getRowKey: (row: T) => string;
  columns: readonly DataTableColumn<T>[];
  sortKey?: string;
  sortDir?: SortDirection;
  onSort?: (key: string) => void;
  toolbar?: ReactNode;
  footer?: ReactNode;
  renderMobileHeader: (row: T) => ReactNode;
  renderMobileDetails?: (row: T) => ReactNode;
  emptyState?: ReactNode;
  className?: string;
  tableClassName?: string;
}

export function DataTable<T>({
  rows,
  getRowKey,
  columns,
  sortKey,
  sortDir = 'desc',
  onSort,
  toolbar,
  footer,
  renderMobileHeader,
  renderMobileDetails,
  emptyState,
  className = '',
  tableClassName = '',
}: DataTableProps<T>) {
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});

  const toggleExpand = (key: string) => {
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <section className={`${styles.section} ${className}`.trim()}>
      {toolbar && <div className={styles.toolbar}>{toolbar}</div>}

      {rows.length === 0 ? (
        <div className={styles.empty}>{emptyState}</div>
      ) : (
        <>
          <div className={styles.desktopTableWrap}>
            <table className={`${styles.table} ${tableClassName}`.trim()}>
              <thead>
                <tr>
                  {columns.map((col) => {
                    const isSorted = Boolean(col.sortKey && sortKey === col.sortKey);
                    const indicator = isSorted ? (sortDir === 'asc' ? ' ▲' : ' ▼') : '';
                    return (
                      <th
                        key={col.key}
                        className={col.className}
                        style={col.align ? { textAlign: col.align } : undefined}
                      >
                        {col.sortKey && onSort ? (
                          <button
                            type="button"
                            className={styles.sortButton}
                            onClick={() => onSort(col.sortKey!)}
                          >
                            {col.header}
                            {indicator}
                          </button>
                        ) : (
                          col.header
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={getRowKey(row)}>
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        className={col.className}
                        style={col.align ? { textAlign: col.align } : undefined}
                      >
                        {col.renderCell(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              {footer && <tfoot>{footer}</tfoot>}
            </table>
          </div>

          <div className={styles.mobileCards}>
            {rows.map((row) => {
              const key = getRowKey(row);
              const isExpanded = Boolean(expandedKeys[key]);
              return (
                <article key={key} data-mobile-card="true" className={styles.mobileCard}>
                  <div className={styles.mobileCardHeader}>
                    <div className={styles.mobileCardSummary}>{renderMobileHeader(row)}</div>
                    {renderMobileDetails && (
                      <button
                        type="button"
                        className={styles.expandButton}
                        aria-expanded={isExpanded}
                        aria-label="Details"
                        onClick={() => toggleExpand(key)}
                      >
                        {isExpanded ? '▴' : '▾'}
                      </button>
                    )}
                  </div>
                  {renderMobileDetails && isExpanded && (
                    <div className={styles.mobileCardDetails}>{renderMobileDetails(row)}</div>
                  )}
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
