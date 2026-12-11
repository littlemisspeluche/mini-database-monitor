# Mini Database Monitor

A lightweight PostgreSQL query monitor built for the Mini Database Monitor assignment (brief: [`docs/ASSIGNMENT.md`](docs/ASSIGNMENT.md)).

- **Collector (`collector/`):** Plain Java 21 + Maven + pgJDBC. Polls `extensions.pg_stat_statements`, computes per-interval deltas, and stores them atomically in the `monitoring` schema.
- **UI (`ui/`):** React + TypeScript + Vite dashboard built with TanStack Query, TanStack Table, Recharts, and Tailwind CSS. Reads `monitoring` directly via Supabase's Data API (`supabase-js` + public anon key).
- **Database provider:** **Supabase** (PostgreSQL 17, `pg_stat_statements` in `extensions`, Session pooler port `5432`).

---

## Architecture

The load generator (`postgres` admin role) and collector (`mini_dbm_collector` role) connect to the same Supabase PostgreSQL database with separate roles:

```text
load/load.js (postgres)
  │
  ▼
PostgreSQL 17 (Supabase, extensions.pg_stat_statements)
  │
  ▼
collector (Java 21, mini_dbm_collector)
  │
  ▼
monitoring schema (collection, statement, statement_delta, top_statements)
  │  Supabase Data API (anon key)
  ▼
ui (React + TypeScript)
```

![Mini Database Monitor dashboard overview](docs/images/dashboard-overview.png)

---

## Setup & Run

**Prerequisites:** PostgreSQL 17+, Java 21 + Maven (`collector/`), Node.js 22+ + npm (`ui/`; `load/` needs Node 18+), and `psql`. Keep credentials out of Git and URL-encode special characters in passwords.

### 1. Supabase project

Create a free project at [supabase.com](https://supabase.com) and copy:
- The **Session pooler** URI (port `5432`, user `postgres.<PROJECT_REF>`; avoid Transaction pooler port `6543`).
- The **Project URL** (`VITE_SUPABASE_URL`) and **anon / publishable key** (`VITE_SUPABASE_ANON_KEY`) from **Project Settings → API**.

### 2. Seed and run workload (Terminal 1, `load/`)

`load.js seed` creates the demo schema and data (~190 MB); do not run `db/schema.sql` separately.

```bash
export ADMIN_DATABASE_URL='postgresql://postgres.<PROJECT_REF>:<ADMIN_PASSWORD>@<POOLER_HOST>:5432/postgres'

cd load && npm ci
DATABASE_URL="$ADMIN_DATABASE_URL" node load.js check
```

If `pg_stat_statements` is disabled, enable it in Supabase under **Database → Extensions** and re-run `load.js check` before continuing.

```bash
DATABASE_URL="$ADMIN_DATABASE_URL" node load.js seed
DATABASE_URL="$ADMIN_DATABASE_URL" node load.js run
```

Optional test helpers (run in a separate terminal from `load/`, with `ADMIN_DATABASE_URL` exported, while the workload is running):

```bash
DATABASE_URL="$ADMIN_DATABASE_URL" node load.js regress  # drop index to trigger a slowdown
DATABASE_URL="$ADMIN_DATABASE_URL" node load.js heal     # restore the index
DATABASE_URL="$ADMIN_DATABASE_URL" node load.js reset    # reset pg_stat_statements counters
```

### 3. Schema and collector role (Terminal 2, repo root)

```bash
export ADMIN_DATABASE_URL='postgresql://postgres.<PROJECT_REF>:<ADMIN_PASSWORD>@<POOLER_HOST>:5432/postgres'

psql "$ADMIN_DATABASE_URL" -v ON_ERROR_STOP=1 -f collector/sql/monitoring-schema.sql
psql "$ADMIN_DATABASE_URL" -v ON_ERROR_STOP=1 -f collector/sql/collector-role.sql
psql "$ADMIN_DATABASE_URL" -c '\password mini_dbm_collector'

# Expose monitoring, then add "monitoring" to Exposed Schemas in Dashboard -> Project Settings -> API
psql "$ADMIN_DATABASE_URL" -v ON_ERROR_STOP=1 -f db/supabase-expose-monitoring.sql
psql "$ADMIN_DATABASE_URL" -v ON_ERROR_STOP=1 -f collector/sql/monitoring-functions.sql
```

### 4. Collector (Terminal 2, `collector/`)

```bash
cd collector
export COLLECTOR_DATABASE_URL='postgresql://mini_dbm_collector.<PROJECT_REF>:<COLLECTOR_PASSWORD>@<POOLER_HOST>:5432/postgres'
export IGNORED_ROLES='anon,authenticator'   # optional
export POLL_INTERVAL_SECONDS=15             # optional (default 15)
DATABASE_URL="$COLLECTOR_DATABASE_URL" mvn -q compile exec:java
```

The first poll records an in-memory baseline; interval rows appear from the second poll onward.

### 5. UI (Terminal 3, `ui/`)

```bash
cd ui
cp .env.example .env.local   # fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm ci && npm run dev
```

Open `http://localhost:5173`.

---

## Key Design Decisions & Trade-offs

- **Plain Java + JDBC:** Avoids framework overhead and keeps SQL, connection settings, and transactions explicit, at the cost of managing polling, retries, and JDBC setup manually.
- **Three-table monitoring schema:** `collection` records each persisted interval, allowing the UI to distinguish inactivity from missing collection coverage. `statement` stores each unique statement and its SQL text, while `statement_delta` stores per-interval metrics only when `calls > 0`. This avoids storing the same SQL text repeatedly but requires joins when aggregating metrics.
- **In-memory baseline, deltas, and reset handling:** The first poll after startup or reconnection establishes a baseline. Normal polls store the difference between current and previous counters. For first-seen statements or detected resets, the collector uses the full current counters. Resets are detected through decreased counters or a change in `stats_since` when both timestamps are available. Activity between the last poll and a reset is lost, and `stats_since` requires PostgreSQL 17+.
- **Dedicated collector role & own-query exclusion:** Running as `mini_dbm_collector` lets the collector exclude `current_user` cleanly (including connection-time queries) without toggling `pg_stat_statements.track`, adding one role setup step while keeping roles like `anon`/`authenticator` opt-in via `IGNORED_ROLES`.
- **Database-side aggregation:** `monitoring.top_statements` sums calls and total execution time inside PostgreSQL and then calculates weighted mean execution time for fixed `{5, 15, 60}`-minute windows, avoiding shipping raw interval rows to the browser.
- **Collection watermark & interval boundaries:** `top_statements` returns a `data_through` watermark (`max(collected_at)`) from the same snapshot so ranking totals and charts cover the same intervals. This assumes one sequential collector with immutable stored metrics, and matches intervals by end time without prorating boundary intervals.
- **Direct Supabase Data API:** Reading `monitoring` directly with `supabase-js` avoids building a custom backend API, though it means `monitoring` (including SQL text) is readable by the anon key.
- **Selected bonus:** **5 / 15 / 60 min window selector + 15 s auto-refresh** (off by default; pauses when hidden or offline).

---

## Use Cases & Verification

| User story | Verification |
| --- | --- |
| **1.** As an on-call engineer, I can identify which queries consume the most database time. | **Live (browser + SQL):** Verified top-50 descending ranking, 5/15/60 windows, and matching totals across table and charts. |
| **2.** As an on-call engineer, I can distinguish slow queries from frequently executed queries. | **Live (browser + SQL):** Verified sorting by all three metrics, tie-breaking, and readable SQL formatting. |
| **3.** As an on-call engineer, I can identify performance regressions and confirm recovery. | **Live (`load.js regress`/`heal`):** `orders` by `customer_id` jumped from ~`1 ms` to `150–505 ms` after dropping the index and recovered to ~`1.5–2.4 ms`. |
| **4.** As an on-call engineer, I can view reliable interval metrics after statistics are reset. | **Unit tests + live (`load.js reset`):** `DeltaCalculatorTest` verifies reset and first-seen math; live reset confirmed continued collection without negative values or spikes. |
| **5.** As an on-call engineer, I can distinguish database inactivity from missing monitoring data. | **Offline + live:** Verified gap shading and zero-call intervals in chart rendering, plus reconnect after a forced disconnect (~29 s gap). |

![Baseline, regression, and recovery in the interval charts](docs/images/regress-heal-demo.png)

**Automated tests (`cd collector && mvn test`):** 8 JUnit tests run without a database (`DeltaCalculatorTest`: 5, `IntervalWriterTest`: 2, `MainTest`: 1).

---

## AI Usage

- **Tools:** **Cursor with Claude Opus 5.5** assisted with planning, Java/JDBC concepts, implementation, and debugging. **Claude Fable 5.2** assisted with architecture discussion, code review and verification. 
- **Where AI was wrong or misleading:**
  1. **Database permissions:** After a role grant failed in the terminal, both AI tools gave up too quickly on creating a dedicated collector role. Later, checking the actual permissions in the Supabase SQL Editor revealed that `postgres` could grant `pg_monitor`, which includes `pg_read_all_stats`. This allowed us to implement the dedicated collector role.
  2. **JDBC floating-point precision:** The AI-assistant initially dismissed the risk of false counter resets caused by floating-point precision. A live JShell test revealed that our Supabase connection used `extra_float_digits = 0`, resulting in precision mismatches between text and binary JDBC results. This was fixed by setting `extra_float_digits = 3` for every new connection. Historical false-reset deltas remain suspected rather than proven.
  3. **Sensitive SQL text:** The AI-assistant missed that `ALTER ROLE` statements can expose password verifiers in `pg_stat_statements`. Caught during security review; added a targeted role-DDL filter in `SnapshotReader`, redacted the row, and rotated the collector password.

---

## Limitations & Next Steps

- **Collection freshness:** The last successful fetch timestamp reflects when the UI received data, not when the collector last collected it. It can continue updating even when the collector has stopped. The existing collection watermark is unavailable when the ranking is empty.
- **Security:** The application uses synthetic workload data. Monitoring data, including SQL text, is accessible through the public anon key. The role-DDL filter is a targeted safeguard, not general SQL sanitization.
- **Testing scope:** The application was tested against a live Supabase database. A fresh-project setup, large history result sets, and additional database failure and recovery scenarios have not been fully tested.

**Next steps:**
- **Security:** Add authentication and restrict access to sensitive monitoring data.
- **Data retention:** Implement a strategy for managing historical monitoring data as the database grows.
- **Automated testing:** Add frontend component tests and database integration tests.
- **Collector health:** Display the last actual collection timestamp and improve recovery after collector restarts.