// Row shapes of the `monitoring` schema, as the Data API returns them
// (see collector/sql/monitoring-schema.sql and monitoring-functions.sql).
//
// 64-bit query ids: never select the raw `query_id` column in the UI. JSON numbers are doubles,
// so large ids lose precision. Use `query_id_text` (a string) for display, and `id` for joins.

export interface Collection {
  collected_at: string; // ISO timestamp, end of the interval
  interval_start: string;
}

interface StatementDelta {
  collected_at: string;
  statement_id: number;
  calls: number; // always > 0: only active statements are stored
  total_exec_time_ms: number;
  mean_exec_time_ms: number | null; // non-null for stored rows (calls > 0); typed nullable to match the generated column expression
}

/** One row of `monitoring.top_statements(window_minutes)` (aggregated over the window; see collector/sql/monitoring-functions.sql). */
export interface TopStatement {
  statement_id: number;
  query_id_text: string;
  toplevel: boolean;
  query: string | null;
  total_calls: number;
  total_exec_time_ms: number;
  mean_exec_time_ms: number | null; // weighted mean: sum(time) / sum(calls)
  /** The window the figures cover (ISO timestamps, database clock): the same on every row of one ranking. */
  window_start: string;
  window_end: string;
  /** The collection watermark: the latest committed collected_at in the ranking's snapshot (an upper bound for the history too). */
  data_through: string;
}

/** What the Data API returns for one statement's history in a window (see api/monitoring.ts). */
export interface HistoryResponse {
  /** The window in ms since epoch: the one the ranking reported (database clock), not this machine's clock. */
  windowStart: number;
  windowEnd: number;
  collections: Collection[];
  deltas: Pick<StatementDelta, 'collected_at' | 'calls' | 'total_exec_time_ms' | 'mean_exec_time_ms'>[];
}
