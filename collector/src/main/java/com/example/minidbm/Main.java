package com.example.minidbm;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.Map;

public class Main {
    private static final int SAMPLE_SIZE = 5; // console output only: all deltas are computed

    public static void main(String[] args) {
        Config config;
        JdbcSettings jdbc;
        try {
            config = Config.from(System.getenv());
            jdbc = JdbcSettings.fromDatabaseUrl(config.databaseUrl());
        } catch (IllegalArgumentException e) {
            System.err.println("Configuration error: " + e.getMessage());
            System.exit(1);
            return; // the compiler doesn't know exit() never returns
        }

        System.out.println("Collector skeleton running on Java " + Runtime.version());
        System.out.println(config);
        System.out.println(jdbc);

        try (Connection connection = jdbc.connect()) {
            System.out.println("Connected to PostgreSQL (pg_stat_statements.track = none for this session)");
            pollForever(connection, config.pollIntervalSeconds());
        } catch (SQLException e) {
            // Never print e.getMessage(): it can contain the host or user name.
            // Fail fast: no retry or reconnect yet (restart behavior is still open).
            System.err.println("Database error (SQLSTATE " + e.getSQLState() + ")");
            System.exit(1);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt(); // stopped while sleeping: just end
        }
    }

    private static void pollForever(Connection connection, int intervalSeconds)
            throws SQLException, InterruptedException {
        SnapshotReader.Result previous = null; // the whole last snapshot stays in memory
        for (int poll = 1; ; poll++) {
            long startedAt = System.nanoTime();
            SnapshotReader.Result result = SnapshotReader.read(connection);
            long tookMs = (System.nanoTime() - startedAt) / 1_000_000;
            boolean baseline = previous == null;
            System.out.printf("poll #%d at %s: %d statements, %d skipped (null queryid), read in %d ms%s%n",
                    poll, Instant.now(), result.statements().size(), result.skippedNullQueryId(), tookMs,
                    baseline ? " (baseline)" : "");

            Map<StatementKey, StatementDelta> deltas = deltasForPoll(
                    previous == null ? null : previous.statements(), result.statements());
            if (!baseline) {
                printActiveSample(deltas);
                // One atomic transaction. If it throws, we stop (fail fast) and never advance `previous`.
                int stored = IntervalWriter.write(
                        connection, previous.takenAt(), result.takenAt(), deltas, result.queryTexts());
                System.out.printf("  stored interval %s .. %s: %d statement deltas%n",
                        previous.takenAt(), result.takenAt(), stored);
            }
            previous = result; // replaced only after the interval was persisted
            Thread.sleep(intervalSeconds * 1000L); // fixed delay between polls
        }
    }

    /** Deltas for one poll. The first poll has no previous snapshot: it is only a baseline, with no deltas. */
    static Map<StatementKey, StatementDelta> deltasForPoll(
            Map<StatementKey, StatementStats> previous, Map<StatementKey, StatementStats> current) {
        return previous == null ? Map.of() : DeltaCalculator.compute(previous, current);
    }

    private static void printActiveSample(Map<StatementKey, StatementDelta> deltas) {
        List<Map.Entry<StatementKey, StatementDelta>> active = deltas.entrySet().stream()
                .filter(e -> e.getValue().calls() > 0)
                .sorted((a, b) -> Double.compare(b.getValue().totalExecTimeMs(), a.getValue().totalExecTimeMs()))
                .toList();
        System.out.printf("  %d statements active in this interval, top %d by time:%n",
                active.size(), Math.min(SAMPLE_SIZE, active.size()));
        for (Map.Entry<StatementKey, StatementDelta> e : active.stream().limit(SAMPLE_SIZE).toList()) {
            StatementDelta d = e.getValue();
            System.out.printf("    queryid=%d userid=%d calls=+%d time=+%.1f ms mean=%.2f ms%n",
                    e.getKey().queryId(), e.getKey().userId(), d.calls(), d.totalExecTimeMs(), d.meanExecTimeMs());
        }
    }
}
