package com.example.minidbm;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class MainTest {

    private static final Instant SINCE = Instant.parse("2026-12-06T18:00:00Z");

    @Test
    void firstPoll_isOnlyABaseline_hasNoDeltas() {
        Map<StatementKey, StatementStats> current = Map.of(
                new StatementKey(10, 5, 1001, true), new StatementStats(100, 500.0, SINCE));

        assertTrue(Main.deltasForPoll(null, current).isEmpty());
    }

    @Test
    void laterPoll_computesDeltasFromPreviousSnapshot() {
        StatementKey key = new StatementKey(10, 5, 1001, true);
        Map<StatementKey, StatementStats> previous = Map.of(key, new StatementStats(100, 500.0, SINCE));
        Map<StatementKey, StatementStats> current = Map.of(
                new StatementKey(10, 5, 1001, true), new StatementStats(130, 620.0, SINCE));

        Map<StatementKey, StatementDelta> deltas = Main.deltasForPoll(previous, current);

        assertEquals(30, deltas.get(key).calls());
    }

    @Test
    void isTransient_connectionAndRestartErrorsOnly() {
        for (String state : List.of("08001", "08006", "08003", "57P01", "57P02", "57P03", "53300")) {
            assertTrue(Main.isTransient(new SQLException("x", state)), state);
        }
        // authentication, missing database/table, permission, our own errors, unknown
        for (String state : List.of("28P01", "28000", "3D000", "42P01", "42501", "42703", "55000", "XX000", "02000")) {
            assertFalse(Main.isTransient(new SQLException("x", state)), state);
        }
        assertFalse(Main.isTransient(new SQLException("no state")));
    }
}
