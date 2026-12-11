import type { HistoryResponse } from '../types/monitoring';

/** One collection interval of a statement. Times are ms since epoch (actual collection timestamps). */
interface IntervalPoint {
  kind: 'interval';
  collectedAt: number; // end of the interval
  intervalStart: number;
  /** 'active': the statement ran (calls > 0). 'idle': the collector ran, the statement had no calls. */
  state: 'active' | 'idle';
  calls: number;
  totalExecTimeMs: number;
  meanExecTimeMs: number | null; // null when there were no calls
}

/**
 * Where uncovered time lies, judged only from the stored interval_start and collected_at values (the cause is not
 * guessed): 'leading' = before the first interval of the window (no collected data), 'interior' = between two
 * intervals (collection coverage is missing), 'trailing' = after the last interval up to the window end (not yet
 * covered: the next collection may simply not have finished, so it is not necessarily a failure).
 */
export type GapPosition = 'leading' | 'interior' | 'trailing';

/** Time that no collection interval covers. Never "zero calls". */
interface Gap {
  kind: 'gap';
  position: GapPosition;
  from: number;
  to: number;
}

/**
 * One x position on the charts, in the same order as the timeline. A collection interval sits at its actual
 * collection time. A gap sits in the middle of the missing time, with every value null, so lines break there
 * and no bar is drawn (a gap is never a zero).
 */
export interface ChartPoint {
  t: number; // ms since epoch
  state: 'active' | 'idle' | 'gap';
  /** For a gap: where the uncovered time lies (null for an interval). */
  position: GapPosition | null;
  /** The interval, or for a gap the missing time span. */
  from: number;
  to: number;
  calls: number | null; // 0 for an idle interval, null for a gap
  meanMs: number | null; // null for an idle interval (no calls) and for a gap
  totalMs: number | null; // null for a gap
}

export interface StatementHistory {
  intervals: IntervalPoint[];
  gaps: Gap[];
  /** The charts' data: the timeline as points (see ChartPoint). */
  points: ChartPoint[];
  /** The x range of the charts (ms since epoch): the ranking's database-clock window. */
  windowStart: number;
  windowEnd: number;
  latestCollectedAt: number | null;
}

const toChartPoint = (item: IntervalPoint | Gap): ChartPoint =>
  item.kind === 'gap'
    ? { t: (item.from + item.to) / 2, state: 'gap', position: item.position, from: item.from, to: item.to, calls: null, meanMs: null, totalMs: null }
    : {
        t: item.collectedAt,
        state: item.state,
        position: null,
        from: item.intervalStart,
        to: item.collectedAt,
        calls: item.calls,
        meanMs: item.meanExecTimeMs,
        totalMs: item.totalExecTimeMs,
      };

/**
 * Builds one statement's history from the raw rows. Every collection interval in the window becomes a
 * point; a statement with no stored delta in an interval had no calls then (idle, 0 calls, mean null).
 * Coverage comes only from the stored times: an interval covers [interval_start, collected_at] (the collector sets
 * each interval_start to the previous collected_at). Time of the window `[windowStart, windowEnd]` that no interval
 * covers is a gap: before the first interval (leading), between two intervals (interior) or after the last one up to
 * the window end (trailing). With no interval at all the whole window is one leading gap. The rows are already
 * bounded by the window and the collection watermark (see fetchStatementHistory), so nothing after it is assumed.
 */
export function buildHistory({ windowStart, windowEnd, collections, deltas }: HistoryResponse): StatementHistory {
  // Joined by the exact timestamp text: statement_delta.collected_at references collection.collected_at, and the API
  // formats both identically.
  const deltaByTime = new Map(deltas.map((delta) => [delta.collected_at, delta]));
  // Gap detection walks the intervals in time order, so do not depend on the response order.
  const ordered = [...collections].sort((a, b) => Date.parse(a.collected_at) - Date.parse(b.collected_at));

  const timeline: (IntervalPoint | Gap)[] = [];
  const intervals: IntervalPoint[] = [];
  const gaps: Gap[] = [];
  for (const collection of ordered) {
    const delta = deltaByTime.get(collection.collected_at);
    const point: IntervalPoint = {
      kind: 'interval',
      collectedAt: Date.parse(collection.collected_at),
      intervalStart: Date.parse(collection.interval_start),
      state: delta ? 'active' : 'idle',
      calls: delta ? delta.calls : 0,
      totalExecTimeMs: delta ? delta.total_exec_time_ms : 0,
      meanExecTimeMs: delta ? delta.mean_exec_time_ms : null,
    };
    const previous = intervals[intervals.length - 1];
    if (previous && point.intervalStart > previous.collectedAt) {
      const gap: Gap = { kind: 'gap', position: 'interior', from: previous.collectedAt, to: point.intervalStart };
      gaps.push(gap);
      timeline.push(gap);
    }
    intervals.push(point);
    timeline.push(point);
  }
  const latestCollectedAt = intervals.length > 0 ? intervals[intervals.length - 1].collectedAt : null;

  // Uncovered time at the edges of the window (clipped to it: an interval that began before the window covers its start).
  // All fetched collections satisfy collected_at <= windowEnd (and <= dataThrough), so windowEnd is always the upper bound.
  const first = intervals[0];
  const leadingTo = first ? first.intervalStart : windowEnd;
  if (leadingTo > windowStart) {
    const gap: Gap = { kind: 'gap', position: 'leading', from: windowStart, to: leadingTo };
    gaps.unshift(gap);
    timeline.unshift(gap);
  }
  if (latestCollectedAt !== null && latestCollectedAt < windowEnd) {
    const gap: Gap = { kind: 'gap', position: 'trailing', from: latestCollectedAt, to: windowEnd };
    gaps.push(gap);
    timeline.push(gap);
  }
  return {
    intervals,
    gaps,
    points: timeline.map(toChartPoint),
    windowStart,
    windowEnd,
    latestCollectedAt,
  };
}
