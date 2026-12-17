import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

const STATUSES = ['active', 'stale', 'archived', 'all'];
const SEARCH_DEBOUNCE_MS = 300;

/**
 * The dashboard's filters, kept in the URL so a filtered view can be linked, reloaded and reached
 * with the back button. Defaults are left out of the URL. Changing any filter returns to page 1.
 * The search box keeps a local draft while someone types and writes to the URL after a pause, so
 * every keystroke is not a history entry or a request.
 */
export function useFlagFilters() {
  const [params, setParams] = useSearchParams();
  const search = params.get('q') ?? '';
  const tag = params.get('tag') ?? '';
  const status = STATUSES.includes(params.get('status')) ? params.get('status') : 'active';
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);

  const update = useCallback(
    (changes, { resetPage = true } = {}) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(changes)) {
            const isDefault =
              value === '' ||
              value === null ||
              (key === 'status' && value === 'active') ||
              (key === 'page' && value === 1);
            if (isDefault) next.delete(key);
            else next.set(key, String(value));
          }
          if (resetPage && !('page' in changes)) next.delete('page');
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );

  // null means "not being edited": the box then shows what the URL says, so back/forward work.
  const [draft, setDraft] = useState(null);
  const timer = useRef();
  useEffect(() => () => clearTimeout(timer.current), []);

  const setSearch = useCallback(
    (value) => {
      setDraft(value);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        update({ q: value.trim() });
        setDraft(null);
      }, SEARCH_DEBOUNCE_MS);
    },
    [update],
  );

  const clear = useCallback(() => {
    clearTimeout(timer.current);
    setDraft(null);
    setParams(new URLSearchParams(), { replace: true });
  }, [setParams]);

  return {
    filters: { search, tag, status, page },
    searchInput: draft ?? search,
    setSearch,
    setTag: (value) => update({ tag: value }),
    setStatus: (value) => update({ status: value }),
    setPage: (value) => update({ page: value }, { resetPage: false }),
    clear,
    isFiltered: Boolean(search || tag || status !== 'active'),
  };
}
