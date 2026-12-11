import type { WindowMinutes } from '../api/monitoring';
import { formatClockTime, formatCount } from '../lib/format';
import type { TopStatement } from '../types/monitoring';
import { DurationValue } from './DurationValue';
import { IntervalHistory } from './IntervalHistory';
import { SqlText } from './SqlText';

const headingClass = 'mb-1 text-xs font-semibold uppercase tracking-wide text-text-muted';
const metricCellClass = 'border-r border-border px-2.5 py-1 last:border-r-0';

interface Props {
  /** The statement's row from the current ranking. */
  statement: TopStatement;
  /** The window of the ranking (its figures and the charts cover exactly this window). */
  minutes: WindowMinutes;
  onClose: () => void;
}

/**
 * Details of the expanded statement, shown inline under its row: full SQL, exact query id, its selected-window figures
 * (the row of the current ranking, dated by the end of its window) and its interval history, which is fetched only while it is expanded.
 */
export function InvestigationPanel({ statement, minutes, onClose }: Props) {
  const id = statement.statement_id;
  return (
    <>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Query investigation</h2>
        <button
          type="button"
          className="cursor-pointer rounded-sm border border-border-strong bg-surface px-2.5 py-0.5 text-accent hover:bg-hover focus-visible:outline-offset-2"
          onClick={onClose}
        >
          Close
        </button>
      </div>

      <div className="mb-2 grid grid-cols-1 items-start gap-x-5 gap-y-2 lg:grid-cols-5">
        <section className="lg:col-span-3" aria-labelledby={`inv-sql-${id}`}>
          <h3 className={headingClass} id={`inv-sql-${id}`}>SQL statement</h3>
          <div className="max-h-28 overflow-auto rounded-sm border border-border bg-header px-2 py-1" role="region" tabIndex={0} aria-label="Full SQL statement">
            {statement.query === null ? <span className="text-text-muted">(SQL text not available)</span> : <SqlText sql={statement.query} />}
          </div>
        </section>

        <div className="lg:col-span-2">
          <section className="mb-1.5" aria-labelledby={`inv-id-${id}`}>
            <h3 className={headingClass} id={`inv-id-${id}`}>Query ID</h3>
            <span className="select-all font-mono text-xs wrap-anywhere">{statement.query_id_text}</span>
            <span className="text-text-muted"> · {statement.toplevel ? 'top-level' : 'nested'}</span>
          </section>

          <section aria-labelledby={`inv-metrics-${id}`}>
            <h3 className={headingClass} id={`inv-metrics-${id}`}>
              Last {minutes} minutes <span className="font-normal normal-case tracking-normal">· as of {formatClockTime(Date.parse(statement.window_end))}</span>
            </h3>
            <dl className="grid grid-cols-3 rounded-sm border border-border">
              <div className={metricCellClass}>
                <dt className="text-xs text-text-muted">Total time</dt>
                <dd className="mt-0.5 tabular-nums"><DurationValue ms={statement.total_exec_time_ms} /></dd>
              </div>
              <div className={metricCellClass}>
                <dt className="text-xs text-text-muted">Mean time</dt>
                <dd className="mt-0.5 tabular-nums"><DurationValue ms={statement.mean_exec_time_ms} /></dd>
              </div>
              <div className={metricCellClass}>
                <dt className="text-xs text-text-muted">Calls</dt>
                <dd className="mt-0.5 tabular-nums">{formatCount(statement.total_calls)}</dd>
              </div>
            </dl>
          </section>
        </div>
      </div>

      <section aria-labelledby={`inv-history-${id}`}>
        <h3 className={headingClass} id={`inv-history-${id}`}>Interval history</h3>
        <IntervalHistory statementId={id} minutes={minutes} windowStart={statement.window_start} windowEnd={statement.window_end} dataThrough={statement.data_through} />
      </section>
    </>
  );
}
