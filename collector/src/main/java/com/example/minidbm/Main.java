package com.example.minidbm;

import java.sql.Connection;
import java.sql.SQLException;
import java.sql.SQLRecoverableException;
import java.sql.SQLTransientException;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;

public class Main {
    private static final int RETRY_DELAY_SECONDS = 10;
    /** Failed connection attempts allowed before the first successful connection; later outages are retried forever. */
    private static final int MAX_STARTUP_ATTEMPTS = 5;
    private static final Set<String> TRANSIENT_STATES = Set.of("57P01", "57P02", "57P03", "53300");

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

        System.out.println("Collector running on Java " + Runtime.version());
        System.out.println(config);
        System.out.println(jdbc);

        // Every connection is a new session: a new in-memory baseline, so an interval is never replayed and
        // the time we could not observe is simply a gap in the history. try-with-resources closes the
        // connection, even a broken one.
        int startupFailures = 0;
        boolean connectedOnce = false;
        String operation = "connecting to PostgreSQL";
        try {
            while (true) {
                operation = "connecting to PostgreSQL";
                try (Connection connection = jdbc.connect()) {
                    connectedOnce = true;
                    System.out.println("Connected to PostgreSQL");
                    operation = "checking IGNORED_ROLES";
                    List<String> unknown = SnapshotReader.unknownRoles(connection, config.ignoredRoles());
                    if (!unknown.isEmpty()) {
                        System.err.println("Warning: IGNORED_ROLES names no existing role for " + unknown
                                + ": nothing is ignored for them (check the spelling)");
                    }
                    SnapshotReader.Result previous = null; // the whole last snapshot stays in memory
                    for (int poll = 1; ; poll++) {
                        operation = "reading pg_stat_statements";
                        long startedAt = System.nanoTime();
                        SnapshotReader.Result result = SnapshotReader.read(connection, config.ignoredRoles());
                        long tookMs = (System.nanoTime() - startedAt) / 1_000_000;
                        System.out.printf("poll #%d at %s: %d statements, %d skipped (null queryid), read in %d ms%s%n",
                                poll, Instant.now(), result.statements().size(), result.skippedNullQueryId(), tookMs,
                                previous == null ? " (baseline)" : "");

                        if (previous != null) {
                            Map<StatementKey, StatementDelta> deltas = DeltaCalculator.compute(
                                    previous.statements(), result.statements());
                            operation = "writing monitoring interval";
                            // One atomic transaction. If it throws, `previous` is not advanced and this session ends.
                            int stored;
                            try {
                                stored = IntervalWriter.write(
                                        connection, previous.takenAt(), result.takenAt(), deltas, result.queryTexts());
                            } catch (SQLException e) {
                                // After a lost connection we cannot know if the commit happened. We never replay it.
                                System.err.println("Could not store the interval " + previous.takenAt() + " .. "
                                        + result.takenAt() + " (it may or may not have been saved; it will not be replayed)");
                                throw e;
                            }
                            System.out.printf("  stored interval %s .. %s: %d statement deltas%n",
                                    previous.takenAt(), result.takenAt(), stored);
                        }
                        previous = result; // replaced only after the interval was persisted
                        // Fixed delay, not a fixed rate: a slow read or write can never make two polls overlap.
                        Thread.sleep(config.pollIntervalSeconds() * 1000L);
                    }
                } catch (SQLException e) {
                    if (!isTransient(e)) {
                        throw e; // authentication, permissions, missing objects, SQL errors: retrying hides them
                    }
                    if (!connectedOnce && ++startupFailures >= MAX_STARTUP_ATTEMPTS) {
                        throw e; // never connected: a wrong host or a database that is down for good
                    }
                    // Never e.getMessage(): it can contain the host or user name.
                    System.err.println("Connection problem while " + operation + " (SQLSTATE " + e.getSQLState()
                            + "). Reconnecting in " + RETRY_DELAY_SECONDS
                            + " s with a fresh baseline; the time in between is a gap in the history.");
                    Thread.sleep(RETRY_DELAY_SECONDS * 1000L);
                }
            }
        } catch (SQLException e) {
            System.err.println("Database error while " + operation + " (SQLSTATE " + e.getSQLState() + ")");
            System.exit(1);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt(); // stopped while sleeping: just end
        }
    }

    /**
     * True only for failures that can go away by themselves: connection errors (class 08), server shutdown or
     * restart (57P01-03), too many connections (53300).
     */
    static boolean isTransient(SQLException e) {
        String state = e.getSQLState();
        if (state != null && (state.startsWith("08") || TRANSIENT_STATES.contains(state))) {
            return true;
        }
        // pgJDBC reports these through the SQLSTATE above; the JDBC exception types are only a fallback.
        return e instanceof SQLTransientException || e instanceof SQLRecoverableException;
    }
}
