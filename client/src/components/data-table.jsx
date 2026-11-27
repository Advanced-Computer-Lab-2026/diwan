import { SearchX } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import '../styles/data-table.css';

// `rowTo(row)` makes the whole row open that page. The row keeps its own link for keyboard
// users; a click that ends a text selection, or lands on a link or control, does not navigate.
export function DataTable({ columns, rows, rowKey = 'id', caption, emptyTitle = 'No records', emptyDescription = 'There are no records to display.', rowClassName, rowTo }) {
  const navigate = useNavigate();
  function openRow(event, row) {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.target.closest('a, button, input, select, textarea, label, summary, [role="button"]')) return;
    if (window.getSelection?.()?.toString()) return;
    const to = rowTo(row);
    if (!to) return;
    if (event.ctrlKey || event.metaKey) window.open(to, '_blank', 'noopener');
    else navigate(to);
  }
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
        <tbody>{rows.map((row) => {
          const className = [typeof rowClassName === 'function' ? rowClassName(row) : null, rowTo ? 'data-table-link-row' : null].filter(Boolean).join(' ');
          return (
            <tr key={row[rowKey]} className={className || undefined} onClick={rowTo ? (event) => openRow(event, row) : undefined}>{columns.map((column) => (
              <td key={column.key}>{column.render ? column.render(row) : row[column.key]}</td>
            ))}</tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}
