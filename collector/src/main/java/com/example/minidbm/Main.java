package com.example.minidbm;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;

public class Main {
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

        try (Connection connection = jdbc.connect();
                Statement statement = connection.createStatement();
                ResultSet resultSet = statement.executeQuery("SELECT version()")) {
            System.out.println("Connected to PostgreSQL");
            resultSet.next(); // move the cursor to the first row; version() always returns exactly one
            System.out.println(resultSet.getString("version"));
            printSample(connection);
        } catch (SQLException e) {
            // Never print e.getMessage(): it can contain the host or user name.
            System.err.println("Database error (SQLSTATE " + e.getSQLState() + ")");
            System.exit(1);
        }
    }

    private static void printSample(Connection connection) throws SQLException {
        String sql = """
                SELECT queryid, userid, dbid, toplevel, calls, total_exec_time, query
                FROM extensions.pg_stat_statements
                ORDER BY total_exec_time DESC
                LIMIT 5
                """;
        try (Statement statement = connection.createStatement();
                ResultSet resultSet = statement.executeQuery(sql)) {
            while (resultSet.next()) {
                String query = resultSet.getString("query");
                if (query == null) {
                    query = "<query text not available>";
                } else {
                    query = query.replaceAll("\\s+", " ");
                    if (query.length() > 60) {
                        query = query.substring(0, 60) + "...";
                    }
                }
                System.out.printf("queryid=%d userid=%d dbid=%d toplevel=%b calls=%d total=%.1f ms%n    %s%n",
                        resultSet.getLong("queryid"), resultSet.getLong("userid"),
                        resultSet.getLong("dbid"), resultSet.getBoolean("toplevel"),
                        resultSet.getLong("calls"), resultSet.getDouble("total_exec_time"), query);
            }
        }
    }
}
