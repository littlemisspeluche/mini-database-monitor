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
        } catch (SQLException e) {
            // Never print e.getMessage(): it can contain the host or user name.
            System.err.println("Database error (SQLSTATE " + e.getSQLState() + ")");
            System.exit(1);
        }
    }
}
