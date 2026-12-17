import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { DataTable, type DataTableColumn } from './DataTable';

interface SampleRow {
  id: string;
  symbol: string;
  amount: number;
  note: string;
}

const COLUMNS: DataTableColumn<SampleRow>[] = [
  { key: 'symbol', header: 'Symbol', sortKey: 'symbol', renderCell: (row) => row.symbol },
  {
    key: 'amount',
    header: 'Amount',
    sortKey: 'amount',
    align: 'right',
    renderCell: (row) => `$${row.amount.toFixed(2)}`,
  },
];

describe('shared/ui/DataTable (Task 13.1)', () => {
  it('renders desktop table and paired expandable mobile cards with sort and empty state parity', () => {
    const onSort = jest.fn();
    const rows: SampleRow[] = [
      { id: 'r1', symbol: 'AAPL', amount: 120.5, note: 'First lot' },
      { id: 'r2', symbol: 'MSFT', amount: 250.0, note: 'Second lot' },
    ];

    const { container } = render(
      <DataTable
        rows={rows}
        getRowKey={(r) => r.id}
        columns={COLUMNS}
        sortKey="symbol"
        sortDir="asc"
        onSort={onSort}
        toolbar={<div>Toolbar</div>}
        renderMobileHeader={(r) => <span>{r.symbol}</span>}
        renderMobileDetails={(r) => <span>{r.note}</span>}
        emptyState={<div>No rows</div>}
      />,
    );

    expect(screen.getByText('Toolbar')).toBeInTheDocument();
    expect(container.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(container.querySelectorAll('[data-mobile-card]')).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: /Amount/ }));
    expect(onSort).toHaveBeenCalledWith('amount');

    const expandButtons = screen.getAllByRole('button', { name: /Details|Expand/i });
    fireEvent.click(expandButtons[0]);
    expect(screen.getByText('First lot')).toBeInTheDocument();
  });

  it('renders emptyState when rows array is empty', () => {
    render(
      <DataTable
        rows={[]}
        getRowKey={(r: SampleRow) => r.id}
        columns={COLUMNS}
        renderMobileHeader={(r) => r.symbol}
        emptyState={<div>No matching records</div>}
      />,
    );

    expect(screen.getByText('No matching records')).toBeInTheDocument();
  });
});
