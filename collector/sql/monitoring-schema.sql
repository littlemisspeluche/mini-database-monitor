-- Mini DBM: tables the collector writes and the React UI reads.
-- Run once as the project's admin role (postgres on Supabase). ADMIN_DATABASE_URL is the admin connection string;
-- DATABASE_URL is reserved for the collector's own login (see collector-role.sql):
--   psql "$ADMIN_DATABASE_URL" -v ON_ERROR_STOP=1 -f collector/sql/monitoring-schema.sql
-- Safe to run again (IF NOT EXISTS). The collector itself never runs DDL.
--
-- Read access for the Data API comes from db/supabase-expose-monitoring.sql, in either run order.
--
-- How to read this data:
--   * A `collection` row = one SUCCESSFUL polling interval. With no `statement_delta` rows it means
--     "the collector ran and nothing was active". Time that no [interval_start, collected_at]
--     covers is MISSING (collector down or an interval failed). These are different things.
--   * Every persisted interval has a `collection` row, but `statement_delta` rows are stored only for statements
--     with calls > 0 in that interval. No delta row for a statement means it had no calls then, so every stored
--     `mean_exec_time_ms` has a value.
--   * To aggregate over a time window, use the WEIGHTED mean: sum(total_exec_time_ms) / sum(calls).
--     Never average the per-interval means.
--   * 64-bit query ids lose precision in JavaScript. Join on `statement.id`, display
--     `query_id_text`, and do not select the raw `query_id` in the UI.

CREATE SCHEMA IF NOT EXISTS monitoring;

-- One row per successful polling interval (the baseline poll after a start has no row).
CREATE TABLE IF NOT EXISTS monitoring.collection (
  collected_at   timestamptz PRIMARY KEY,   -- end of the interval (database clock)
  interval_start timestamptz NOT NULL,      -- time of the previous snapshot
  CHECK (interval_start < collected_at)
);

-- One row per statement identity (pg_stat_statements: userid, dbid, queryid, toplevel), with its SQL.
CREATE TABLE IF NOT EXISTS monitoring.statement (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       bigint  NOT NULL,
  db_id         bigint  NOT NULL,
  query_id      bigint  NOT NULL,
  toplevel      boolean NOT NULL,
  query_id_text text GENERATED ALWAYS AS (query_id::text) STORED,
  query         text,
  UNIQUE (user_id, db_id, query_id, toplevel)
);

-- What each statement did in one interval. Only statements with calls > 0 are stored.
CREATE TABLE IF NOT EXISTS monitoring.statement_delta (
  collected_at       timestamptz      NOT NULL REFERENCES monitoring.collection,
  statement_id       bigint           NOT NULL REFERENCES monitoring.statement,
  calls              bigint           NOT NULL CHECK (calls > 0),
  total_exec_time_ms double precision NOT NULL CHECK (total_exec_time_ms >= 0),
  -- The CASE only guards the division; the CHECK above already guarantees calls > 0.
  mean_exec_time_ms  double precision GENERATED ALWAYS AS
                       (CASE WHEN calls > 0 THEN total_exec_time_ms / calls END) STORED,
  PRIMARY KEY (collected_at, statement_id)
);

-- Per-statement history (charts). The primary key already serves time-window scans.
CREATE INDEX IF NOT EXISTS statement_delta_by_statement
  ON monitoring.statement_delta (statement_id, collected_at);
