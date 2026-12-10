-- Mini DBM: the function the React UI calls for the ranking (aggregation happens in the database).
-- Run after collector/sql/monitoring-schema.sql, as the project's admin role (postgres on Supabase).
-- ADMIN_DATABASE_URL is the admin connection string; DATABASE_URL is reserved for the collector's own login:
--   psql "$ADMIN_DATABASE_URL" -v ON_ERROR_STOP=1 -f collector/sql/monitoring-functions.sql
-- Safe to run again: it drops and recreates the function (its result columns changed, which CREATE OR REPLACE cannot
-- do) and grants EXECUTE again, all in one transaction, so the function is never left missing or without permissions.
-- Replaces the earlier fixed view monitoring.top_statements_15m.
--
-- monitoring.top_statements(window_minutes): the top statements over the last 5, 15 or 60 minutes.
-- The window is the intervals that ENDED in [window_start, window_end] (so it is interval-granular), where
-- window_end is the database's now() for this call. Every row carries window_start and window_end, so the UI
-- can ask for the SAME window when it loads the interval history of a statement (the charts then show exactly
-- the intervals the ranking summed), without using the browser's clock.
--
-- One row per statement (surrogate id; the exact 64-bit query id is returned as text). The ranking
-- (ORDER BY and LIMIT) is applied by the caller through the Data API (PostgREST order and limit parameters).
--
-- mean_exec_time_ms is the WEIGHTED mean: sum(total time) / sum(calls). It is NOT an average of the
-- per-interval means, which would give a rare slow interval the same weight as a busy one.
--
-- data_through (the collection watermark): the latest committed collected_at, read in the same snapshot as the
-- aggregation. The ranking sums only intervals with collected_at <= data_through (as well as <= window_end), and the
-- UI applies the same upper bound to the history. Without it, an interval whose collected_at is before window_end but
-- which commits after this call (the snapshot read and the write take about a second) would be missing from the
-- ranking yet present in a history loaded later. It is NULL when nothing was collected yet (then there are no rows).
-- It is sound under two assumptions of this design:
--   * ONE collector, which polls sequentially: collections commit in the order of their collected_at, so every
--     collection with collected_at <= data_through is already visible, now and in every later query.
--   * Stored metrics are IMMUTABLE: the collector only inserts into collection and statement_delta (it has no
--     UPDATE or DELETE on them). An administrator editing or deleting history by hand breaks the guarantee.
-- It gives consistency, not freshness: the ranking can lag behind by the interval that is still being written.
--
-- SECURITY INVOKER: runs with the caller's rights (anon has SELECT on the tables only), not the owner's.
BEGIN;

DROP VIEW IF EXISTS monitoring.top_statements_15m;
DROP FUNCTION IF EXISTS monitoring.top_statements(integer);

CREATE FUNCTION monitoring.top_statements(window_minutes integer)
RETURNS TABLE (
  statement_id       bigint,
  query_id_text      text,
  toplevel           boolean,
  query              text,
  total_calls        bigint,
  total_exec_time_ms double precision,
  mean_exec_time_ms  double precision,
  window_start       timestamptz,
  window_end         timestamptz,
  data_through       timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
AS $$
DECLARE
  w_end   timestamptz := now();
  w_start timestamptz;
  w_through timestamptz;
BEGIN
  IF window_minutes IS NULL OR window_minutes NOT IN (5, 15, 60) THEN
    RAISE EXCEPTION 'window_minutes must be 5, 15 or 60' USING ERRCODE = '22023';
  END IF;
  w_start := w_end - make_interval(mins => window_minutes);
  SELECT max(c.collected_at) INTO w_through FROM monitoring.collection c; -- same snapshot as the query below

  RETURN QUERY
  SELECT s.id,
         s.query_id_text,
         s.toplevel,
         s.query,
         sum(d.calls)::bigint,
         sum(d.total_exec_time_ms),
         sum(d.total_exec_time_ms) / nullif(sum(d.calls), 0),
         w_start,
         w_end,
         w_through
  FROM monitoring.statement_delta d
  JOIN monitoring.statement s ON s.id = d.statement_id
  WHERE d.collected_at >= w_start AND d.collected_at <= w_end AND d.collected_at <= w_through
  GROUP BY s.id;
END;
$$;

GRANT EXECUTE ON FUNCTION monitoring.top_statements(integer) TO anon, authenticated;

COMMIT;

-- Make PostgREST (the Data API) notice the new result columns at once.
NOTIFY pgrst, 'reload schema';
