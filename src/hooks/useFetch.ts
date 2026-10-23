import { Dispatch, SetStateAction, useCallback, useEffect, useRef, useState } from "react";

interface UseFetchResult<T> {
  data: T;
  loading: boolean;
  error: boolean;
  refetch: () => void;
  /** Escape hatch for optimistic updates (e.g. after a POST/PATCH) without a refetch round-trip. */
  setData: Dispatch<SetStateAction<T>>;
}

// Standardizes the fetch+loading+error pattern repeated across the app's pages:
// GET a JSON endpoint, fall back to a default value on any failure.
export function useFetch<T>(url: string | null, fallback: T): UseFetchResult<T> {
  const [data, setData] = useState<T>(fallback);
  // Only the first fallback is used, so callers can pass a literal ([] or {}) on every render.
  const fallbackRef = useRef(fallback);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const fetchData = useCallback(() => {
    if (!url) { setLoading(false); return; }
    setLoading(true);
    setError(false);
    fetch(url, { credentials: "include" })
      .then((response) => (response.ok ? response.json() : Promise.reject()))
      .then(setData)
      .catch(() => { setData(fallbackRef.current); setError(true); })
      .finally(() => setLoading(false));
  }, [url]);

  useEffect(() => { fetchData(); }, [fetchData]);

  return { data, loading, error, refetch: fetchData, setData };
}
