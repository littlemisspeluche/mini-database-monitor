import { getSupabase } from '../lib/supabase';
import { METRIC_COLUMN, type Metric } from '../lib/metrics';
import type { Collection, HistoryResponse, TopStatement } from '../types/monitoring';

/** Our own choice (not an assignment requirement): a bounded list keeps the page and the request small. */
export const TOP_STATEMENTS_LIMIT = 50;
/** The selectable windows (minutes); the SQL function accepts exactly these (collector/sql/monitoring-functions.sql). */
export const WINDOW_OPTIONS = [5, 15, 60] as const;
export type WindowMinutes = (typeof WINDOW_OPTIONS)[number];
export const DEFAULT_WINDOW: WindowMinutes = 15;
/** A request that has not answered by then is cancelled, so Refresh can never stay stuck. */
const REQUEST_TIMEOUT_MS = 30_000;

/**
 * The signal of one HTTP request: aborted when TanStack Query cancels the query (it passes its `signal` to the query
 * function: the key changed, the component unmounted) OR when this request takes longer than the timeout.
 * Returning `timedOut` separately lets error handling distinguish a client 30 s timeout from query cancellation
 * or a server-side PostgreSQL error (such as `statement_timeout`).
 */
function withTimeout(querySignal: AbortSignal): { signal: AbortSignal; timedOut: () => boolean } {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  return { signal: AbortSignal.any([querySignal, timeout]), timedOut: () => timeout.aborted };
}

/** Turns low-level fetch failures into a sentence a person can act on. */
function describeError(message: string, timedOut: boolean, cancelled: boolean): Error {
  if (timedOut) {
    return new Error(`The request took longer than ${REQUEST_TIMEOUT_MS / 1000} s and was cancelled.`);
  }
  if (cancelled) {
    return new Error('The request was cancelled.');
  }
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(message)) {
    return new Error('The API could not be reached (network error).');
  }
  return new Error(message);
}

/**
 * The top statements by the chosen metric over the last `minutes` minutes, aggregated and windowed by the database
 * function monitoring.top_statements, ranked through the Data API: the order is applied BEFORE the limit, with
 * statement_id as a stable tie-breaker. A missing mean (null) sorts last. Every row carries the window it covers.
 */
export async function fetchTopStatements(metric: Metric, minutes: WindowMinutes, querySignal: AbortSignal): Promise<TopStatement[]> {
  const { signal, timedOut } = withTimeout(querySignal);
  const { data, error } = await getSupabase()
    .rpc('top_statements', { window_minutes: minutes }) // returns exactly the TopStatement columns
    .order(METRIC_COLUMN[metric], { ascending: false, nullsFirst: false })
    .order('statement_id', { ascending: true })
    .limit(TOP_STATEMENTS_LIMIT)
    .abortSignal(signal);
  if (error) {
    throw describeError(error.message, timedOut(), querySignal.aborted);
  }
  // Without generated Database types, rpc() infers `any` (not an array), so overrideTypes<TopStatement[]>()
  // fails postgrest-js's array check; a single assertion suffices here.
  return (data ?? []) as TopStatement[];
}

interface Page<T> {
  data: T[] | null;
  error: { message: string } | null;
  count: number | null;
}

/**
 * Reads every row of a query. The Data API returns at most a fixed number of rows per request (1000 by default on
 * Supabase; our project's setting is unverified), so the rows are read page by page, each page starting where the
 * rows received so far end, until the exact count (requested by the caller with `count: 'exact'`) is reached.
 * It works whatever the server's limit is, and a response that cannot be completed is an error, never a silent cut-off:
 * without the exact count the completeness cannot be checked, so a missing count is an error too (an empty result
 * is valid: the count is then 0).
 * The query must be ordered by a unique key so the pages do not overlap.
 */
async function fetchAllRows<T>(
  querySignal: AbortSignal,
  page: (from: number, to: number, signal: AbortSignal) => PromiseLike<Page<T>>,
): Promise<T[]> {
  const PAGE = 1000;
  const rows: T[] = [];
  let total = 0;
  do {
    const { signal, timedOut } = withTimeout(querySignal);
    const { data, error, count }: Page<T> = await page(rows.length, rows.length + PAGE - 1, signal);
    if (error) throw describeError(error.message, timedOut(), querySignal.aborted);
    if (count === null) {
      throw new Error('The API did not return the exact row count, so the history cannot be checked for completeness.');
    }
    total = count;
    if (!data || data.length === 0) break; // no progress: stop instead of looping, and report the shortfall below
    rows.push(...data);
  } while (rows.length < total);
  if (rows.length < total) {
    throw new Error(`The history has ${total} rows, but only ${rows.length} could be read from the API.`);
  }
  return rows;
}

/**
 * Everything needed for one statement's interval history in the window of the ranking it was opened from (the
 * `window_start` and `window_end` its row carries, ISO timestamps from the database clock): all collection
 * intervals in that window (so that intervals with no calls and missing intervals can be told apart) and the
 * statement's stored deltas. Same boundaries as the SQL function: intervals that ended in [start, end] and not after
 * `dataThrough`, the collection watermark the ranking reported (so an interval that committed after the ranking was
 * computed is not in this history either).
 * Every page request uses the query's `signal` (plus its own timeout), so cancelling the query stops the paging too.
 */
export async function fetchStatementHistory(
  statementId: number,
  windowStart: string,
  windowEnd: string,
  dataThrough: string,
  querySignal: AbortSignal,
): Promise<HistoryResponse> {
  const supabase = getSupabase();
  const [collections, deltas] = await Promise.all([
    fetchAllRows<Collection>(querySignal, (from, to, signal) =>
      supabase
        .from('collection')
        .select('collected_at, interval_start', { count: 'exact' })
        .gte('collected_at', windowStart)
        .lte('collected_at', windowEnd)
        .lte('collected_at', dataThrough)
        .order('collected_at', { ascending: true })
        .range(from, to)
        .abortSignal(signal)
        .overrideTypes<Collection[], { merge: false }>(),
    ),
    fetchAllRows<HistoryResponse['deltas'][number]>(querySignal, (from, to, signal) =>
      supabase
        .from('statement_delta')
        .select('collected_at, calls, total_exec_time_ms, mean_exec_time_ms', { count: 'exact' })
        .eq('statement_id', statementId)
        .gte('collected_at', windowStart)
        .lte('collected_at', windowEnd)
        .lte('collected_at', dataThrough)
        .order('collected_at', { ascending: true })
        .range(from, to)
        .abortSignal(signal)
        .overrideTypes<HistoryResponse['deltas'], { merge: false }>(),
    ),
  ]);
  return { windowStart: Date.parse(windowStart), windowEnd: Date.parse(windowEnd), collections, deltas };
}
