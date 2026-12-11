package com.example.minidbm;

import java.net.URI;
import java.net.URISyntaxException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Properties;
import java.util.Set;

/** What JDBC needs, derived from DATABASE_URL. Nothing here is ever printed. */
public record JdbcSettings(String url, String user, String password) {

    private static final int DEFAULT_PORT = 5432;
    private static final int TRANSACTION_POOLER_PORT = 6543;
    /** Shown in pg_stat_activity so the collector's backend can be found. Diagnostics only, never used for filtering. */
    private static final String APPLICATION_NAME = "mini-dbm-collector";
    private static final Set<String> STRONG_SSL_MODES = Set.of("require", "verify-ca", "verify-full");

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
     * Opens a connection. The collector's own statements are not filtered here but by SnapshotReader, which
     * ignores everything run by the connecting role (see sql/collector-role.sql). The caller must close it
     * (use try-with-resources).
     */
    public Connection connect() throws SQLException {
        Properties props = new Properties();
        props.setProperty("user", user);
        props.setProperty("password", password);
        // Minimum: always encrypt. "require" does NOT verify the server's identity, so it does not
        // stop a man-in-the-middle attack. The URL may ask for a stronger mode (verify-ca/verify-full).
        props.setProperty("sslmode", "require");
        props.setProperty("ApplicationName", APPLICATION_NAME);
        // Without timeouts a half-open connection (idle suspend, dropped NAT entry, a stalled database) would block a
        // query forever and the collector would silently stop. A timeout is an I/O error (SQLSTATE 08006), which
        // Main treats as transient: it closes the session and reconnects with a fresh baseline.
        props.setProperty("connectTimeout", "10"); // seconds, TCP connect
        props.setProperty("socketTimeout", "30"); // seconds, any single read from the server
        props.setProperty("tcpKeepAlive", "true");
        Connection connection = DriverManager.getConnection(url, props);
        // pgJDBC skips SET extra_float_digits on PostgreSQL 12+, assuming the PG 12+ default (1, exact round-trip).
        // When the server or pooler overrides extra_float_digits to 0, text-format float8 reads (before prepareThreshold)
        // differ from binary float8 reads (after prepareThreshold) by 1-2 ULPs, risking false counter-reset detection.
        try (Statement statement = connection.createStatement()) {
            statement.execute("SET extra_float_digits = 3");
            return connection;
        } catch (SQLException | RuntimeException e) {
            try {
                connection.close();
            } catch (SQLException closeFailure) {
                e.addSuppressed(closeFailure);
            }
            throw e;
        }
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
