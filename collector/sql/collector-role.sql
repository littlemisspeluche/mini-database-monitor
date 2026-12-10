-- Dedicated login for the collector. Run once as the project's admin role (postgres on Supabase), after
-- monitoring-schema.sql. ADMIN_DATABASE_URL is the admin connection string; DATABASE_URL is reserved for the
-- collector's own login:
--   psql "$ADMIN_DATABASE_URL" -v ON_ERROR_STOP=1 -f collector/sql/collector-role.sql
-- then set its password interactively (never in a file, so it stays out of Git and shell history):
--   psql "$ADMIN_DATABASE_URL" -c '\password mini_dbm_collector'
-- and run the collector with DATABASE_URL set to the Session pooler user "mini_dbm_collector.<PROJECT_REF>"
-- (port 5432), never the admin URL.
--
-- Why a dedicated role: the collector ignores every pg_stat_statements row whose userid is its own role
-- (SnapshotReader), so its reads, writes and connection-time statements are never monitored. Nothing else may
-- use this role. No SET permission on pg_stat_statements.track is needed or granted.
--
-- Permissions, and why:
--   pg_monitor (includes pg_read_all_stats)  read all roles' statements and their query text
--   USAGE on extensions                      reach extensions.pg_stat_statements (the view the collector reads)
--   USAGE on monitoring                      reach the tables
--   INSERT collection, statement_delta       store each interval
--   SELECT, INSERT, UPDATE statement         upsert statements (ON CONFLICT DO UPDATE) and join their ids
--
-- Undo:  DROP OWNED BY mini_dbm_collector;  DROP ROLE mini_dbm_collector;

BEGIN;
CREATE ROLE mini_dbm_collector LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
GRANT pg_monitor TO mini_dbm_collector;
GRANT USAGE ON SCHEMA extensions TO mini_dbm_collector;
GRANT USAGE ON SCHEMA monitoring TO mini_dbm_collector;
GRANT INSERT ON monitoring.collection, monitoring.statement_delta TO mini_dbm_collector;
GRANT SELECT, INSERT, UPDATE ON monitoring.statement TO mini_dbm_collector;
COMMIT;
