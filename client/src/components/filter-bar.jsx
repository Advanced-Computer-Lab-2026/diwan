import { ChevronDown, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { formatDate } from '../utils/format.js';
import '../styles/filter-toolbar.css';

function FilterField({ id, filter, onChange }) {
  const fieldId = `${id}-${filter.key}`;
  const change = (event) => onChange(filter.key, event.target.value);
  return (
    <div className="filter-toolbar-field">
      <label htmlFor={fieldId}>{filter.label}</label>
      {filter.type === 'date' ? (
        <input id={fieldId} type="date" value={filter.value} min={filter.min} max={filter.max} onChange={change} />
      ) : (
        <select id={fieldId} value={filter.value} onChange={change}>
          {filter.options.map((option) => (option.group
            ? <optgroup key={option.group} label={option.group}>{option.options.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</optgroup>
            : <option key={option.value} value={option.value}>{option.label}</option>))}
        </select>
      )}
    </div>
  );
}

function selectedLabel(filter) {
  if (filter.type === 'date') return formatDate(filter.value);
  const options = filter.options.flatMap((option) => option.options ?? [option]);
  return options.find((option) => option.value === filter.value)?.label ?? filter.value;
}

export function FilterBar({ search = '', onSearch, searchLabel = 'Search', placeholder, filters = [], onFilterChange, onClear }) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const rowRef = useRef(null);
  const toggleRef = useRef(null);
  const groups = new Map();
  for (const filter of filters) {
    if (!filter.group) continue;
    if (!groups.has(filter.group)) groups.set(filter.group, []);
    groups.get(filter.group).push(filter);
  }
  const activeFilters = filters.filter((filter) => filter.removable !== false && filter.value != null && filter.value !== (filter.defaultValue ?? ''));
  const advancedCount = activeFilters.filter((filter) => filter.group).length;
  const canClear = onClear && (search || activeFilters.length > 0);
  const field = (filter) => <FilterField key={filter.key} id={id} filter={filter} onChange={onFilterChange} />;

  function restoreFocus(filter) {
    const target = filter?.group ? toggleRef.current : rowRef.current?.querySelector('input, select, button');
    target?.focus();
  }

  return (
    <div className="filter-toolbar">
      <div className="filter-toolbar-row" ref={rowRef}>
        {onSearch && (
          <div className="filter-toolbar-search">
            <label htmlFor={`${id}-search`}>{searchLabel}</label>
            <div className="input-with-icon">
              <Search size={16} aria-hidden="true" />
              <input id={`${id}-search`} type="search" value={search} onChange={(event) => onSearch(event.target.value)} placeholder={placeholder} />
            </div>
          </div>
        )}
        {filters.filter((filter) => !filter.group).map(field)}
        {groups.size > 0 && (
          <button className="button button-secondary filter-toolbar-toggle" type="button" ref={toggleRef} aria-expanded={expanded} aria-controls={`${id}-advanced`} onClick={() => setExpanded((open) => !open)}>
            <SlidersHorizontal size={16} aria-hidden="true" />
            More filters
            {advancedCount > 0 && <span className="filter-toolbar-count"><span className="sr-only">, applied filters: </span>{advancedCount}</span>}
            <ChevronDown size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      {groups.size > 0 && (
        <div className="filter-toolbar-advanced" id={`${id}-advanced`} hidden={!expanded}>
          {[...groups].map(([label, group]) => (
            <fieldset className="filter-toolbar-group" key={label}>
              <legend>{label}</legend>
              <div className="filter-toolbar-fields">{group.map(field)}</div>
            </fieldset>
          ))}
        </div>
      )}
      {(activeFilters.length > 0 || canClear) && (
        <div className="filter-toolbar-applied">
          {activeFilters.length > 0 && (
            <ul className="filter-toolbar-chips" aria-label="Active filters">
              {activeFilters.map((filter) => {
                const label = selectedLabel(filter);
                return (
                  <li key={filter.key}>
                    <button className="filter-toolbar-chip" type="button" aria-label={`Remove ${filter.label} filter: ${label}`} onClick={() => {
                      restoreFocus(filter);
                      onFilterChange(filter.key, filter.defaultValue ?? '');
                    }}>
                      {filter.type === 'date' ? <span>{filter.label}: <time dateTime={filter.value}>{label}</time></span> : <span>{filter.label}: {label}</span>}
                      <X size={16} aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {canClear && <button className="button button-quiet filter-toolbar-clear" type="button" onClick={() => { restoreFocus(); onClear(); }}><RotateCcw size={16} aria-hidden="true" />Clear filters</button>}
        </div>
      )}
    </div>
  );
}
