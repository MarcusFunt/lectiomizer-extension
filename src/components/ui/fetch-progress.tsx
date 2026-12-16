import { useEffect, useState } from 'react';
import { useIsFetching, type Query } from '@tanstack/react-query';

/** Background refreshes with usable data should not interrupt the current task. */
export function isInitialLectioFetch(query: Pick<Query, 'queryKey' | 'state' | 'getObserversCount'>): boolean {
  return query.queryKey[0] === 'lectio' && query.state.data === undefined && query.getObserversCount() > 0;
}

export function FetchProgress() {
  const fetching = useIsFetching({ predicate: isInitialLectioFetch }) > 0;
  const [sustained, setSustained] = useState(false);
  useEffect(() => {
    if (!fetching) {
      setSustained(false);
      return;
    }
    const timer = window.setTimeout(() => setSustained(true), 500);
    return () => window.clearTimeout(timer);
  }, [fetching]);

  return (
    <>
      <div aria-hidden className="fetch-progress" data-active={fetching ? 'true' : 'false'}>
        <div className="fetch-progress-bar" />
      </div>
      <span role="status" className="sr-only">{fetching && sustained ? 'Indlæser indhold…' : ''}</span>
    </>
  );
}
