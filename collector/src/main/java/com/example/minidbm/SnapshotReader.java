package com.example.minidbm;

import java.sql.Array;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public final class SnapshotReader {
    // statement_timestamp() is evaluated once per statement, so every row (and the snapshot
    // time we keep) shares one database-clock timestamp. The LEFT JOIN still returns that
    // timestamp when no statement is left (for example right after a reset), so the filters
    // belong in its ON clause, not in a WHERE.
    // Only this database, and nothing run by the connecting role: that is how the collector's own
    // statements (reads, writes, JDBC connect-time statements) are ignored. The collector must use
    // its own role (sql/collector-role.sql); anything else run by that role is ignored too.
    // The configured ignored roles (IGNORED_ROLES, e.g. the dashboard's) are also left out. Names are
    // resolved to role ids by the database on every read, so Java holds no OIDs; an unknown name matches nothing.
    // Targeted safeguard, NOT general SQL sanitization: CREATE/ALTER ROLE/USER/GROUP statements are never collected,
    // because pg_stat_statements keeps their text with literals (a password or a SCRAM verifier) and the stored text is
    // readable with the public API key. A null text is kept. Other utility statements, or one that starts with a
    // comment, are not covered. (POSIX classes instead of \s: a backslash would be an escape in a Java text block.)
    private static final String SQL = """
            SELECT t.taken_at, s.userid, s.dbid, s.queryid, s.toplevel,
                   s.calls, s.total_exec_time, s.stats_since, s.query
            FROM (SELECT statement_timestamp() AS taken_at) t
            LEFT JOIN extensions.pg_stat_statements s
              ON s.dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
             AND s.userid <> current_user::regrole::oid
             AND s.userid <> ALL (SELECT oid FROM pg_roles WHERE rolname = ANY (?::text[]))
             AND (s.query IS NULL
                  OR s.query !~* '^[[:space:]]*(create|alter)[[:space:]]+(role|user|group)([^[:alnum:]_]|$)')
            """;

    private static final String UNKNOWN_ROLES_SQL = """
            SELECT n FROM unnest(?::text[]) AS n
            WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = n)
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

    /** Names from {@code ignoredRoles} that are not database roles (a typo, or a role that does not exist yet). */
    public static List<String> unknownRoles(Connection connection, List<String> ignoredRoles) throws SQLException {
        if (ignoredRoles.isEmpty()) {
            return List.of();
        }
        Array names = connection.createArrayOf("text", ignoredRoles.toArray(String[]::new));
        try (PreparedStatement statement = connection.prepareStatement(UNKNOWN_ROLES_SQL)) {
            statement.setArray(1, names);
            try (ResultSet resultSet = statement.executeQuery()) {
                List<String> unknown = new ArrayList<>();
                while (resultSet.next()) {
                    unknown.add(resultSet.getString(1));
                }
                return unknown;
            }
        } finally {
            free(names);
        }
    }

    public static Result read(Connection connection, List<String> ignoredRoles) throws SQLException {
        Instant takenAt = null;
        Map<StatementKey, StatementStats> statements = new HashMap<>();
        Map<StatementKey, String> queryTexts = new HashMap<>();
        int skippedNullQueryId = 0;
        Array ignored = connection.createArrayOf("text", ignoredRoles.toArray(String[]::new));
        try (PreparedStatement statement = connection.prepareStatement(SQL)) {
            statement.setArray(1, ignored);
            try (ResultSet resultSet = statement.executeQuery()) {
                while (resultSet.next()) {
                    if (takenAt == null) {
                        takenAt = resultSet.getObject("taken_at", OffsetDateTime.class).toInstant();
                    }
                    long userId = resultSet.getLong("userid");
                    if (resultSet.wasNull()) { // no statement left: only the timestamp came back
                        continue;
                    }
                    long queryId = resultSet.getLong("queryid");
                    if (resultSet.wasNull()) { // getLong returns 0 for NULL, so ask explicitly
                        skippedNullQueryId++;
                        continue;
                    }
                    StatementKey key = new StatementKey(
                            userId, resultSet.getLong("dbid"),
                            queryId, resultSet.getBoolean("toplevel"));
                    OffsetDateTime since = resultSet.getObject("stats_since", OffsetDateTime.class);
                    Instant statsSince = since == null ? null : since.toInstant(); // null is kept, not skipped
                    statements.put(key, new StatementStats(
                            resultSet.getLong("calls"), resultSet.getDouble("total_exec_time"), statsSince));
                    queryTexts.put(key, resultSet.getString("query"));
                }
            }
        } finally {
            free(ignored);
        }
        if (takenAt == null) { // the LEFT JOIN always returns the timestamp row, so this is never a normal state
            throw new SQLException("Snapshot query returned no rows", "02000");
        }
        return new Result(takenAt, statements, queryTexts, skippedNullQueryId);
    }

    /** Freeing only releases driver memory. A failure here does not affect the data, so it is ignored. */
    private static void free(Array array) {
        try {
            array.free();
        } catch (SQLException | RuntimeException ignored) {
            // nothing useful to do
        }
    }
}
