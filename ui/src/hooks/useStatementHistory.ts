import { useQuery } from '@tanstack/react-query';
import { fetchStatementHistory, type WindowMinutes } from '../api/monitoring';
import { buildHistory } from '../lib/history';

/**
 * Interval history of one statement for the window of the ranking it was opened from (`windowStart`/`windowEnd`
 * come from the ranking row). The window is part of the key, so a history is only ever shown for the window whose
 * figures it belongs to; when the ranking is refreshed (a new window) the previous history stays on screen,
 * marked as such (`isPlaceholderData`), until the new one arrives.
 */
export function useStatementHistory(
  statementId: number,
  minutes: WindowMinutes,
  windowStart: string,
  windowEnd: string,
  dataThrough: string,
) {
  return useQuery({
    queryKey: ['statement-history', minutes, statementId, windowStart, windowEnd, dataThrough],
    queryFn: ({ signal }) => fetchStatementHistory(statementId, windowStart, windowEnd, dataThrough, signal),
    select: buildHistory,
    // Keep the previous window's history of THIS statement and window length while the new one loads, never another's.
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === minutes && previousQuery.queryKey[2] === statementId ? previous : undefined,
  });
}
