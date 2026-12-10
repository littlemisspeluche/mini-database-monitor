package com.example.minidbm;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Instant;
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
}
