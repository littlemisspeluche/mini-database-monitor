package com.example.minidbm;

import java.time.Instant;

/**
 * Cumulative counters of one statement, as read from pg_stat_statements. Time is in milliseconds.
 * statsSince may be null if the database does not provide it.
 */
public record StatementStats(long calls, double totalExecTimeMs, Instant statsSince) {}
