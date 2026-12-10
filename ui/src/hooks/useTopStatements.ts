import { useQuery } from '@tanstack/react-query';
import { fetchTopStatements, type WindowMinutes } from '../api/monitoring';
import type { Metric } from '../lib/metrics';

/** Auto-refresh period of the ranking (README 2.4 bonus). */
export const AUTO_REFRESH_MS = 15_000;

/**
 * Server state for one ranking. The window and the metric are part of the key, so every combination has its own
 * cache entry: results of one metric or window are never shown for another.
 *
 * `pollMs` (false = off) is TanStack Query's `refetchInterval`, applied to the active ranking only; the open row's
 * history follows through its key. A tick never starts a second request while one is running (the query dedupes),
 * `refetchIntervalInBackground` is left false so a hidden tab does not poll, and the caller passes false while
 * offline. The previous data stays on screen during every refetch.
 */
export function useTopStatements(metric: Metric, minutes: WindowMinutes, pollMs: number | false = false) {
  return useQuery({
    queryKey: ['top-statements', minutes, metric],
    queryFn: ({ signal }) => fetchTopStatements(metric, minutes, signal),
    refetchInterval: pollMs,
    refetchIntervalInBackground: false,
  });
}
