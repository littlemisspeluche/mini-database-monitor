package com.example.minidbm;

import java.util.Arrays;
import java.util.List;
import java.util.Map;

/**
 * {@code ignoredRoles}: database roles whose statements are not collected (IGNORED_ROLES, comma-separated,
 * default none). Role names are not secrets.
 */
public record Config(String databaseUrl, int pollIntervalSeconds, List<String> ignoredRoles) {

    private static final int DEFAULT_POLL_INTERVAL_SECONDS = 15;

    public static Config from(Map<String, String> env) {
        String databaseUrl = env.get("DATABASE_URL");
        if (databaseUrl == null || databaseUrl.isBlank()) {
            throw new IllegalArgumentException("DATABASE_URL is not set");
        }

        int pollIntervalSeconds = DEFAULT_POLL_INTERVAL_SECONDS;
        String rawInterval = env.get("POLL_INTERVAL_SECONDS");
        if (rawInterval != null && !rawInterval.isBlank()) {
            try {
                pollIntervalSeconds = Integer.parseInt(rawInterval.trim());
            } catch (NumberFormatException e) {
                throw new IllegalArgumentException("POLL_INTERVAL_SECONDS must be a whole number");
            }
            if (pollIntervalSeconds < 1) {
                throw new IllegalArgumentException("POLL_INTERVAL_SECONDS must be at least 1");
            }
        }

        String rawRoles = env.get("IGNORED_ROLES");
        List<String> ignoredRoles = rawRoles == null ? List.of() : Arrays.stream(rawRoles.split(","))
                .map(String::trim).filter(name -> !name.isEmpty()).distinct().toList();

        return new Config(databaseUrl, pollIntervalSeconds, ignoredRoles);
    }

    /** Never prints the database URL. */
    @Override
    public String toString() {
        return "Config[databaseUrl=<hidden>, pollIntervalSeconds=" + pollIntervalSeconds
                + ", ignoredRoles=" + ignoredRoles + "]";
    }
}
