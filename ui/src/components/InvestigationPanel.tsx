import type { WindowMinutes } from '../api/monitoring';
import { formatClockTime, formatCount } from '../lib/format';
import type { TopStatement } from '../types/monitoring';
import { DurationValue } from './DurationValue';
import { IntervalHistory } from './IntervalHistory';
import { SqlText } from './SqlText';

const headingClass = 'm-0 mb-[3px] text-[11px] font-semibold uppercase tracking-[0.04em] text-text-muted';
const metricCellClass = 'border-r border-border px-[10px] py-[3px] last:border-r-0';

interface Props {
  /** The statement's row from the current ranking. */
  statement: TopStatement;
  /** The window of the ranking (its figures and the charts cover exactly this window). */
  minutes: WindowMinutes;
  onClose: () => void;
}

/**
 * Details of the expanded statement, shown inline under its row: full SQL, exact query id, its 15-minute figures
 * (the row of the current ranking, dated by the end of its window) and its interval history, which is fetched only while it is expanded.
 */
export function InvestigationPanel({ statement, minutes, onClose }: Props) {
  const id = statement.statement_id;
  return (
    <>
      <div className="mb-[6px] flex items-center justify-between gap-2">
        <h2 className="m-0 text-[14px] font-semibold">Query investigation</h2>
        <button
          type="button"
          className="cursor-pointer rounded-[2px] border border-border-strong bg-surface px-[10px] py-[1px] text-accent hover:bg-hover focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
          onClick={onClose}
        >
          Close
        </button>
      </div>

      <div className="mb-2 grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start gap-x-5 gap-y-2 max-[900px]:grid-cols-1">
        <section className="min-w-0" aria-labelledby={`inv-sql-${id}`}>
          <h3 className={headingClass} id={`inv-sql-${id}`}>SQL statement</h3>
          <div className="max-h-[110px] overflow-auto rounded-[2px] border border-border bg-header px-2 py-[5px]" tabIndex={0} aria-label="Full SQL statement">
            {statement.query === null ? <span className="muted">(SQL text not available)</span> : <SqlText sql={statement.query} />}
          </div>
        </section>

        <div>
          <section className="mb-[6px]" aria-labelledby={`inv-id-${id}`}>
            <h3 className={headingClass} id={`inv-id-${id}`}>Query ID</h3>
            <span className="select-all font-[ui-monospace,SFMono-Regular,Menlo,Consolas,monospace] text-[12px] [overflow-wrap:anywhere]">{statement.query_id_text}</span>
            <span className="muted"> · {statement.toplevel ? 'top-level' : 'nested'}</span>
          </section>

          <section aria-labelledby={`inv-metrics-${id}`}>
            <h3 className={headingClass} id={`inv-metrics-${id}`}>
              Last {minutes} minutes <span className="font-normal normal-case tracking-normal">· as of {formatClockTime(Date.parse(statement.window_end))}</span>
            </h3>
            <dl className="m-0 grid grid-cols-3 rounded-[2px] border border-border">
              <div className={metricCellClass}>
                <dt className="text-[11px] text-text-muted">Total time</dt>
                <dd className="m-0 mt-[2px] text-[14px] tabular-nums"><DurationValue ms={statement.total_exec_time_ms} /></dd>
              </div>
              <div className={metricCellClass}>
                <dt className="text-[11px] text-text-muted">Mean time</dt>
                <dd className="m-0 mt-[2px] text-[14px] tabular-nums"><DurationValue ms={statement.mean_exec_time_ms} /></dd>
              </div>
              <div className={metricCellClass}>
                <dt className="text-[11px] text-text-muted">Calls</dt>
                <dd className="m-0 mt-[2px] text-[14px] tabular-nums">{formatCount(statement.total_calls)}</dd>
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
