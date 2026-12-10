package com.example.minidbm;

import java.util.Map;

public record Config(String databaseUrl, int pollIntervalSeconds) {

    static final int DEFAULT_POLL_INTERVAL_SECONDS = 15;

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

        return new Config(databaseUrl, pollIntervalSeconds);
    }

    /** Never prints the database URL. */
    @Override
    public String toString() {
        return "Config[databaseUrl=<hidden>, pollIntervalSeconds=" + pollIntervalSeconds + "]";
    }
}
