package com.example.minidbm;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.HashMap;
import java.util.Map;

public final class SnapshotReader {
    // statement_timestamp() is evaluated once per statement, so every row (and the snapshot
    // time we keep) shares one database-clock timestamp. The LEFT JOIN still returns that
    // timestamp when the view is empty (for example right after a reset).
    private static final String SQL = """
            SELECT t.taken_at, s.userid, s.dbid, s.queryid, s.toplevel,
                   s.calls, s.total_exec_time, s.stats_since, s.query
            FROM (SELECT statement_timestamp() AS taken_at) t
            LEFT JOIN extensions.pg_stat_statements s ON true
            """;

    /**
     * One complete read of the view. Rows with a null queryid are not included, only counted.
     * {@code queryTexts} may map a key to null (text hidden or unavailable).
     */
    public record Result(
            Instant takenAt,
            Map<StatementKey, StatementStats> statements,
            Map<StatementKey, String> queryTexts,
            int skippedNullQueryId) {}

    private SnapshotReader() {}

    public static Result read(Connection connection) throws SQLException {
        Instant takenAt = null;
        Map<StatementKey, StatementStats> statements = new HashMap<>();
        Map<StatementKey, String> queryTexts = new HashMap<>();
        int skippedNullQueryId = 0;
        try (Statement statement = connection.createStatement();
                ResultSet resultSet = statement.executeQuery(SQL)) {
            while (resultSet.next()) {
                takenAt = resultSet.getObject("taken_at", OffsetDateTime.class).toInstant();
                resultSet.getLong("userid");
                if (resultSet.wasNull()) { // the view has no rows: only the timestamp came back
                    continue;
                }
                long queryId = resultSet.getLong("queryid");
                if (resultSet.wasNull()) { // getLong returns 0 for NULL, so ask explicitly
                    skippedNullQueryId++;
                    continue;
                }
                StatementKey key = new StatementKey(
                        resultSet.getLong("userid"), resultSet.getLong("dbid"),
                        queryId, resultSet.getBoolean("toplevel"));
                OffsetDateTime since = resultSet.getObject("stats_since", OffsetDateTime.class);
                Instant statsSince = since == null ? null : since.toInstant(); // null is kept, not skipped
                statements.put(key, new StatementStats(
                        resultSet.getLong("calls"), resultSet.getDouble("total_exec_time"), statsSince));
                queryTexts.put(key, resultSet.getString("query"));
            }
        }
        if (takenAt == null) {
            throw new SQLException("Snapshot query returned no rows", "02000");
        }
        return new Result(takenAt, statements, queryTexts, skippedNullQueryId);
    }
}
