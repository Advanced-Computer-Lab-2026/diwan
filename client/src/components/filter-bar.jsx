import { Search, RotateCcw } from 'lucide-react';
import { useId } from 'react';

export function FilterBar({ search, onSearch, searchLabel = 'Search', placeholder, filters = [], onFilterChange, onClear }) {
  const id = useId();
  return (
    <div className="filter-bar">
      <div className="filter-search">
        <label htmlFor={`${id}-search`}>{searchLabel}</label>
        <div className="input-with-icon">
          <Search size={17} aria-hidden="true" />
          <input id={`${id}-search`} type="search" value={search} onChange={(event) => onSearch(event.target.value)} placeholder={placeholder} />
        </div>
      </div>
      {filters.map((filter) => (
        <div className="filter-select" key={filter.key}>
          <label htmlFor={`${id}-${filter.key}`}>{filter.label}</label>
          <select id={`${id}-${filter.key}`} value={filter.value} onChange={(event) => onFilterChange(filter.key, event.target.value)}>
            {/* An option may be a labelled group ({ group, options }) shown as a section of the list */}
            {filter.options.map((option) => (option.group
              ? <optgroup key={option.group} label={option.group}>{option.options.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</optgroup>
              : <option key={option.value} value={option.value}>{option.label}</option>))}
          </select>
        </div>
      ))}
      {onClear && <button className="button button-quiet filter-clear" type="button" onClick={onClear}><RotateCcw size={15} aria-hidden="true" />Clear filters</button>}
    </div>
  );
}
