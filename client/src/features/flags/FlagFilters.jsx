import { forwardRef } from 'react';
import { Input, Kbd, Select } from '../../components/ui/index.js';

const STATUS_OPTIONS = [
  ['active', 'Active'],
  ['stale', 'Stale'],
  ['archived', 'Archived'],
  ['all', 'All flags'],
];

/** Search, tag and status. Labelled for assistive technology; the visible placeholder is a hint, not the label. */
export const FlagFilters = forwardRef(function FlagFilters(
  { searchInput, onSearch, tag, onTag, tags, status, onStatus },
  searchRef,
) {
  // A tag in the URL stays selectable even when no active flag carries it any more.
  const options = tag && !tags.includes(tag) ? [...tags, tag].sort() : tags;

  return (
    <div role="search" className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-52 flex-1 sm:max-w-sm">
        <Input
          ref={searchRef}
          type="search"
          aria-label="Search flags"
          placeholder="Search by name or key"
          autoComplete="off"
          className="pr-8"
          value={searchInput}
          onChange={(event) => onSearch(event.target.value)}
        />
        <Kbd className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2">/</Kbd>
      </div>
      <Select
        aria-label="Tag"
        wrapperClassName="w-40"
        value={tag}
        onChange={(event) => onTag(event.target.value)}
      >
        <option value="">All tags</option>
        {options.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </Select>
      <Select
        aria-label="Status"
        wrapperClassName="w-36"
        value={status}
        onChange={(event) => onStatus(event.target.value)}
      >
        {STATUS_OPTIONS.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </Select>
    </div>
  );
});
