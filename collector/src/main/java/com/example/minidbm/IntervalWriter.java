package com.example.minidbm;

import java.sql.Array;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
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
     * Writes the collection row and the active deltas in ONE transaction and returns the number of statement delta
     * rows written. The connection is the collector's own, in autocommit mode (the JDBC default).
     *
     * <p>If anything fails before commit, a rollback is attempted and nothing is committed on the server; if
     * {@code commit()} itself fails (for example, a lost connection), the commit outcome is unknown and the caller
     * never replays it. In either case the original exception is thrown (a failed rollback is only attached to it as
     * suppressed), and the caller must end the session: Main's try-with-resources closes the connection, and the next
     * session starts a fresh baseline. So there is nothing to restore here.
     */
    public static int write(
            Connection connection,
            Instant intervalStart,
            Instant collectedAt,
            Map<StatementKey, StatementDelta> deltas,
            Map<StatementKey, String> queryTexts)
            throws SQLException {
        List<Row> rows = activeRows(deltas, queryTexts);
        List<Array> arrays = new ArrayList<>(); // JDBC arrays are resources: freed in the finally below
        connection.setAutoCommit(false); // begins a transaction; nothing is visible until commit()
        try {
            try (PreparedStatement insertCollection = connection.prepareStatement(INSERT_COLLECTION)) {
                insertCollection.setObject(1, utc(collectedAt));
                insertCollection.setObject(2, utc(intervalStart));
                insertCollection.executeUpdate();
            }
            if (!rows.isEmpty()) {
                Array userIds = longs(connection, arrays, rows, r -> r.key().userId());
                Array dbIds = longs(connection, arrays, rows, r -> r.key().dbId());
                Array queryIds = longs(connection, arrays, rows, r -> r.key().queryId());
                Array topLevels = booleans(connection, arrays, rows);
                upsertStatements(connection, rows, arrays, userIds, dbIds, queryIds, topLevels);
                int inserted = insertDeltas(connection, collectedAt, rows, arrays, userIds, dbIds, queryIds, topLevels);
                // Each delta joins a statement upserted just above, so a shortfall means a lost delta: fail the
                // whole interval rather than commit it incomplete.
                if (inserted != rows.size()) {
                    throw new SQLException("Expected " + rows.size() + " delta rows, wrote " + inserted, "XX000");
                }
            }
            connection.commit();
        } catch (SQLException | RuntimeException e) {
            // The transaction failed (or the commit's outcome is unknown, e.g. a lost connection).
            try {
                connection.rollback();
            } catch (SQLException rollbackFailure) {
                e.addSuppressed(rollbackFailure);
            }
            throw e;
        } finally {
            freeQuietly(arrays);
        }
        // From here the interval IS committed, so a problem with the connection must not report it as failed.
        try {
            connection.setAutoCommit(true);
        } catch (SQLException e) {
            closeQuietly(connection); // do not keep using it: the next poll fails and starts a new session
        }
        return rows.size();
    }

    private static void closeQuietly(Connection connection) {
        try {
            connection.close();
        } catch (SQLException ignored) {
            // already unusable; nothing more to do
        }
    }

    /** Freeing only releases driver memory. A failure here does not affect the data, so it is ignored. */
    private static void freeQuietly(List<Array> arrays) {
        for (Array array : arrays) {
            try {
                array.free();
            } catch (SQLException | RuntimeException ignored) {
                // nothing useful to do
            }
        }
    }

    private static void upsertStatements(
            Connection connection,
            List<Row> rows,
            List<Array> arrays,
            Array userIds,
            Array dbIds,
            Array queryIds,
            Array topLevels)
            throws SQLException {
        try (PreparedStatement statement = connection.prepareStatement(UPSERT_STATEMENTS)) {
            statement.setArray(1, userIds);
            statement.setArray(2, dbIds);
            statement.setArray(3, queryIds);
            statement.setArray(4, topLevels);
            statement.setArray(5, array(connection, arrays, "text", rows.stream().map(Row::query).toArray(String[]::new)));
            statement.executeUpdate();
        }
    }

    private static int insertDeltas(
            Connection connection,
            Instant collectedAt,
            List<Row> rows,
            List<Array> arrays,
            Array userIds,
            Array dbIds,
            Array queryIds,
            Array topLevels)
            throws SQLException {
        try (PreparedStatement statement = connection.prepareStatement(INSERT_DELTAS)) {
            statement.setObject(1, utc(collectedAt));
            statement.setArray(2, userIds);
            statement.setArray(3, dbIds);
            statement.setArray(4, queryIds);
            statement.setArray(5, topLevels);
            statement.setArray(6, longs(connection, arrays, rows, r -> r.delta().calls()));
            statement.setArray(7, array(connection, arrays, "float8",
                    rows.stream().map(r -> r.delta().totalExecTimeMs()).toArray(Double[]::new)));
            return statement.executeUpdate();
        }
    }

    // Long values are sent as real 64-bit numbers inside a JDBC array: no text, no rounding.
    private static Array longs(
            Connection connection, List<Array> arrays, List<Row> rows, ToLongFunction<Row> field)
            throws SQLException {
        return array(connection, arrays, "int8", rows.stream().map(field::applyAsLong).toArray(Long[]::new));
    }

    private static Array booleans(Connection connection, List<Array> arrays, List<Row> rows) throws SQLException {
        return array(connection, arrays, "bool", rows.stream().map(r -> r.key().topLevel()).toArray(Boolean[]::new));
    }

    /** Creates a JDBC array and remembers it, so write() can free it afterwards. */
    private static Array array(Connection connection, List<Array> arrays, String type, Object[] values)
            throws SQLException {
        Array array = connection.createArrayOf(type, values);
        arrays.add(array);
        return array;
    }

    private static OffsetDateTime utc(Instant instant) {
        return instant.atOffset(ZoneOffset.UTC);
    }
}
