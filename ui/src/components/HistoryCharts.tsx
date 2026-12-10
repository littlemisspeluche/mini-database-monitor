import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { TooltipContentProps } from 'recharts';
import { formatClockMinutes, formatClockTime, formatCount, formatDurationShort, formatDurationText, formatExactMs } from '../lib/format';
import { timeTicks } from '../lib/chartTime';
import type { ChartPoint, GapPosition, StatementHistory } from '../lib/history';

// The same muted steel-blue palette as the rest of the page (see index.css).
const LINE = '#4a6f94';
const BAR = '#7f9bb8';
const GRID = '#e3e8ee';
const AXIS = '#667483';
const GAP_FILL = '#f3e7cc'; // no collected data, or collection coverage missing
const PENDING_FILL = '#e6ebf1'; // not yet covered (after the last collection): neutral, not a warning
const CURSOR = '#8a99a8';

const CHART_HEIGHT = 160;
const MARGIN = { top: 4, right: 10, bottom: 0, left: 0 };
const Y_AXIS_WIDTH = 60; // equal in both charts, so the plots and the shared crosshair line up
const SYNC_ID = 'statement-history';
const tick = { fontSize: 11, fill: AXIS };

/** Exact milliseconds, with the readable form added when it is not milliseconds: "4,800.123 ms (4.80 s)". */
function preciseDuration(ms: number): string {
  const readable = formatDurationText(ms);
  return readable.endsWith(' ms') ? formatExactMs(ms) : `${formatExactMs(ms)} (${readable})`;
}

/** Wording for uncovered time, by where it lies (no cause is assumed). */
const GAP_TEXT: Record<GapPosition, { title: string; note: string }> = {
  leading: { title: 'No collected data', note: 'Nothing was collected before the first interval. Not zero calls.' },
  interior: { title: 'Missing collection coverage', note: 'No collection covers this time. Not zero calls.' },
  trailing: { title: 'Not yet covered', note: 'After the latest collection; not necessarily a failure.' },
};

/** What a hover shows: the interval (or the gap) and the values of this chart's metric. */
function PointTooltip({
  active,
  activeIndex,
  points,
  metric,
}: Partial<TooltipContentProps<number, string>> & { points: ChartPoint[]; metric: 'mean' | 'calls' }) {
  // Looked up by index, not from the payload. `filterNull={false}` on the Tooltips keeps the tooltip alive at a gap and
  // at a no-calls interval, where the plotted value is null.
  const point = active && activeIndex != null && activeIndex !== '' ? points[Number(activeIndex)] : undefined;
  if (!point) return null;

  const tooltipClass =
    'min-w-[190px] rounded-[2px] border border-border-strong bg-surface px-2 py-[6px] text-[12px] tabular-nums shadow-[0_1px_4px_rgb(31_41_51/12%)]';

  if (point.state === 'gap') {
    const text = GAP_TEXT[point.position ?? 'interior'];
    return (
      <div className={tooltipClass}>
        <div className="font-semibold">{text.title}</div>
        <div>
          {formatClockTime(point.from)} – {formatClockTime(point.to)} ({formatDurationText(point.to - point.from)})
        </div>
        <div className="text-text-muted">{text.note}</div>
      </div>
    );
  }
  const title = (
    <div className="font-semibold">
      {formatClockTime(point.from)} – {formatClockTime(point.to)} <span className="text-text-muted">({formatDurationText(point.to - point.from)})</span>
    </div>
  );
  if (metric === 'calls') {
    return (
      <div className={tooltipClass}>
        {title}
        <div className="mt-[2px] flex justify-between gap-3">
          <span>Calls</span>
          <strong>{formatCount(point.calls ?? 0)}</strong>
        </div>
        {point.state === 'idle' && <div className="text-text-muted">Collected; the statement did not run.</div>}
      </div>
    );
  }
  return (
    <div className={tooltipClass}>
      {title}
      <div className="mt-[2px] flex justify-between gap-3">
        <span>Mean time</span>
        <strong>{point.meanMs === null ? '– (no calls)' : preciseDuration(point.meanMs)}</strong>
      </div>
      {point.totalMs !== null && point.state === 'active' && (
        <div className="text-text-muted">
          Total {preciseDuration(point.totalMs)} · {formatCount(point.calls ?? 0)} calls
        </div>
      )}
    </div>
  );
}

/**
 * Mean latency (dots) and calls (bars) per collection interval of the selected statement: two charts stacked
 * vertically that share one time axis (equal margins and y-axis width, so the plots line up)
 * and one hover (same `syncId`, same data array, so the tooltip and crosshair follow each other).
 * - x: actual collection times on a continuous time axis over the whole window.
 * - A collected interval without calls has 0 calls and no mean (no latency dot there).
 * - A gap (time that no collection interval covers: before the first interval, between intervals, or after the
 *   last one) is shaded and has no values at all: no dot and no bar is drawn. Nothing is interpolated or smoothed
 *   across missing data. The time after the last collection is shaded neutrally: it is not yet covered, not
 *   necessarily a failure.
 */
export function HistoryCharts({ history }: { history: StatementHistory }) {
  const { points, gaps, windowStart, windowEnd } = history;
  const hasLatency = points.some((point) => point.meanMs !== null);
  const xAxis = (
    <XAxis
      dataKey="t"
      type="number"
      scale="time"
      domain={[windowStart, windowEnd]}
      ticks={timeTicks(windowStart, windowEnd)}
      tickFormatter={formatClockMinutes}
      tick={tick}
      stroke={GRID}
      padding={{ left: 4, right: 4 }}
    />
  );
  const gapAreas = gaps.map((gap) => (
    <ReferenceArea
      key={gap.from}
      x1={gap.from}
      x2={gap.to}
      fill={gap.position === 'trailing' ? PENDING_FILL : GAP_FILL}
      fillOpacity={0.9}
      stroke="none"
      ifOverflow="hidden"
    />
  ));
  const hasMissing = gaps.some((gap) => gap.position !== 'trailing');
  const hasTrailing = gaps.some((gap) => gap.position === 'trailing');
  const cursor = { stroke: CURSOR, strokeWidth: 1 };

  return (
    <div className="grid gap-[6px]">
      <figure className="m-0 min-w-0">
        <figcaption className="m-0 text-[12px] text-text-muted">Mean execution time per interval</figcaption>
        <div role="img" aria-label="Scatter chart of the mean execution time per collection interval. Hover for exact values.">
          <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
            <LineChart data={points} syncId={SYNC_ID} margin={MARGIN}>
              <CartesianGrid stroke={GRID} vertical={false} />
              {gapAreas}
              {xAxis}
              <YAxis width={Y_AXIS_WIDTH} tick={tick} stroke={GRID} domain={[0, 'auto']} tickFormatter={formatDurationShort} />
              <Tooltip content={<PointTooltip points={points} metric="mean" />} cursor={cursor} filterNull={false} isAnimationActive={false} />
              {/* A scatter plot: one small dot per interval that has a mean, no connecting line (stroke none). A null mean
                  (no calls, or a gap) has no dot, and is never drawn as zero. It is a Line series without a stroke, not a
                  ScatterChart, so the tooltip and crosshair stay axis-based and synchronized with the calls chart. */}
              <Line
                type="linear"
                dataKey="meanMs"
                stroke="none"
                dot={{ r: 2.5, fill: LINE, stroke: LINE }}
                activeDot={{ r: 4, fill: LINE, stroke: '#ffffff', strokeWidth: 1 }}
                connectNulls={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
        {!hasLatency && <p className="m-0 mt-[2px] text-[11px] text-text-muted">The statement had no calls in any collected interval of this window.</p>}
      </figure>

      <figure className="m-0 min-w-0">
        <figcaption className="m-0 text-[12px] text-text-muted">Calls per interval</figcaption>
        <div role="img" aria-label="Bar chart of the number of calls per collection interval. Hover for exact values.">
          <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
            <BarChart data={points} syncId={SYNC_ID} margin={MARGIN} barCategoryGap="20%">
              <CartesianGrid stroke={GRID} vertical={false} />
              {gapAreas}
              {xAxis}
              <YAxis width={Y_AXIS_WIDTH} tick={tick} stroke={GRID} domain={[0, 'auto']} allowDecimals={false} tickFormatter={formatCount} />
              <Tooltip content={<PointTooltip points={points} metric="calls" />} cursor={cursor} filterNull={false} isAnimationActive={false} />
              <Bar dataKey="calls" fill={BAR} maxBarSize={14} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </figure>

      {hasMissing && (
        <p className="col-span-full m-0 text-[11px] text-text-muted">
          <span className="mr-[2px] inline-block h-[10px] w-[10px] align-[-1px] border border-[#d9c595] bg-[#f3e7cc]" aria-hidden="true" /> Shaded: no collection covers this time (no collected data, or missing
          collection coverage), not zero calls.
        </p>
      )}
      {hasTrailing && (
        <p className="col-span-full m-0 text-[11px] text-text-muted">
          <span className="mr-[2px] inline-block h-[10px] w-[10px] align-[-1px] border border-[#c4ceda] bg-[#e6ebf1]" aria-hidden="true" /> After the latest collection: not yet covered,
          not necessarily a failure.
        </p>
      )}
    </div>
  );
}
