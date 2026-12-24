import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';

/** Re-runs a database query whenever the rows it read change. Undefined until the first answer. */
export function useLiveQuery<T>(query: () => Promise<T> | T, deps: unknown[]): T | undefined {
  const [value, set] = useState<T>();
  useEffect(() => {
    const sub = liveQuery(query).subscribe({ next: set, error: (e) => console.error(e) });
    return () => sub.unsubscribe();
    // The caller lists what the query depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value;
}
