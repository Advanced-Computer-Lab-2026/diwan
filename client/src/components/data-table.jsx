import { SearchX } from 'lucide-react';

export function DataTable({ columns, rows, rowKey = 'id', caption, emptyTitle = 'No records', emptyDescription = 'There are no records to display.', onRowClick }) {
  if (rows.length === 0) return (
    <div className="empty-state" role="status">
      <SearchX size={28} aria-hidden="true" /><h3>{emptyTitle}</h3><p>{emptyDescription}</p>
    </div>
  );
  return (
    <div className="table-scroll" role="region" aria-label={caption || 'Data table'} tabIndex={0}>
      <table>
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead><tr>{columns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}</tr></thead>
        <tbody>{rows.map((row) => (
          <tr
            key={row[rowKey]}
            className={onRowClick ? 'is-clickable' : undefined}
            onClick={onRowClick ? () => onRowClick(row) : undefined}
            onKeyDown={onRowClick ? (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onRowClick(row);
              }
            } : undefined}
            tabIndex={onRowClick ? 0 : undefined}
          >{columns.map((column) => (
            <td key={column.key}>{column.render ? column.render(row) : row[column.key]}</td>
          ))}</tr>
        ))}</tbody>
      </table>
    </div>
  );
}
