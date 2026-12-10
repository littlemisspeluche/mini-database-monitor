package com.example.minidbm;

import java.sql.Array;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.function.ToLongFunction;

/** Writes one successful polling interval into the monitoring schema, all or nothing. */
public final class IntervalWriter {
    private static final String INSERT_COLLECTION = """
            INSERT INTO monitoring.collection (collected_at, interval_start) VALUES (?, ?)
            """;

    // unnest() turns the arrays into rows, so all statements go in with ONE round trip.
    // An existing statement is left alone, except that a missing text is filled in.
    private static final String UPSERT_STATEMENTS = """
            INSERT INTO monitoring.statement (user_id, db_id, query_id, toplevel, query)
            SELECT * FROM unnest(?::int8[], ?::int8[], ?::int8[], ?::bool[], ?::text[])
            ON CONFLICT (user_id, db_id, query_id, toplevel) DO UPDATE SET query = EXCLUDED.query
            WHERE statement.query IS NULL AND EXCLUDED.query IS NOT NULL
            """;

    // The statement ids are looked up inside the database by identity: no ids travel back to Java.
    private static final String INSERT_DELTAS = """
            INSERT INTO monitoring.statement_delta (collected_at, statement_id, calls, total_exec_time_ms)
            SELECT ?::timestamptz, s.id, i.calls, i.total_exec_time_ms
            FROM unnest(?::int8[], ?::int8[], ?::int8[], ?::bool[], ?::int8[], ?::float8[])
                   AS i(user_id, db_id, query_id, toplevel, calls, total_exec_time_ms)
            JOIN monitoring.statement s
              ON s.user_id = i.user_id AND s.db_id = i.db_id
             AND s.query_id = i.query_id AND s.toplevel = i.toplevel
            """;

    /** One statement's delta for the interval, with its SQL text (may be null). */
    record Row(StatementKey key, StatementDelta delta, String query) {}

    private IntervalWriter() {}

    /** Only statements with calls > 0 are stored. Zero deltas stay in memory only. */
    static List<Row> activeRows(Map<StatementKey, StatementDelta> deltas, Map<StatementKey, String> queryTexts) {
        return deltas.entrySet().stream()
                .filter(e -> e.getValue().calls() > 0)
                .map(e -> new Row(e.getKey(), e.getValue(), queryTexts.get(e.getKey())))
                .toList();
    }

    /**
     * Writes the collection row and the active deltas in ONE transaction. On any failure
     * nothing is kept and the exception propagates, so the caller does not advance its snapshot.
     * Returns the number of statement delta rows written.
     */
    public static int write(
            Connection connection,
            Instant intervalStart,
            Instant collectedAt,
            Map<StatementKey, StatementDelta> deltas,
            Map<StatementKey, String> queryTexts)
            throws SQLException {
        List<Row> rows = activeRows(deltas, queryTexts);
        boolean previousAutoCommit = connection.getAutoCommit();
        connection.setAutoCommit(false); // begins a transaction; nothing is visible until commit()
        try {
            try (PreparedStatement insertCollection = connection.prepareStatement(INSERT_COLLECTION)) {
                insertCollection.setObject(1, utc(collectedAt));
                insertCollection.setObject(2, utc(intervalStart));
                insertCollection.executeUpdate();
            }
            if (!rows.isEmpty()) {
                upsertStatements(connection, rows);
                int inserted = insertDeltas(connection, collectedAt, rows);
                if (inserted != rows.size()) {
                    throw new SQLException("Expected " + rows.size() + " delta rows, wrote " + inserted, "XX000");
                }
            }
            connection.commit();
            return rows.size();
        } catch (SQLException | RuntimeException e) {
            try {
                connection.rollback();
            } catch (SQLException rollbackFailure) {
                e.addSuppressed(rollbackFailure);
            }
            throw e;
        } finally {
            connection.setAutoCommit(previousAutoCommit);
        }
    }

    private static void upsertStatements(Connection connection, List<Row> rows) throws SQLException {
        try (PreparedStatement statement = connection.prepareStatement(UPSERT_STATEMENTS)) {
            statement.setArray(1, longs(connection, rows, r -> r.key().userId()));
            statement.setArray(2, longs(connection, rows, r -> r.key().dbId()));
            statement.setArray(3, longs(connection, rows, r -> r.key().queryId()));
            statement.setArray(4, booleans(connection, rows));
            statement.setArray(5, connection.createArrayOf("text", rows.stream().map(Row::query).toArray(String[]::new)));
            statement.executeUpdate();
        }
    }

    private static int insertDeltas(Connection connection, Instant collectedAt, List<Row> rows) throws SQLException {
        try (PreparedStatement statement = connection.prepareStatement(INSERT_DELTAS)) {
            statement.setObject(1, utc(collectedAt));
            statement.setArray(2, longs(connection, rows, r -> r.key().userId()));
            statement.setArray(3, longs(connection, rows, r -> r.key().dbId()));
            statement.setArray(4, longs(connection, rows, r -> r.key().queryId()));
            statement.setArray(5, booleans(connection, rows));
            statement.setArray(6, longs(connection, rows, r -> r.delta().calls()));
            statement.setArray(7, connection.createArrayOf("float8",
                    rows.stream().map(r -> r.delta().totalExecTimeMs()).toArray(Double[]::new)));
            return statement.executeUpdate();
        }
    }

    // Long values are sent as real 64-bit numbers inside a JDBC array: no text, no rounding.
    private static Array longs(Connection connection, List<Row> rows, ToLongFunction<Row> field)
            throws SQLException {
        return connection.createArrayOf("int8", rows.stream().map(r -> field.applyAsLong(r)).toArray(Long[]::new));
    }

    private static Array booleans(Connection connection, List<Row> rows) throws SQLException {
        return connection.createArrayOf("bool", rows.stream().map(r -> r.key().topLevel()).toArray(Boolean[]::new));
    }

    private static OffsetDateTime utc(Instant instant) {
        return instant.atOffset(ZoneOffset.UTC);
    }
}
