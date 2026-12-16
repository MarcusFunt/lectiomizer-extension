import { useIsFetching } from '@tanstack/react-query';

// Show only sustained fetches. The delay applies to the indicator, never to the request.
export function FetchProgress() {
  const fetching = useIsFetching();
  return (
    <div aria-hidden className="fetch-progress" data-active={fetching > 0 ? 'true' : 'false'}>
      <div className="fetch-progress-bar" />
    </div>
  );
}
