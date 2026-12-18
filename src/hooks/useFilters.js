import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

/** Filters live in the URL, so a filtered view can be linked to and survives a reload. */
export function useFilters() {
  const [params, setParams] = useSearchParams();
  const setFilter = useCallback((name, value) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (value) next.set(name, value); else next.delete(name);
      return next;
    }, { replace: true });
  }, [setParams]);
  return { filters: Object.fromEntries(params), setFilter, clearFilters: () => setParams({}, { replace: true }) };
}
