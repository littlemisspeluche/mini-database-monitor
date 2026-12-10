import type { WindowMinutes } from '../api/monitoring';
import { useStatementHistory } from '../hooks/useStatementHistory';
import { formatClockTime } from '../lib/format';
import { HistoryCharts } from './HistoryCharts';
import { Notice } from './Notice';
import { RefreshNotice } from './RefreshNotice';
import { StatusMessage } from './StatusMessage';

/**
 * The selected statement's collection intervals in the window, as two charts. Three different situations are
 * kept apart: the statement ran (calls > 0), the collector ran but the statement did not (0 calls, no mean), and
 * time that no collection interval covers (a gap: before the first interval, between intervals, or after the last).
 */
export function IntervalHistory({
  statementId,
  minutes,
  windowStart,
  windowEnd,
  dataThrough,
}: {
  statementId: number;
  minutes: WindowMinutes;
  /** The window of the ranking this statement was opened from (ISO timestamps), so the charts match its figures. */
  windowStart: string;
  windowEnd: string;
  /** The ranking's collection watermark: no interval after it is in the figures, so none is in the charts. */
  dataThrough: string;
}) {
  const { data, error, isPending, isFetching, isPlaceholderData, dataUpdatedAt } = useStatementHistory(
    statementId,
    minutes,
    windowStart,
    windowEnd,
    dataThrough,
  );

  if (isPending && !error) {
    return <p className="text-text-muted" role="status" aria-busy="true">Loading interval history…</p>;
  }
  if (!data) {
    return (
      <StatusMessage variant="error" title="Could not load the interval history">
        {error?.message}
      </StatusMessage>
    );
  }
  if (data.intervals.length === 0) {
    return (
      <StatusMessage variant="empty" title={`No collected data in the last ${minutes} minutes`}>
        No collection interval covers this window.
      </StatusMessage>
    );
  }

  const active = data.intervals.filter((point) => point.state === 'active').length;
  // Only time missing between two collections counts as a gap in the collection; the uncovered start and end of the
  // window are explained in the charts' legend.
  const interiorGaps = data.gaps.filter((gap) => gap.position === 'interior').length;
  return (
    <>
      {isPlaceholderData && (
        <Notice role="status">Updating the interval history… The charts still show the previous window.</Notice>
      )}
      <RefreshNotice
        subject="interval history"
        hasData
        isFetching={isFetching}
        error={error}
        dataUpdatedAt={dataUpdatedAt}
      />
      <p className="m-0 mb-1 text-[12px] text-text-muted">
        {data.intervals.length} intervals: {active} with calls, {data.intervals.length - active} with no calls
        {interiorGaps > 0 ? `, ${interiorGaps} gap${interiorGaps > 1 ? 's' : ''} in the collection` : ''}.
        {' '}Latest collection {data.latestCollectedAt === null ? '–' : formatClockTime(data.latestCollectedAt)}.
      </p>
      <HistoryCharts history={data} />
    </>
  );
}
