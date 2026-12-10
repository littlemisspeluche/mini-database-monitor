package com.example.minidbm;

import java.net.URI;
import java.net.URISyntaxException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Properties;
import java.util.Set;

/** What JDBC needs, derived from DATABASE_URL. Nothing here is ever printed. */
public record JdbcSettings(String url, String user, String password) {

    static final int DEFAULT_PORT = 5432;
    static final int TRANSACTION_POOLER_PORT = 6543;
    static final Set<String> STRONG_SSL_MODES = Set.of("require", "verify-ca", "verify-full");

    public static JdbcSettings fromDatabaseUrl(String databaseUrl) {
        URI uri;
        try {
            uri = new URI(databaseUrl.trim());
        } catch (URISyntaxException e) {
            // Not e.getMessage(): it contains the URL, and the URL contains the password.
            throw new IllegalArgumentException("DATABASE_URL is not a valid URL");
        }

        String scheme = uri.getScheme();
        if (!"postgresql".equals(scheme) && !"postgres".equals(scheme)) {
            throw new IllegalArgumentException("DATABASE_URL must start with postgresql://");
        }
        if (uri.getHost() == null) {
            throw new IllegalArgumentException("DATABASE_URL has no host");
        }
        String path = uri.getRawPath();
        if (path == null || path.length() < 2) {
            throw new IllegalArgumentException("DATABASE_URL has no database name");
        }

        // Split the RAW user info first, then decode each part, so an encoded colon (%3A)
        // inside the user name or password is not mistaken for the separator.
        String rawUserInfo = uri.getRawUserInfo();
        int colon = rawUserInfo == null ? -1 : rawUserInfo.indexOf(':');
        if (colon < 1 || colon == rawUserInfo.length() - 1) {
            throw new IllegalArgumentException("DATABASE_URL must contain USER:PASSWORD");
        }
        String user = decode(rawUserInfo.substring(0, colon));
        String password = decode(rawUserInfo.substring(colon + 1));

        int port = uri.getPort() == -1 ? DEFAULT_PORT : uri.getPort();
        if (port == TRANSACTION_POOLER_PORT) {
            throw new IllegalArgumentException(
                    "DATABASE_URL uses port 6543 (Transaction pooler). Use the Session pooler connection string");
        }

        // pgJDBC lets URL parameters override what we pass separately, so refuse the ones that
        // would replace our credentials or weaken encryption below sslmode=require.
        String rawQuery = uri.getRawQuery();
        if (rawQuery != null) {
            for (String pair : rawQuery.split("&")) {
                String[] keyAndValue = pair.split("=", 2);
                String key = decode(keyAndValue[0]);
                if (key.equalsIgnoreCase("user") || key.equalsIgnoreCase("password")) {
                    throw new IllegalArgumentException(
                            "DATABASE_URL must not have user or password query parameters");
                }
                if (key.equalsIgnoreCase("sslmode")) {
                    String value = keyAndValue.length > 1 ? decode(keyAndValue[1]) : "";
                    if (!STRONG_SSL_MODES.contains(value)) {
                        throw new IllegalArgumentException(
                                "DATABASE_URL sslmode must be require, verify-ca or verify-full");
                    }
                }
            }
        }

        String query = rawQuery == null ? "" : "?" + rawQuery;
        String url = "jdbc:postgresql://" + uri.getHost() + ":" + port + path + query;
        return new JdbcSettings(url, user, password);
    }

    /**
     * Opens a connection that pg_stat_statements does not track, so the collector's own queries
     * (reads now, writes later) never appear in the statistics it reads.
     * Every connection goes through here, so a future reconnect gets the same setting.
     * The caller must close it (use try-with-resources).
     */
    public Connection connect() throws SQLException {
        Connection connection = open();
        try {
            disableOwnTracking(connection);
        } catch (SQLException | RuntimeException e) {
            connection.close(); // fail instead of silently collecting with our own queries tracked
            throw e;
        }
        return connection;
    }

    /**
     * Session-level only (never global): it dies with this connection.
     * Statements the driver sent while connecting, before this runs, may still be tracked.
     */
    static void disableOwnTracking(Connection connection) throws SQLException {
        try (Statement statement = connection.createStatement()) {
            statement.execute("SET pg_stat_statements.track = 'none'");
            try (ResultSet rs = statement.executeQuery("SHOW pg_stat_statements.track")) {
                if (!rs.next() || !"none".equals(rs.getString(1))) {
                    throw new SQLException("pg_stat_statements.track was not set to 'none'", "55000");
                }
            }
        }
    }

    private Connection open() throws SQLException {
        Properties props = new Properties();
        props.setProperty("user", user);
        props.setProperty("password", password);
        // Minimum: always encrypt. "require" does NOT verify the server's identity, so it does not
        // stop a man-in-the-middle attack. The URL may ask for a stronger mode (verify-ca/verify-full).
        props.setProperty("sslmode", "require");
        return DriverManager.getConnection(url, props);
    }

    /** Percent-decoding. URLDecoder turns '+' into a space (form encoding), so protect '+' first. */
    private static String decode(String value) {
        return URLDecoder.decode(value.replace("+", "%2B"), StandardCharsets.UTF_8);
    }

    @Override
    public String toString() {
        return "JdbcSettings[url=<hidden>, user=<hidden>, password=<hidden>]";
    }
}
