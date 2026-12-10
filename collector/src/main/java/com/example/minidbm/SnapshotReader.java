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
    private static final String SQL = """
            SELECT userid, dbid, queryid, toplevel, calls, total_exec_time, stats_since
            FROM extensions.pg_stat_statements
            """;

    /** One complete read of the view. Rows with a null queryid are not included, only counted. */
    public record Result(Map<StatementKey, StatementStats> statements, int skippedNullQueryId) {}

    private SnapshotReader() {}

    public static Result read(Connection connection) throws SQLException {
        Map<StatementKey, StatementStats> statements = new HashMap<>();
        int skippedNullQueryId = 0;
        try (Statement statement = connection.createStatement();
                ResultSet resultSet = statement.executeQuery(SQL)) {
            while (resultSet.next()) {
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
            }
        }
        return new Result(statements, skippedNullQueryId);
    }
}
